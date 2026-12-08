import { loadHistory } from "../services/chat.service.js";
import { fetchIceServers } from "../services/ice.service.js";
import { MEETING_MINUTES, markEnded, startMeeting } from "../services/meeting.service.js";
import { CLOSE } from "./closeCodes.js";
import { manager, peerPublic, send } from "./ConnectionManager.js";

export const MAX_PEERS = 6;

export function pushWaiting(code) {
  manager.sendHosts(code, { type: "waiting_list", waiting: manager.waitingPublic(code) });
}

export function refuse(peer, closeCode) {
  if (closeCode === CLOSE.DENIED) send(peer.ws, { type: "denied" });
  peer.ws.close(closeCode);
}

async function endMeeting(code, roomId) {
  manager.timers.delete(code); // we ARE the timer: don't let remove() clear it mid-way
  await markEnded(roomId);
  for (const peer of [...manager.members(code), ...manager.waitingPeers(code)]) {
    send(peer.ws, { type: "meeting_ended" });
    peer.ws.close(CLOSE.ENDED);
  }
}

function scheduleEnd(code, roomId, due) {
  const delay = Math.max(0, due.getTime() - Date.now());
  const timer = setTimeout(() => {
    endMeeting(code, roomId).catch((err) => console.error("endMeeting failed:", err));
  }, delay);
  manager.timers.set(code, timer);
}

// puts a peer into the room and sends it the `joined` message
export async function admit(code, peer, roomSettings) {
  if (!manager.settings.has(code)) manager.settings.set(code, { ...roomSettings });
  const settings = manager.settings.get(code);

  // the clock starts the first time anyone gets in, then runs for MEETING_MINUTES
  if (!manager.deadlines.has(code)) {
    const started = await startMeeting(peer.roomId);
    if (!manager.deadlines.has(code)) {
      const due = new Date(started.getTime() + MEETING_MINUTES * 60_000);
      manager.deadlines.set(code, due);
      scheduleEnd(code, peer.roomId, due);
    }
  }
  const due = manager.deadlines.get(code);

  const existing = manager.members(code).map(peerPublic);
  manager.add(code, peer);

  const [history, iceServers] = await Promise.all([
    loadHistory(peer.roomId, peer.key, peer.isHost),
    fetchIceServers(),
  ]);

  send(peer.ws, {
    type: "joined",
    peer_id: peer.peerId,
    you: { key: peer.key, is_host: peer.isHost },
    peers: existing,
    messages: history,
    settings,
    ice_servers: iceServers,
    ends_at: due ? due.toISOString() : null,
    server_now: new Date().toISOString(),
  });
  manager.broadcast(code, { type: "peer_joined", peer: peerPublic(peer) }, peer.peerId);

  if (peer.isHost) pushWaiting(code);
}

// used when the host admits someone: an error here must never reach the host's socket
export async function letIn(code, peer) {
  if (manager.members(code).length >= MAX_PEERS) {
    refuse(peer, CLOSE.FULL);
    return;
  }
  try {
    await admit(code, peer, manager.settings.get(code));
  } catch (err) {
    console.error("admit failed:", err);
    manager.remove(code, peer.peerId);
  }
}