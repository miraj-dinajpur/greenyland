import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { PrismaClient } from "./generated/prisma/client.js";

export interface CreatePrismaClientOptions {
  connectionString: string;
  maxPoolSize?: number;
}

export function createPrismaClient({
  connectionString,
  maxPoolSize = 10,
}: CreatePrismaClientOptions): { prisma: PrismaClient; pool: pg.Pool } {
  const pool = new pg.Pool({
    connectionString,
    max: maxPoolSize,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });

  // Prevent unhandled pool error events when an idle DB connection closes
  pool.on("error", (err) => {
    console.warn("[pg.Pool] Idle client error (will reconnect automatically):", err.message);
  });

  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });
  return { prisma, pool };
}
