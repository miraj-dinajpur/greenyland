import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { pool, prisma } from "./lib/prisma.js";
import { expireOverdueReservations } from "./services/inventory.service.js";

const app = createApp();

const EXPIRY_INTERVAL_MS = 2 * 60 * 1000;
let expiryTimer: ReturnType<typeof setInterval> | null = null;

if (env.NODE_ENV !== "test") {
  expiryTimer = setInterval(() => {
    void expireOverdueReservations().catch((err) => {
      console.error(
        "Reservation expiry sweep error:",
        err instanceof Error ? err.message : "Unknown error",
      );
    });
  }, EXPIRY_INTERVAL_MS);
}

const server = app.listen(env.PORT, () => {
  console.log(`GreenNest Express API listening on http://localhost:${env.PORT}`);
});

async function shutdown() {
  if (expiryTimer) clearInterval(expiryTimer);
  server.close(async () => {
    await prisma.$disconnect();
    await pool.end();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
