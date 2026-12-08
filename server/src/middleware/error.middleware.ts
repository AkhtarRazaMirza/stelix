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

interface PgErrorMeta {
  code: string;
  constraint?: string;
  table?: string;
  column?: string;
}

function getPgErrorMetadata(error: unknown): PgErrorMeta | undefined {
  if (!error || typeof error !== "object") return undefined;
  const direct = error as Record<string, unknown>;
  const cause =
    direct.cause && typeof direct.cause === "object"
      ? (direct.cause as Record<string, unknown>)
      : undefined;
  const source = typeof direct.code === "string" ? direct : cause;
  if (!source || typeof source.code !== "string") return undefined;

  return {
    code: source.code,
    ...(typeof source.constraint === "string" ? { constraint: source.constraint } : {}),
    ...(typeof source.table === "string" ? { table: source.table } : {}),
    ...(typeof source.column === "string" ? { column: source.column } : {}),
  };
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

  const pgMeta = getPgErrorMetadata(error);
  const pgCode = pgMeta?.code;
  if (pgCode === "42P01" || pgCode === "42703" || pgCode === "42704") {
    logger.error("Database schema mismatch (missing table, column, or enum type)", {
      userId: authReq.userId,
      requestId: authReq.requestId,
      route: req.path,
      pgCode,
      table: pgMeta?.table,
      column: pgMeta?.column,
      constraint: pgMeta?.constraint,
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

  if (pgCode === "23503") {
    const isUserFk = Boolean(
      pgMeta?.constraint?.endsWith("_user_id_users_id_fk")
    );
    logger.warn("Database foreign key constraint violation", {
      userId: authReq.userId,
      requestId: authReq.requestId,
      route: req.path,
      pgCode,
      table: pgMeta?.table,
      constraint: pgMeta?.constraint,
      isUserFk,
    });

    if (isUserFk) {
      res.status(401).json({
        error: "Session user record not found. Please sign in again.",
        code: "SESSION_INVALID",
      });
      return;
    }

    res.status(400).json({
      error: "Referenced resource does not exist.",
      code: "FOREIGN_KEY_VIOLATION",
    });
    return;
  }

  if (pgCode === "23505") {
    logger.warn("Database unique constraint violation", {
      userId: authReq.userId,
      requestId: authReq.requestId,
      route: req.path,
      pgCode,
      table: pgMeta?.table,
      constraint: pgMeta?.constraint,
    });

    res.status(409).json({
      error: "Resource already exists",
      code: "CONFLICT",
    });
    return;
  }

  if (pgCode === "23502" || pgCode === "23514" || pgCode === "22P02") {
    logger.warn("Database input or constraint validation error", {
      userId: authReq.userId,
      requestId: authReq.requestId,
      route: req.path,
      pgCode,
      table: pgMeta?.table,
      column: pgMeta?.column,
      constraint: pgMeta?.constraint,
    });

    res.status(400).json({
      error: "Invalid request data",
      code: "VALIDATION_ERROR",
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
