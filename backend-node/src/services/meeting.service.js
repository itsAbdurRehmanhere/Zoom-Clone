import { env } from "../config/env.js";
import { Room } from "../models/Room.js";

export const MEETING_MINUTES = env.meetingMinutes;

export function endsAt(room) {
  if (!room.startedAt) return null;
  return new Date(room.startedAt.getTime() + MEETING_MINUTES * 60_000);
}

export function isEnded(room) {
  if (room.endedAt) return true;
  const end = endsAt(room);
  return end !== null && Date.now() >= end.getTime();
}

// stamps the start time the first time anyone gets in; later calls just read it
export async function startMeeting(roomId) {
  const started = await Room.findOneAndUpdate(
    { _id: roomId, startedAt: null },
    { $set: { startedAt: new Date() } },
    { new: true },
  );
  if (started) return started.startedAt;
  return (await Room.findById(roomId)).startedAt;
}

export async function markEnded(roomId) {
  await Room.updateOne({ _id: roomId, endedAt: null }, { $set: { endedAt: new Date() } });
}