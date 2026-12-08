import { manager } from "../ConnectionManager.js";

export function handleRelay({ code, peer, msg }) {
  manager.sendTo(code, String(msg.to ?? ""), { ...msg, from: peer.peerId });
}