import { manager } from "../ConnectionManager.js";

export function handleState({ code, peer, msg, settings }) {
  const allowMic = peer.isHost || settings.audience_mic;
  const allowCam = peer.isHost || settings.audience_cam;

  manager.broadcast(
    code,
    {
      type: "peer_state",
      peer_id: peer.peerId,
      micOn: Boolean(msg.micOn ?? true) && allowMic,
      camOn: Boolean(msg.camOn ?? true) && allowCam,
    },
    peer.peerId,
  );
}