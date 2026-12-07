import type { NextFunction, Request, Response } from "express";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { env } from "../config/env.js";
import { ForbiddenError, UnauthorizedError } from "../lib/errors.js";
import { prisma } from "../lib/prisma.js";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: "CUSTOMER" | "ADMIN";
  isActive: boolean;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getJwks() {
  if (!cachedJwks) {
    cachedJwks = createRemoteJWKSet(new URL(env.BETTER_AUTH_JWKS_URL));
  }
  return cachedJwks;
}

export function resetJwksCacheForTests() {
  cachedJwks = null;
}

async function verifyAndLoadUser(token: string): Promise<AuthenticatedUser> {
  let payload: JWTPayload;
  try {
    const verified = await jwtVerify(token, getJwks(), {
      issuer: env.BETTER_AUTH_ISSUER,
      audience: env.BETTER_AUTH_AUDIENCE,
      clockTolerance: 5,
      requiredClaims: ["sub", "exp"],
    });
    payload = verified.payload;
  } catch {
    throw new UnauthorizedError("Invalid or expired authentication token.");
  }

  const userId = payload.sub;
  if (!userId) {
    throw new UnauthorizedError("Token missing subject claim.");
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
    },
  });

  if (!dbUser || !dbUser.isActive) {
    throw new UnauthorizedError("Account is inactive or no longer exists.");
  }

  return dbUser;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return null;
  }
  const token = header.slice("Bearer ".length).trim();
  return token.length > 0 ? token : null;
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    throw new UnauthorizedError("Bearer authentication token is required.");
  }
  req.authUser = await verifyAndLoadUser(token);
  next();
}

export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const token = extractBearerToken(req);
  if (token) {
    try {
      req.authUser = await verifyAndLoadUser(token);
    } catch {
      // Ignore expired/invalid optional token on guest-capable endpoints
    }
  }
  next();
}

export function requireAdmin(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (!req.authUser) {
    throw new UnauthorizedError();
  }
  if (req.authUser.role !== "ADMIN") {
    throw new ForbiddenError("Administrator access required.");
  }
  next();
}
