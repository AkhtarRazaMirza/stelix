import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import jwt from "jsonwebtoken";

import {
  AppError,
  ValidationError,
  redactSensitiveText,
} from "../errors/app.errors.js";
import { logger } from "../config/logger.js";
import type { AuthRequest } from "./auth.middleware.js";

function getPgErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  const direct = (error as { code?: unknown }).code;
  if (typeof direct === "string") return direct;
  const cause = (error as { cause?: unknown }).cause;
  if (cause && typeof cause === "object" && typeof (cause as { code?: unknown }).code === "string") {
    return (cause as { code: string }).code;
  }
  return undefined;
}

export function errorMiddleware(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  const authReq = req as AuthRequest;

  if (error instanceof AppError) {
    logger.warn(error.message, {
      userId: authReq.userId,
      requestId: authReq.requestId,
      route: req.path,
      code: error.code,
    });

    res.status(error.statusCode).json({
      error: error.message,
      code: error.code,
    });
    return;
  }

  if (error instanceof ZodError) {
    const validationError = new ValidationError(
      error.issues.map((issue) => issue.message).join(", ")
    );

    logger.warn(validationError.message, {
      userId: authReq.userId,
      requestId: authReq.requestId,
      route: req.path,
      code: validationError.code,
    });

    res.status(validationError.statusCode).json({
      error: validationError.message,
      code: validationError.code,
    });
    return;
  }

  if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
    logger.warn("JWT verification failed", {
      requestId: authReq.requestId,
      route: req.path,
      error: error.message,
    });

    res.status(401).json({
      error: "Invalid or expired token",
      code: "INVALID_TOKEN",
    });
    return;
  }

  if (
    error instanceof SyntaxError &&
    "status" in error &&
    (error as { status?: number }).status === 400
  ) {
    logger.warn("Malformed JSON request body", {
      userId: authReq.userId,
      requestId: authReq.requestId,
      route: req.path,
    });

    res.status(400).json({
      error: "Invalid JSON request body",
      code: "VALIDATION_ERROR",
    });
    return;
  }

  const pgCode = getPgErrorCode(error);
  if (pgCode === "42P01" || pgCode === "42703") {
    logger.error("Database schema mismatch (missing table or column)", {
      userId: authReq.userId,
      requestId: authReq.requestId,
      route: req.path,
      pgCode,
      error: redactSensitiveText(
        error instanceof Error ? error.message : "Unknown error"
      ),
      stack:
        error instanceof Error && error.stack
          ? redactSensitiveText(error.stack)
          : undefined,
    });

    res.status(503).json({
      error:
        "Database schema is out of date. Run database migrations before serving requests.",
      code: "DATABASE_MIGRATION_REQUIRED",
    });
    return;
  }

  logger.error("Unhandled server error", {
    userId: authReq.userId,
    requestId: authReq.requestId,
    route: req.path,
    error: redactSensitiveText(
      error instanceof Error ? error.message : "Unknown error"
    ),
    stack:
      error instanceof Error && error.stack
        ? redactSensitiveText(error.stack)
        : undefined,
  });

  res.status(500).json({
    error: "Internal server error",
    code: "INTERNAL_ERROR",
  });
}
