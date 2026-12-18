import React, { useState } from 'react';
import { Check, Copy, Trophy, Users, X } from 'lucide-react';
import { Difficulty, GameSettings, PlayerSummary } from '../../shared/types';
import { formatTime } from '../utils/sound';

interface SettingsModalProps {
  settings: GameSettings;
  onUpdate: (next: GameSettings) => void;
  onClose: () => void;
}

const SETTING_ITEMS: { key: keyof GameSettings; label: string }[] = [
  { key: 'checkGuessesWhenEntered', label: 'Check guesses when entered' },
  { key: 'startInAutoCandidateMode', label: 'Start in auto candidate mode' },
  { key: 'showErrorCounter', label: 'Show error counter' },
  { key: 'showTimer', label: 'Show timer' },
  { key: 'highlightConflicts', label: 'Highlight conflicts' },
  { key: 'highlightRowAndColumn', label: 'Highlight row and column' },
  { key: 'highlightBox', label: 'Highlight box' },
  { key: 'highlightIdenticalNumbers', label: 'Highlight identical numbers' },
  { key: 'playSoundOnSolve', label: 'Play sound on solve' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onUpdate,
  onClose,
}) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
          <X size={22} />
        </button>
        <h2 className="modal-serif-title">Settings</h2>
        <div className="settings-section-label">GAMEBOARD SETTINGS</div>
        <div className="settings-list">
          {SETTING_ITEMS.map(({ key, label }) => (
            <label key={key} className="settings-row">
              <input
                type="checkbox"
                checked={settings[key]}
                onChange={(e) =>
                  onUpdate({
                    ...settings,
                    [key]: e.target.checked,
                  })
                }
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
};

interface HelpModalProps {
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ onClose }) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
          <X size={22} />
        </button>
        <h2 className="modal-serif-title">How to Play</h2>
        <p style={{ fontSize: 14, lineHeight: 1.55, color: '#333' }}>
          Fill every row, column, and 3&times;3 box with the digits 1 through 9 without repeating any number in a row, column, or box.
        </p>

        <div className="settings-section-label">PC Keyboard Controls</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 16px', fontSize: 14, marginBottom: 16 }}>
          <div><span className="kbd-key">Space</span> Switch Normal / Candidate</div>
          <div><span className="kbd-key">Hold Shift</span> Temp Normal / Candidate</div>
          <div><span className="kbd-key">1</span>&ndash;<span className="kbd-key">9</span> Enter digit / candidate</div>
          <div><span className="kbd-key">&uarr; &darr; &larr; &rarr;</span> Move selection</div>
          <div><span className="kbd-key">Enter</span> / <span className="kbd-key">Del</span> Erase cell</div>
          <div><span className="kbd-key">Backspace</span> / <span className="kbd-key">Ctrl + Z</span> Undo</div>
        </div>

        <div className="settings-section-label">Multiplayer Rules</div>
        <ul style={{ fontSize: 14, lineHeight: 1.6, color: '#333', paddingLeft: 18, margin: 0 }}>
          <li>All players in a room receive the exact same generated board and start on a synchronized timer.</li>
          <li>While solving, boards are hidden from other players&mdash;you can only see who is in the room and working.</li>
          <li>When you finish, your timer stops and you can spectate any remaining player live until everyone finishes.</li>
          <li>Once everyone finishes, view the round scoreboard and start another round at the same or a new difficulty.</li>
        </ul>
      </div>
    </div>
  );
};

interface MultiplayerModalProps {
  initialRoomCode?: string;
  initialName: string;
  onCreateRoom: (name: string, difficulty: Difficulty) => void;
  onJoinRoom: (roomCode: string, name: string) => void;
  onClose: () => void;
  errorMessage?: string | null;
}

export const MultiplayerModal: React.FC<MultiplayerModalProps> = ({
  initialRoomCode = '',
  initialName,
  onCreateRoom,
  onJoinRoom,
  onClose,
  errorMessage,
}) => {
  const [tab, setTab] = useState<'create' | 'join'>(initialRoomCode ? 'join' : 'create');
  const [name, setName] = useState(initialName || '');
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim() || 'Player';
    if (tab === 'create') {
      onCreateRoom(cleanName, difficulty);
    } else {
      if (!roomCode.trim()) return;
      onJoinRoom(roomCode.trim().toUpperCase(), cleanName);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
          <X size={22} />
        </button>
        <h2 className="modal-serif-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Users size={24} /> Multiplayer Room
        </h2>
        <p style={{ fontSize: 14, color: '#555', marginTop: 4, marginBottom: 16 }}>
          Race 2 or more players on the exact same Sudoku board.
        </p>

        <div className="mode-toggle" style={{ marginBottom: 16 }}>
          <button
            type="button"
            className={`mode-toggle-btn${tab === 'create' ? ' active' : ''}`}
            onClick={() => setTab('create')}
          >
            Create Room
          </button>
          <button
            type="button"
            className={`mode-toggle-btn${tab === 'join' ? ' active' : ''}`}
            onClick={() => setTab('join')}
          >
            Join Room
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-field">
            <label htmlFor="mp-name-input">Your Name</label>
            <input
              id="mp-name-input"
              className="text-input"
              type="text"
              maxLength={20}
              placeholder="Enter display name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </div>

          {tab === 'create' ? (
            <div className="form-field">
              <label>Starting Difficulty</label>
              <div className="diff-selector-group">
                {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={`diff-option${difficulty === d ? ' active' : ''}`}
                    onClick={() => setDifficulty(d)}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="form-field">
              <label htmlFor="mp-code-input">Room Code</label>
              <input
                id="mp-code-input"
                className="text-input"
                type="text"
                maxLength={8}
                placeholder="e.g. XK7M"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                style={{ textTransform: 'uppercase', letterSpacing: '0.12em', fontWeight: 700 }}
              />
            </div>
          )}

          {errorMessage && (
            <div style={{ color: '#c5221f', fontSize: 13, fontWeight: 600, marginBottom: 12 }}>
              {errorMessage}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              {tab === 'create' ? 'Create Room' : 'Join Room'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface ScoreboardModalProps {
  players: PlayerSummary[];
  difficulty: Difficulty;
  roundNumber: number;
  isHost: boolean;
  myPlayerId: string | null;
  onPlayNext: (difficulty: Difficulty) => void;
  onSpectateFromScoreboard: (playerId: string) => void;
  onLeaveRoom: () => void;
  onClose: () => void;
}

export const ScoreboardModal: React.FC<ScoreboardModalProps> = ({
  players,
  difficulty,
  roundNumber,
  isHost,
  myPlayerId,
  onPlayNext,
  onSpectateFromScoreboard,
  onLeaveRoom,
  onClose,
}) => {
  const sorted = [...players].sort((a, b) => {
    if (a.finishTimeMs !== null && b.finishTimeMs !== null) {
      return a.finishTimeMs - b.finishTimeMs;
    }
    if (a.finishTimeMs !== null) return -1;
    if (b.finishTimeMs !== null) return 1;
    return b.filledCount - a.filledCount;
  });

  const capDiff = difficulty.charAt(0).toUpperCase() + difficulty.slice(1);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-modal="true" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
          <X size={22} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Trophy size={26} color="#d98c00" />
          <div>
            <h2 className="modal-serif-title" style={{ marginBottom: 0 }}>
              Round {roundNumber} Scoreboard
            </h2>
            <div style={{ fontSize: 13, color: '#666', fontWeight: 600 }}>
              Difficulty: {capDiff}
            </div>
          </div>
        </div>

        <table className="scoreboard-table">
          <thead>
            <tr>
              <th>Rank</th>
              <th>Player</th>
              <th>Time</th>
              <th>Errors</th>
              <th>Board</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((p, idx) => (
              <tr key={p.id}>
                <td>
                  <span className={`rank-badge${idx === 0 ? ' rank-1' : ''}`}>
                    {idx + 1}
                  </span>
                </td>
                <td style={{ fontWeight: p.id === myPlayerId ? 700 : 500 }}>
                  {p.name} {p.id === myPlayerId ? '(You)' : ''}
                </td>
                <td style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>
                  {p.finishTimeMs !== null ? formatTime(p.finishTimeMs) : '—'}
                </td>
                <td>{p.errors}</td>
                <td>
                  {p.id !== myPlayerId && (
                    <button
                      type="button"
                      className="copy-code-btn"
                      onClick={() => {
                        onSpectateFromScoreboard(p.id);
                        onClose();
                      }}
                    >
                      View
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {isHost ? (
          <div>
            <div className="settings-section-label" style={{ marginTop: 6 }}>
              Start Next Round
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              <button
                type="button"
                className="btn-primary"
                onClick={() => onPlayNext(difficulty)}
              >
                Continue ({capDiff})
              </button>
              {(['easy', 'medium', 'hard'] as Difficulty[])
                .filter((d) => d !== difficulty)
                .map((d) => (
                  <button
                    key={d}
                    type="button"
                    className="btn-secondary"
                    style={{ textTransform: 'capitalize' }}
                    onClick={() => onPlayNext(d)}
                  >
                    Play {d}
                  </button>
                ))}
            </div>
          </div>
        ) : (
          <div
            style={{
              padding: '10px 14px',
              background: '#f7f7f7',
              borderRadius: 6,
              fontSize: 14,
              color: '#444',
              fontWeight: 500,
            }}
          >
            Waiting for the host to start the next round (same or new difficulty)...
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 18 }}>
          <button type="button" className="btn-secondary" onClick={onLeaveRoom}>
            Leave Room
          </button>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Review Board
          </button>
        </div>
      </div>
    </div>
  );
};

interface SoloSolvedModalProps {
  difficulty: Difficulty;
  elapsedMs: number;
  errors: number;
  onNewPuzzle: (difficulty: Difficulty) => void;
  onClose: () => void;
}

export const SoloSolvedModal: React.FC<SoloSolvedModalProps> = ({
  difficulty,
  elapsedMs,
  errors,
  onNewPuzzle,
  onClose,
}) => {
  const capDiff = difficulty.charAt(0).toUpperCase() + difficulty.slice(1);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" role="dialog" aria-modal="true" style={{ maxWidth: 440, textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
          <X size={22} />
        </button>
        <div style={{ marginBottom: 10 }}>
          <Trophy size={36} color="#d98c00" />
        </div>
        <h2 className="modal-serif-title">Congratulations!</h2>
        <p style={{ fontSize: 15, color: '#444', marginBottom: 18 }}>
          You solved a <strong>{capDiff}</strong> puzzle in{' '}
          <strong>{formatTime(elapsedMs)}</strong>
          {errors > 0 ? ` with ${errors} error${errors === 1 ? '' : 's'}` : ''}.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
          <button
            type="button"
            className="btn-primary"
            onClick={() => onNewPuzzle(difficulty)}
          >
            New {capDiff} Puzzle
          </button>
          {(['easy', 'medium', 'hard'] as Difficulty[])
            .filter((d) => d !== difficulty)
            .map((d) => (
              <button
                key={d}
                type="button"
                className="btn-secondary"
                style={{ textTransform: 'capitalize' }}
                onClick={() => onNewPuzzle(d)}
              >
                {d}
              </button>
            ))}
        </div>
      </div>
    </div>
  );
};

interface CopyRoomBadgeProps {
  roomCode: string;
}

export const CopyRoomBadge: React.FC<CopyRoomBadgeProps> = ({ roomCode }) => {
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    const url = `${window.location.origin}?room=${roomCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback
      setCopied(false);
    }
  };

  return (
    <button type="button" className="copy-code-btn" onClick={copyLink} title="Copy invite link">
      {copied ? <Check size={12} color="#188038" /> : <Copy size={12} />}
      <span>{copied ? 'Copied link!' : 'Invite'}</span>
    </button>
  );
};
