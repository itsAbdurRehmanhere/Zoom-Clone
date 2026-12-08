import { Room } from "../models/Room.js";
import { serializeRoom, serializeRoomPublic } from "../serializers/room.serializer.js";
import { generateRoomCode } from "../utils/roomCode.js";

export async function createRoom(req, res) {
  const { title, scheduled_at } = req.body;

  if (scheduled_at && scheduled_at.getTime() < Date.now() - 60_000) {
    return res.status(400).json({ detail: "Scheduled time must be in the future" });
  }

  // codes are random, so a clash is very unlikely: retry a few times if the unique index complains
  let room = null;
  for (let i = 0; i < 5 && !room; i++) {
    try {
      room = await Room.create({
        code: generateRoomCode(),
        title,
        hostId: req.user._id,
        scheduledAt: scheduled_at ?? null,
      });
    } catch (err) {
      if (err.code !== 11000) throw err;
    }
  }
  if (!room) throw new Error("Could not generate a meeting code");

  res.status(201).json(serializeRoom(room));
}

export async function myRooms(req, res) {
  const rooms = await Room.find({ hostId: req.user._id }).sort({ createdAt: -1 });
  res.json(rooms.map(serializeRoom));
}

export async function getRoom(req, res) {
  const room = await Room.findOne({ code: req.params.code });
  if (!room) return res.status(404).json({ detail: "Meeting not found" });
  res.json(serializeRoom(room));
}

// no login needed: the Lobby uses this for guests
export async function getRoomPublic(req, res) {
  const room = await Room.findOne({ code: req.params.code });
  if (!room) return res.status(404).json({ detail: "Meeting not found" });
  res.json(serializeRoomPublic(room));
}