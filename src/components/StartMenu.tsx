import React from 'react';
import { Users } from 'lucide-react';
import { Difficulty } from '../../shared/types';

interface StartMenuProps {
  onSelectDifficulty: (difficulty: Difficulty) => void;
  onOpenMultiplayer: () => void;
}

export const StartMenu: React.FC<StartMenuProps> = ({
  onSelectDifficulty,
  onOpenMultiplayer,
}) => {
  return (
    <div className="start-menu-page">
      <div className="start-menu-card">
        <h1 className="start-menu-brand">Sudoku</h1>
        <h2 className="start-menu-heading">Choose Your Puzzle:</h2>

        <div className="start-menu-buttons">
          <button
            type="button"
            className="start-pill-btn"
            onClick={() => onSelectDifficulty('easy')}
          >
            Easy
          </button>
          <button
            type="button"
            className="start-pill-btn"
            onClick={() => onSelectDifficulty('medium')}
          >
            Medium
          </button>
          <button
            type="button"
            className="start-pill-btn"
            onClick={() => onSelectDifficulty('hard')}
          >
            Hard
          </button>
          <button
            type="button"
            className="start-pill-btn mp-pill"
            onClick={onOpenMultiplayer}
          >
            <Users size={19} />
            <span>Multiplayer</span>
          </button>
        </div>
      </div>
    </div>
  );
};
