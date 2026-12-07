import crypto from "node:crypto";
import type { Request, Response } from "express";
import { env } from "../config/env.js";

export const GUEST_CART_COOKIE_NAME = "gn_guest_cart";
const GUEST_CART_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export function hashGuestToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function getGuestTokenHash(req: Request): string | null {
  const rawToken = req.cookies?.[GUEST_CART_COOKIE_NAME];
  if (typeof rawToken !== "string" || rawToken.length < 32) {
    return null;
  }
  return hashGuestToken(rawToken);
}

export function issueGuestCartCookie(res: Response): string {
  const rawToken = crypto.randomBytes(32).toString("hex");
  res.cookie(GUEST_CART_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: GUEST_CART_MAX_AGE_MS,
  });
  return hashGuestToken(rawToken);
}

export function clearGuestCartCookie(res: Response): void {
  res.clearCookie(GUEST_CART_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
  });
}
