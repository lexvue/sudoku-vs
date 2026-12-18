import { generatePuzzle } from './sudoku';
import {
  ClientMessage,
  Difficulty,
  PlayerSummary,
  PuzzleData,
  RoomPhase,
  RoomStatePayload,
  ServerMessage,
  SpectateState,
} from './types';

export interface TransportAdapter {
  send(connId: string, msg: ServerMessage): void;
  isOpen(connId: string): boolean;
}

interface RoomPlayer {
  id: string;
  name: string;
  isHost: boolean;
  connected: boolean;
  connId: string | null;
  status: 'waiting' | 'solving' | 'finished';
  board: number[];
  candidates: number[][];
  selectedCell: number | null;
  errors: number;
  finishTimeMs: number | null;
  lastActiveAt: number;
  spectatingPlayerId: string | null;
  disconnectTimer?: ReturnType<typeof setTimeout>;
}

interface Room {
  code: string;
  phase: RoomPhase;
  difficulty: Difficulty;
  roundNumber: number;
  startedAt: number | null;
  totalPausedMs: number;
  paused: boolean;
  pausedById: string | null;
  pausedByName: string | null;
  pausedAt: number | null;
  resumeAt: number | null;
  resumeTimer?: ReturnType<typeof setTimeout>;
  puzzle: PuzzleData | null;
  totalEmpty: number;
  players: Map<string, RoomPlayer>;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function makeRoomCode(existing?: Map<string, Room>): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!existing || !existing.has(code)) return code;
  }
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}

function makePlayerId(): string {
  return 'p_' + Math.random().toString(36).slice(2, 11);
}

function emptyCandidates(): number[][] {
  return Array.from({ length: 81 }, () => []);
}

export class RoomEngine {
  private rooms = new Map<string, Room>();
  private connToSession = new Map<string, { roomCode: string; playerId: string }>();

  constructor(private transport: TransportAdapter) {}

  private send(connId: string | null, msg: ServerMessage) {
    if (connId && this.transport.isOpen(connId)) {
      this.transport.send(connId, msg);
    }
  }

  private buildRoomPayload(room: Room, includeSolution: boolean): RoomStatePayload {
    const players: PlayerSummary[] = Array.from(room.players.values()).map((p) => {
      let filledCount = 0;
      if (room.puzzle) {
        for (let i = 0; i < 81; i++) {
          if (room.puzzle.givens[i] === 0 && p.board[i] !== 0) {
            filledCount++;
          }
        }
      }
      return {
        id: p.id,
        name: p.name,
        isHost: p.isHost,
        connected: p.connected,
        status: p.status,
        filledCount,
        totalEmpty: room.totalEmpty,
        finishTimeMs: p.finishTimeMs,
        errors: p.errors,
        lastActiveAt: p.lastActiveAt,
      };
    });

    return {
      roomCode: room.code,
      phase: room.phase,
      difficulty: room.difficulty,
      roundNumber: room.roundNumber,
      startedAt: room.startedAt,
      totalPausedMs: room.totalPausedMs,
      paused: room.paused,
      pausedById: room.pausedById,
      pausedByName: room.pausedByName,
      pausedAt: room.pausedAt,
      resumeAt: room.resumeAt,
      serverNow: Date.now(),
      players,
      puzzle: room.puzzle
        ? {
            id: room.puzzle.id,
            difficulty: room.puzzle.difficulty,
            givens: room.puzzle.givens,
            ...(includeSolution ? { solution: room.puzzle.solution } : {}),
          }
        : null,
    };
  }

  private broadcastRoomState(room: Room) {
    for (const p of room.players.values()) {
      const includeSolution =
        room.phase === 'finished' || p.status === 'finished';
      this.send(p.connId, {
        type: 'room_state',
        room: this.buildRoomPayload(room, includeSolution),
      });
    }
  }

  private buildSpectateState(target: RoomPlayer): SpectateState {
    return {
      playerId: target.id,
      playerName: target.name,
      board: target.board,
      candidates: target.candidates,
      selectedCell: target.selectedCell,
      errors: target.errors,
      status: target.status === 'finished' ? 'finished' : 'solving',
      finishTimeMs: target.finishTimeMs,
    };
  }

  private notifySpectatorsOf(room: Room, target: RoomPlayer) {
    const payload = this.buildSpectateState(target);
    for (const viewer of room.players.values()) {
      if (
        viewer.connected &&
        (viewer.status === 'finished' || room.phase === 'finished') &&
        viewer.spectatingPlayerId === target.id
      ) {
        this.send(viewer.connId, { type: 'spectate_state', spectate: payload });
      }
    }
  }

  private ensureHost(room: Room) {
    const players = Array.from(room.players.values());
    if (players.some((p) => p.isHost && p.connected)) return;
    for (const p of players) p.isHost = false;
    const next = players.find((p) => p.connected) ?? players[0];
    if (next) next.isHost = true;
  }

  private checkAllFinished(room: Room) {
    if (room.phase !== 'playing') return;
    const activePlayers = Array.from(room.players.values()).filter(
      (p) => p.connected || p.status === 'finished'
    );
    if (activePlayers.length === 0) return;
    const allDone = activePlayers.every((p) => p.status === 'finished');
    if (allDone) {
      room.phase = 'finished';
      for (const p of room.players.values()) {
        p.spectatingPlayerId = null;
      }
    }
  }

  public handleMessage(connId: string, msg: ClientMessage, forcedRoomCode?: string) {
    if (msg.type === 'ping') {
      this.send(connId, { type: 'pong', serverNow: Date.now() });
      return;
    }

    if (msg.type === 'create_room') {
      this.leaveCurrentRoom(connId);
      const name = (msg.name || 'Player 1').trim().slice(0, 20) || 'Player 1';
      const code = forcedRoomCode && !this.rooms.has(forcedRoomCode)
        ? forcedRoomCode
        : makeRoomCode(this.rooms);
      const playerId = makePlayerId();

      const player: RoomPlayer = {
        id: playerId,
        name,
        isHost: true,
        connected: true,
        connId,
        status: 'waiting',
        board: new Array<number>(81).fill(0),
        candidates: emptyCandidates(),
        selectedCell: null,
        errors: 0,
        finishTimeMs: null,
        lastActiveAt: Date.now(),
        spectatingPlayerId: null,
      };

      const room: Room = {
        code,
        phase: 'lobby',
        difficulty: msg.difficulty || 'medium',
        roundNumber: 0,
        startedAt: null,
        totalPausedMs: 0,
        paused: false,
        pausedById: null,
        pausedByName: null,
        pausedAt: null,
        resumeAt: null,
        puzzle: null,
        totalEmpty: 0,
        players: new Map([[playerId, player]]),
      };

      this.rooms.set(code, room);
      this.connToSession.set(connId, { roomCode: code, playerId });

      this.send(connId, {
        type: 'joined',
        playerId,
        room: this.buildRoomPayload(room, false),
      });
      return;
    }

    if (msg.type === 'join_room') {
      this.leaveCurrentRoom(connId);
      const code = (msg.roomCode || '').trim().toUpperCase();
      const room = this.rooms.get(code);
      if (!room) {
        this.send(connId, { type: 'error', message: `Room "${code}" not found.` });
        return;
      }

      const name = (msg.name || 'Player').trim().slice(0, 20) || 'Player';

      if (msg.playerId && room.players.has(msg.playerId)) {
        const existing = room.players.get(msg.playerId)!;
        if (existing.disconnectTimer) {
          clearTimeout(existing.disconnectTimer);
          existing.disconnectTimer = undefined;
        }
        existing.connected = true;
        existing.connId = connId;
        existing.name = name;
        existing.lastActiveAt = Date.now();
        this.ensureHost(room);
        this.connToSession.set(connId, { roomCode: code, playerId: existing.id });

        const includeSolution =
          room.phase === 'finished' || existing.status === 'finished';
        this.send(connId, {
          type: 'joined',
          playerId: existing.id,
          room: this.buildRoomPayload(room, includeSolution),
        });
        this.broadcastRoomState(room);
        return;
      }

      if (room.players.size >= 16) {
        this.send(connId, { type: 'error', message: 'Room is full (max 16 players).' });
        return;
      }

      const playerId = makePlayerId();
      const isPlaying = room.phase === 'playing' && room.puzzle !== null;
      const player: RoomPlayer = {
        id: playerId,
        name,
        isHost: room.players.size === 0,
        connected: true,
        connId,
        status: isPlaying ? 'solving' : 'waiting',
        board: isPlaying ? room.puzzle!.givens.slice() : new Array<number>(81).fill(0),
        candidates: emptyCandidates(),
        selectedCell: null,
        errors: 0,
        finishTimeMs: null,
        lastActiveAt: Date.now(),
        spectatingPlayerId: null,
      };

      room.players.set(playerId, player);
      this.ensureHost(room);
      this.connToSession.set(connId, { roomCode: code, playerId });

      this.send(connId, {
        type: 'joined',
        playerId,
        room: this.buildRoomPayload(room, room.phase === 'finished'),
      });
      this.broadcastRoomState(room);
      return;
    }

    const session = this.connToSession.get(connId);
    if (!session) {
      this.send(connId, { type: 'error', message: 'Not currently in a room.' });
      return;
    }

    const room = this.rooms.get(session.roomCode);
    const player = room?.players.get(session.playerId);
    if (!room || !player) {
      this.send(connId, { type: 'error', message: 'Room session expired.' });
      return;
    }

    switch (msg.type) {
      case 'leave_room': {
        this.removePlayer(room, player.id, connId);
        break;
      }

      case 'set_difficulty': {
        if (!player.isHost) return;
        room.difficulty = msg.difficulty;
        this.broadcastRoomState(room);
        break;
      }

      case 'start_game': {
        if (!player.isHost) {
          this.send(connId, { type: 'error', message: 'Only the host can start the round.' });
          return;
        }
        const diff: Difficulty = msg.difficulty ?? room.difficulty;
        room.difficulty = diff;
        const puzzle = generatePuzzle(diff);
        room.puzzle = puzzle;
        room.totalEmpty = puzzle.givens.filter((v) => v === 0).length;
        room.phase = 'playing';
        room.roundNumber += 1;
        room.startedAt = Date.now();
        if (room.resumeTimer) {
          clearTimeout(room.resumeTimer);
          room.resumeTimer = undefined;
        }
        room.totalPausedMs = 0;
        room.paused = false;
        room.pausedById = null;
        room.pausedByName = null;
        room.pausedAt = null;
        room.resumeAt = null;

        for (const p of room.players.values()) {
          if (!p.connected) {
            room.players.delete(p.id);
            continue;
          }
          p.status = 'solving';
          p.board = puzzle.givens.slice();
          p.candidates = emptyCandidates();
          p.selectedCell = null;
          p.errors = 0;
          p.finishTimeMs = null;
          p.lastActiveAt = Date.now();
          p.spectatingPlayerId = null;
        }

        this.broadcastRoomState(room);
        break;
      }

      case 'board_update': {
        if (
          room.phase !== 'playing' ||
          !room.puzzle ||
          player.status !== 'solving' ||
          room.paused
        ) {
          return;
        }
        if (!Array.isArray(msg.board) || msg.board.length !== 81) return;

        const sanitizedBoard = msg.board.map((v, idx) =>
          room.puzzle!.givens[idx] !== 0 ? room.puzzle!.givens[idx] : Number(v) || 0
        );
        player.board = sanitizedBoard;
        player.candidates =
          Array.isArray(msg.candidates) && msg.candidates.length === 81
            ? msg.candidates
            : player.candidates;
        player.selectedCell = msg.selectedCell;
        player.errors = Math.max(0, Number(msg.errors) || 0);
        player.lastActiveAt = Date.now();

        const solved = sanitizedBoard.every(
          (val, idx) => val === room.puzzle!.solution[idx]
        );

        if (solved) {
          player.status = 'finished';
          player.finishTimeMs = Math.max(
            0,
            Date.now() - (room.startedAt ?? Date.now()) - room.totalPausedMs
          );
          this.send(player.connId, {
            type: 'player_finished',
            playerId: player.id,
            finishTimeMs: player.finishTimeMs,
            solution: room.puzzle.solution,
          });
          this.checkAllFinished(room);
        }

        this.notifySpectatorsOf(room, player);
        this.broadcastRoomState(room);
        break;
      }

      case 'check_cell': {
        if (!room.puzzle) return;
        const idx = msg.index;
        if (idx < 0 || idx >= 81) return;
        const correct = msg.value === room.puzzle.solution[idx];
        this.send(connId, { type: 'check_cell_result', index: idx, correct });
        break;
      }

      case 'check_puzzle': {
        if (!room.puzzle || !Array.isArray(msg.board) || msg.board.length !== 81) return;
        const wrongIndices: number[] = [];
        for (let i = 0; i < 81; i++) {
          if (
            room.puzzle.givens[i] === 0 &&
            msg.board[i] !== 0 &&
            msg.board[i] !== room.puzzle.solution[i]
          ) {
            wrongIndices.push(i);
          }
        }
        this.send(connId, { type: 'check_puzzle_result', wrongIndices });
        break;
      }

      case 'spectate_player': {
        if (player.status !== 'finished' && room.phase !== 'finished') {
          this.send(connId, {
            type: 'error',
            message: 'You can only spectate after finishing your board.',
          });
          return;
        }
        if (!msg.targetPlayerId) {
          player.spectatingPlayerId = null;
          return;
        }
        const target = room.players.get(msg.targetPlayerId);
        if (!target) {
          this.send(connId, { type: 'error', message: 'Player not found.' });
          return;
        }
        player.spectatingPlayerId = target.id;
        this.send(connId, {
          type: 'spectate_state',
          spectate: this.buildSpectateState(target),
        });
        break;
      }

      case 'pause_game': {
        if (room.phase !== 'playing' || player.status !== 'solving' || room.paused) {
          return;
        }
        room.paused = true;
        room.pausedById = player.id;
        room.pausedByName = player.name;
        room.pausedAt = Date.now();
        room.resumeAt = null;
        this.broadcastRoomState(room);
        break;
      }

      case 'resume_game': {
        if (room.phase !== 'playing' || !room.paused) return;
        // Only the player who paused can unpause (unless they disconnected/left)
        const pauser = room.pausedById ? room.players.get(room.pausedById) : null;
        const pauserStillConnected = Boolean(pauser && pauser.connected);
        if (pauserStillConnected && room.pausedById !== player.id) {
          this.send(connId, {
            type: 'error',
            message: `Only ${room.pausedByName || 'the player who paused'} can unpause.`,
          });
          return;
        }
        if (room.resumeAt !== null) return; // countdown already running

        room.resumeAt = Date.now() + 3000;
        this.broadcastRoomState(room);

        room.resumeTimer = setTimeout(() => {
          room.resumeTimer = undefined;
          if (!room.paused) return;
          if (room.pausedAt !== null) {
            room.totalPausedMs += Math.max(0, Date.now() - room.pausedAt);
          }
          room.paused = false;
          room.pausedById = null;
          room.pausedByName = null;
          room.pausedAt = null;
          room.resumeAt = null;
          this.broadcastRoomState(room);
        }, 3000);
        break;
      }
    }
  }

  private removePlayer(room: Room, playerId: string, connId: string) {
    this.connToSession.delete(connId);
    const player = room.players.get(playerId);
    if (player?.disconnectTimer) clearTimeout(player.disconnectTimer);
    room.players.delete(playerId);

    if (room.players.size === 0) {
      if (room.resumeTimer) clearTimeout(room.resumeTimer);
      this.rooms.delete(room.code);
      return;
    }

    this.ensureHost(room);
    this.checkAllFinished(room);
    this.broadcastRoomState(room);
  }

  private leaveCurrentRoom(connId: string) {
    const session = this.connToSession.get(connId);
    if (!session) return;
    const room = this.rooms.get(session.roomCode);
    if (room) {
      this.removePlayer(room, session.playerId, connId);
    } else {
      this.connToSession.delete(connId);
    }
  }

  public handleDisconnect(connId: string) {
    const session = this.connToSession.get(connId);
    if (!session) return;
    this.connToSession.delete(connId);

    const room = this.rooms.get(session.roomCode);
    const player = room?.players.get(session.playerId);
    if (!room || !player) return;

    player.connected = false;
    player.connId = null;
    this.ensureHost(room);
    this.checkAllFinished(room);
    this.broadcastRoomState(room);

    player.disconnectTimer = setTimeout(() => {
      if (!player.connected && room.players.has(player.id)) {
        room.players.delete(player.id);
        if (room.players.size === 0) {
          if (room.resumeTimer) clearTimeout(room.resumeTimer);
          this.rooms.delete(room.code);
        } else {
          this.ensureHost(room);
          this.checkAllFinished(room);
          this.broadcastRoomState(room);
        }
      }
    }, 90_000);
  }
}
