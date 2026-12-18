import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Crown,
  Eye,
  HelpCircle,
  MoreHorizontal,
  Pause,
  Play,
  Settings,
  Trophy,
  Users,
} from 'lucide-react';
import {
  colOf,
  computeAutoCandidates,
  findHint,
  generatePuzzle,
  PEERS,
  rowOf,
} from '../shared/sudoku';
import {
  DEFAULT_SETTINGS,
  Difficulty,
  EntryMode,
  GameSettings,
  PuzzleData,
} from '../shared/types';
import { ControlsPanel } from './components/ControlsPanel';
import {
  CopyRoomBadge,
  HelpModal,
  MultiplayerModal,
  ScoreboardModal,
  SettingsModal,
  SoloSolvedModal,
} from './components/Modals';
import { StartMenu } from './components/StartMenu';
import { SudokuBoard } from './components/SudokuBoard';
import { useMultiplayer } from './hooks/useMultiplayer';
import { formatTime, playSolveSound } from './utils/sound';

interface HistorySnapshot {
  board: number[];
  candidates: number[][];
  autoEliminated: number[][];
  wrongCells: boolean[];
  preEntryCandidates: number[][];
}

function emptyMatrix(): number[][] {
  return Array.from({ length: 81 }, () => []);
}

function cloneMatrix(m: number[][]): number[][] {
  return m.map((arr) => arr.slice());
}

function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem('nyt_sudoku_settings');
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

export function App() {
  const [settings, setSettings] = useState<GameSettings>(loadSettings);
  const [soloPuzzle, setSoloPuzzle] = useState<PuzzleData>(() => generatePuzzle('medium'));
  const [board, setBoard] = useState<number[]>(() => soloPuzzle.givens.slice());
  const [manualCandidates, setManualCandidates] = useState<number[][]>(emptyMatrix);
  const [autoEliminated, setAutoEliminated] = useState<number[][]>(emptyMatrix);
  // Per cell: the candidates it had right before a Normal number was typed into it,
  // so typing a candidate over that number can bring them back.
  const [preEntryCandidates, setPreEntryCandidates] = useState<number[][]>(emptyMatrix);
  const [wrongCells, setWrongCells] = useState<boolean[]>(() => new Array(81).fill(false));
  const [revealedCells, setRevealedCells] = useState<boolean[]>(() => new Array(81).fill(false));
  const [history, setHistory] = useState<HistorySnapshot[]>([]);

  const [selectedCell, setSelectedCell] = useState<number | null>(0);
  const [entryMode, setEntryMode] = useState<EntryMode>('normal');
  const [shiftHeld, setShiftHeld] = useState(false);
  const [autoCandidateMode, setAutoCandidateMode] = useState<boolean>(
    () => loadSettings().startInAutoCandidateMode
  );
  const effectiveEntryMode: EntryMode = shiftHeld
    ? entryMode === 'normal'
      ? 'candidate'
      : 'normal'
    : entryMode;
  const [errors, setErrors] = useState(0);

  // Solo timer & solve state
  const [showStartMenu, setShowStartMenu] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return !params.get('room');
  });
  const [soloElapsedMs, setSoloElapsedMs] = useState(0);
  const [paused, setPaused] = useState(false);
  const [soloSolved, setSoloSolved] = useState(false);
  const [mpResumeCountdown, setMpResumeCountdown] = useState<number | null>(null);

  // Modals & menus
  const [showSettings, setShowSettings] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showDiffMenu, setShowDiffMenu] = useState(false);
  const [showMpModal, setShowMpModal] = useState(false);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [showSoloSolvedModal, setShowSoloSolvedModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [initialInviteCode, setInitialInviteCode] = useState<string>('');

  // Multiplayer local finish / solution cache
  const [mpElapsedMs, setMpElapsedMs] = useState(0);
  const [mpMyFinishTimeMs, setMpMyFinishTimeMs] = useState<number | null>(null);
  const [mpSolution, setMpSolution] = useState<number[] | null>(null);
  const lastRoundKeyRef = useRef<string>('');
  const soundPlayedRoundRef = useRef<string>('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const handleMpFinished = useCallback(
    (finishTimeMs: number, solution: number[]) => {
      setMpMyFinishTimeMs(finishTimeMs);
      setMpElapsedMs(finishTimeMs);
      setMpSolution(solution);
      if (settings.playSoundOnSolve) {
        playSolveSound();
      }
    },
    [settings.playSoundOnSolve]
  );

  const handleMpCheckCell = useCallback((index: number, correct: boolean) => {
    if (!correct) {
      setWrongCells((prev) => {
        const next = prev.slice();
        next[index] = true;
        return next;
      });
      setErrors((e) => e + 1);
    } else {
      setWrongCells((prev) => {
        const next = prev.slice();
        next[index] = false;
        return next;
      });
      showToast('Cell is correct!');
    }
  }, [showToast]);

  const handleMpCheckPuzzle = useCallback(
    (wrongIndices: number[]) => {
      setWrongCells(() => {
        const next = new Array(81).fill(false);
        for (const idx of wrongIndices) next[idx] = true;
        return next;
      });
      if (wrongIndices.length > 0) {
        setErrors((e) => e + wrongIndices.length);
        showToast(`${wrongIndices.length} incorrect cell${wrongIndices.length > 1 ? 's' : ''} marked`);
      } else {
        showToast('Everything entered so far is correct!');
      }
    },
    [showToast]
  );

  const mp = useMultiplayer({
    onPlayerFinished: handleMpFinished,
    onCheckCellResult: handleMpCheckCell,
    onCheckPuzzleResult: handleMpCheckPuzzle,
  });

  const isMultiplayer = mp.room !== null;
  const activePuzzleGivens = isMultiplayer
    ? mp.room?.puzzle?.givens ?? new Array(81).fill(0)
    : soloPuzzle.givens;
  const activeDifficulty: Difficulty = isMultiplayer
    ? mp.room!.difficulty
    : soloPuzzle.difficulty;

  const myMpPlayer = useMemo(
    () => mp.room?.players.find((p) => p.id === mp.playerId) ?? null,
    [mp.room, mp.playerId]
  );

  const isSpectating = Boolean(isMultiplayer && mp.spectateState);

  // Check URL ?room=XXXX on initial load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room')?.trim().toUpperCase();
    if (code) {
      setInitialInviteCode(code);
      try {
        const saved = sessionStorage.getItem(`sudoku_mp_${code}`);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.name && parsed.playerId) {
            mp.joinRoom(code, parsed.name, parsed.playerId);
            return;
          }
        }
      } catch {
        // ignore
      }
      setShowMpModal(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reset local board whenever multiplayer starts a new round
  useEffect(() => {
    if (!mp.room || !mp.room.puzzle) return;
    const roundKey = `${mp.room.roomCode}:${mp.room.roundNumber}:${mp.room.puzzle.id}`;
    if (lastRoundKeyRef.current !== roundKey) {
      lastRoundKeyRef.current = roundKey;
      setBoard(mp.room.puzzle.givens.slice());
      setManualCandidates(emptyMatrix());
      setAutoEliminated(emptyMatrix());
      setPreEntryCandidates(emptyMatrix());
      setWrongCells(new Array(81).fill(false));
      setRevealedCells(new Array(81).fill(false));
      setHistory([]);
      setSelectedCell(0);
      setErrors(0);
      setPaused(false);
      setAutoCandidateMode(settings.startInAutoCandidateMode);
      setMpMyFinishTimeMs(myMpPlayer?.finishTimeMs ?? null);
      setMpSolution(mp.room.puzzle.solution ?? null);
      setShowScoreboard(false);
    }
  }, [mp.room, myMpPlayer?.finishTimeMs, settings.startInAutoCandidateMode]);

  // Open scoreboard automatically when all players in room finish
  useEffect(() => {
    if (!mp.room) return;
    const key = `${mp.room.roomCode}:${mp.room.roundNumber}`;
    if (mp.room.phase === 'finished') {
      if (mp.room.puzzle?.solution) {
        setMpSolution(mp.room.puzzle.solution);
      }
      if (soundPlayedRoundRef.current !== key) {
        soundPlayedRoundRef.current = key;
        setShowScoreboard(true);
      }
    }
  }, [mp.room]);

  // Persist settings
  const updateSettings = useCallback((next: GameSettings) => {
    setSettings(next);
    try {
      localStorage.setItem('nyt_sudoku_settings', JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  // Solo timer tick
  useEffect(() => {
    if (showStartMenu || isMultiplayer || paused || soloSolved) return;
    const interval = setInterval(() => {
      setSoloElapsedMs((prev) => prev + 1000);
    }, 1000);
    return () => clearInterval(interval);
  }, [showStartMenu, isMultiplayer, paused, soloSolved]);

  // Multiplayer synchronized timer tick (accounts for totalPausedMs & live pause)
  useEffect(() => {
    if (!isMultiplayer || !mp.room) return;
    if (mpMyFinishTimeMs !== null) {
      setMpElapsedMs(mpMyFinishTimeMs);
      return;
    }
    if (myMpPlayer?.finishTimeMs !== null && myMpPlayer?.finishTimeMs !== undefined) {
      setMpMyFinishTimeMs(myMpPlayer.finishTimeMs);
      setMpElapsedMs(myMpPlayer.finishTimeMs);
      return;
    }
    if (mp.room.phase !== 'playing' || !mp.room.startedAt) {
      setMpElapsedMs(0);
      return;
    }

    if (mp.room.paused && mp.room.pausedAt !== null) {
      setMpElapsedMs(
        Math.max(0, mp.room.pausedAt - mp.room.startedAt - mp.room.totalPausedMs)
      );
      return;
    }

    const updateTimer = () => {
      const serverNowEst = Date.now() + mp.clockOffsetMs;
      setMpElapsedMs(
        Math.max(0, serverNowEst - mp.room!.startedAt! - mp.room!.totalPausedMs)
      );
    };
    updateTimer();
    const interval = setInterval(updateTimer, 500);
    return () => clearInterval(interval);
  }, [isMultiplayer, mp.room, mp.clockOffsetMs, mpMyFinishTimeMs, myMpPlayer?.finishTimeMs]);

  // 3-second countdown ticker when unpausing in multiplayer
  useEffect(() => {
    if (!isMultiplayer || !mp.room?.paused || !mp.room.resumeAt) {
      setMpResumeCountdown(null);
      return;
    }
    const tick = () => {
      const serverNowEst = Date.now() + mp.clockOffsetMs;
      const rem = mp.room!.resumeAt! - serverNowEst;
      if (rem <= 0) {
        setMpResumeCountdown(1);
      } else {
        setMpResumeCountdown(Math.min(3, Math.ceil(rem / 1000)));
      }
    };
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [isMultiplayer, mp.room?.paused, mp.room?.resumeAt, mp.clockOffsetMs]);

  // Compute displayed candidates (either auto-candidates minus manual removals, or manual candidates)
  const displayedCandidates = useMemo(() => {
    if (!autoCandidateMode) return manualCandidates;
    const auto = computeAutoCandidates(board);
    return auto.map((list, idx) => {
      const elim = autoEliminated[idx];
      if (!elim || elim.length === 0) return list;
      return list.filter((d) => !elim.includes(d));
    });
  }, [autoCandidateMode, board, manualCandidates, autoEliminated]);

  // Close Multiplayer modal & start menu cleanly once joined
  useEffect(() => {
    if (mp.room) {
      if (showMpModal) setShowMpModal(false);
      if (showStartMenu) setShowStartMenu(false);
    }
  }, [showMpModal, showStartMenu, mp.room]);

  // Broadcast board updates to multiplayer server
  const { sendBoardUpdate } = mp;
  useEffect(() => {
    if (!isMultiplayer || !mp.room || mp.room.phase !== 'playing') return;
    if (myMpPlayer?.status !== 'solving' || mpMyFinishTimeMs !== null) return;
    sendBoardUpdate(board, displayedCandidates, selectedCell, errors);
  }, [
    isMultiplayer,
    mp.room?.phase,
    myMpPlayer?.status,
    mpMyFinishTimeMs,
    board,
    displayedCandidates,
    selectedCell,
    errors,
    sendBoardUpdate,
  ]);

  const startNewSoloPuzzle = useCallback(
    (difficulty: Difficulty) => {
      const next = generatePuzzle(difficulty);
      setSoloPuzzle(next);
      setBoard(next.givens.slice());
      setManualCandidates(emptyMatrix());
      setAutoEliminated(emptyMatrix());
      setPreEntryCandidates(emptyMatrix());
      setWrongCells(new Array(81).fill(false));
      setRevealedCells(new Array(81).fill(false));
      setHistory([]);
      setSelectedCell(0);
      setErrors(0);
      setSoloElapsedMs(0);
      setPaused(false);
      setSoloSolved(false);
      setShowSoloSolvedModal(false);
      setAutoCandidateMode(settings.startInAutoCandidateMode);
      setShowDiffMenu(false);
      setShowMoreMenu(false);
      setShowStartMenu(false);
    },
    [settings.startInAutoCandidateMode]
  );

  const pushHistory = useCallback(() => {
    setHistory((prev) => [
      ...prev.slice(-80),
      {
        board: board.slice(),
        candidates: cloneMatrix(manualCandidates),
        autoEliminated: cloneMatrix(autoEliminated),
        wrongCells: wrongCells.slice(),
        preEntryCandidates: cloneMatrix(preEntryCandidates),
      },
    ]);
  }, [board, manualCandidates, autoEliminated, wrongCells, preEntryCandidates]);

  const handleUndo = useCallback(() => {
    if (paused || isSpectating) return;
    if (isMultiplayer && (mp.room?.phase !== 'playing' || mpMyFinishTimeMs !== null)) return;
    if (!isMultiplayer && soloSolved) return;

    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setBoard(last.board);
      setManualCandidates(last.candidates);
      setAutoEliminated(last.autoEliminated);
      setWrongCells(last.wrongCells);
      setPreEntryCandidates(last.preEntryCandidates);
      return prev.slice(0, -1);
    });
  }, [paused, isSpectating, isMultiplayer, mp.room?.phase, mpMyFinishTimeMs, soloSolved]);

  const checkSoloCompletion = useCallback(
    (nextBoard: number[]) => {
      if (isMultiplayer) return;
      const solved = nextBoard.every((v, idx) => v === soloPuzzle.solution[idx]);
      if (solved) {
        setSoloSolved(true);
        setShowSoloSolvedModal(true);
        if (settings.playSoundOnSolve) {
          playSolveSound();
        }
      }
    },
    [isMultiplayer, soloPuzzle.solution, settings.playSoundOnSolve]
  );

  const isMpPaused = Boolean(isMultiplayer && mp.room?.phase === 'playing' && mp.room.paused);

  const canEditBoard = useMemo(() => {
    if (paused || isSpectating || isMpPaused) return false;
    if (isMultiplayer) {
      return mp.room?.phase === 'playing' && mpMyFinishTimeMs === null && myMpPlayer?.status === 'solving';
    }
    return !soloSolved;
  }, [paused, isSpectating, isMpPaused, isMultiplayer, mp.room?.phase, mpMyFinishTimeMs, myMpPlayer?.status, soloSolved]);

  const handleDigitInput = useCallback(
    (digit: number, modeOverride?: EntryMode) => {
      if (!canEditBoard || selectedCell === null) return;
      if (activePuzzleGivens[selectedCell] !== 0) return;
      const mode = modeOverride ?? effectiveEntryMode;

      if (mode === 'normal') {
        if (board[selectedCell] === digit) return;
        pushHistory();

        // Remember the cell's candidates from before its first Normal number
        if (board[selectedCell] === 0) {
          const nextPre = cloneMatrix(preEntryCandidates);
          nextPre[selectedCell] = manualCandidates[selectedCell].slice();
          setPreEntryCandidates(nextPre);
        }

        const nextBoard = board.slice();
        nextBoard[selectedCell] = digit;

        // Clear candidates on this cell AND remove `digit` from peers' manual candidates (NYT rule)
        const nextManual = cloneMatrix(manualCandidates);
        nextManual[selectedCell] = [];
        for (const p of PEERS[selectedCell]) {
          if (nextManual[p].includes(digit)) {
            nextManual[p] = nextManual[p].filter((c) => c !== digit);
          }
        }

        const nextWrong = wrongCells.slice();
        if (settings.checkGuessesWhenEntered) {
          if (!isMultiplayer) {
            const isCorrect = digit === soloPuzzle.solution[selectedCell];
            nextWrong[selectedCell] = !isCorrect;
            if (!isCorrect) setErrors((e) => e + 1);
          } else {
            nextWrong[selectedCell] = false;
            mp.checkCell(selectedCell, digit);
          }
        } else {
          nextWrong[selectedCell] = false;
        }

        setBoard(nextBoard);
        setManualCandidates(nextManual);
        setWrongCells(nextWrong);
        checkSoloCompletion(nextBoard);
      } else {
        // Candidate mode
        if (board[selectedCell] !== 0 && revealedCells[selectedCell]) return;
        pushHistory();

        if (board[selectedCell] !== 0) {
          // Typing a candidate over a Normal number: remove the number, bring back
          // the candidates the cell had before it, and add this candidate.
          const nextBoard = board.slice();
          nextBoard[selectedCell] = 0;
          const nextWrong = wrongCells.slice();
          nextWrong[selectedCell] = false;
          const nextPre = cloneMatrix(preEntryCandidates);
          const restored = nextPre[selectedCell];
          nextPre[selectedCell] = [];
          setBoard(nextBoard);
          setWrongCells(nextWrong);
          setPreEntryCandidates(nextPre);

          if (autoCandidateMode) {
            // Auto candidates recompute from the board; just make sure this digit isn't hidden
            const nextElim = cloneMatrix(autoEliminated);
            nextElim[selectedCell] = nextElim[selectedCell].filter((d) => d !== digit);
            setAutoEliminated(nextElim);
          } else {
            const nextManual = cloneMatrix(manualCandidates);
            nextManual[selectedCell] = Array.from(new Set([...restored, digit])).sort(
              (a, b) => a - b
            );
            setManualCandidates(nextManual);
          }
          return;
        }

        if (autoCandidateMode) {
          const currentAuto = displayedCandidates[selectedCell];
          const nextElim = cloneMatrix(autoEliminated);
          if (currentAuto.includes(digit)) {
            if (!nextElim[selectedCell].includes(digit)) {
              nextElim[selectedCell] = [...nextElim[selectedCell], digit];
            }
          } else {
            nextElim[selectedCell] = nextElim[selectedCell].filter((d) => d !== digit);
          }
          setAutoEliminated(nextElim);
        } else {
          const nextManual = cloneMatrix(manualCandidates);
          const cellList = nextManual[selectedCell];
          if (cellList.includes(digit)) {
            nextManual[selectedCell] = cellList.filter((d) => d !== digit);
          } else {
            nextManual[selectedCell] = [...cellList, digit].sort((a, b) => a - b);
          }
          setManualCandidates(nextManual);
        }
      }
    },
    [
      canEditBoard,
      selectedCell,
      activePuzzleGivens,
      effectiveEntryMode,
      board,
      pushHistory,
      manualCandidates,
      wrongCells,
      settings.checkGuessesWhenEntered,
      isMultiplayer,
      soloPuzzle.solution,
      mp,
      checkSoloCompletion,
      autoCandidateMode,
      displayedCandidates,
      autoEliminated,
      preEntryCandidates,
      revealedCells,
    ]
  );

  const handleClearCell = useCallback(() => {
    if (!canEditBoard || selectedCell === null) return;
    if (activePuzzleGivens[selectedCell] !== 0) return;

    const hasVal = board[selectedCell] !== 0;
    const hasManual = manualCandidates[selectedCell].length > 0;
    const hasElim = autoEliminated[selectedCell].length > 0;
    if (!hasVal && !hasManual && !hasElim) return;

    pushHistory();
    if (hasVal) {
      const nextBoard = board.slice();
      nextBoard[selectedCell] = 0;
      const nextWrong = wrongCells.slice();
      nextWrong[selectedCell] = false;
      setBoard(nextBoard);
      setWrongCells(nextWrong);
      if (preEntryCandidates[selectedCell].length > 0) {
        const nextPre = cloneMatrix(preEntryCandidates);
        nextPre[selectedCell] = [];
        setPreEntryCandidates(nextPre);
      }
    } else if (!autoCandidateMode && hasManual) {
      const nextManual = cloneMatrix(manualCandidates);
      nextManual[selectedCell] = [];
      setManualCandidates(nextManual);
    } else if (autoCandidateMode && hasElim) {
      const nextElim = cloneMatrix(autoEliminated);
      nextElim[selectedCell] = [];
      setAutoEliminated(nextElim);
    }
  }, [
    canEditBoard,
    selectedCell,
    activePuzzleGivens,
    board,
    manualCandidates,
    autoEliminated,
    pushHistory,
    wrongCells,
    autoCandidateMode,
    preEntryCandidates,
  ]);

  // PC Keyboard Controls:
  // - Space: toggle Normal / Candidate
  // - Hold Shift: temporary hold-lock flip between Normal / Candidate
  // - 1-9 (including Shift+1-9 via e.code): enter digit / candidate
  // The mode is decided from the key event itself, so a quick Shift+digit is never
  // handled with stale state, and Windows numpad quirks (Shift released early) are covered.
  const entryModeRef = useRef(entryMode);
  entryModeRef.current = entryMode;
  // - Enter (or Delete / 0): erase selected cell
  // - Backspace (or Ctrl+Z): undo most recent action
  // - Arrow keys: move selection
  useEffect(() => {
    const getDigitFromKeyEvent = (e: KeyboardEvent): number | null => {
      if (e.code && e.code.startsWith('Digit')) {
        const n = Number(e.code.slice(5));
        if (n >= 1 && n <= 9) return n;
      }
      if (e.code && e.code.startsWith('Numpad')) {
        const n = Number(e.code.slice(6));
        if (n >= 1 && n <= 9) return n;
      }
      if (e.key >= '1' && e.key <= '9') {
        return Number(e.key);
      }
      return null;
    };

    const flipMode = (m: EntryMode): EntryMode => (m === 'normal' ? 'candidate' : 'normal');

    const isShiftActive = (e: KeyboardEvent): boolean => {
      if (e.shiftKey) return true;
      // On Windows, Shift + numpad digit is reported with Shift already released:
      // with Num Lock on it arrives as a navigation key (End, PageDown...), with
      // Num Lock off it arrives as a digit. Either way the key's output gives it away.
      if (/^Numpad[1-9]$/.test(e.code)) {
        const producedDigit = e.key >= '1' && e.key <= '9' && e.key.length === 1;
        const numLockOn = e.getModifierState ? e.getModifierState('NumLock') : true;
        return numLockOn ? !producedDigit : producedDigit;
      }
      return false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (showSettings || showHelp || showMpModal || showScoreboard || showSoloSolvedModal) {
        if (e.key === 'Escape') {
          setShowSettings(false);
          setShowHelp(false);
          setShowMpModal(false);
          setShowScoreboard(false);
          setShowSoloSolvedModal(false);
        }
        return;
      }

      // Hold Shift: temporary hold-lock mode switch
      if (e.key === 'Shift') {
        if (!e.repeat) setShiftHeld(true);
        return;
      }

      // SPACE bar switches between Normal and Candidate
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        setEntryMode((prev) => (prev === 'normal' ? 'candidate' : 'normal'));
        return;
      }

      // Backspace or Ctrl/Cmd+Z: Undo most recent action
      if (e.key === 'Backspace' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z')) {
        e.preventDefault();
        handleUndo();
        return;
      }

      // Enter (or Delete / 0): Erase selected cell
      if (e.key === 'Enter' || e.key === 'Delete' || e.key === '0') {
        e.preventDefault();
        handleClearCell();
        return;
      }

      const digit = getDigitFromKeyEvent(e);
      if (digit !== null) {
        e.preventDefault();
        handleDigitInput(digit, isShiftActive(e) ? flipMode(entryModeRef.current) : entryModeRef.current);
        return;
      }

      if (
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight'
      ) {
        e.preventDefault();
        setSelectedCell((prev) => {
          const cur = prev ?? 0;
          let r = rowOf(cur);
          let c = colOf(cur);
          if (e.key === 'ArrowUp') r = (r + 8) % 9;
          if (e.key === 'ArrowDown') r = (r + 1) % 9;
          if (e.key === 'ArrowLeft') c = (c + 8) % 9;
          if (e.key === 'ArrowRight') c = (c + 1) % 9;
          return r * 9 + c;
        });
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        setShiftHeld(false);
      }
    };

    const onBlur = () => {
      setShiftHeld(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    showSettings,
    showHelp,
    showMpModal,
    showScoreboard,
    showSoloSolvedModal,
    handleUndo,
    handleDigitInput,
    handleClearCell,
  ]);

  // Close menus on outside click
  useEffect(() => {
    const closeMenus = () => {
      setShowMoreMenu(false);
      setShowDiffMenu(false);
    };
    window.addEventListener('click', closeMenus);
    return () => window.removeEventListener('click', closeMenus);
  }, []);

  // More Menu Actions (...)
  const handleHint = () => {
    setShowMoreMenu(false);
    if (isMultiplayer) return;
    const hint = findHint(board, soloPuzzle.solution);
    if (!hint) return;
    pushHistory();
    setSelectedCell(hint.index);
    const nextBoard = board.slice();
    nextBoard[hint.index] = hint.value;
    const nextRev = revealedCells.slice();
    nextRev[hint.index] = true;
    const nextWrong = wrongCells.slice();
    nextWrong[hint.index] = false;
    setBoard(nextBoard);
    setRevealedCells(nextRev);
    setWrongCells(nextWrong);
    showToast(`Hint: ${hint.reason}`);
    checkSoloCompletion(nextBoard);
  };

  const handleCheckCell = () => {
    setShowMoreMenu(false);
    if (selectedCell === null) return;
    if (activePuzzleGivens[selectedCell] !== 0 || board[selectedCell] === 0) return;

    if (isMultiplayer) {
      mp.checkCell(selectedCell, board[selectedCell]);
      return;
    }

    const correct = board[selectedCell] === soloPuzzle.solution[selectedCell];
    const nextWrong = wrongCells.slice();
    nextWrong[selectedCell] = !correct;
    setWrongCells(nextWrong);
    if (!correct) {
      setErrors((e) => e + 1);
      showToast('This cell is incorrect');
    } else {
      showToast('Cell is correct!');
    }
  };

  const handleCheckPuzzle = () => {
    setShowMoreMenu(false);
    if (isMultiplayer) {
      mp.checkPuzzle(board);
      return;
    }
    const nextWrong = new Array(81).fill(false);
    let wrongCount = 0;
    for (let i = 0; i < 81; i++) {
      if (
        activePuzzleGivens[i] === 0 &&
        board[i] !== 0 &&
        board[i] !== soloPuzzle.solution[i]
      ) {
        nextWrong[i] = true;
        wrongCount++;
      }
    }
    setWrongCells(nextWrong);
    if (wrongCount > 0) {
      setErrors((e) => e + wrongCount);
      showToast(`${wrongCount} incorrect cell${wrongCount > 1 ? 's' : ''} marked`);
    } else {
      showToast('Everything entered so far is correct!');
    }
  };

  const handleRevealCell = () => {
    setShowMoreMenu(false);
    if (isMultiplayer || selectedCell === null) return;
    if (activePuzzleGivens[selectedCell] !== 0) return;
    pushHistory();
    const nextBoard = board.slice();
    nextBoard[selectedCell] = soloPuzzle.solution[selectedCell];
    const nextRev = revealedCells.slice();
    nextRev[selectedCell] = true;
    const nextWrong = wrongCells.slice();
    nextWrong[selectedCell] = false;
    setBoard(nextBoard);
    setRevealedCells(nextRev);
    setWrongCells(nextWrong);
    checkSoloCompletion(nextBoard);
  };

  const handleRevealPuzzle = () => {
    setShowMoreMenu(false);
    if (isMultiplayer) return;
    pushHistory();
    const nextRev = activePuzzleGivens.map((v) => v === 0);
    setBoard(soloPuzzle.solution.slice());
    setRevealedCells(nextRev);
    setWrongCells(new Array(81).fill(false));
    setSoloSolved(true);
    setShowSoloSolvedModal(true);
  };

  const handleResetPuzzle = () => {
    setShowMoreMenu(false);
    pushHistory();
    setBoard(activePuzzleGivens.slice());
    setManualCandidates(emptyMatrix());
    setAutoEliminated(emptyMatrix());
    setPreEntryCandidates(emptyMatrix());
    setWrongCells(new Array(81).fill(false));
    setRevealedCells(new Array(81).fill(false));
    showToast('Puzzle reset');
  };

  // Determine which board/candidates to display (own vs spectated player)
  const displayBoard = isSpectating ? mp.spectateState!.board : board;
  const displayCandidates = isSpectating ? mp.spectateState!.candidates : displayedCandidates;
  const displaySelectedCell = isSpectating ? mp.spectateState!.selectedCell : selectedCell;

  const digitCounts = useMemo(() => {
    const counts = new Array(10).fill(0);
    for (const v of displayBoard) {
      if (v >= 1 && v <= 9) counts[v]++;
    }
    return counts;
  }, [displayBoard]);

  const capDifficulty =
    activeDifficulty.charAt(0).toUpperCase() + activeDifficulty.slice(1);
  const displayedTimerMs = isMultiplayer ? mpElapsedMs : soloElapsedMs;
  const isTimerFrozen = Boolean(
    (isMultiplayer && mpMyFinishTimeMs !== null) || (!isMultiplayer && soloSolved)
  );

  const otherPlayers = mp.room?.players.filter((p) => p.id !== mp.playerId) ?? [];
  const stillSolvingOthers = otherPlayers.filter((p) => p.status === 'solving');

  const pauserConnected = Boolean(
    mp.room?.pausedById &&
      mp.room.players.find((p) => p.id === mp.room!.pausedById)?.connected
  );
  const canMpResume = Boolean(
    isMpPaused &&
      mp.room?.resumeAt === null &&
      (mp.room?.pausedById === mp.playerId || !pauserConnected)
  );

  if (showStartMenu && !isMultiplayer) {
    return (
      <>
        <StartMenu
          onSelectDifficulty={(diff) => startNewSoloPuzzle(diff)}
          onOpenMultiplayer={() => setShowMpModal(true)}
        />
        {showMpModal && (
          <MultiplayerModal
            initialRoomCode={initialInviteCode}
            initialName=""
            errorMessage={mp.error}
            onCreateRoom={(name, diff) => {
              mp.createRoom(name, diff);
            }}
            onJoinRoom={(code, name) => {
              mp.joinRoom(code, name);
            }}
            onClose={() => {
              setShowMpModal(false);
              mp.setError(null);
            }}
          />
        )}
      </>
    );
  }

  return (
    <div className="app-shell">
      {/* Top NYT Header */}
      <header className="top-header">
        <div className="header-left">
          <button
            type="button"
            className="brand-btn"
            onClick={() => {
              if (!isMultiplayer) setShowStartMenu(true);
            }}
            title={isMultiplayer ? 'In multiplayer room' : 'Back to start menu'}
          >
            <span className="brand-title">Sudoku</span>
          </button>

          {!isMultiplayer ? (
            <button
              type="button"
              className="mode-pill"
              onClick={() => setShowMpModal(true)}
              aria-label="Multiplayer"
              title="Multiplayer"
            >
              <Users size={14} />
              <span className="mp-label-desktop">Multiplayer</span>
            </button>
          ) : (
            <button
              type="button"
              className="mode-pill mp-active"
              onClick={() => {
                if (mp.room?.phase === 'finished') {
                  setShowScoreboard(true);
                } else if (window.confirm('Leave this multiplayer room and return to Solo mode?')) {
                  mp.leaveRoom();
                  window.history.replaceState({}, '', window.location.pathname);
                }
              }}
              title={mp.room?.phase === 'finished' ? 'View Scoreboard' : 'Leave room'}
            >
              <Users size={14} />
              <span>{mp.room?.roomCode}</span>
            </button>
          )}
        </div>

        <div className="header-center">
          <div
            className="difficulty-dropdown-wrap"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="difficulty-trigger"
              onClick={() => {
                if (!isMultiplayer) setShowDiffMenu((v) => !v);
              }}
              disabled={isMultiplayer}
              title={isMultiplayer ? 'Difficulty set by room host' : 'Switch difficulty or generate new board'}
            >
              <span>{capDifficulty}</span>
              {!isMultiplayer && <ChevronDown size={15} />}
            </button>

            {showDiffMenu && !isMultiplayer && (
              <div className="dropdown-menu left-align">
                {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    className="dropdown-item"
                    onClick={() => startNewSoloPuzzle(d)}
                  >
                    <span style={{ textTransform: 'capitalize', fontWeight: d === activeDifficulty ? 700 : 400 }}>
                      New {d}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {settings.showTimer && (
            <div className={`timer-group${isTimerFrozen ? ' timer-frozen' : ''}`}>
              <span>{formatTime(displayedTimerMs)}</span>
              {!isMultiplayer && !soloSolved && (
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 26, height: 26 }}
                  onClick={() => setPaused((p) => !p)}
                  aria-label={paused ? 'Resume' : 'Pause'}
                  title={paused ? 'Resume' : 'Pause'}
                >
                  {paused ? <Play size={15} /> : <Pause size={15} />}
                </button>
              )}
              {isMultiplayer &&
                mp.room?.phase === 'playing' &&
                myMpPlayer?.status === 'solving' &&
                (!isMpPaused || canMpResume) && (
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 26, height: 26 }}
                    onClick={() => {
                      if (isMpPaused) mp.resumeGame();
                      else mp.pauseGame();
                    }}
                    aria-label={isMpPaused ? 'Resume for everyone' : 'Pause for everyone'}
                    title={isMpPaused ? 'Resume (3s countdown)' : 'Pause for everyone'}
                  >
                    {isMpPaused ? <Play size={15} /> : <Pause size={15} />}
                  </button>
                )}
            </div>
          )}

          {settings.showErrorCounter && (
            <span className="error-counter-badge">Errors: {errors}</span>
          )}
        </div>

        <div className="header-right">
          <button
            type="button"
            className="print-btn"
            onClick={() => window.print()}
          >
            Print
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setShowHelp(true)}
            aria-label="How to play"
            title="How to play & Shortcuts"
          >
            <HelpCircle size={20} />
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setShowSettings(true)}
            aria-label="Settings"
            title="Settings"
          >
            <Settings size={20} />
          </button>

          <div
            style={{ position: 'relative' }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="icon-btn"
              onClick={() => setShowMoreMenu((v) => !v)}
              aria-label="More options"
              title="More options"
            >
              <MoreHorizontal size={21} />
            </button>

            {showMoreMenu && (
              <div className="dropdown-menu">
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={handleHint}
                  disabled={isMultiplayer || !canEditBoard}
                >
                  <span>Hint</span>
                </button>
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={handleCheckCell}
                  disabled={!canEditBoard || selectedCell === null}
                >
                  <span>Check Cell</span>
                </button>
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={handleCheckPuzzle}
                  disabled={!canEditBoard}
                >
                  <span>Check Puzzle</span>
                </button>
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={handleRevealCell}
                  disabled={isMultiplayer || !canEditBoard || selectedCell === null}
                >
                  <span>Reveal Cell</span>
                </button>
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={handleRevealPuzzle}
                  disabled={isMultiplayer || !canEditBoard}
                >
                  <span>Reveal Puzzle</span>
                </button>
                <div className="dropdown-divider" />
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={handleResetPuzzle}
                  disabled={!canEditBoard}
                >
                  <span>Reset Puzzle</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Multiplayer Live Presence / Spectator Roster Bar */}
      {isMultiplayer && mp.room && (
        <div className="mp-roster-bar">
          <div className="mp-room-tag">
            <span>Room {mp.room.roomCode}</span>
            <CopyRoomBadge roomCode={mp.room.roomCode} />
          </div>

          {mp.room.players.map((p) => {
            const isMe = p.id === mp.playerId;
            const canSpectateThis =
              !isMe &&
              (myMpPlayer?.status === 'finished' || mp.room?.phase === 'finished') &&
              mp.room?.phase !== 'lobby';
            const isCurrentlySpectating = mp.spectateState?.playerId === p.id;

            const dotClass = !p.connected
              ? 'offline'
              : p.status === 'finished'
              ? 'finished'
              : 'solving';

            return (
              <button
                key={p.id}
                type="button"
                disabled={!canSpectateThis}
                onClick={() => {
                  if (!canSpectateThis) return;
                  if (isCurrentlySpectating) {
                    mp.spectatePlayer(null);
                  } else {
                    mp.spectatePlayer(p.id);
                  }
                }}
                className={[
                  'player-chip',
                  isMe ? 'is-me' : '',
                  p.status === 'finished' ? 'is-finished' : '',
                  isCurrentlySpectating ? 'is-spectating' : '',
                  canSpectateThis ? 'clickable' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                title={
                  canSpectateThis
                    ? isCurrentlySpectating
                      ? 'Stop spectating'
                      : `Spectate ${p.name}`
                    : p.name
                }
              >
                <span className={`status-dot ${dotClass}`} />
                {p.isHost && <Crown size={12} />}
                <span>{p.name}{isMe ? ' (You)' : ''}</span>
                {mp.room!.phase !== 'lobby' && (
                  <span className="player-progress">
                    {p.status === 'finished' && p.finishTimeMs !== null
                      ? formatTime(p.finishTimeMs)
                      : `${p.filledCount}/${p.totalEmpty}`}
                  </span>
                )}
                {canSpectateThis && <Eye size={13} />}
              </button>
            );
          })}

          {mp.room.phase === 'finished' && (
            <button
              type="button"
              className="btn-primary"
              style={{ padding: '5px 12px', fontSize: 12 }}
              onClick={() => setShowScoreboard(true)}
            >
              <Trophy size={13} /> Scoreboard
            </button>
          )}
        </div>
      )}

      {/* Main Content */}
      <main className="game-main">
        {isMultiplayer && mp.room?.phase === 'lobby' ? (
          <div className="lobby-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div>
                <h2 className="modal-serif-title" style={{ marginBottom: 2 }}>
                  Room {mp.room.roomCode}
                </h2>
                <div style={{ fontSize: 14, color: '#555' }}>
                  Share this code or invite link so everyone gets the exact same board.
                </div>
              </div>
              <CopyRoomBadge roomCode={mp.room.roomCode} />
            </div>

            <div className="settings-section-label">
              Players in Room ({mp.room.players.length})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, margin: '10px 0 18px' }}>
              {mp.room.players.map((p) => (
                <div
                  key={p.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 12px',
                    borderRadius: 6,
                    border: '1px solid #e2e2e2',
                    background: p.id === mp.playerId ? '#fafafa' : '#ffffff',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                    <span className={`status-dot ${p.connected ? 'finished' : 'offline'}`} />
                    <span>
                      {p.name} {p.id === mp.playerId ? '(You)' : ''}
                    </span>
                    {p.isHost && (
                      <span
                        style={{
                          fontSize: 11,
                          padding: '2px 7px',
                          borderRadius: 999,
                          background: '#fff3d6',
                          color: '#7a5200',
                          fontWeight: 700,
                        }}
                      >
                        Host
                      </span>
                    )}
                  </div>
                  <span style={{ fontSize: 13, color: p.connected ? '#188038' : '#888' }}>
                    {p.connected ? 'Ready' : 'Reconnecting...'}
                  </span>
                </div>
              ))}
            </div>

            <div className="form-field">
              <label>Round Difficulty</label>
              <div className="diff-selector-group">
                {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={!myMpPlayer?.isHost}
                    className={`diff-option${mp.room!.difficulty === d ? ' active' : ''}`}
                    onClick={() => mp.setDifficulty(d)}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 22 }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  mp.leaveRoom();
                  window.history.replaceState({}, '', window.location.pathname);
                }}
              >
                Leave Room
              </button>

              {myMpPlayer?.isHost ? (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => mp.startGame(mp.room!.difficulty)}
                >
                  Start Game ({mp.room.players.length} {mp.room.players.length === 1 ? 'Player' : 'Players'})
                </button>
              ) : (
                <span style={{ fontSize: 14, color: '#555', fontWeight: 600 }}>
                  Waiting for host to start...
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="game-layout">
            <div className="board-column">
              {isMultiplayer && mpMyFinishTimeMs !== null && !isSpectating && mp.room?.phase === 'playing' && (
                <div className="finished-banner">
                  <span>
                    Solved in {formatTime(mpMyFinishTimeMs)}! Waiting for{' '}
                    {stillSolvingOthers.length} player{stillSolvingOthers.length === 1 ? '' : 's'}.
                  </span>
                  {stillSolvingOthers.length > 0 && (
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ padding: '5px 12px', fontSize: 12 }}
                      onClick={() => mp.spectatePlayer(stillSolvingOthers[0].id)}
                    >
                      <Eye size={13} /> Spectate {stillSolvingOthers[0].name}
                    </button>
                  )}
                </div>
              )}

              {isSpectating && mp.spectateState && (
                <div className="spectate-banner">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Eye size={16} />
                    <span>
                      Spectating <strong>{mp.spectateState.playerName}</strong>
                      {mp.spectateState.status === 'finished' && mp.spectateState.finishTimeMs !== null
                        ? ` (Finished ${formatTime(mp.spectateState.finishTimeMs)})`
                        : ' (Live)'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="copy-code-btn"
                    onClick={() => mp.spectatePlayer(null)}
                  >
                    Back to my board
                  </button>
                </div>
              )}

              <SudokuBoard
                givens={activePuzzleGivens}
                board={displayBoard}
                candidates={displayCandidates}
                selectedCell={displaySelectedCell}
                onSelectCell={(idx) => setSelectedCell(idx)}
                settings={settings}
                wrongCells={isSpectating ? undefined : wrongCells}
                revealedCells={isSpectating ? undefined : revealedCells}
                paused={isMultiplayer ? isMpPaused : paused}
                onResume={isMultiplayer ? mp.resumeGame : () => setPaused(false)}
                pauseTitle={
                  isMultiplayer
                    ? mp.room?.pausedById === mp.playerId
                      ? 'You paused the game'
                      : `Paused by ${mp.room?.pausedByName || 'player'}`
                    : 'Your game is paused'
                }
                pauseSubtitle={
                  isMultiplayer && !canMpResume && mp.room?.resumeAt === null
                    ? `Waiting for ${mp.room?.pausedByName || 'them'} to resume...`
                    : undefined
                }
                canResume={isMultiplayer ? canMpResume : true}
                resumeCountdown={isMultiplayer ? mpResumeCountdown : null}
                readOnly={isSpectating || !canEditBoard}
              />
            </div>

            <ControlsPanel
              entryMode={effectiveEntryMode}
              onChangeMode={setEntryMode}
              onDigit={handleDigitInput}
              onClear={handleClearCell}
              onUndo={handleUndo}
              canUndo={history.length > 0}
              autoCandidateMode={autoCandidateMode}
              onToggleAutoCandidate={() => setAutoCandidateMode((v) => !v)}
              digitCounts={digitCounts}
              disabled={!canEditBoard}
            />
          </div>
        )}
      </main>

      {/* Modals */}
      {showSettings && (
        <SettingsModal
          settings={settings}
          onUpdate={updateSettings}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}

      {showMpModal && (
        <MultiplayerModal
          initialRoomCode={initialInviteCode}
          initialName=""
          errorMessage={mp.error}
          onCreateRoom={(name, diff) => {
            mp.createRoom(name, diff);
          }}
          onJoinRoom={(code, name) => {
            mp.joinRoom(code, name);
          }}
          onClose={() => {
            setShowMpModal(false);
            mp.setError(null);
          }}
        />
      )}

      {showScoreboard && mp.room && (
        <ScoreboardModal
          players={mp.room.players}
          difficulty={mp.room.difficulty}
          roundNumber={mp.room.roundNumber}
          isHost={Boolean(myMpPlayer?.isHost)}
          myPlayerId={mp.playerId}
          onPlayNext={(diff) => {
            mp.startGame(diff);
            setShowScoreboard(false);
          }}
          onSpectateFromScoreboard={(pid) => {
            mp.spectatePlayer(pid);
          }}
          onLeaveRoom={() => {
            setShowScoreboard(false);
            mp.leaveRoom();
            window.history.replaceState({}, '', window.location.pathname);
          }}
          onClose={() => setShowScoreboard(false)}
        />
      )}

      {showSoloSolvedModal && !isMultiplayer && (
        <SoloSolvedModal
          difficulty={soloPuzzle.difficulty}
          elapsedMs={soloElapsedMs}
          errors={errors}
          onNewPuzzle={startNewSoloPuzzle}
          onClose={() => setShowSoloSolvedModal(false)}
        />
      )}

      {toast && <div className="toast-banner">{toast}</div>}
    </div>
  );
}

export default App;
