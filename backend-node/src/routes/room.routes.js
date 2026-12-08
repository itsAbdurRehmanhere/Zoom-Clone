import { Router } from "express";
import {
  createRoom,
  getRoom,
  getRoomPublic,
  myRooms,
} from "../controllers/room.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { createRoomSchema } from "../validators/room.schemas.js";

const router = Router();

router.post("/", requireAuth, validate(createRoomSchema), asyncHandler(createRoom));
router.get("/", requireAuth, asyncHandler(myRooms));
router.get("/:code/public", asyncHandler(getRoomPublic));
router.get("/:code", requireAuth, asyncHandler(getRoom));

export default router;