import { CLOSE } from "./closeCodes.js";

const OPEN = 1;

export function send(ws, message) {
  if (ws.readyState === OPEN) ws.send(JSON.stringify(message));
}

export function peerPublic(peer) {
  return {
    peer_id: peer.peerId,
    user_id: peer.userId ? peer.userId.toString() : null,
    key: peer.key,
    name: peer.name,
    is_host: peer.isHost,
  };
}

class ConnectionManager {
  constructor() {
    this.rooms = new Map(); // code -> Map(peerId -> peer)
    this.waiting = new Map(); // code -> Map(peerId -> peer)
    this.settings = new Map(); // code -> { locked, chat_enabled, audience_mic, audience_cam }
    this.kicked = new Map(); // code -> Set(key)
    this.deadlines = new Map(); // code -> Date
    this.timers = new Map(); // code -> timeout id
  }

  // ---- people in the room ----
  members(code) {
    return [...(this.rooms.get(code)?.values() ?? [])];
  }

  isMember(code, peerId) {
    return this.rooms.get(code)?.has(peerId) ?? false;
  }

  add(code, peer) {
    if (!this.rooms.has(code)) this.rooms.set(code, new Map());
    this.rooms.get(code).set(peer.peerId, peer);
  }

  remove(code, peerId) {
    const room = this.rooms.get(code);
    if (!room) return;
    room.delete(peerId);
    if (room.size === 0) {
      this.rooms.delete(code);
      this.settings.delete(code);
      this.deadlines.delete(code);
      clearTimeout(this.timers.get(code));
      this.timers.delete(code);
    }
  }

  // ---- waiting room ----
  addWaiting(code, peer) {
    if (!this.waiting.has(code)) this.waiting.set(code, new Map());
    this.waiting.get(code).set(peer.peerId, peer);
  }

  popWaiting(code, peerId) {
    const room = this.waiting.get(code);
    if (!room) return null;
    const peer = room.get(peerId) ?? null;
    room.delete(peerId);
    if (room.size === 0) this.waiting.delete(code);
    return peer;
  }

  waitingPeers(code) {
    return [...(this.waiting.get(code)?.values() ?? [])];
  }

  waitingPublic(code) {
    return this.waitingPeers(code).map((p) => ({
      peer_id: p.peerId,
      name: p.name,
      guest: p.userId == null,
    }));
  }

  // ---- sending ----
  sendTo(code, peerId, message) {
    const peer = this.rooms.get(code)?.get(peerId);
    if (peer) send(peer.ws, message);
  }

  broadcast(code, message, exceptPeerId = null) {
    for (const peer of this.members(code)) {
      if (peer.peerId !== exceptPeerId) send(peer.ws, message);
    }
  }

  sendHosts(code, message) {
    for (const peer of this.members(code)) {
      if (peer.isHost) send(peer.ws, message);
    }
  }

  // to the sender and to any host
  sendPrivate(code, senderKey, message) {
    for (const peer of this.members(code)) {
      if (peer.isHost || peer.key === senderKey) send(peer.ws, message);
    }
  }

  // ---- kicking ----
  isKicked(code, key) {
    return this.kicked.get(code)?.has(key) ?? false;
  }

  kick(code, peerId) {
    const peer = this.rooms.get(code)?.get(peerId);
    if (!peer || peer.isHost) return false;
    if (!this.kicked.has(code)) this.kicked.set(code, new Set());
    this.kicked.get(code).add(peer.key);
    send(peer.ws, { type: "kicked" });
    peer.ws.close(CLOSE.KICKED);
    return true;
  }
}

export const manager = new ConnectionManager();