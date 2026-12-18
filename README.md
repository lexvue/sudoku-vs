# Sudoku VS — NYT-Style & Multiplayer

A mobile- and desktop-friendly Sudoku web app modeled after NYT Games Sudoku, featuring on-demand Easy / Medium / Hard puzzle generation and real-time multiplayer rooms with synchronized timers, live presence, post-finish spectating, and end-of-round scoreboards.

## Features

- **NYT Games Sudoku Fidelity**:
  - Normal & Candidate (pencil mark) modes, **Auto Candidate Mode**, conflict dot indicators, identical-number highlighting, row/column/box highlights, Undo, Hint, Check Cell / Puzzle, Reveal Cell / Puzzle, Reset Puzzle, Print view, and all 9 Gameboard Settings.
  - **PC Keyboard Controls**: `Space` switches between Normal and Candidate modes, Arrow keys move selection, `1`–`9` enter values/candidates, `Backspace`/`Delete` clear, and `Ctrl+Z` undoes.
- **On-Demand Puzzle Generator**: Generates fresh, uniquely solvable puzzles for `Easy`, `Medium`, and `Hard` on demand.
- **Multiplayer Rooms**:
  - 2 or more players join a room via code or invite link and receive the **exact same board** on a synchronized timer.
  - Boards stay hidden from other players while solving, with a live room roster showing who is in the room and working.
  - Finishing stops your timer and unlocks **live spectating** of any remaining player until everyone finishes.
  - Displays a ranked **Round Scoreboard** when everyone finishes, with options to continue at the same difficulty or pick a new difficulty.

## Hosting on Netlify

This repository includes [netlify.toml](netlify.toml) (`npm run build` -> `dist/`).

- **Out of the box on Netlify**: Solo mode works locally in the browser, and multiplayer automatically falls back to **PeerJS WebRTC peer-to-peer rooms** so you can play multiplayer on Netlify without deploying a separate backend.
- **Optional Dedicated WebSocket Server**: Because Netlify does not host persistent WebSocket servers, if players are on restrictive mobile/corporate networks where P2P is blocked, you can deploy the included Node WebSocket server (`server/index.ts`, configured in `render.yaml`) to Render/Railway/Fly.io and set `VITE_WS_URL=wss://your-server.onrender.com/ws` in Netlify's environment variables.

## Local Development

```bash
npm install
npm run dev
```

Or run the production build + server:

```bash
npm run build
npm start
```
