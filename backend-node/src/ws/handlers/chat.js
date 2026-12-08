import { saveMessage } from "../../services/chat.service.js";
import { manager, send } from "../ConnectionManager.js";

const MAX_CHAT_LENGTH = 2000;

export async function handleChat({ code, peer, msg, settings, roomId }) {
  if (!peer.isHost && !settings.chat_enabled) {
    send(peer.ws, { type: "error", reason: "chat_disabled" });
    return;
  }

  const text = String(msg.text ?? "").trim().slice(0, MAX_CHAT_LENGTH);
  if (!text) return;

  const isPrivate = Boolean(msg.private) && !peer.isHost;
  const saved = await saveMessage({
    roomId,
    userId: peer.userId,
    key: peer.key,
    name: peer.name,
    text,
    isPrivate,
  });

  if (isPrivate) manager.sendPrivate(code, peer.key, saved);
  else manager.broadcast(code, saved);
}