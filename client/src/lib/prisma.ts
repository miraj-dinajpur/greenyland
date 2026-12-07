import { createPrismaClient, type PrismaClient } from "@greennest/database";
import type pg from "pg";
import { serverEnv } from "./env";

const globalForClientPrisma = globalThis as unknown as {
  clientPrisma?: PrismaClient;
  clientPool?: pg.Pool;
};

function getClientDatabase(): { prisma: PrismaClient; pool: pg.Pool } {
  if (globalForClientPrisma.clientPrisma && globalForClientPrisma.clientPool) {
    return {
      prisma: globalForClientPrisma.clientPrisma,
      pool: globalForClientPrisma.clientPool,
    };
  }
  const db = createPrismaClient({
    connectionString: serverEnv.DATABASE_URL,
    maxPoolSize: serverEnv.NODE_ENV === "production" ? 5 : 2,
  });
  if (serverEnv.NODE_ENV !== "production") {
    globalForClientPrisma.clientPrisma = db.prisma;
    globalForClientPrisma.clientPool = db.pool;
  }
  return db;
}

const { prisma } = getClientDatabase();

export { prisma };
