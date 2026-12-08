import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
  {
    roomId: { type: mongoose.Schema.Types.ObjectId, ref: "Room", required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    senderKey: { type: String, required: true },
    senderName: { type: String, required: true },
    text: { type: String, required: true, maxlength: 2000 },
    privateToHost: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const Message = mongoose.model("Message", messageSchema);