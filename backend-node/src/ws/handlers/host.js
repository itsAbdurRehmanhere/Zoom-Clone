import { Room } from "../../models/Room.js";
import { manager } from "../ConnectionManager.js";
import { CLOSE } from "../closeCodes.js";
import { letIn, pushWaiting, refuse } from "../lifecycle.js";

// wire name (what the frontend sends) -> database field
const DB_FIELD = {
  locked: "locked",
  chat_enabled: "chatEnabled",
  audience_mic: "audienceMic",
  audience_cam: "audienceCam",
};

export async function handleHost({ code, msg, settings, roomId }) {
  if (msg.action === "kick") {
    manager.kick(code, String(msg.peer_id ?? ""));
    return;
  }

  if (msg.action === "settings") {
    const changes = {};
    for (const key of Object.keys(DB_FIELD)) {
      if (key in msg) changes[key] = Boolean(msg[key]);
    }
    if (Object.keys(changes).length === 0) return;

    Object.assign(settings, changes);
    const dbChanges = Object.fromEntries(
      Object.entries(changes).map(([key, value]) => [DB_FIELD[key], value]),
    );
    await Room.updateOne({ _id: roomId }, { $set: dbChanges });
    manager.broadcast(code, { type: "room_settings", settings });

    // turning the waiting room off lets everyone waiting in
    if (changes.locked === false) {
      for (const waiter of manager.waitingPeers(code)) {
        manager.popWaiting(code, waiter.peerId);
        await letIn(code, waiter);
      }
      pushWaiting(code);
    }
    return;
  }

  if (msg.action === "admit" || msg.action === "deny") {
    const target = manager.popWaiting(code, String(msg.peer_id ?? ""));
    if (!target) return;
    if (msg.action === "admit") await letIn(code, target);
    else refuse(target, CLOSE.DENIED);
    pushWaiting(code);
  }
}