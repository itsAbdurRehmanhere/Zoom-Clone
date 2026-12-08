import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { fetchIceServers } from "../services/ice.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();

router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await fetchIceServers());
  }),
);

export default router;