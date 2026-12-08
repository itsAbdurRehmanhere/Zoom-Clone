import { Message } from "../models/Message.js";

const HISTORY_LIMIT = 50;

export function serializeMessage(m) {
  return {
    type: "chat",
    id: m._id.toString(),
    user_id: m.userId ? m.userId.toString() : null,
    sender: m.senderKey,
    name: m.senderName,
    text: m.text,
    private: m.privateToHost,
    created_at: m.createdAt.toISOString(),
  };
}

// hosts see everything; everyone else sees public messages plus their own private ones
export async function loadHistory(roomId, key, isHost) {
  const filter = { roomId };
  if (!isHost) filter.$or = [{ privateToHost: false }, { senderKey: key }];

  const rows = await Message.find(filter).sort({ _id: -1 }).limit(HISTORY_LIMIT);
  return rows.reverse().map(serializeMessage);
}

export async function saveMessage({ roomId, userId, key, name, text, isPrivate }) {
  const m = await Message.create({
    roomId,
    userId,
    senderKey: key,
    senderName: name,
    text,
    privateToHost: isPrivate,
  });
  return serializeMessage(m);
}