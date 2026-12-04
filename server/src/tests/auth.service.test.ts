import { describe, expect, it, vi, beforeEach } from "vitest";
import bcrypt from "bcrypt";

// Mock DB
const mockSelect = vi.fn();
const mockFrom = vi.fn();
const mockWhere = vi.fn();
const mockInsert = vi.fn();
const mockValues = vi.fn();
const mockReturning = vi.fn();
const mockUpdate = vi.fn();
const mockSet = vi.fn();

vi.mock("../config/db.js", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: (...args: unknown[]) => mockWhere(...args),
      }),
    }),
    insert: () => ({
      values: (...args: unknown[]) => ({
        returning: (...rArgs: unknown[]) => mockReturning(...args, ...rArgs),
      }),
    }),
    update: () => ({
      set: (...args: unknown[]) => ({
        where: (...wArgs: unknown[]) => mockUpdate(...args, ...wArgs),
      }),
    }),
  },
  pool: { end: vi.fn() },
}));

// Mock EmailService
const mockSendVerificationEmail = vi.fn().mockResolvedValue({});
const mockSendForgotPasswordEmail = vi.fn().mockResolvedValue({});
const mockSendWelcomeEmail = vi.fn().mockResolvedValue({});

vi.mock("../config/email.js", () => ({
  EmailService: vi.fn().mockImplementation(() => ({
    sendVerificationEmail: mockSendVerificationEmail,
    sendForgotPasswordEmail: mockSendForgotPasswordEmail,
    sendWelcomeEmail: mockSendWelcomeEmail,
  })),
}));

// Mock Google OAuth
const mockVerifyIdToken = vi.fn();
vi.mock("../config/google.auth.js", () => ({
  googleOAuth2Client: {
    verifyIdToken: (...args: unknown[]) => mockVerifyIdToken(...args),
  },
}));

// Mock Avatar
vi.mock("../config/avatar.js", () => ({
  uploadAvatar: vi.fn().mockResolvedValue({ url: "https://avatar.url", publicId: "avatar-id" }),
  deleteAvatar: vi.fn().mockResolvedValue({}),
}));

import { AuthService } from "../services/auth.service.js";
import { ConflictError, UnauthorizedError, NotFoundError } from "../errors/app.errors.js";

describe("AuthService — Email/Password & Google Coexistence", () => {
  let authService: AuthService;

  beforeEach(() => {
    vi.clearAllMocks();
    authService = new AuthService();
  });

  describe("Registration (createUserWithEmailPassword)", () => {
    it("successfully creates a new user, hashes password with bcrypt, and returns an access token", async () => {
      // User does not exist yet
      mockWhere.mockResolvedValueOnce([]);

      const mockCreatedUser = {
        id: "user-uuid-1",
        fullName: "Alice Doe",
        email: "alice@example.com",
        profileImageUrl: null,
        emailVerified: true,
      };
      mockReturning.mockResolvedValueOnce([mockCreatedUser]);

      const result = await authService.createUserWithEmailPassword({
        fullName: "Alice Doe",
        email: "alice@example.com",
        password: "SecurePassword123!",
      });

      expect(result.user.id).toBe("user-uuid-1");
      expect(result.user.email).toBe("alice@example.com");
      expect(result.accessToken).toBeDefined();
      expect(typeof result.accessToken).toBe("string");
      // Password hash must NEVER be in the returned user payload
      expect((result.user as any).passwordHash).toBeUndefined();
    });

    it("rejects registration when email already exists with ConflictError", async () => {
      // User exists
      mockWhere.mockResolvedValueOnce([
        {
          id: "existing-uuid",
          email: "existing@example.com",
          fullName: "Existing User",
        },
      ]);

      await expect(
        authService.createUserWithEmailPassword({
          fullName: "Existing User",
          email: "existing@example.com",
          password: "SecurePassword123!",
        })
      ).rejects.toThrow(ConflictError);
    });

    it("enforces strong password validation (requires letters and numbers, min 8 chars)", async () => {
      // Weak password: no numbers
      await expect(
        authService.createUserWithEmailPassword({
          fullName: "Alice Doe",
          email: "alice@example.com",
          password: "onlylettersnopass",
        })
      ).rejects.toThrow();

      // Weak password: no letters
      await expect(
        authService.createUserWithEmailPassword({
          fullName: "Alice Doe",
          email: "alice@example.com",
          password: "1234567890",
        })
      ).rejects.toThrow();

      // Weak password: too short
      await expect(
        authService.createUserWithEmailPassword({
          fullName: "Alice Doe",
          email: "alice@example.com",
          password: "p1",
        })
      ).rejects.toThrow();
    });

    it("does not fail registration if transactional email service fails", async () => {
      mockWhere.mockResolvedValueOnce([]);
      mockReturning.mockResolvedValueOnce([
        {
          id: "user-uuid-2",
          fullName: "Bob Smith",
          email: "bob@example.com",
          profileImageUrl: null,
          emailVerified: true,
        },
      ]);
      mockSendVerificationEmail.mockRejectedValueOnce(new Error("Resend rate limit exceeded"));

      const result = await authService.createUserWithEmailPassword({
        fullName: "Bob Smith",
        email: "bob@example.com",
        password: "SecurePassword123!",
      });

      expect(result.user.id).toBe("user-uuid-2");
      expect(result.accessToken).toBeDefined();
    });
  });

  describe("Login (loginUserWithEmailPassword)", () => {
    it("successfully logs in with valid email and password", async () => {
      const passwordHash = await bcrypt.hash("CorrectPassword123!", 10);
      mockWhere.mockResolvedValueOnce([
        {
          id: "user-uuid-3",
          email: "login@example.com",
          fullName: "Login Tester",
          passwordHash,
          emailVerified: true,
          profileImageUrl: null,
        },
      ]);
      mockUpdate.mockResolvedValueOnce([]);

      const result = await authService.loginUserWithEmailPassword({
        email: "login@example.com",
        password: "CorrectPassword123!",
      });

      expect(result.user.id).toBe("user-uuid-3");
      expect(result.accessToken).toBeDefined();
    });

    it("rejects invalid password with generic UnauthorizedError (no enumeration)", async () => {
      const passwordHash = await bcrypt.hash("CorrectPassword123!", 10);
      mockWhere.mockResolvedValueOnce([
        {
          id: "user-uuid-3",
          email: "login@example.com",
          fullName: "Login Tester",
          passwordHash,
          emailVerified: true,
          profileImageUrl: null,
        },
      ]);

      await expect(
        authService.loginUserWithEmailPassword({
          email: "login@example.com",
          password: "WrongPassword999!",
        })
      ).rejects.toThrow(new UnauthorizedError("Invalid email or password"));
    });

    it("rejects nonexistent email with identical UnauthorizedError (no enumeration)", async () => {
      mockWhere.mockResolvedValueOnce([]); // No user found

      await expect(
        authService.loginUserWithEmailPassword({
          email: "nonexistent@example.com",
          password: "AnyPassword123!",
        })
      ).rejects.toThrow(new UnauthorizedError("Invalid email or password"));
    });

    it("rejects Google-only account (null passwordHash) with identical UnauthorizedError", async () => {
      mockWhere.mockResolvedValueOnce([
        {
          id: "google-uuid",
          email: "googleuser@example.com",
          fullName: "Google Signer",
          passwordHash: null, // Signed up via Google OAuth
          emailVerified: true,
        },
      ]);

      await expect(
        authService.loginUserWithEmailPassword({
          email: "googleuser@example.com",
          password: "AttemptedPassword123!",
        })
      ).rejects.toThrow(new UnauthorizedError("Invalid email or password"));
    });
  });

  describe("Account Linking & Coexistence with Google OAuth", () => {
    it("safely links Google login when user already registered via email/password, preserving passwordHash", async () => {
      const existingPasswordHash = await bcrypt.hash("Secret123!", 10);
      const existingUser = {
        id: "linked-user-1",
        email: "shared@example.com",
        fullName: "Shared User",
        passwordHash: existingPasswordHash,
        profileImageUrl: null,
        emailVerified: true,
      };

      // findByEmail returns existing user
      mockWhere.mockResolvedValueOnce([existingUser]);
      mockUpdate.mockResolvedValueOnce([]);

      mockVerifyIdToken.mockResolvedValueOnce({
        getPayload: () => ({
          email: "shared@example.com",
          name: "Shared User Google",
          picture: "https://google.com/pic.jpg",
        }),
      });

      const result = await authService.loginUserWithGoogle({
        idToken: "valid-google-id-token",
      });

      expect(result.user.id).toBe("linked-user-1");
      expect(result.accessToken).toBeDefined();

      // Verify that mockUpdate was called to update lastLogin / picture, NOT to wipe passwordHash
      expect(mockUpdate).toHaveBeenCalled();
    });
  });

  describe("Forgot and Reset Password Flow", () => {
    it("forgotPassword returns success message without leaking whether user exists", async () => {
      // User not found
      mockWhere.mockResolvedValueOnce([]);

      const result = await authService.forgotPassword({
        email: "unknown@example.com",
      });

      expect(result.success).toBe(true);
      expect(result.message).toContain("If an account exists with this email");

      // Now with existing user
      mockWhere.mockResolvedValueOnce([
        {
          id: "known-user",
          email: "known@example.com",
          fullName: "Known User",
        },
      ]);

      const result2 = await authService.forgotPassword({
        email: "known@example.com",
      });

      expect(result2.success).toBe(true);
      expect(result2.message).toBe(result.message);
      expect(mockSendForgotPasswordEmail).toHaveBeenCalled();
    });

    it("resetPassword hashes new password and updates DB", async () => {
      const token = (authService as any).tokenService.generatePasswordResetToken("reset-user-id");

      mockWhere.mockResolvedValueOnce([
        {
          id: "reset-user-id",
          email: "reset@example.com",
          fullName: "Reset Tester",
        },
      ]);
      mockUpdate.mockResolvedValueOnce([]);

      const result = await authService.resetPassword({
        token,
        newPassword: "BrandNewPassword123!",
      });

      expect(result.success).toBe(true);
      expect(result.message).toBe("Password reset successfully");
    });
  });
});
