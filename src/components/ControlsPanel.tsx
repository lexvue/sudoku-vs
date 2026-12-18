import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import { EntryMode } from '../../shared/types';

interface ControlsPanelProps {
  entryMode: EntryMode;
  onChangeMode: (mode: EntryMode) => void;
  onDigit: (digit: number) => void;
  onClear: () => void;
  onUndo: () => void;
  canUndo: boolean;
  autoCandidateMode: boolean;
  onToggleAutoCandidate: () => void;
  digitCounts: number[];
  disabled?: boolean;
}

export const ControlsPanel: React.FC<ControlsPanelProps> = ({
  entryMode,
  onChangeMode,
  onDigit,
  onClear,
  onUndo,
  canUndo,
  autoCandidateMode,
  onToggleAutoCandidate,
  digitCounts,
  disabled = false,
}) => {
  return (
    <div className="controls-panel">
      <div className="controls-top-mobile">
        <div className="mode-toggle" role="tablist" aria-label="Entry mode">
          <button
            type="button"
            role="tab"
            aria-selected={entryMode === 'normal'}
            className={`mode-toggle-btn${entryMode === 'normal' ? ' active' : ''}`}
            onClick={() => onChangeMode('normal')}
            disabled={disabled}
          >
            Normal
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={entryMode === 'candidate'}
            className={`mode-toggle-btn${entryMode === 'candidate' ? ' active' : ''}`}
            onClick={() => onChangeMode('candidate')}
            disabled={disabled}
          >
            Candidate
          </button>
        </div>
        <button
          type="button"
          className="action-btn undo-btn-mobile"
          onClick={onUndo}
          disabled={disabled || !canUndo}
          title="Undo"
        >
          Undo
        </button>
      </div>

      <div className="keypad-grid">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
          const isComplete = digitCounts[d] >= 9;
          const classes = ['num-btn'];
          if (isComplete) classes.push('completed-digit');
          if (entryMode === 'candidate') classes.push('candidate-mode', `pos-${d}`);
          return (
            <button
              key={d}
              type="button"
              className={classes.join(' ')}
              onClick={() => onDigit(d)}
              disabled={disabled}
              aria-label={`Enter ${d}`}
            >
              {d}
            </button>
          );
        })}
        <button
          type="button"
          className="num-btn erase-btn-mobile"
          onClick={onClear}
          disabled={disabled}
          aria-label="Clear cell"
          title="Erase cell"
        >
          <X size={26} strokeWidth={2.6} />
        </button>
      </div>

      <div className="action-row">
        <button
          type="button"
          className="action-btn"
          onClick={onClear}
          disabled={disabled}
          aria-label="Clear cell"
          title="Erase cell (Enter / Delete)"
        >
          <X size={20} strokeWidth={2.4} />
        </button>
        <button
          type="button"
          className="action-btn"
          onClick={onUndo}
          disabled={disabled || !canUndo}
          title="Undo (Backspace / Ctrl+Z)"
        >
          <RotateCcw size={16} strokeWidth={2.2} />
          <span>Undo</span>
        </button>
      </div>

      <label className="auto-cand-label">
        <input
          type="checkbox"
          checked={autoCandidateMode}
          onChange={onToggleAutoCandidate}
          disabled={disabled}
        />
        <span>Auto Candidate Mode</span>
      </label>

      <div className="space-hint">
        Press <span className="kbd-key">Space</span> to switch Normal / Candidate
      </div>
    </div>
  );
};
