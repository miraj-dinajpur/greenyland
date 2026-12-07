import crypto from "node:crypto";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { errorHandler } from "./lib/errors.js";
import { accountRouter } from "./routes/account.routes.js";
import { adminRouter } from "./routes/admin.routes.js";
import { cartRouter } from "./routes/cart.routes.js";
import { catalogRouter } from "./routes/catalog.routes.js";
import { checkoutRouter } from "./routes/checkout.routes.js";
import { healthRouter } from "./routes/health.routes.js";
import { newsletterRouter } from "./routes/newsletter.routes.js";
import { ordersRouter } from "./routes/orders.routes.js";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  app.use((req, _res, next) => {
    if (!req.headers["x-request-id"]) {
      req.headers["x-request-id"] = crypto.randomUUID();
    }
    next();
  });

  app.use(helmet());
  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "1mb" }));

  app.use("/api/health", healthRouter);
  app.use("/api/catalog", catalogRouter);
  app.use("/api/cart", cartRouter);
  app.use("/api/account", accountRouter);
  app.use("/api/checkout", checkoutRouter);
  app.use("/api/orders", ordersRouter);
  app.use("/api/newsletter", newsletterRouter);
  app.use("/api/admin", adminRouter);

  app.use((_req, res) => {
    res.status(404).json({
      success: false,
      error: {
        code: "NOT_FOUND",
        message: "API route not found.",
      },
    });
  });

  app.use(errorHandler);

  return app;
}
