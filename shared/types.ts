export type Difficulty = 'easy' | 'medium' | 'hard';

export type EntryMode = 'normal' | 'candidate';

export interface GameSettings {
  checkGuessesWhenEntered: boolean;
  startInAutoCandidateMode: boolean;
  showErrorCounter: boolean;
  showTimer: boolean;
  highlightConflicts: boolean;
  highlightRowAndColumn: boolean;
  highlightBox: boolean;
  highlightIdenticalNumbers: boolean;
  playSoundOnSolve: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  checkGuessesWhenEntered: false,
  startInAutoCandidateMode: false,
  showErrorCounter: false,
  showTimer: true,
  highlightConflicts: true,
  highlightRowAndColumn: true,
  highlightBox: true,
  highlightIdenticalNumbers: true,
  playSoundOnSolve: true,
};

export interface PuzzleData {
  id: string;
  difficulty: Difficulty;
  givens: number[]; // 81-length array, 0 for empty, 1..9 for given
  solution: number[]; // 81-length array, 1..9
}

export type RoomPhase = 'lobby' | 'playing' | 'finished';

export interface PlayerSummary {
  id: string;
  name: string;
  isHost: boolean;
  connected: boolean;
  status: 'waiting' | 'solving' | 'finished';
  filledCount: number;
  totalEmpty: number;
  finishTimeMs: number | null;
  errors: number;
  lastActiveAt: number;
}

export interface SpectateState {
  playerId: string;
  playerName: string;
  board: number[];
  candidates: number[][];
  selectedCell: number | null;
  errors: number;
  status: 'solving' | 'finished';
  finishTimeMs: number | null;
  checkedWrong?: boolean[];
  revealedCells?: boolean[];
}

export interface RoomStatePayload {
  roomCode: string;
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
  serverNow: number;
  players: PlayerSummary[];
  puzzle: {
    id: string;
    difficulty: Difficulty;
    givens: number[];
    // In multiplayer, solution is sent only when a player finishes or round ends,
    // OR we keep solution on server and validate checks/completion via server.
    // Sending solution on finish/end lets spectate highlight/verify cleanly.
    solution?: number[];
  } | null;
}

export type ClientMessage =
  | { type: 'create_room'; name: string; difficulty: Difficulty }
  | { type: 'join_room'; roomCode: string; name: string; playerId?: string }
  | { type: 'leave_room' }
  | { type: 'set_difficulty'; difficulty: Difficulty }
  | { type: 'start_game'; difficulty?: Difficulty }
  | {
      type: 'board_update';
      board: number[];
      candidates: number[][];
      selectedCell: number | null;
      errors: number;
    }
  | { type: 'check_cell'; index: number; value: number }
  | { type: 'check_puzzle'; board: number[] }
  | { type: 'spectate_player'; targetPlayerId: string | null }
  | { type: 'pause_game' }
  | { type: 'resume_game' }
  | { type: 'ping' };

export type ServerMessage =
  | { type: 'joined'; playerId: string; room: RoomStatePayload }
  | { type: 'room_state'; room: RoomStatePayload }
  | { type: 'player_finished'; playerId: string; finishTimeMs: number; solution: number[] }
  | { type: 'check_cell_result'; index: number; correct: boolean }
  | { type: 'check_puzzle_result'; wrongIndices: number[] }
  | { type: 'spectate_state'; spectate: SpectateState }
  | { type: 'error'; message: string }
  | { type: 'pong'; serverNow: number };
