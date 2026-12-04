import { describe, expect, it, vi, beforeEach } from "vitest";
import type { Response, NextFunction } from "express";
import { z } from "zod";

import {
  verifyAccessToken,
  requireUserId,
  type AuthRequest,
} from "../middleware/auth.middleware.js";
import { errorMiddleware } from "../middleware/error.middleware.js";
import {
  UnauthorizedError,
  ForbiddenError,
  ValidationError,
  NotFoundError,
  TooManyRequestsError,
} from "../errors/app.errors.js";
import { TokenService } from "../config/jwt.js";

const tokenService = new TokenService();

describe("auth middleware", () => {
  let mockRes: Partial<Response>;
  let next: NextFunction;

  beforeEach(() => {
    mockRes = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };
    next = vi.fn();
  });

  describe("verifyAccessToken", () => {
    it("calls next with UnauthorizedError when no cookie is present", () => {
      const req = {
        cookies: {},
      } as unknown as AuthRequest;

      verifyAccessToken(req, mockRes as Response, next);

      expect(next).toHaveBeenCalledWith(expect.any(UnauthorizedError));
      expect((next as any).mock.calls[0][0].message).toBe("No access token provided");
    });

    it("calls next with UnauthorizedError when token is invalid", () => {
      const req = {
        cookies: { accessToken: "invalid-token" },
      } as unknown as AuthRequest;

      verifyAccessToken(req, mockRes as Response, next);

      expect(next).toHaveBeenCalledWith(expect.any(UnauthorizedError));
    });

    it("attaches userId to req and calls next() with valid token", () => {
      const validToken = tokenService.generateAccessToken("user-123");
      const req = {
        cookies: { accessToken: validToken },
      } as unknown as AuthRequest;

      verifyAccessToken(req, mockRes as Response, next);

      expect(req.userId).toBe("user-123");
      expect(next).toHaveBeenCalledWith();
    });
  });

  describe("requireUserId", () => {
    it("calls next with UnauthorizedError if req.userId is undefined", () => {
      const req = {} as AuthRequest;

      requireUserId(req, mockRes as Response, next);

      expect(next).toHaveBeenCalledWith(expect.any(UnauthorizedError));
      expect((next as any).mock.calls[0][0].message).toBe("User context is required");
    });

    it("calls next() without error if req.userId is present", () => {
      const req = { userId: "user-456" } as AuthRequest;

      requireUserId(req, mockRes as Response, next);

      expect(next).toHaveBeenCalledWith();
    });
  });
});

describe("errorMiddleware", () => {
  let mockRes: {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
  };
  const mockReq = {
    path: "/api/test",
    requestId: "req-test-1",
  } as unknown as AuthRequest;
  const next: NextFunction = vi.fn();

  beforeEach(() => {
    mockRes = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };
  });

  it("handles AppError subclasses with correct statusCode and JSON payload", () => {
    const error = new NotFoundError("Resource not found");

    errorMiddleware(error, mockReq as any, mockRes as any, next);

    expect(mockRes.status).toHaveBeenCalledWith(404);
    expect(mockRes.json).toHaveBeenCalledWith({
      error: "Resource not found",
      code: "NOT_FOUND",
    });
  });

  it("handles ForbiddenError with 403", () => {
    const error = new ForbiddenError("Access denied");

    errorMiddleware(error, mockReq as any, mockRes as any, next);

    expect(mockRes.status).toHaveBeenCalledWith(403);
    expect(mockRes.json).toHaveBeenCalledWith({
      error: "Access denied",
      code: "FORBIDDEN",
    });
  });

  it("handles TooManyRequestsError with 429", () => {
    const error = new TooManyRequestsError();

    errorMiddleware(error, mockReq as any, mockRes as any, next);

    expect(mockRes.status).toHaveBeenCalledWith(429);
    expect(mockRes.json).toHaveBeenCalledWith({
      error: "Too many requests",
      code: "TOO_MANY_REQUESTS",
    });
  });

  it("handles ZodError by formatting issues and returning 400", () => {
    const schema = z.object({
      email: z.string().email("Invalid email"),
      count: z.number().min(1, "Must be at least 1"),
    });

    const parseResult = schema.safeParse({ email: "not-an-email", count: 0 });
    expect(parseResult.success).toBe(false);

    if (!parseResult.success) {
      errorMiddleware(parseResult.error, mockReq as any, mockRes as any, next);

      expect(mockRes.status).toHaveBeenCalledWith(400);
      expect(mockRes.json).toHaveBeenCalledWith({
        error: "Invalid email, Must be at least 1",
        code: "VALIDATION_ERROR",
      });
    }
  });

  it("sanitizes unexpected internal errors to generic 500 without leaking stack traces", () => {
    const internalError = new Error("Database connection pool timeout at secret host pg.internal:5432");

    errorMiddleware(internalError, mockReq as any, mockRes as any, next);

    expect(mockRes.status).toHaveBeenCalledWith(500);
    expect(mockRes.json).toHaveBeenCalledWith({
      error: "Internal server error",
      code: "INTERNAL_ERROR",
    });
  });
});
