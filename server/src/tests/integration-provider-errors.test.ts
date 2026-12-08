import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { inArray } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { AuthMissingError } from "corsair/core";

const {
  mockMessagesList,
  mockMessagesGet,
  mockEventsGetMany,
  mockConnectionStatusGet,
  mockGetRefreshToken,
  mockProcessOAuthCallback,
  mockDecodeOAuthState,
} = vi.hoisted(() => ({
  mockMessagesList: vi.fn(),
  mockMessagesGet: vi.fn(),
  mockEventsGetMany: vi.fn(),
  mockConnectionStatusGet: vi.fn(),
  mockGetRefreshToken: vi.fn(),
  mockProcessOAuthCallback: vi.fn(),
  mockDecodeOAuthState: vi.fn(),
}));

vi.mock("corsair/oauth", () => ({
  generateOAuthUrl: vi.fn(),
  processOAuthCallback: (...args: unknown[]) => mockProcessOAuthCallback(...args),
  decodeOAuthState: (...args: unknown[]) => mockDecodeOAuthState(...args),
}));

vi.mock("../corsair.js", () => ({
  corsairPool: {
    end: vi.fn().mockResolvedValue(undefined),
  },
  corsair: {
    withTenant: vi.fn((_userId: string) => ({
      gmail: {
        api: {
          messages: {
            list: mockMessagesList,
            get: mockMessagesGet,
            send: vi.fn(),
          },
        },
        keys: {
          get_refresh_token: mockGetRefreshToken,
          set_access_token: vi.fn().mockResolvedValue(undefined),
          set_refresh_token: vi.fn().mockResolvedValue(undefined),
        },
      },
      googlecalendar: {
        api: {
          events: {
            getMany: mockEventsGetMany,
            get: vi.fn(),
            create: vi.fn(),
            update: vi.fn(),
            delete: vi.fn(),
          },
        },
        keys: {
          get_refresh_token: mockGetRefreshToken,
          set_access_token: vi.fn().mockResolvedValue(undefined),
          set_refresh_token: vi.fn().mockResolvedValue(undefined),
        },
      },
    })),
    manage: {
      connectionStatus: {
        get: mockConnectionStatusGet,
      },
    },
  },
}));

import { db } from "../config/db.js";
import { assertSafeTestDatabaseUrl } from "../config/test-db-guard.js";
import { integrationsTable, usersTable } from "../db/schema.js";
import { serverConfig } from "../config/server.js";
import { env } from "../env.js";
import {
  IntegrationAuthExpiredError,
  IntegrationProviderError,
  IntegrationRateLimitError,
  IntegrationScopeMissingError,
  redactSensitiveText,
} from "../errors/app.errors.js";
import { logger } from "../config/logger.js";
import { errorMiddleware } from "../middleware/error.middleware.js";
import { CorsairService } from "../services/corsair.service.js";
import { CalendarService } from "../services/calendar.service.js";
import { EmailService } from "../services/email.service.js";
import { GmailService } from "../services/gmail.service.js";
import { IntegrationGuard } from "../services/integration.guard.js";
import { IntegrationService } from "../services/integration.service.js";
import { OAuthService } from "../services/oauth.service.js";
import { IntegrationRepository } from "../repositories/integration.repository.js";

const TEST_USER = "55555555-5555-4555-8555-555555555555";

function makeInvalidGrantGmailError() {
  return new Error(
    '[corsair:gmail] Failed to obtain valid access token: Failed to refresh access token: {\n  "error": "invalid_grant",\n  "error_description": "Bad Request"\n}'
  );
}

function makeInvalidGrantCalendarError() {
  const err = new Error(
    'Failed to refresh access token: {\n  "error": "invalid_grant",\n  "error_description": "Bad Request"\n}'
  ) as Error & { code?: number };
  err.name = "GoogleCalendarAPIError";
  err.code = 400;
  return err;
}

describe("Google Integration Provider Error Mapping & Reconnect Health", () => {
  let corsairService: CorsairService;
  let repository: IntegrationRepository;
  let guard: IntegrationGuard;
  let gmailService: GmailService;
  let emailService: EmailService;
  let calendarService: CalendarService;
  let integrationService: IntegrationService;
  let oauthService: OAuthService;

  beforeAll(async () => {
    assertSafeTestDatabaseUrl(process.env.DATABASE_URL, process.env.NODE_ENV);
    await db.delete(usersTable).where(inArray(usersTable.id, [TEST_USER]));
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await db.delete(usersTable).where(inArray(usersTable.id, [TEST_USER]));
    await db.insert(usersTable).values({
      id: TEST_USER,
      fullName: "Integration Test User",
      email: "integration-provider@stelix.test",
    });
    await db.insert(integrationsTable).values([
      {
        userId: TEST_USER,
        provider: "gmail",
        corsairAccountId: TEST_USER,
      },
      {
        userId: TEST_USER,
        provider: "googlecalendar",
        corsairAccountId: TEST_USER,
      },
    ]);

    corsairService = new CorsairService();
    corsairService.clearReconnectRequired(TEST_USER);

    repository = new IntegrationRepository();
    guard = new IntegrationGuard(repository);
    gmailService = new GmailService(guard, corsairService);
    emailService = new EmailService(guard, corsairService);
    calendarService = new CalendarService(guard, corsairService);
    gmailService.clearCache(TEST_USER);
    emailService.clearCache(TEST_USER);
    calendarService.clearCache(TEST_USER);
    integrationService = new IntegrationService(repository, corsairService);
    oauthService = new OAuthService(repository);

    mockGetRefreshToken.mockResolvedValue("1//valid-test-refresh-token");
    mockConnectionStatusGet.mockResolvedValue({
      gmail: "connected",
      googlecalendar: "connected",
    });
  });

  afterAll(async () => {
    assertSafeTestDatabaseUrl(process.env.DATABASE_URL, process.env.NODE_ENV);
    await db.delete(usersTable).where(inArray(usersTable.id, [TEST_USER]));
  });

  it("maps invalid_grant on Gmail inbox, sent emails, and Calendar events to 424 INTEGRATION_RECONNECT_REQUIRED and marks reconnectRequired without re-refreshing tokens on status checks", async () => {
    // Initially healthy
    const initial = await integrationService.getIntegrations(TEST_USER);
    expect(initial).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          provider: "gmail",
          connected: true,
          reconnectRequired: false,
        }),
        expect.objectContaining({
          provider: "googlecalendar",
          connected: true,
          reconnectRequired: false,
        }),
      ])
    );

    // Gmail inbox -> invalid_grant
    mockMessagesList.mockRejectedValueOnce(makeInvalidGrantGmailError());
    await expect(gmailService.getInbox(TEST_USER)).rejects.toMatchObject({
      name: "IntegrationAuthExpiredError",
      statusCode: 424,
      code: "INTEGRATION_RECONNECT_REQUIRED",
    });

    // Gmail sent -> invalid_grant
    mockMessagesList.mockRejectedValueOnce(makeInvalidGrantGmailError());
    await expect(gmailService.getSentEmails(TEST_USER)).rejects.toMatchObject({
      name: "IntegrationAuthExpiredError",
      statusCode: 424,
      code: "INTEGRATION_RECONNECT_REQUIRED",
    });

    // Email summary service -> invalid_grant
    mockMessagesList.mockRejectedValueOnce(makeInvalidGrantGmailError());
    await expect(emailService.getEmails(TEST_USER)).rejects.toBeInstanceOf(
      IntegrationAuthExpiredError
    );

    // Calendar events -> GoogleCalendarAPIError invalid_grant
    mockEventsGetMany.mockRejectedValueOnce(makeInvalidGrantCalendarError());
    await expect(calendarService.listEvents(TEST_USER)).rejects.toMatchObject({
      name: "IntegrationAuthExpiredError",
      statusCode: 424,
      code: "INTEGRATION_RECONNECT_REQUIRED",
    });

    // Status cache must have been invalidated and reconnectRequired must now be true
    const afterFailure = await integrationService.getIntegrations(TEST_USER);
    expect(afterFailure).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          provider: "gmail",
          connected: false,
          reconnectRequired: true,
        }),
        expect.objectContaining({
          provider: "googlecalendar",
          connected: false,
          reconnectRequired: true,
        }),
      ])
    );

    // connectionStatus does not invoke endpoint token refresh APIs
    expect(mockMessagesList).toHaveBeenCalledTimes(3);
    expect(mockEventsGetMany).toHaveBeenCalledTimes(1);
  });

  it("clears reconnectRequired and restores healthy status after successful OAuth callback reconnection", async () => {
    mockMessagesList.mockRejectedValueOnce(makeInvalidGrantGmailError());
    await expect(gmailService.getInbox(TEST_USER)).rejects.toBeInstanceOf(
      IntegrationAuthExpiredError
    );

    const brokenStatus = await integrationService.getIntegrations(TEST_USER);
    expect(brokenStatus.find((i) => i.provider === "gmail")).toMatchObject({
      connected: false,
      reconnectRequired: true,
    });

    mockDecodeOAuthState.mockReturnValue({
      plugin: "gmail",
      tenantId: TEST_USER,
    });
    mockProcessOAuthCallback.mockResolvedValue({
      plugin: "gmail",
      tenantId: TEST_USER,
    });

    await oauthService.handleCallback(TEST_USER, "oauth-code", "signed-state");

    const recoveredStatus = await integrationService.getIntegrations(TEST_USER);
    expect(recoveredStatus.find((i) => i.provider === "gmail")).toMatchObject({
      connected: true,
      reconnectRequired: false,
    });

    mockMessagesList.mockResolvedValueOnce({ messages: [] });
    const inbox = await gmailService.getInbox(TEST_USER);
    expect(inbox.emails).toEqual([]);
  });

  it("distinguishes missing user credentials, missing server OAuth credentials, insufficient scopes, rate limits, and temporary provider outages", async () => {
    // 1. AuthMissingError -> 424 reconnect required
    mockMessagesList.mockRejectedValueOnce(new AuthMissingError("gmail", "oauth_2"));
    await expect(gmailService.getInbox(TEST_USER)).rejects.toMatchObject({
      statusCode: 424,
      code: "INTEGRATION_RECONNECT_REQUIRED",
    });

    // Reset reconnect flag before testing non-revocation errors
    corsairService.clearReconnectRequired(TEST_USER);

    // 2. Server OAuth credentials missing -> 503 INTEGRATION_NOT_CONFIGURED (NOT reconnectRequired)
    mockEventsGetMany.mockRejectedValueOnce(
      new Error("[corsair:googlecalendar] No client id or client secret")
    );
    await expect(calendarService.listEvents(TEST_USER)).rejects.toMatchObject({
      statusCode: 503,
      code: "INTEGRATION_NOT_CONFIGURED",
    });

    // 3. Google 403 insufficient permissions -> 403 INTEGRATION_SCOPE_MISSING (marks reconnectRequired)
    const scopeErr = new Error("Forbidden") as Error & { status?: number; body?: unknown };
    scopeErr.status = 403;
    scopeErr.body = {
      error: {
        message: "Request had insufficient authentication scopes.",
        errors: [{ reason: "insufficientPermissions" }],
      },
    };
    mockMessagesList.mockRejectedValueOnce(scopeErr);
    await expect(gmailService.getSentEmails(TEST_USER)).rejects.toBeInstanceOf(
      IntegrationScopeMissingError
    );
    const scopeStatus = await integrationService.getIntegrations(TEST_USER);
    expect(scopeStatus.find((i) => i.provider === "gmail")?.reconnectRequired).toBe(true);

    corsairService.clearReconnectRequired(TEST_USER);

    // 4. Rate limits (429 and 403 userRateLimitExceeded) -> 429 WITHOUT invalidating integration
    const rateLimit403 = new Error("Forbidden") as Error & { status?: number; body?: unknown };
    rateLimit403.status = 403;
    rateLimit403.body = {
      error: { errors: [{ reason: "userRateLimitExceeded" }] },
    };
    mockMessagesList.mockRejectedValueOnce(rateLimit403);
    await expect(gmailService.getInbox(TEST_USER)).rejects.toBeInstanceOf(
      IntegrationRateLimitError
    );

    // 5. Temporary provider outage (503 / fetch failed) -> 503 WITHOUT invalidating integration
    mockEventsGetMany.mockRejectedValueOnce(new TypeError("fetch failed: ETIMEDOUT"));
    await expect(calendarService.listEvents(TEST_USER)).rejects.toBeInstanceOf(
      IntegrationProviderError
    );

    const statusAfterTransient = await integrationService.getIntegrations(TEST_USER);
    expect(statusAfterTransient.find((i) => i.provider === "gmail")?.connected).toBe(true);
    expect(statusAfterTransient.find((i) => i.provider === "googlecalendar")?.connected).toBe(true);
  });

  it("returns HTTP 424 INTEGRATION_RECONNECT_REQUIRED (never 500 or 401) across /api/gmail/inbox, /api/gmail/sent, and /api/calendar/events", async () => {
    const app = serverConfig();
    const server = app.listen(0);
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;
    const token = jwt.sign({ userId: TEST_USER }, env.JWT_ACCESS_TOKEN_SECRET, {
      algorithm: "HS256",
      expiresIn: "1h",
    });

    try {
      mockMessagesList.mockRejectedValue(makeInvalidGrantGmailError());
      mockEventsGetMany.mockRejectedValue(makeInvalidGrantCalendarError());

      for (const path of ["/api/gmail/inbox", "/api/gmail/sent", "/api/calendar/events"]) {
        const res = await fetch(`${base}${path}`, {
          headers: { Cookie: `accessToken=${token}` },
        });
        expect(res.status).toBe(424);
        const body = (await res.json()) as { error: string; code: string };
        expect(body.code).toBe("INTEGRATION_RECONNECT_REQUIRED");
        expect(body.error).toMatch(/reconnect/i);
      }

      const integRes = await fetch(`${base}/api/integrations`, {
        headers: { Cookie: `accessToken=${token}` },
      });
      expect(integRes.status).toBe(200);
      const integJson = (await integRes.json()) as {
        integrations: Array<{
          provider: string;
          connected: boolean;
          reconnectRequired?: boolean;
        }>;
      };
      expect(integJson.integrations).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            provider: "gmail",
            connected: false,
            reconnectRequired: true,
          }),
          expect.objectContaining({
            provider: "googlecalendar",
            connected: false,
            reconnectRequired: true,
          }),
        ])
      );
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("logs redacted stack traces cleanly on unexpected internal 500 errors without leaking OAuth tokens or secrets", () => {
    const logSpy = vi.spyOn(logger, "error").mockImplementation(() => logger);
    const mockRes = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };

    try {
      const leakyError = new Error(
        "Crash with ya29.secret_access_123 Bearer super-secret 1//refresh_tok_999 GOCSPX-secret_xyz"
      );
      errorMiddleware(
        leakyError,
        { path: "/api/test", requestId: "req-1" } as any,
        mockRes as any,
        vi.fn()
      );

      expect(mockRes.status).toHaveBeenCalledWith(500);
      expect(mockRes.json).toHaveBeenCalledWith({
        error: "Internal server error",
        code: "INTERNAL_ERROR",
      });

      const loggedMeta = logSpy.mock.calls[0]?.[1] as {
        error?: string;
        stack?: string;
      };
      expect(loggedMeta.error).not.toContain("ya29.secret_access_123");
      expect(loggedMeta.error).not.toContain("super-secret");
      expect(loggedMeta.error).not.toContain("1//refresh_tok_999");
      expect(loggedMeta.error).not.toContain("GOCSPX-secret_xyz");
      expect(loggedMeta.error).toContain("[REDACTED_ACCESS_TOKEN]");
      expect(loggedMeta.stack).toBeTruthy();
      expect(redactSensitiveText(leakyError.stack || "")).not.toContain("GOCSPX-secret_xyz");
    } finally {
      logSpy.mockRestore();
    }
  });
});
