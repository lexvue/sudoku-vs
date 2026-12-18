import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { generatePuzzle } from '../shared/sudoku';
import { Difficulty } from '../shared/types';
import { RoomManager } from './rooms';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/puzzle', (req, res) => {
  const diff = req.query.difficulty as Difficulty;
  const difficulty: Difficulty =
    diff === 'easy' || diff === 'medium' || diff === 'hard' ? diff : 'medium';
  const puzzle = generatePuzzle(difficulty);
  res.json(puzzle);
});

const distDir = path.resolve(__dirname, '../dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const roomManager = new RoomManager();

wss.on('connection', (ws) => {
  ws.on('message', (data) => {
    roomManager.handleMessage(ws, data.toString());
  });

  ws.on('close', () => {
    roomManager.handleDisconnect(ws);
  });
});

const PORT = Number(process.env.PORT) || 3001;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Sudoku server listening on http://0.0.0.0:${PORT}`);
});
