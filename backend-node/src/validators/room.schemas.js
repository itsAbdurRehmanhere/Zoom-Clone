import { z } from "zod";

export const createRoomSchema = z.object({
  title: z.string().trim().min(1).max(100).default("Untitled meeting"),
  scheduled_at: z.coerce.date().nullable().optional(),
});