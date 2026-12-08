import http from "http";
import { env } from "./config/env.js";
import { connectDb } from "./config/db.js";
import { createApp } from "./app.js";
import { attachWebSocket } from "./ws/index.js";

async function main() {
  await connectDb();
  const server = http.createServer(createApp());
  attachWebSocket(server);
  server.listen(env.port, () => console.log(`Server running on port ${env.port}`));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});