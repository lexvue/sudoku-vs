import { WebSocket } from 'ws';
import { RoomEngine } from '../shared/roomEngine';
import { ClientMessage, ServerMessage } from '../shared/types';

export class RoomManager {
  private sockets = new Map<string, WebSocket>();
  private socketIds = new Map<WebSocket, string>();
  private nextId = 1;

  private engine = new RoomEngine({
    send: (connId: string, msg: ServerMessage) => {
      const ws = this.sockets.get(connId);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(msg));
      }
    },
    isOpen: (connId: string) => {
      const ws = this.sockets.get(connId);
      return Boolean(ws && ws.readyState === WebSocket.OPEN);
    },
  });

  private getConnId(ws: WebSocket): string {
    let id = this.socketIds.get(ws);
    if (!id) {
      id = `ws_${this.nextId++}`;
      this.socketIds.set(ws, id);
      this.sockets.set(id, ws);
    }
    return id;
  }

  public handleMessage(ws: WebSocket, raw: string) {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw);
    } catch {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'error', message: 'Invalid message format.' } satisfies ServerMessage));
      }
      return;
    }
    this.engine.handleMessage(this.getConnId(ws), msg);
  }

  public handleDisconnect(ws: WebSocket) {
    const id = this.socketIds.get(ws);
    if (!id) return;
    this.socketIds.delete(ws);
    this.sockets.delete(id);
    this.engine.handleDisconnect(id);
  }
}
