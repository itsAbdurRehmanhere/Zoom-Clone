import { WebSocketServer } from "ws";
import { handleRoomSocket } from "./roomSocket.js";

export function attachWebSocket(server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const match = /^\/ws\/room\/([^/?]+)/.exec(req.url ?? "");
    if (!match) {
      socket.destroy();
      return;
    }
    const code = decodeURIComponent(match[1]);
    wss.handleUpgrade(req, socket, head, (ws) => handleRoomSocket(ws, code));
  });
}