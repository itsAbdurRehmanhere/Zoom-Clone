import express from "express";
import cors from "cors";
import { env } from "./config/env.js";
import authRoutes from "./routes/auth.routes.js";
import roomRoutes from "./routes/room.routes.js";
import iceRoutes from "./routes/ice.routes.js";

export function createApp() {
  const app = express();

  app.use(cors({ origin: env.frontendOrigin }));
  app.use(express.json());

  // Express answers HEAD automatically for GET routes (UptimeRobot uses it)
  app.get("/health", (req, res) => res.json({ status: "ok" }));

  app.use("/auth", authRoutes);
  app.use("/rooms", roomRoutes);
  app.use("/ice-servers", iceRoutes);

  // keep this last: turns thrown errors into JSON
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(err.status || 500).json({ detail: err.message || "Internal Server Error" });
  });

  return app;
}