import React from 'react';
import { boxOf, colOf, getConflicts, rowOf } from '../../shared/sudoku';
import { GameSettings } from '../../shared/types';

interface SudokuBoardProps {
  givens: number[];
  board: number[];
  candidates: number[][];
  selectedCell: number | null;
  onSelectCell?: (index: number) => void;
  settings: GameSettings;
  wrongCells?: boolean[];
  revealedCells?: boolean[];
  paused?: boolean;
  onResume?: () => void;
  pauseTitle?: string;
  pauseSubtitle?: string;
  canResume?: boolean;
  resumeCountdown?: number | null;
  readOnly?: boolean;
}

export const SudokuBoard: React.FC<SudokuBoardProps> = ({
  givens,
  board,
  candidates,
  selectedCell,
  onSelectCell,
  settings,
  wrongCells,
  revealedCells,
  paused = false,
  onResume,
  pauseTitle = 'Your game is paused',
  pauseSubtitle,
  canResume = true,
  resumeCountdown = null,
  readOnly = false,
}) => {
  const conflicts = React.useMemo(
    () => (settings.highlightConflicts ? getConflicts(board) : new Array(81).fill(false)),
    [board, settings.highlightConflicts]
  );

  const selectedRow = selectedCell !== null ? rowOf(selectedCell) : -1;
  const selectedCol = selectedCell !== null ? colOf(selectedCell) : -1;
  const selectedBox = selectedCell !== null ? boxOf(selectedCell) : -1;
  const selectedValue = selectedCell !== null ? board[selectedCell] : 0;

  return (
    <div className="board-wrapper">
      <div
        className="sudoku-grid"
        role="grid"
        aria-label="Sudoku Board"
      >
        {board.map((val, i) => {
          const r = rowOf(i);
          const c = colOf(i);
          const b = boxOf(i);
          const isGiven = givens[i] !== 0;
          const isSelected = selectedCell === i;

          const inSameRowCol =
            selectedCell !== null &&
            settings.highlightRowAndColumn &&
            (r === selectedRow || c === selectedCol);
          const inSameBox =
            selectedCell !== null && settings.highlightBox && b === selectedBox;
          const isHighlighted = !isSelected && (inSameRowCol || inSameBox);

          const isSameNumber =
            !isSelected &&
            settings.highlightIdenticalNumbers &&
            selectedValue !== 0 &&
            val === selectedValue;

          const isWrong = Boolean(wrongCells?.[i]) && val !== 0 && !isGiven;
          const isRevealed = Boolean(revealedCells?.[i]) && !isGiven;
          const hasConflict = conflicts[i];

          const classNames = ['sudoku-cell'];
          if (c === 2 || c === 5) classNames.push('box-right');
          if (r === 2 || r === 5) classNames.push('box-bottom');
          if (c === 8) classNames.push('no-right');
          if (r === 8) classNames.push('no-bottom');
          if (isGiven) classNames.push('given');
          if (isHighlighted) classNames.push('highlighted');
          if (isSameNumber) classNames.push('same-number');
          if (isSelected) classNames.push('selected');
          if (isWrong) classNames.push('user-wrong');
          if (isRevealed) classNames.push('user-revealed');

          const cellCands = candidates[i] || [];

          return (
            <button
              key={i}
              type="button"
              role="gridcell"
              aria-label={`Row ${r + 1} Column ${c + 1}${val ? `, value ${val}` : ', empty'}`}
              className={classNames.join(' ')}
              onClick={() => {
                if (!readOnly && onSelectCell) onSelectCell(i);
              }}
              tabIndex={readOnly ? -1 : 0}
            >
              {val !== 0 ? (
                <span className="cell-value">{val}</span>
              ) : (
                cellCands.length > 0 && (
                  <div className="candidates-grid">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
                      const has = cellCands.includes(d);
                      const matchSelected =
                        has &&
                        settings.highlightIdenticalNumbers &&
                        selectedValue !== 0 &&
                        d === selectedValue;
                      return (
                        <span
                          key={d}
                          className={`cand-item${matchSelected ? ' cand-match' : ''}`}
                        >
                          {has ? d : ''}
                        </span>
                      );
                    })}
                  </div>
                )
              )}

              {isWrong && <span className="wrong-slash" aria-hidden="true" />}
              {hasConflict && <span className="conflict-dot" aria-hidden="true" />}
              {isRevealed && <span className="revealed-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      {paused && (
        <div className="pause-overlay">
          {resumeCountdown !== null ? (
            <>
              <h3>Resuming game...</h3>
              <div className="resume-countdown-num">{resumeCountdown}</div>
            </>
          ) : (
            <>
              <h3>{pauseTitle}</h3>
              {pauseSubtitle && <div className="pause-subtext">{pauseSubtitle}</div>}
              {canResume && onResume && (
                <button type="button" className="btn-primary" onClick={onResume}>
                  Resume
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
