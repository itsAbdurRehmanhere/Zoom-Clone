import { endsAt, isEnded } from "../services/meeting.service.js";

const iso = (date) => (date ? date.toISOString() : null);

export function serializeRoomPublic(room) {
  return {
    code: room.code,
    title: room.title,
    locked: room.locked,
    scheduled_at: iso(room.scheduledAt),
    started_at: iso(room.startedAt),
    ended_at: iso(room.endedAt),
    ended: isEnded(room),
    ends_at: iso(endsAt(room)),
  };
}

export function serializeRoom(room) {
  return {
    ...serializeRoomPublic(room),
    id: room._id.toString(),
    host_id: room.hostId.toString(),
    created_at: iso(room.createdAt),
    chat_enabled: room.chatEnabled,
    audience_mic: room.audienceMic,
    audience_cam: room.audienceCam,
  };
}