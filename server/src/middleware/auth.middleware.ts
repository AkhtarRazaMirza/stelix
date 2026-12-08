import type { Request, Response, NextFunction } from "express";
import { TokenService } from "../config/jwt.js";
import { UnauthorizedError } from "../errors/app.errors.js";
import { logger } from "../config/logger.js";
import type { RequestWithContext } from "./request-id.middleware.js";

export interface AuthRequest extends RequestWithContext {
  userId?: string;
}

const tokenService = new TokenService();

export function countAccessTokenCookies(cookieHeader: string | undefined): number {
  if (!cookieHeader) return 0;
  let count = 0;
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    if (part.slice(0, eqIdx).trim() === "accessToken") {
      count += 1;
    }
  }
  return count;
}

export function verifyAccessToken(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) {
  try {
    const duplicateCount = countAccessTokenCookies(req.headers?.cookie);
    if (duplicateCount > 1) {
      logger.warn("Multiple accessToken cookies received on request", {
        requestId: req.requestId,
        route: req.path,
        cookieCount: duplicateCount,
      });
    }

    const token = req.cookies.accessToken;
    if (!token) {
      throw new UnauthorizedError("No access token provided");
    }

    const decoded = tokenService.verifyAccessToken(token);
    const resolvedUserId =
      typeof decoded.userId === "string" && decoded.userId.length > 0
        ? decoded.userId
        : typeof decoded.sub === "string" && decoded.sub.length > 0
          ? decoded.sub
          : undefined;
    if (!resolvedUserId) {
      throw new UnauthorizedError("Invalid access token subject");
    }
    req.userId = resolvedUserId;
    next();
  } catch (error) {
    next(
      error instanceof UnauthorizedError
        ? error
        : new UnauthorizedError("Unauthorized")
    );
  }
}

export function requireUserId(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) {
  if (!req.userId) {
    next(new UnauthorizedError("User context is required"));
    return;
  }

  next();
}
