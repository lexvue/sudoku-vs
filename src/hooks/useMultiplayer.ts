import { useCallback, useEffect, useRef, useState } from 'react';
import Peer, { DataConnection } from 'peerjs';
import { makeRoomCode, RoomEngine } from '../../shared/roomEngine';
import {
  ClientMessage,
  Difficulty,
  RoomStatePayload,
  ServerMessage,
  SpectateState,
} from '../../shared/types';

interface UseMultiplayerOptions {
  onPlayerFinished?: (finishTimeMs: number, solution: number[]) => void;
  onCheckCellResult?: (index: number, correct: boolean) => void;
  onCheckPuzzleResult?: (wrongIndices: number[]) => void;
}

const PEER_PREFIX = 'sudokuvs-';
const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function getConfiguredWsUrl(): string | null {
  const envUrl = import.meta.env.VITE_WS_URL as string | undefined;
  if (envUrl && envUrl.trim()) return envUrl.trim();
  return null;
}

async function detectBackendWs(): Promise<string | null> {
  const configured = getConfiguredWsUrl();
  if (configured) return configured;

  // Check if local/self-hosted Express+WS backend is running alongside this origin
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 900);
    const res = await fetch('/api/health', { signal: ctrl.signal });
    clearTimeout(timer);
    const type = res.headers.get('content-type') || '';
    if (res.ok && type.includes('application/json')) {
      const body = await res.json().catch(() => null);
      if (body) { // or check body.ok === true if your server returns that
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        return `${proto}//${window.location.host}/ws`;
      }
    }
  } catch {
    // Static host (e.g., Netlify) -> fall back to PeerJS P2P
  }
  return null;
}

export function useMultiplayer(options: UseMultiplayerOptions) {
  const [connected, setConnected] = useState(false);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomStatePayload | null>(null);
  const [spectateState, setSpectateState] = useState<SpectateState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const peerRef = useRef<Peer | null>(null);
  const hostConnsRef = useRef<Map<string, DataConnection>>(new Map());
  const guestConnRef = useRef<DataConnection | null>(null);
  const hostEngineRef = useRef<RoomEngine | null>(null);
  const transportModeRef = useRef<'ws' | 'p2p-host' | 'p2p-guest' | null>(null);

  const pendingActionRef = useRef<ClientMessage | null>(null);
  const sessionRef = useRef<{ roomCode: string; name: string; playerId?: string } | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const handleServerMessage = useCallback((msg: ServerMessage) => {
    switch (msg.type) {
      case 'joined': {
        setPlayerId(msg.playerId);
        setRoom(msg.room);
        setClockOffsetMs(msg.room.serverNow - Date.now());
        setError(null);
        if (sessionRef.current) {
          sessionRef.current.playerId = msg.playerId;
          try {
            sessionStorage.setItem(
              `sudoku_mp_${msg.room.roomCode}`,
              JSON.stringify({
                playerId: msg.playerId,
                name: sessionRef.current.name,
              })
            );
          } catch {
            // ignore
          }
        }
        break;
      }
      case 'room_state': {
        setRoom(msg.room);
        setClockOffsetMs(msg.room.serverNow - Date.now());
        if (msg.room.phase === 'playing') {
          const me = msg.room.players.find((p) => p.id === sessionRef.current?.playerId);
          if (me && me.status === 'solving') {
            setSpectateState(null);
          }
        }
        break;
      }
      case 'player_finished': {
        optionsRef.current.onPlayerFinished?.(msg.finishTimeMs, msg.solution);
        break;
      }
      case 'check_cell_result': {
        optionsRef.current.onCheckCellResult?.(msg.index, msg.correct);
        break;
      }
      case 'check_puzzle_result': {
        optionsRef.current.onCheckPuzzleResult?.(msg.wrongIndices);
        break;
      }
      case 'spectate_state': {
        setSpectateState(msg.spectate);
        break;
      }
      case 'error': {
        setError(msg.message);
        break;
      }
      case 'pong': {
        setClockOffsetMs(msg.serverNow - Date.now());
        break;
      }
    }
  }, []);

  const cleanupTransports = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    guestConnRef.current?.close();
    guestConnRef.current = null;
    for (const c of hostConnsRef.current.values()) c.close();
    hostConnsRef.current.clear();
    peerRef.current?.destroy();
    peerRef.current = null;
    hostEngineRef.current = null;
    transportModeRef.current = null;
    setConnected(false);
  }, []);

  const connectWs = useCallback(
    (wsUrl: string) => {
      if (
        wsRef.current &&
        (wsRef.current.readyState === WebSocket.OPEN ||
          wsRef.current.readyState === WebSocket.CONNECTING)
      ) {
        return wsRef.current;
      }

      transportModeRef.current = 'ws';
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        setError(null);
        if (pendingActionRef.current) {
          ws.send(JSON.stringify(pendingActionRef.current));
          pendingActionRef.current = null;
        } else if (sessionRef.current) {
          ws.send(
            JSON.stringify({
              type: 'join_room',
              roomCode: sessionRef.current.roomCode,
              name: sessionRef.current.name,
              playerId: sessionRef.current.playerId,
            } satisfies ClientMessage)
          );
        }
      };

      ws.onmessage = (evt) => {
        try {
          handleServerMessage(JSON.parse(evt.data));
        } catch {
          // ignore
        }
      };

      ws.onerror = () => setError('Could not reach the multiplayer server.');
      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;   // don't clobber a newer socket
        setConnected(false);
      };

      return ws;
    },
    [handleServerMessage]
  );

  const startP2PHost = useCallback(
    (name: string, difficulty: Difficulty) => {
      cleanupTransports();
      transportModeRef.current = 'p2p-host';
      const code = makeRoomCode();
      sessionRef.current = { roomCode: code, name };

      const engine = new RoomEngine({
        send: (connId: string, msg: ServerMessage) => {
          if (connId === 'host_local') {
            handleServerMessage(msg);
          } else {
            const conn = hostConnsRef.current.get(connId);
            if (conn && conn.open) {
              conn.send(msg);
            }
          }
        },
        isOpen: (connId: string) => {
          if (connId === 'host_local') return true;
          const conn = hostConnsRef.current.get(connId);
          return Boolean(conn && conn.open);
        },
      });
      hostEngineRef.current = engine;

      const peer = new Peer(`${PEER_PREFIX}${code}`, { config: ICE_CONFIG });
      peerRef.current = peer;

      peer.on('open', () => {
        setConnected(true);
        setError(null);
        engine.handleMessage(
          'host_local',
          { type: 'create_room', name, difficulty },
          code
        );
      });

      peer.on('connection', (conn) => {
        const cid = `peer_${conn.peer}_${Math.random().toString(36).slice(2, 6)}`;
        hostConnsRef.current.set(cid, conn);

        conn.on('data', (raw) => {
          const msg = (typeof raw === 'string' ? JSON.parse(raw) : raw) as ClientMessage;
          engine.handleMessage(cid, msg);
        });

        conn.on('close', () => {
          hostConnsRef.current.delete(cid);
          engine.handleDisconnect(cid);
        });
      });

      peer.on('error', (err) => {
        setError(`P2P room error: ${err.message || 'Could not start room.'}`);
      });
    },
    [cleanupTransports, handleServerMessage]
  );

  const startP2PGuest = useCallback(
    (code: string, name: string, savedId?: string) => {
      cleanupTransports();
      transportModeRef.current = 'p2p-guest';
      sessionRef.current = { roomCode: code, name, playerId: savedId };

      const peer = new Peer({ config: ICE_CONFIG });
      peerRef.current = peer;

      peer.on('open', () => {
        const conn = peer.connect(`${PEER_PREFIX}${code}`, { reliable: true });
        guestConnRef.current = conn;

        conn.on('open', () => {
          setConnected(true);
          setError(null);
          conn.send({
            type: 'join_room',
            roomCode: code,
            name,
            playerId: savedId,
          } satisfies ClientMessage);
        });

        conn.on('data', (raw) => {
          const msg = (typeof raw === 'string' ? JSON.parse(raw) : raw) as ServerMessage;
          handleServerMessage(msg);
        });

        conn.on('close', () => {
          setConnected(false);
          setError('Disconnected from room host.');
        });

        conn.on('error', () => {
          setError(`Could not connect to room "${code}".`);
        });
      });

      peer.on('error', (err) => {
        setError(`Room "${code}" not found or unreachable (${err.type || 'network'}).`);
      });
    },
    [cleanupTransports, handleServerMessage]
  );

  const send = useCallback(
    (msg: ClientMessage) => {
      if (transportModeRef.current === 'p2p-host' && hostEngineRef.current) {
        hostEngineRef.current.handleMessage('host_local', msg);
        return;
      }
      if (
        transportModeRef.current === 'p2p-guest' &&
        guestConnRef.current &&
        guestConnRef.current.open
      ) {
        guestConnRef.current.send(msg);
        return;
      }
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(msg));
        return;
      }
      pendingActionRef.current = msg;
    },
    []
  );

  const createRoom = useCallback(
    async (name: string, difficulty: Difficulty) => {
      setError(null);
      const wsUrl = await detectBackendWs();
      if (wsUrl) {
        cleanupTransports();
        sessionRef.current = { roomCode: '', name };
        pendingActionRef.current = { type: 'create_room', name, difficulty };
        connectWs(wsUrl);
      } else {
        startP2PHost(name, difficulty);
      }
    },
    [cleanupTransports, connectWs, startP2PHost]
  );

  const joinRoom = useCallback(
    async (roomCode: string, name: string, existingPlayerId?: string) => {
      setError(null);
      const code = roomCode.trim().toUpperCase();
      let savedId = existingPlayerId;
      if (!savedId) {
        try {
          const raw = sessionStorage.getItem(`sudoku_mp_${code}`);
          if (raw) {
            const parsed = JSON.parse(raw);
            savedId = parsed.playerId;
          }
        } catch {
          // ignore
        }
      }

      const wsUrl = await detectBackendWs();
      if (wsUrl) {
        cleanupTransports();
        sessionRef.current = { roomCode: code, name, playerId: savedId };
        pendingActionRef.current = {
          type: 'join_room',
          roomCode: code,
          name,
          playerId: savedId,
        };
        connectWs(wsUrl);
      } else {
        startP2PGuest(code, name, savedId);
      }
    },
    [cleanupTransports, connectWs, startP2PGuest]
  );

  useEffect(() => {
    if (room && sessionRef.current) {
      sessionRef.current.roomCode = room.roomCode;
      if (playerId) {
        sessionRef.current.playerId = playerId;
        try {
          sessionStorage.setItem(
            `sudoku_mp_${room.roomCode}`,
            JSON.stringify({
              playerId,
              name: sessionRef.current.name,
            })
          );
        } catch {
          // ignore
        }
      }
    }
  }, [room, playerId]);

  const leaveRoom = useCallback(() => {
    if (transportModeRef.current === 'p2p-host' && hostEngineRef.current) {
      hostEngineRef.current.handleMessage('host_local', { type: 'leave_room' });
    } else if (
      transportModeRef.current === 'p2p-guest' &&
      guestConnRef.current?.open
    ) {
      guestConnRef.current.send({ type: 'leave_room' } satisfies ClientMessage);
    } else if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'leave_room' } satisfies ClientMessage));
    }
    cleanupTransports();
    sessionRef.current = null;
    setRoom(null);
    setPlayerId(null);
    setSpectateState(null);
    setError(null);
  }, [cleanupTransports]);

  const setDifficulty = useCallback(
    (difficulty: Difficulty) => {
      send({ type: 'set_difficulty', difficulty });
    },
    [send]
  );

  const startGame = useCallback(
    (difficulty?: Difficulty) => {
      setSpectateState(null);
      send({ type: 'start_game', difficulty });
    },
    [send]
  );

  const sendBoardUpdate = useCallback(
    (board: number[], candidates: number[][], selectedCell: number | null, errors: number) => {
      send({
        type: 'board_update',
        board,
        candidates,
        selectedCell,
        errors,
      });
    },
    [send]
  );

  const checkCell = useCallback(
    (index: number, value: number) => {
      send({ type: 'check_cell', index, value });
    },
    [send]
  );

  const checkPuzzle = useCallback(
    (board: number[]) => {
      send({ type: 'check_puzzle', board });
    },
    [send]
  );

  const spectatePlayer = useCallback(
    (targetPlayerId: string | null) => {
      if (!targetPlayerId) {
        setSpectateState(null);
      }
      send({ type: 'spectate_player', targetPlayerId });
    },
    [send]
  );

  const pauseGame = useCallback(() => {
    send({ type: 'pause_game' });
  }, [send]);

  const resumeGame = useCallback(() => {
    send({ type: 'resume_game' });
  }, [send]);

  useEffect(() => {
    return () => {
      cleanupTransports();
    };
  }, [cleanupTransports]);

  return {
    connected,
    playerId,
    room,
    spectateState,
    error,
    clockOffsetMs,
    setError,
    createRoom,
    joinRoom,
    leaveRoom,
    setDifficulty,
    startGame,
    sendBoardUpdate,
    checkCell,
    checkPuzzle,
    spectatePlayer,
    pauseGame,
    resumeGame,
  };
}
