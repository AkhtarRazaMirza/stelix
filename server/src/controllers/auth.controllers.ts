import { AuthService } from "../services/auth.service.js";
import type { Request, Response } from "express";
import type { AuthRequest } from "../middleware/auth.middleware.js";
import {
  UnauthorizedError,
  NotFoundError,
  ValidationError,
  redactEmail,
} from "../errors/app.errors.js";
import { countAccessTokenCookies } from "../middleware/auth.middleware.js";
import { logger } from "../config/logger.js";

const authService = new AuthService();

function setAuthNoStoreHeaders(res: Response) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  res.vary("Cookie");
}

export class AuthController {
  public async createUserWithEmailAndPassword(req: Request, res: Response) {
    logger.info("POST /api/auth/register", {
      requestId: (req as AuthRequest).requestId,
      route: req.path,
    });

    const result = await authService.createUserWithEmailPassword(req.body);

    setAuthNoStoreHeaders(res);
    if (result.accessToken) {
      authService.setAuthCookies(res, result.accessToken);
    }

    res.status(201).json({
      user: result.user,
    });
  }

  public async verifyEmail(req: Request, res: Response) {
    logger.info("GET /api/auth/verify-email", {
      requestId: (req as AuthRequest).requestId,
      route: req.path,
    });

    const token = req.query.token;

    if (typeof token !== "string") {
      throw new ValidationError("Verification token is required");
    }

    await authService.verifyEmail(token);

    res.status(200).json({ message: "Email verified successfully" });
  }

  public async loginUserWithEmailAndPassword(req: Request, res: Response) {
    logger.info("POST /api/auth/login", {
      requestId: (req as AuthRequest).requestId,
      route: req.path,
    });

    const result = await authService.loginUserWithEmailPassword(req.body);

    setAuthNoStoreHeaders(res);
    authService.setAuthCookies(res, result.accessToken);

    res.status(200).json({
      user: result.user,
    });
  }

  public async getCurrentUser(req: AuthRequest, res: Response) {
    setAuthNoStoreHeaders(res);

    if (!req.userId) {
      throw new UnauthorizedError("User ID not found in token");
    }

    const user = await authService.getUserById(req.userId);
    if (!user) {
      logger.warn("GET /api/auth/me resolved unknown userId", {
        userId: req.userId,
        requestId: req.requestId,
        route: req.path,
      });
      authService.clearAuthCookies(res);
      throw new UnauthorizedError("Session is no longer valid. Please sign in again.");
    }

    logger.info("GET /api/auth/me", {
      userId: user.id,
      redactedEmail: redactEmail(user.email),
      duplicateAccessTokenCookies: countAccessTokenCookies(req.headers?.cookie) > 1,
      requestId: req.requestId,
      route: req.path,
    });

    res.status(200).json({
      user: {
        id: user.id,
        full_name: user.fullName,
        email: user.email,
        created_at: user.createdAt,
      },
    });
  }

  public async updateUserProfile(req: AuthRequest, res: Response) {
    logger.info("PUT /api/auth/update-profile", {
      userId: req.userId,
      requestId: req.requestId,
      route: req.path,
    });

    if (!req.userId) {
      throw new UnauthorizedError("User ID not found in token");
    }

    const result = await authService.updateUserProfile(req.userId, req.body);

    res.status(200).json({
      result,
    });
  }

  public async forgotPassword(req: Request, res: Response) {
    logger.info("POST /api/auth/forgot-password", {
      requestId: (req as AuthRequest).requestId,
      route: req.path,
    });

    const result = await authService.forgotPassword(req.body);

    res.status(200).json(result);
  }

  public async resetPassword(req: Request, res: Response) {
    logger.info("POST /api/auth/reset-password", {
      requestId: (req as AuthRequest).requestId,
      route: req.path,
    });

    const result = await authService.resetPassword(req.body);

    res.status(200).json(result);
  }

  public async loginUserWithGoogle(req: Request, res: Response) {
    logger.info("POST /api/auth/google", {
      requestId: (req as AuthRequest).requestId,
      route: req.path,
      duplicateAccessTokenCookies: countAccessTokenCookies(req.headers?.cookie) > 1,
    });

    const result = await authService.loginUserWithGoogle(req.body);

    setAuthNoStoreHeaders(res);
    authService.setAuthCookies(res, result.accessToken);

    res.status(200).json({
      user: result.user,
    });
  }

  public async logout(req: AuthRequest, res: Response) {
    logger.info("POST /api/auth/logout", {
      userId: req.userId ?? null,
      hadAccessCookie: Boolean(req.cookies?.accessToken),
      duplicateAccessTokenCookies: countAccessTokenCookies(req.headers?.cookie) > 1,
      requestId: req.requestId,
      route: req.path,
    });

    setAuthNoStoreHeaders(res);
    await authService.logoutUser(res);
    res.status(200).json({ message: "Logged out successfully" });
  }
}
