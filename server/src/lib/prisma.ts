import { createPrismaClient, type PrismaClient } from "@greennest/database";
import type pg from "pg";
import { env } from "../config/env.js";

const globalForServerPrisma = globalThis as unknown as {
  serverPrisma?: PrismaClient;
  serverPool?: pg.Pool;
};

function initServerDatabase(): { prisma: PrismaClient; pool: pg.Pool } {
  if (globalForServerPrisma.serverPrisma && globalForServerPrisma.serverPool) {
    return {
      prisma: globalForServerPrisma.serverPrisma,
      pool: globalForServerPrisma.serverPool,
    };
  }
  const db = createPrismaClient({
    connectionString: env.DATABASE_URL,
    maxPoolSize: env.NODE_ENV === "production" ? 15 : 10,
  });
  if (env.NODE_ENV !== "production") {
    globalForServerPrisma.serverPrisma = db.prisma;
    globalForServerPrisma.serverPool = db.pool;
  }
  return db;
}

const { prisma, pool } = initServerDatabase();

export { prisma, pool };
