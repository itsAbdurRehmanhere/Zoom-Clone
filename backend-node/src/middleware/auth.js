import mongoose from "mongoose";
import { User } from "../models/User.js";
import { verifyToken } from "../services/token.service.js";

export async function requireAuth(req, res, next) {
  try {
    const [scheme, token] = (req.headers.authorization || "").split(" ");
    if (scheme !== "Bearer" || !token) {
      return res.status(401).json({ detail: "Not authenticated" });
    }

    let payload;
    try {
      payload = verifyToken(token);
    } catch {
      return res.status(401).json({ detail: "Invalid or Expired Token" });
    }

    if (!mongoose.isValidObjectId(payload.sub)) {
      return res.status(401).json({ detail: "Invalid or Expired Token" });
    }
    const user = await User.findById(payload.sub);
    if (!user) return res.status(401).json({ detail: "User not Found" });

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}