import { Router } from "express";
import { newsletterSchema } from "@greennest/shared";
import { prisma } from "../lib/prisma.js";
import { publicWriteLimiter } from "../middleware/rate-limit.js";
import { validateBody } from "../middleware/validate.js";

export const newsletterRouter = Router();

newsletterRouter.post(
  "/",
  publicWriteLimiter,
  validateBody(newsletterSchema),
  async (req, res) => {
    const { email } = req.body as ReturnType<typeof newsletterSchema.parse>;

    await prisma.newsletterSubscriber.upsert({
      where: { email: email.toLowerCase() },
      update: { isActive: true },
      create: { email: email.toLowerCase() },
    });

    res.status(201).json({
      success: true,
      data: { subscribed: true },
    });
  },
);
