import { Difficulty, PuzzleData } from './types';

export const GRID_SIZE = 9;
export const TOTAL_CELLS = 81;
const ALL_MASK = 0b1111111110; // bits 1..9

export function rowOf(i: number): number {
  return Math.floor(i / 9);
}

export function colOf(i: number): number {
  return i % 9;
}

export function boxOf(i: number): number {
  return Math.floor(rowOf(i) / 3) * 3 + Math.floor(colOf(i) / 3);
}

// Precompute units (rows, cols, boxes) and peers for every cell 0..80
export const ROWS: number[][] = Array.from({ length: 9 }, (_, r) =>
  Array.from({ length: 9 }, (_, c) => r * 9 + c)
);

export const COLS: number[][] = Array.from({ length: 9 }, (_, c) =>
  Array.from({ length: 9 }, (_, r) => r * 9 + c)
);

export const BOXES: number[][] = Array.from({ length: 9 }, (_, b) => {
  const br = Math.floor(b / 3) * 3;
  const bc = (b % 3) * 3;
  const cells: number[] = [];
  for (let dr = 0; dr < 3; dr++) {
    for (let dc = 0; dc < 3; dc++) {
      cells.push((br + dr) * 9 + (bc + dc));
    }
  }
  return cells;
});

export const ALL_UNITS: number[][] = [...ROWS, ...COLS, ...BOXES];

export const PEERS: number[][] = Array.from({ length: 81 }, (_, i) => {
  const r = rowOf(i);
  const c = colOf(i);
  const b = boxOf(i);
  const set = new Set<number>([...ROWS[r], ...COLS[c], ...BOXES[b]]);
  set.delete(i);
  return Array.from(set);
});

export function getConflicts(board: number[]): boolean[] {
  const conflicts = new Array<boolean>(81).fill(false);
  for (let i = 0; i < 81; i++) {
    const v = board[i];
    if (v === 0) continue;
    for (const p of PEERS[i]) {
      if (board[p] === v) {
        conflicts[i] = true;
        conflicts[p] = true;
      }
    }
  }
  return conflicts;
}

export function computeAutoCandidates(board: number[]): number[][] {
  const result: number[][] = Array.from({ length: 81 }, () => []);
  for (let i = 0; i < 81; i++) {
    if (board[i] !== 0) continue;
    let used = 0;
    for (const p of PEERS[i]) {
      const pv = board[p];
      if (pv !== 0) used |= 1 << pv;
    }
    const cands: number[] = [];
    for (let d = 1; d <= 9; d++) {
      if ((used & (1 << d)) === 0) cands.push(d);
    }
    result[i] = cands;
  }
  return result;
}

export function isValidCompleteBoard(board: number[]): boolean {
  if (board.length !== 81) return false;
  for (const unit of ALL_UNITS) {
    let mask = 0;
    for (const idx of unit) {
      const v = board[idx];
      if (v < 1 || v > 9) return false;
      const bit = 1 << v;
      if (mask & bit) return false;
      mask |= bit;
    }
  }
  return true;
}

function popCount(x: number): number {
  let c = 0;
  while (x) {
    x &= x - 1;
    c++;
  }
  return c;
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Counts solutions up to `limit` using bitmask MRV backtracking.
 */
export function countSolutions(grid: number[], limit = 2): number {
  const rowMask = new Int32Array(9);
  const colMask = new Int32Array(9);
  const boxMask = new Int32Array(9);
  const board = grid.slice();

  for (let i = 0; i < 81; i++) {
    const v = board[i];
    if (v !== 0) {
      const bit = 1 << v;
      const r = rowOf(i);
      const c = colOf(i);
      const b = boxOf(i);
      if ((rowMask[r] & bit) || (colMask[c] & bit) || (boxMask[b] & bit)) {
        return 0;
      }
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
    }
  }

  let solutions = 0;

  function backtrack(): void {
    if (solutions >= limit) return;

    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 10;

    for (let i = 0; i < 81; i++) {
      if (board[i] !== 0) continue;
      const r = rowOf(i);
      const c = colOf(i);
      const b = boxOf(i);
      const avail = ALL_MASK & ~(rowMask[r] | colMask[c] | boxMask[b]);
      const cnt = popCount(avail);
      if (cnt === 0) return;
      if (cnt < bestCount) {
        bestCount = cnt;
        bestMask = avail;
        bestIdx = i;
        if (cnt === 1) break;
      }
    }

    if (bestIdx === -1) {
      solutions++;
      return;
    }

    const r = rowOf(bestIdx);
    const c = colOf(bestIdx);
    const b = boxOf(bestIdx);

    for (let d = 1; d <= 9; d++) {
      const bit = 1 << d;
      if ((bestMask & bit) === 0) continue;
      board[bestIdx] = d;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
      backtrack();
      board[bestIdx] = 0;
      rowMask[r] &= ~bit;
      colMask[c] &= ~bit;
      boxMask[b] &= ~bit;
      if (solutions >= limit) return;
    }
  }

  backtrack();
  return solutions;
}

export function solveUnique(grid: number[]): number[] | null {
  const rowMask = new Int32Array(9);
  const colMask = new Int32Array(9);
  const boxMask = new Int32Array(9);
  const board = grid.slice();

  for (let i = 0; i < 81; i++) {
    const v = board[i];
    if (v !== 0) {
      const bit = 1 << v;
      const r = rowOf(i);
      const c = colOf(i);
      const b = boxOf(i);
      if ((rowMask[r] & bit) || (colMask[c] & bit) || (boxMask[b] & bit)) {
        return null;
      }
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
    }
  }

  function solve(): boolean {
    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 10;

    for (let i = 0; i < 81; i++) {
      if (board[i] !== 0) continue;
      const avail = ALL_MASK & ~(rowMask[rowOf(i)] | colMask[colOf(i)] | boxMask[boxOf(i)]);
      const cnt = popCount(avail);
      if (cnt === 0) return false;
      if (cnt < bestCount) {
        bestCount = cnt;
        bestMask = avail;
        bestIdx = i;
        if (cnt === 1) break;
      }
    }

    if (bestIdx === -1) return true;

    const r = rowOf(bestIdx);
    const c = colOf(bestIdx);
    const b = boxOf(bestIdx);

    for (let d = 1; d <= 9; d++) {
      const bit = 1 << d;
      if ((bestMask & bit) === 0) continue;
      board[bestIdx] = d;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
      if (solve()) return true;
      board[bestIdx] = 0;
      rowMask[r] &= ~bit;
      colMask[c] &= ~bit;
      boxMask[b] &= ~bit;
    }
    return false;
  }

  return solve() ? board : null;
}

/**
 * Generates a complete valid 9x9 Sudoku solution grid.
 */
export function generateCompleteBoard(): number[] {
  const board = new Array<number>(81).fill(0);
  const rowMask = new Int32Array(9);
  const colMask = new Int32Array(9);
  const boxMask = new Int32Array(9);

  // Fill the 3 independent diagonal 3x3 boxes randomly first
  for (const boxIdx of [0, 4, 8]) {
    const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const cells = BOXES[boxIdx];
    for (let k = 0; k < 9; k++) {
      const idx = cells[k];
      const d = digits[k];
      const bit = 1 << d;
      board[idx] = d;
      rowMask[rowOf(idx)] |= bit;
      colMask[colOf(idx)] |= bit;
      boxMask[boxIdx] |= bit;
    }
  }

  function fill(): boolean {
    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 10;

    for (let i = 0; i < 81; i++) {
      if (board[i] !== 0) continue;
      const avail = ALL_MASK & ~(rowMask[rowOf(i)] | colMask[colOf(i)] | boxMask[boxOf(i)]);
      const cnt = popCount(avail);
      if (cnt === 0) return false;
      if (cnt < bestCount) {
        bestCount = cnt;
        bestMask = avail;
        bestIdx = i;
        if (cnt === 1) break;
      }
    }

    if (bestIdx === -1) return true;

    const r = rowOf(bestIdx);
    const c = colOf(bestIdx);
    const b = boxOf(bestIdx);
    const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);

    for (const d of digits) {
      const bit = 1 << d;
      if ((bestMask & bit) === 0) continue;
      board[bestIdx] = d;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
      if (fill()) return true;
      board[bestIdx] = 0;
      rowMask[r] &= ~bit;
      colMask[c] &= ~bit;
      boxMask[b] &= ~bit;
    }
    return false;
  }

  fill();
  return board;
}

interface LogicAnalysis {
  solvedByLogic: boolean;
  /**
   * 1 = Naked Singles only
   * 2 = Hidden Singles needed
   * 3 = Locked candidates / Naked Pairs / Hidden Pairs needed
   * 4 = Requires harder techniques / branching
   */
  tier: 1 | 2 | 3 | 4;
  hiddenSingleCount: number;
  advancedStepCount: number;
}

export function analyzeLogicDifficulty(givens: number[]): LogicAnalysis {
  const board = givens.slice();
  const cands = new Int32Array(81);

  for (let i = 0; i < 81; i++) {
    if (board[i] === 0) cands[i] = ALL_MASK;
  }

  function eliminatePeers(idx: number, digit: number) {
    const bit = 1 << digit;
    for (const p of PEERS[idx]) {
      cands[p] &= ~bit;
    }
  }

  for (let i = 0; i < 81; i++) {
    if (board[i] !== 0) eliminatePeers(i, board[i]);
  }

  let maxTier: 1 | 2 | 3 | 4 = 1;
  let hiddenSingleCount = 0;
  let advancedStepCount = 0;

  while (true) {
    let remaining = 0;
    for (let i = 0; i < 81; i++) {
      if (board[i] === 0) remaining++;
    }
    if (remaining === 0) {
      return { solvedByLogic: true, tier: maxTier, hiddenSingleCount, advancedStepCount };
    }

    // 1. Naked Singles
    let progress = false;
    for (let i = 0; i < 81; i++) {
      if (board[i] !== 0) continue;
      if (popCount(cands[i]) === 1) {
        for (let d = 1; d <= 9; d++) {
          if (cands[i] & (1 << d)) {
            board[i] = d;
            cands[i] = 0;
            eliminatePeers(i, d);
            progress = true;
            break;
          }
        }
      }
    }
    if (progress) continue;

    // 2. Hidden Singles
    let foundHidden = false;
    for (const unit of ALL_UNITS) {
      for (let d = 1; d <= 9; d++) {
        const bit = 1 << d;
        let spot = -1;
        let count = 0;
        for (const idx of unit) {
          if (board[idx] === 0 && (cands[idx] & bit)) {
            spot = idx;
            count++;
            if (count > 1) break;
          }
        }
        if (count === 1 && spot !== -1) {
          board[spot] = d;
          cands[spot] = 0;
          eliminatePeers(spot, d);
          foundHidden = true;
          hiddenSingleCount++;
          if (maxTier < 2) maxTier = 2;
          break;
        }
      }
      if (foundHidden) break;
    }
    if (foundHidden) continue;

    // 3. Pointing pairs / Box-line & Naked pairs
    let eliminated = false;

    // Locked candidates (Box -> Row/Col)
    for (let b = 0; b < 9; b++) {
      const boxCells = BOXES[b];
      for (let d = 1; d <= 9; d++) {
        const bit = 1 << d;
        const hits: number[] = [];
        for (const idx of boxCells) {
          if (board[idx] === 0 && (cands[idx] & bit)) hits.push(idx);
        }
        if (hits.length >= 2 && hits.length <= 3) {
          const sameRow = hits.every((h) => rowOf(h) === rowOf(hits[0]));
          if (sameRow) {
            for (const idx of ROWS[rowOf(hits[0])]) {
              if (boxOf(idx) !== b && board[idx] === 0 && (cands[idx] & bit)) {
                cands[idx] &= ~bit;
                eliminated = true;
              }
            }
          }
          const sameCol = hits.every((h) => colOf(h) === colOf(hits[0]));
          if (sameCol) {
            for (const idx of COLS[colOf(hits[0])]) {
              if (boxOf(idx) !== b && board[idx] === 0 && (cands[idx] & bit)) {
                cands[idx] &= ~bit;
                eliminated = true;
              }
            }
          }
        }
      }
    }

    // Naked pairs in all units
    for (const unit of ALL_UNITS) {
      const pairMap = new Map<number, number[]>();
      for (const idx of unit) {
        if (board[idx] === 0 && popCount(cands[idx]) === 2) {
          const list = pairMap.get(cands[idx]) ?? [];
          list.push(idx);
          pairMap.set(cands[idx], list);
        }
      }
      for (const [mask, cells] of pairMap.entries()) {
        if (cells.length === 2) {
          for (const idx of unit) {
            if (board[idx] === 0 && !cells.includes(idx) && (cands[idx] & mask)) {
              cands[idx] &= ~mask;
              eliminated = true;
            }
          }
        }
      }
    }

    if (eliminated) {
      advancedStepCount++;
      if (maxTier < 3) maxTier = 3;
      continue;
    }

    // Needs harder techniques
    return {
      solvedByLogic: false,
      tier: 4,
      hiddenSingleCount,
      advancedStepCount,
    };
  }
}

const TARGET_CLUES: Record<Difficulty, { min: number; max: number }> = {
  easy: { min: 36, max: 43 },
  medium: { min: 28, max: 35 },
  hard: { min: 22, max: 27 },
};

function carvePuzzle(solution: number[], targetClues: number): number[] {
  const puzzle = solution.slice();
  let clues = 81;

  // Symmetric pairs for aesthetically balanced NYT-style boards
  const indices = shuffle(Array.from({ length: 41 }, (_, i) => i));

  for (const i of indices) {
    if (clues <= targetClues) break;
    const j = 80 - i;
    if (puzzle[i] === 0) continue;

    const savedI = puzzle[i];
    const savedJ = puzzle[j];

    puzzle[i] = 0;
    puzzle[j] = 0;
    const removed = i === j ? 1 : 2;

    if (clues - removed >= targetClues - 1 && countSolutions(puzzle, 2) === 1) {
      clues -= removed;
    } else {
      puzzle[i] = savedI;
      puzzle[j] = savedJ;
    }
  }

  // If symmetry stopped early, try single removals to reach targetClues
  if (clues > targetClues) {
    const singles = shuffle(Array.from({ length: 81 }, (_, i) => i));
    for (const i of singles) {
      if (clues <= targetClues) break;
      if (puzzle[i] === 0) continue;
      const saved = puzzle[i];
      puzzle[i] = 0;
      if (countSolutions(puzzle, 2) === 1) {
        clues--;
      } else {
        puzzle[i] = saved;
      }
    }
  }

  return puzzle;
}

function makePuzzleId(): string {
  return Math.random().toString(36).slice(2, 10);
}

/**
 * Generates a unique, freshly carved Sudoku puzzle calibrated to the requested difficulty.
 */
export function generatePuzzle(difficulty: Difficulty): PuzzleData {
  const range = TARGET_CLUES[difficulty];
  let bestCandidate: { givens: number[]; solution: number[]; score: number } | null = null;

  const maxAttempts = difficulty === 'hard' ? 28 : difficulty === 'medium' ? 18 : 10;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const solution = generateCompleteBoard();
    const targetClues =
      range.min + Math.floor(Math.random() * (range.max - range.min + 1));
    const givens = carvePuzzle(solution, targetClues);
    const clueCount = givens.filter((v) => v !== 0).length;
    const analysis = analyzeLogicDifficulty(givens);

    if (difficulty === 'easy') {
      if (
        analysis.solvedByLogic &&
        analysis.tier <= 2 &&
        clueCount >= range.min &&
        clueCount <= range.max
      ) {
        return { id: makePuzzleId(), difficulty, givens, solution };
      }
      const score =
        (analysis.solvedByLogic ? 100 : 0) -
        Math.abs(clueCount - 39) * 3 -
        (analysis.tier > 2 ? 40 : 0);
      if (!bestCandidate || score > bestCandidate.score) {
        bestCandidate = { givens, solution, score };
      }
    } else if (difficulty === 'medium') {
      if (
        analysis.solvedByLogic &&
        (analysis.tier === 2 || analysis.tier === 3) &&
        analysis.hiddenSingleCount >= 3 &&
        clueCount >= range.min &&
        clueCount <= range.max
      ) {
        return { id: makePuzzleId(), difficulty, givens, solution };
      }
      const score =
        (analysis.solvedByLogic ? 80 : 20) +
        (analysis.tier === 2 || analysis.tier === 3 ? 50 : 0) +
        Math.min(analysis.hiddenSingleCount, 10) * 2 -
        Math.abs(clueCount - 31) * 4;
      if (!bestCandidate || score > bestCandidate.score) {
        bestCandidate = { givens, solution, score };
      }
    } else {
      // hard
      if (
        (analysis.tier >= 3 || !analysis.solvedByLogic) &&
        clueCount >= range.min &&
        clueCount <= range.max
      ) {
        return { id: makePuzzleId(), difficulty, givens, solution };
      }
      const score =
        analysis.tier * 40 +
        analysis.advancedStepCount * 15 -
        Math.abs(clueCount - 25) * 6;
      if (!bestCandidate || score > bestCandidate.score) {
        bestCandidate = { givens, solution, score };
      }
    }
  }

  return {
    id: makePuzzleId(),
    difficulty,
    givens: bestCandidate!.givens,
    solution: bestCandidate!.solution,
  };
}

/**
 * Finds a logical next cell hint for the NYT "Hint" action.
 */
export function findHint(
  board: number[],
  solution: number[]
): { index: number; value: number; reason: string } | null {
  const auto = computeAutoCandidates(board);

  // 1. Naked single matching solution
  for (let i = 0; i < 81; i++) {
    if (board[i] === 0 && auto[i].length === 1 && auto[i][0] === solution[i]) {
      return {
        index: i,
        value: solution[i],
        reason: 'Only candidate possible in this cell',
      };
    }
  }

  // 2. Hidden single matching solution
  for (const unit of ALL_UNITS) {
    for (let d = 1; d <= 9; d++) {
      const spots = unit.filter((idx) => board[idx] === 0 && auto[idx].includes(d));
      if (spots.length === 1 && solution[spots[0]] === d) {
        return {
          index: spots[0],
          value: d,
          reason: `Only cell in its unit where ${d} can go`,
        };
      }
    }
  }

  // 3. Wrong cell or constrained empty cell fallback
  let bestIdx = -1;
  let minCands = 10;
  for (let i = 0; i < 81; i++) {
    if (board[i] === 0) {
      const len = auto[i].length;
      if (len > 0 && len < minCands) {
        minCands = len;
        bestIdx = i;
      }
    }
  }

  if (bestIdx === -1) {
    // Maybe there is an incorrect entry on the board; find first wrong/empty
    for (let i = 0; i < 81; i++) {
      if (board[i] !== solution[i]) {
        return {
          index: i,
          value: solution[i],
          reason: 'Corrects this cell',
        };
      }
    }
    return null;
  }

  return {
    index: bestIdx,
    value: solution[bestIdx],
    reason: 'Revealed a strategic cell',
  };
}
