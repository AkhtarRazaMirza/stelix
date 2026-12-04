import { describe, expect, it, vi } from "vitest";
import { createCipheriv, randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";

import { createEnv } from "../env.js";
import { getPgSslConfig } from "../config/ssl.js";
import { isTransientStartupError, retryWithBackoff } from "../config/startup.js";
import { canDecryptCorsairDek } from "../config/corsair.bootstrap.js";
import { errorMiddleware } from "../middleware/error.middleware.js";

const scryptAsync = promisify(scrypt);

async function makeCorsairDek(kek: string): Promise<string> {
  const dek = randomBytes(32).toString("base64");
  const salt = randomBytes(16);
  const key = (await scryptAsync(kek, salt, 32)) as Buffer;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
  const encrypted = Buffer.concat([cipher.update(dek, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    salt.toString("base64"),
    iv.toString("base64"),
    tag.toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

describe("Startup & Crash Resilience", () => {
  describe("createEnv", () => {
    const validBaseEnv: NodeJS.ProcessEnv = {
      DATABASE_URL: "postgres://postgres:postgres@localhost:5432/stelix",
      JWT_ACCESS_TOKEN_SECRET: "access-secret",
      JWT_ACCESS_TOKEN_EXPIRES_IN: "7d",
      JWT_EMAIL_VARIFICATION_TOKEN_SECRET: "email-secret",
      JWT_EMAIL_VARIFICATION_TOKEN_EXPIRES_IN: "1h",
      JWT_PASSWORD_RESET_SECRET: "reset-secret",
      JWT_PASSWORD_RESET_EXPIRES_IN: "1h",
      APP_URL: "http://localhost:3000",
      CORS_ORIGIN: "http://localhost:3000",
      CORSAIR_KEK: "test-kek-value",
    };

    it("boots cleanly when optional integration credentials are omitted", () => {
      const parsed = createEnv(validBaseEnv);
      expect(parsed.DATABASE_URL).toBe(validBaseEnv.DATABASE_URL);
      expect(parsed.OWM_API_KEY).toBe("");
      expect(parsed.RESEND_API_KEY).toBe("");
      expect(parsed.GOOGLE_OAUTH_CLIENT_ID).toBe("");
      expect(parsed.GROQ_API_KEY).toBe("");
    });

    it("fails fast on missing required configuration", () => {
      expect(() =>
        createEnv({
          ...validBaseEnv,
          DATABASE_URL: "",
          JWT_ACCESS_TOKEN_SECRET: "",
        })
      ).toThrow(/Invalid or missing environment variables/);
    });
  });

  describe("getPgSslConfig", () => {
    it("respects sslmode=disable even in production", () => {
      expect(
        getPgSslConfig("postgres://user:pass@host:5432/db?sslmode=disable", "production")
      ).toBeUndefined();
    });

    it("enables SSL for production, Neon, and Render URLs", () => {
      expect(getPgSslConfig("postgres://user:pass@localhost:5432/db", "production")).toEqual({
        rejectUnauthorized: false,
      });
      expect(
        getPgSslConfig("postgres://user:pass@ep-cool.neon.tech/neondb", "development")
      ).toEqual({
        rejectUnauthorized: false,
      });
      expect(getPgSslConfig("postgres://user:pass@localhost:5432/db", "development")).toBeUndefined();
    });
  });

  describe("isTransientStartupError & retryWithBackoff", () => {
    it("retries transient DB errors and succeeds when DB recovers", async () => {
      let calls = 0;
      const op = vi.fn(async () => {
        calls += 1;
        if (calls < 3) {
          const err = new Error("Connection terminated due to connection timeout");
          (err as { code?: string }).code = "ECONNREFUSED";
          throw err;
        }
        return "connected";
      });

      const result = await retryWithBackoff(op, {
        label: "Test DB",
        maxAttempts: 5,
        baseDelayMs: 5,
        maxDelayMs: 10,
      });

      expect(result).toBe("connected");
      expect(op).toHaveBeenCalledTimes(3);
    });

    it("does not retry permanent database auth or schema errors", async () => {
      const authErr = Object.assign(new Error("password authentication failed"), {
        code: "28P01",
      });
      const op = vi.fn(async () => {
        throw authErr;
      });

      await expect(
        retryWithBackoff(op, {
          label: "Test DB auth",
          maxAttempts: 5,
          baseDelayMs: 5,
          maxDelayMs: 10,
        })
      ).rejects.toThrow(/password authentication failed/);

      expect(op).toHaveBeenCalledTimes(1);
    });

    it("stops retrying after maxAttempts (no infinite loop)", async () => {
      const transientErr = Object.assign(new Error("connect ECONNREFUSED"), {
        code: "ECONNREFUSED",
      });
      const op = vi.fn(async () => {
        throw transientErr;
      });

      await expect(
        retryWithBackoff(op, {
          label: "Test bounded retry",
          maxAttempts: 3,
          baseDelayMs: 5,
          maxDelayMs: 10,
        })
      ).rejects.toThrow(/ECONNREFUSED/);

      expect(op).toHaveBeenCalledTimes(3);
    });

    it("aborts immediately if shutdown signal triggers", async () => {
      const controller = new AbortController();
      const transientErr = Object.assign(new Error("connect ECONNREFUSED"), {
        code: "ECONNREFUSED",
      });

      setTimeout(() => controller.abort(), 15);

      await expect(
        retryWithBackoff(
          async () => {
            throw transientErr;
          },
          {
            label: "Abortable DB",
            maxAttempts: 5,
            baseDelayMs: 500,
            maxDelayMs: 1000,
            signal: controller.signal,
          }
        )
      ).rejects.toThrow(/aborted/i);
    });

    it("classifies 42P01 missing table as non-transient", () => {
      expect(isTransientStartupError({ code: "42P01", message: "relation missing" })).toBe(false);
    });
  });

  describe("canDecryptCorsairDek", () => {
    it("returns true for matching KEK and false when KEK rotated", async () => {
      const encrypted = await makeCorsairDek("original-kek-123");
      await expect(canDecryptCorsairDek(encrypted, "original-kek-123")).resolves.toBe(true);
      await expect(canDecryptCorsairDek(encrypted, "rotated-kek-456")).resolves.toBe(false);
      await expect(canDecryptCorsairDek("malformed-dek", "original-kek-123")).resolves.toBe(false);
    });
  });

  describe("errorMiddleware JSON SyntaxError handling", () => {
    it("returns 400 VALIDATION_ERROR for malformed JSON body", () => {
      const err = Object.assign(new SyntaxError("Unexpected token"), {
        status: 400,
      });
      const req = { path: "/api/tasks", requestId: "req-1" } as any;
      const json = vi.fn();
      const status = vi.fn(() => ({ json }));
      const res = { status } as any;

      errorMiddleware(err, req, res, vi.fn());

      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith({
        error: "Invalid JSON request body",
        code: "VALIDATION_ERROR",
      });
    });
  });
});
