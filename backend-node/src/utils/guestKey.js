import { createHash } from "crypto";

export const GUEST_ID_RE = /^[A-Za-z0-9-]{8,64}$/;

export const guestKey = (raw) =>
  "g:" + createHash("sha256").update(raw).digest("hex").slice(0, 16);