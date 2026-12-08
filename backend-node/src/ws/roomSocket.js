import { randomUUID } from "crypto";
import mongoose from "mongoose";
import { Room } from "../models/Room.js";
import { User } from "../models/User.js";
import { isEnded } from "../services/meeting.service.js";
import { verifyToken } from "../services/token.service.js";
import { GUEST_ID_RE, guestKey } from "../utils/guestKey.js";
import { CLOSE } from "./closeCodes.js";
import { manager, send } from "./ConnectionManager.js";
import { handleChat } from "./handlers/chat.js";
import { handleHost } from "./handlers/host.js";
import { handleRelay } from "./handlers/relay.js";
import { handleState } from "./handlers/state.js";
import { MAX_PEERS, admit, pushWaiting } from "./lifecycle.js";

const MAX_WAITING = 20;
const JOIN_TIMEOUT_MS = 10_000;

function settingsFromRoom(room) {
  return {
    locked: room.locked,
    chat_enabled: room.chatEnabled,
    audience_mic: room.audienceMic,
    audience_cam: room.audienceCam,
  };
}

async function loadUser(token) {
  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    return null;
  }
  if (!mongoose.isValidObjectId(payload.sub)) return null;
  return User.findById(payload.sub);
}

export function handleRoomSocket(ws, code) {
  let peer = null;
  let roomId = null;
  let gotJoin = false;
  let closed = false;

  // the first message must arrive within 10 seconds
  const joinTimer = setTimeout(() => {
    if (!gotJoin) ws.close(CLOSE.TIMEOUT);
  }, JOIN_TIMEOUT_MS);

  const cleanup = () => {
    if (!peer) return;
    const wasMember = manager.isMember(code, peer.peerId);
    manager.remove(code, peer.peerId);
    manager.popWaiting(code, peer.peerId);
    if (wasMember) manager.broadcast(code, { type: "peer_left", peer_id: peer.peerId });
    else pushWaiting(code);
  };

  async function onJoin(msg) {
    const room = await Room.findOne({ code });
    if (!room) return ws.close(CLOSE.NOT_FOUND);
    if (isEnded(room)) return ws.close(CLOSE.ENDED);

    // a token means "logged in"; an invalid token is an error, not a silent guest
    let user = null;
    if (msg.token) {
      user = await loadUser(msg.token);
      if (!user) return ws.close(CLOSE.UNAUTHORIZED);
    }

    let key, userId, isHost, defaultName;
    if (user) {
      key = `u:${user.id}`;
      userId = user._id;
      isHost = user._id.equals(room.hostId);
      defaultName = user.name;
    } else {
      let raw = String(msg.guest_id ?? "");
      if (!GUEST_ID_RE.test(raw)) raw = randomUUID();
      key = guestKey(raw);
      userId = null;
      isHost = false;
      defaultName = "Guest";
    }

    if (manager.isKicked(code, key)) return ws.close(CLOSE.KICKED);

    // scheduled meetings: only the host may come in early
    if (room.scheduledAt && !isHost && Date.now() < room.scheduledAt.getTime()) {
      return ws.close(CLOSE.NOT_STARTED);
    }

    roomId = room._id;
    peer = {
      peerId: randomUUID().replaceAll("-", ""),
      key,
      userId,
      name: String(msg.name ?? "").trim().slice(0, 50) || defaultName,
      isHost,
      roomId,
      ws,
    };

    const settings = manager.settings.get(code) ?? settingsFromRoom(room);
    if (settings.locked && !isHost) {
      if (manager.waitingPeers(code).length >= MAX_WAITING) return ws.close(CLOSE.FULL);
      manager.addWaiting(code, peer);
      send(ws, { type: "waiting" });
      pushWaiting(code);
    } else {
      if (manager.members(code).length >= MAX_PEERS) return ws.close(CLOSE.FULL);
      await admit(code, peer, settings);
    }

    // the socket closed while we were busy: clean up what we just added
    if (closed) cleanup();
  }

  async function onMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      if (!gotJoin) {
        gotJoin = true;
        ws.close(CLOSE.BAD_JOIN);
      }
      return;
    }
    if (!msg || typeof msg !== "object") return;

    if (!gotJoin) {
      gotJoin = true;
      clearTimeout(joinTimer);
      if (msg.type !== "join") {
        ws.close(CLOSE.BAD_JOIN);
        return;
      }
      await onJoin(msg);
      return;
    }
    if (!peer) return;

    // heartbeat: answered for everyone, including people still waiting
    if (msg.type === "ping") {
      send(ws, { type: "pong" });
      return;
    }

    // people in the waiting room can't do anything else
    if (!manager.isMember(code, peer.peerId)) return;

    const ctx = { code, peer, msg, roomId, settings: manager.settings.get(code) };
    switch (msg.type) {
      case "offer":
      case "answer":
      case "ice":
        handleRelay(ctx);
        break;
      case "state":
        handleState(ctx);
        break;
      case "chat":
        await handleChat(ctx);
        break;
      case "host":
        if (peer.isHost) await handleHost(ctx);
        break;
    }
  }

  // one message at a time, in order
  let queue = Promise.resolve();
  ws.on("message", (raw) => {
    queue = queue
      .then(() => onMessage(raw))
      .catch((err) => console.error("socket error:", err));
  });

  ws.on("close", () => {
    closed = true;
    clearTimeout(joinTimer);
    cleanup();
  });

  ws.on("error", (err) => console.error("ws error:", err.message));
}