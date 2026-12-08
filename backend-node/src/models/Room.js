import mongoose from "mongoose";

const roomSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    title: { type: String, default: "Untitled meeting", trim: true, maxlength: 100 },
    hostId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    scheduledAt: { type: Date, default: null },
    startedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    locked: { type: Boolean, default: false },
    chatEnabled: { type: Boolean, default: true },
    audienceMic: { type: Boolean, default: true },
    audienceCam: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const Room = mongoose.model("Room", roomSchema);