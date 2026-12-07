import { Router } from "express";
import { prisma } from "../lib/prisma.js";

export const healthRouter = Router();

healthRouter.get("/", async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({
    success: true,
    data: {
      status: "ok",
      service: "greennest-api",
      timestamp: new Date().toISOString(),
    },
  });
});
