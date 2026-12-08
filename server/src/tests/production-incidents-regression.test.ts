import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { getTableName } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import jwt from "jsonwebtoken";
import { AuthMissingError } from "corsair/core";

/**
 * Self-contained regression suite covering Production Incidents 1, 2, and 3:
 *   1-4. Google OAuth identity, account switching (A -> B), /api/auth/me, logout.
 *   5-6. Google token revocation (invalid_grant), reconnect-required, concurrent
 *        refresh serialization, and Gmail/Calendar OAuth callback reconnection.
 *   7-10. user_preferences, ai_chats, bookmarks insertion/retrieval, PG constraint
 *        error mapping (42P01, 42704, 23503, 23505), and User A vs User B isolation.
 *
 * Uses an in-memory stateful PostgreSQL/Drizzle store so it executes safely
 * without touching Neon or requiring an external Postgres daemon.
 */

type UserRow = {
  id: string;
  fullName: string;
  email: string;
  emailVerified: boolean;
  profileImageUrl: string | null;
  profileImagePublicId: string | null;
  passwordHash: string | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

type IntegrationRow = {
  id: string;
  userId: string;
  provider: string;
  corsairAccountId: string;
  createdAt: Date;
  updatedAt: Date;
};

type UserPreferencesRow = {
  userId: string;
  timezone: string;
  currency: string;
  weatherCity: string;
  tempUnit: string;
  pomodoroWorkMin: number;
  pomodoroBreakMin: number;
  pomodoroLongBreakMin: number;
  pomodoroAutoSwitch: boolean;
  soundEnabled: boolean;
  notificationsEnabled: boolean;
  theme: string;
  updatedAt: Date;
};

type BookmarkRow = {
  id: string;
  userId: string;
  title: string;
  url: string;
  normalizedUrl: string;
  description: string;
  folder: string;
  tags: string[];
  isFavorite: boolean;
  createdAt: Date;
  updatedAt: Date;
};

type AiChatRow = {
  id: string;
  userId: string;
  role: string;
  message: string;
  createdAt: Date;
};

const {
  store,
  mockVerifyIdToken,
  mockGenerateOAuthUrl,
  mockProcessOAuthCallback,
  mockDecodeOAuthState,
  mockMessagesList,
  mockMessagesGet,
  mockEventsGetMany,
  mockConnectionStatusGet,
  mockGmailGetRefreshToken,
  mockCalendarGetRefreshToken,
  mockGmailGetAccessToken,
  mockGmailGetExpiresAt,
  mockCalendarGetAccessToken,
  mockCalendarGetExpiresAt,
  mockGroqCreate,
} = vi.hoisted(() => ({
  store: {
    users: new Map<string, UserRow>(),
    integrations: new Map<string, IntegrationRow>(),
    preferences: new Map<string, UserPreferencesRow>(),
    bookmarks: new Map<string, BookmarkRow>(),
    aiChats: new Map<string, AiChatRow>(),
    plannerEvents: [] as Array<Record<string, unknown>>,
    tasks: [] as Array<Record<string, unknown>>,
  },
  mockVerifyIdToken: vi.fn(),
  mockGenerateOAuthUrl: vi.fn(),
  mockProcessOAuthCallback: vi.fn(),
  mockDecodeOAuthState: vi.fn(),
  mockMessagesList: vi.fn(),
  mockMessagesGet: vi.fn(),
  mockEventsGetMany: vi.fn(),
  mockConnectionStatusGet: vi.fn(),
  mockGmailGetRefreshToken: vi.fn(),
  mockCalendarGetRefreshToken: vi.fn(),
  mockGmailGetAccessToken: vi.fn(),
  mockGmailGetExpiresAt: vi.fn(),
  mockCalendarGetAccessToken: vi.fn(),
  mockCalendarGetExpiresAt: vi.fn(),
  mockGroqCreate: vi.fn(),
}));

const pgDialect = new PgDialect();

function compileWhere(whereExpr: unknown): { sql: string; params: unknown[] } {
  if (!whereExpr) return { sql: "", params: [] };
  const compiled = pgDialect.sqlToQuery(whereExpr as any);
  return { sql: compiled.sql, params: compiled.params };
}

function makePgError(
  code: string,
  message: string,
  meta: { constraint?: string; table?: string; column?: string } = {}
) {
  const err = new Error(message) as Error & {
    code: string;
    constraint?: string;
    table?: string;
    column?: string;
  };
  err.code = code;
  if (meta.constraint) err.constraint = meta.constraint;
  if (meta.table) err.table = meta.table;
  if (meta.column) err.column = meta.column;
  return err;
}

function makeChainableSelect(tableName: string, rows: unknown[]) {
  let currentRows = rows;
  const builder: any = {
    from(table: unknown) {
      const name = getTableName(table as any);
      if (name === "users") currentRows = Array.from(store.users.values());
      else if (name === "integrations") currentRows = Array.from(store.integrations.values());
      else if (name === "user_preferences") currentRows = Array.from(store.preferences.values());
      else if (name === "bookmarks") currentRows = Array.from(store.bookmarks.values());
      else if (name === "ai_chats") currentRows = Array.from(store.aiChats.values());
      else if (name === "planner_events") currentRows = [...store.plannerEvents];
      else if (name === "tasks") currentRows = [...store.tasks];
      else currentRows = [];
      tableName = name;
      return builder;
    },
    where(whereExpr: unknown) {
      const { sql, params } = compileWhere(whereExpr);
      if (tableName === "users") {
        if (sql.includes('"email"')) {
          currentRows = (currentRows as UserRow[]).filter((u) => u.email === params[0]);
        } else if (sql.includes('"id"')) {
          currentRows = (currentRows as UserRow[]).filter((u) => u.id === params[0]);
        }
      } else if (tableName === "integrations") {
        if (sql.includes('"user_id"')) {
          currentRows = (currentRows as IntegrationRow[]).filter((i) => i.userId === params[0]);
        }
      } else if (tableName === "user_preferences") {
        if (sql.includes('"user_id"')) {
          currentRows = (currentRows as UserPreferencesRow[]).filter((p) => p.userId === params[0]);
        }
      } else if (tableName === "bookmarks") {
        if (sql.includes('"id"') && sql.includes('"user_id"')) {
          currentRows = (currentRows as BookmarkRow[]).filter(
            (b) => b.id === params[0] && b.userId === params[1]
          );
        } else if (sql.includes('"user_id"')) {
          currentRows = (currentRows as BookmarkRow[]).filter((b) => b.userId === params[0]);
        }
      } else if (tableName === "ai_chats") {
        if (sql.includes('"user_id"')) {
          currentRows = (currentRows as AiChatRow[]).filter((c) => c.userId === params[0]);
        }
      } else {
        currentRows = [];
      }
      return builder;
    },
    orderBy() {
      return builder;
    },
    limit(n: number) {
      currentRows = currentRows.slice(0, n);
      return builder;
    },
    then(resolve: (v: unknown) => void, reject?: (e: unknown) => void) {
      return Promise.resolve(currentRows).then(resolve, reject);
    },
  };
  return builder;
}

vi.mock("../config/db.js", () => ({
  pool: { end: vi.fn().mockResolvedValue(undefined) },
  db: {
    execute: vi.fn().mockResolvedValue({ rows: [{ "?column?": 1 }] }),
    select: () => makeChainableSelect("", []),
    insert: (table: unknown) => {
      const tableName = getTableName(table as any);
      return {
        values(rawValues: any) {
          const items = Array.isArray(rawValues) ? rawValues : [rawValues];
          let ignoreConflict = false;
          const exec = async (): Promise<any[]> => {
            const inserted: any[] = [];
            for (const val of items) {
              if (tableName === "users") {
                const existing = Array.from(store.users.values()).find(
                  (u) => u.email === val.email
                );
                if (existing) {
                  if (ignoreConflict) continue;
                  throw makePgError("23505", "duplicate key value violates unique constraint", {
                    table: "users",
                    constraint: "users_email_unique",
                  });
                }
                const now = new Date();
                const row: UserRow = {
                  id: val.id ?? randomUUID(),
                  fullName: val.fullName,
                  email: val.email,
                  emailVerified: val.emailVerified ?? false,
                  profileImageUrl: val.profileImageUrl ?? null,
                  profileImagePublicId: val.profileImagePublicId ?? null,
                  passwordHash: val.passwordHash ?? null,
                  lastLoginAt: val.lastLoginAt ?? null,
                  createdAt: now,
                  updatedAt: now,
                };
                store.users.set(row.id, row);
                inserted.push(row);
              } else if (tableName === "integrations") {
                if (!store.users.has(val.userId)) {
                  throw makePgError("23503", "fk violation", {
                    table: "integrations",
                    constraint: "integrations_user_id_users_id_fk",
                  });
                }
                const now = new Date();
                const row: IntegrationRow = {
                  id: val.id ?? randomUUID(),
                  userId: val.userId,
                  provider: val.provider,
                  corsairAccountId: val.corsairAccountId,
                  createdAt: now,
                  updatedAt: now,
                };
                store.integrations.set(row.id, row);
                inserted.push(row);
              } else if (tableName === "user_preferences") {
                if (!store.users.has(val.userId)) {
                  throw makePgError(
                    "23503",
                    'insert or update on table "user_preferences" violates foreign key constraint "user_preferences_user_id_users_id_fk"',
                    {
                      table: "user_preferences",
                      constraint: "user_preferences_user_id_users_id_fk",
                    }
                  );
                }
                if (store.preferences.has(val.userId)) {
                  if (ignoreConflict) continue;
                  throw makePgError("23505", "duplicate preferences", {
                    table: "user_preferences",
                  });
                }
                const row: UserPreferencesRow = {
                  userId: val.userId,
                  timezone: val.timezone ?? "Asia/Kolkata",
                  currency: val.currency ?? "INR",
                  weatherCity: val.weatherCity ?? "Mumbai",
                  tempUnit: val.tempUnit ?? "metric",
                  pomodoroWorkMin: val.pomodoroWorkMin ?? 25,
                  pomodoroBreakMin: val.pomodoroBreakMin ?? 5,
                  pomodoroLongBreakMin: val.pomodoroLongBreakMin ?? 15,
                  pomodoroAutoSwitch: val.pomodoroAutoSwitch ?? true,
                  soundEnabled: val.soundEnabled ?? true,
                  notificationsEnabled: val.notificationsEnabled ?? false,
                  theme: val.theme ?? "dark",
                  updatedAt: new Date(),
                };
                store.preferences.set(row.userId, row);
                inserted.push(row);
              } else if (tableName === "bookmarks") {
                if (!store.users.has(val.userId)) {
                  throw makePgError(
                    "23503",
                    'insert or update on table "bookmarks" violates foreign key constraint "bookmarks_user_id_users_id_fk"',
                    {
                      table: "bookmarks",
                      constraint: "bookmarks_user_id_users_id_fk",
                    }
                  );
                }
                const dup = Array.from(store.bookmarks.values()).find(
                  (b) =>
                    b.userId === val.userId && b.normalizedUrl === val.normalizedUrl
                );
                if (dup) {
                  if (ignoreConflict) continue;
                  throw makePgError(
                    "23505",
                    'duplicate key value violates unique constraint "bookmarks_user_normalized_url_unique"',
                    {
                      table: "bookmarks",
                      constraint: "bookmarks_user_normalized_url_unique",
                    }
                  );
                }
                const now = new Date();
                const row: BookmarkRow = {
                  id: val.id ?? randomUUID(),
                  userId: val.userId,
                  title: val.title,
                  url: val.url,
                  normalizedUrl: val.normalizedUrl,
                  description: val.description ?? "",
                  folder: val.folder ?? "General",
                  tags: val.tags ?? [],
                  isFavorite: val.isFavorite ?? false,
                  createdAt: now,
                  updatedAt: now,
                };
                store.bookmarks.set(row.id, row);
                inserted.push(row);
              } else if (tableName === "ai_chats") {
                if (!store.users.has(val.userId)) {
                  throw makePgError(
                    "23503",
                    'insert or update on table "ai_chats" violates foreign key constraint "ai_chats_user_id_users_id_fk"',
                    {
                      table: "ai_chats",
                      constraint: "ai_chats_user_id_users_id_fk",
                    }
                  );
                }
                const row: AiChatRow = {
                  id: val.id ?? randomUUID(),
                  userId: val.userId,
                  role: val.role,
                  message: val.message,
                  createdAt: val.createdAt ?? new Date(),
                };
                store.aiChats.set(row.id, row);
                inserted.push(row);
              }
            }
            return inserted;
          };

          const chain: any = {
            onConflictDoNothing() {
              ignoreConflict = true;
              return chain;
            },
            returning() {
              return exec();
            },
            then(resolve: (v: unknown) => void, reject?: (e: unknown) => void) {
              return exec().then(resolve, reject);
            },
          };
          return chain;
        },
      };
    },
    update: (table: unknown) => {
      const tableName = getTableName(table as any);
      return {
        set(patch: Record<string, unknown>) {
          return {
            where(whereExpr: unknown) {
              const { sql, params } = compileWhere(whereExpr);
              const exec = async (): Promise<any[]> => {
                const updated: any[] = [];
                if (tableName === "users") {
                  const id = params[0] as string;
                  const existing = store.users.get(id);
                  if (existing) {
                    const next = { ...existing, ...patch, updatedAt: new Date() };
                    store.users.set(id, next);
                    updated.push(next);
                  }
                } else if (tableName === "user_preferences") {
                  const userId = params[0] as string;
                  const existing = store.preferences.get(userId);
                  if (existing) {
                    const next = { ...existing, ...patch, updatedAt: new Date() };
                    store.preferences.set(userId, next);
                    updated.push(next);
                  }
                } else if (tableName === "bookmarks") {
                  const [bookmarkId, userId] = params as [string, string];
                  const existing = store.bookmarks.get(bookmarkId);
                  if (existing && existing.userId === userId && sql.includes('"user_id"')) {
                    const next = { ...existing, ...patch, updatedAt: new Date() };
                    store.bookmarks.set(bookmarkId, next);
                    updated.push(next);
                  }
                }
                return updated;
              };
              const chain: any = {
                returning() {
                  return exec();
                },
                then(resolve: (v: unknown) => void, reject?: (e: unknown) => void) {
                  return exec().then(resolve, reject);
                },
              };
              return chain;
            },
          };
        },
      };
    },
    delete: (table: unknown) => {
      const tableName = getTableName(table as any);
      return {
        where(whereExpr: unknown) {
          const { params } = compileWhere(whereExpr);
          const exec = async (): Promise<any[]> => {
            if (tableName === "bookmarks") {
              const [bookmarkId, userId] = params as [string, string];
              const existing = store.bookmarks.get(bookmarkId);
              if (existing && existing.userId === userId) {
                store.bookmarks.delete(bookmarkId);
                return [{ id: bookmarkId }];
              }
              return [];
            }
            if (tableName === "integrations") {
              const [integrationId] = params as [string];
              const existing = store.integrations.get(integrationId);
              if (existing) {
                store.integrations.delete(integrationId);
                return [{ id: integrationId, userId: existing.userId }];
              }
              return [];
            }
            return [];
          };
          const chain: any = {
            returning() {
              return exec();
            },
            then(resolve: (v: unknown) => void, reject?: (e: unknown) => void) {
              return exec().then(resolve, reject);
            },
          };
          return chain;
        },
      };
    },
  },
}));

vi.mock("../config/google.auth.js", () => ({
  googleOAuth2Client: {
    verifyIdToken: (...args: unknown[]) => mockVerifyIdToken(...args),
  },
}));

vi.mock("../config/ai.js", () => ({
  getGroqClient: () => ({
    chat: {
      completions: {
        create: (...args: unknown[]) => mockGroqCreate(...args),
      },
    },
  }),
}));

vi.mock("corsair/oauth", () => ({
  generateOAuthUrl: (...args: unknown[]) => mockGenerateOAuthUrl(...args),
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
          get_refresh_token: mockGmailGetRefreshToken,
          get_access_token: mockGmailGetAccessToken,
          get_expires_at: mockGmailGetExpiresAt,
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
          get_refresh_token: mockCalendarGetRefreshToken,
          get_access_token: mockCalendarGetAccessToken,
          get_expires_at: mockCalendarGetExpiresAt,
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

vi.mock("../env.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../env.js")>();
  return {
    ...actual,
    env: {
      ...actual.env,
      APP_URL: "https://stelix.akhtarraza.in",
      CORS_ORIGIN: "https://stelix.akhtarraza.in",
      COOKIE_DOMAIN: ".stelix.akhtarraza.in",
      COOKIE_SAMESITE: "lax",
      COOKIE_SECURE: true,
      GOOGLE_OAUTH_CLIENT_ID: "22308801461-test.apps.googleusercontent.com",
      GOOGLE_OAUTH_CLIENT_SECRET: "GOCSPX-test-secret",
    },
  };
});

import { serverConfig } from "../config/server.js";
import { env } from "../env.js";
import { logger } from "../config/logger.js";
import { errorMiddleware } from "../middleware/error.middleware.js";
import { CorsairService } from "../services/corsair.service.js";
import { redactEmail, hashDiagnosticId } from "../errors/app.errors.js";

function getSetCookies(res: Response): string[] {
  const anyHeaders = res.headers as unknown as {
    getSetCookie?: () => string[];
    get: (name: string) => string | null;
  };
  if (typeof anyHeaders.getSetCookie === "function") {
    return anyHeaders.getSetCookie();
  }
  const single = anyHeaders.get("set-cookie");
  return single ? [single] : [];
}

/**
 * Minimal browser cookie jar simulating host + parent-domain cookie storage
 * so account switching and logout behavior match real browser semantics.
 */
class BrowserCookieJar {
  private readonly cookies = new Map<string, string>();

  applySetCookies(setCookies: string[]) {
    for (const raw of setCookies) {
      const parts = raw.split(";").map((p) => p.trim());
      const [nameVal, ...attrs] = parts;
      if (!nameVal) continue;
      const eq = nameVal.indexOf("=");
      if (eq === -1) continue;
      const name = nameVal.slice(0, eq);
      const val = nameVal.slice(eq + 1);
      const domainAttr = attrs.find((a) => a.toLowerCase().startsWith("domain="));
      const domain = domainAttr ? domainAttr.slice(7).toLowerCase() : "__host__";
      const isExpired =
        !val ||
        attrs.some(
          (a) =>
            a.toLowerCase() === "max-age=0" ||
            a.toLowerCase().startsWith("expires=thu, 01 jan 1970")
        );

      const key = `${domain}:${name}`;
      if (isExpired) {
        this.cookies.delete(key);
      } else {
        this.cookies.set(key, val);
      }
    }
  }

  seedHostOnlyCookie(name: string, value: string) {
    this.cookies.set(`__host__:${name}`, value);
  }

  toCookieHeader(): string {
    const pairs: string[] = [];
    for (const [k, v] of this.cookies.entries()) {
      const name = k.split(":")[1];
      pairs.push(`${name}=${v}`);
    }
    return pairs.join("; ");
  }

  size(): number {
    return this.cookies.size;
  }
}

describe("Production Incidents Regression Suite (Incidents 1, 2, 3)", () => {
  let baseUrl = "";
  let closeServer: (() => Promise<void>) | null = null;
  const corsairService = new CorsairService();

  beforeAll(async () => {
    const app = serverConfig();
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const port = (server.address() as { port: number }).port;
    baseUrl = `http://127.0.0.1:${port}`;
    closeServer = () =>
      new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    vi.clearAllMocks();
    store.users.clear();
    store.integrations.clear();
    store.preferences.clear();
    store.bookmarks.clear();
    store.aiChats.clear();
    store.plannerEvents = [];
    store.tasks = [];

    mockGmailGetRefreshToken.mockResolvedValue("1//valid-gmail-refresh");
    mockCalendarGetRefreshToken.mockResolvedValue("1//valid-calendar-refresh");
    mockGmailGetAccessToken.mockResolvedValue("ya29.valid-gmail-access");
    mockCalendarGetAccessToken.mockResolvedValue("ya29.valid-cal-access");
    const futureExp = String(Math.floor(Date.now() / 1000) + 3600);
    mockGmailGetExpiresAt.mockResolvedValue(futureExp);
    mockCalendarGetExpiresAt.mockResolvedValue(futureExp);
    mockConnectionStatusGet.mockResolvedValue({
      gmail: "connected",
      googlecalendar: "connected",
    });
    mockGroqCreate.mockResolvedValue({
      choices: [{ message: { content: "unknown" } }],
    });
  });

  afterAll(async () => {
    if (closeServer) await closeServer();
  });

  it("Scenarios 1-4: Google account A logs in, B logs in same browser, /api/auth/me returns B, logout & relogin never restores A", async () => {
    const jar = new BrowserCookieJar();

    // Seed a legacy stale host-only cookie for Account A to simulate the
    // production cookie-collision bug where an older cookie precedes the domain cookie.
    const testAccountId = randomUUID();
    store.users.set(testAccountId, {
      id: testAccountId,
      fullName: "Stelix Test Account",
      email: "test-account-a@example.com",
      emailVerified: true,
      profileImageUrl: null,
      profileImagePublicId: null,
      passwordHash: null,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Scenario 1: Google Account A logs in
    mockVerifyIdToken.mockResolvedValueOnce({
      getPayload: () => ({
        sub: "google-sub-account-A",
        email: "Test-Account-A@Example.com",
        email_verified: true,
        name: "Stelix Test Account",
        picture: "https://lh3.googleusercontent.com/a",
      }),
    });

    const loginARes = await fetch(`${baseUrl}/api/auth/google`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-protection": "1",
      },
      body: JSON.stringify({ idToken: "id-token-A" }),
    });
    expect(loginARes.status).toBe(200);
    expect(loginARes.headers.get("cache-control")).toContain("no-store");
    const loginABody = (await loginARes.json()) as { user: { id: string; email: string } };
    expect(loginABody.user.id).toBe(testAccountId);
    expect(loginABody.user.email).toBe("test-account-a@example.com");

    jar.applySetCookies(getSetCookies(loginARes));
    // Also inject a stale host-only cookie as if left from an older deployment
    const tokenA = jwt.sign({ userId: testAccountId, sub: testAccountId }, env.JWT_ACCESS_TOKEN_SECRET, {
      algorithm: "HS256",
      expiresIn: "1h",
    });
    jar.seedHostOnlyCookie("accessToken", tokenA);

    const meARes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: jar.toCookieHeader() },
    });
    expect(meARes.status).toBe(200);
    const meABody = (await meARes.json()) as { user: { id: string; email: string } };
    expect(meABody.user.email).toBe("test-account-a@example.com");

    // Scenario 2: Google Account B signs in inside the same browser jar
    mockVerifyIdToken.mockResolvedValueOnce({
      getPayload: () => ({
        sub: "google-sub-account-B",
        email: "Account.B@example.com",
        email_verified: true,
        name: "User B",
        picture: "https://lh3.googleusercontent.com/b",
      }),
    });

    const loginBRes = await fetch(`${baseUrl}/api/auth/google`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-protection": "1",
        Cookie: jar.toCookieHeader(),
      },
      body: JSON.stringify({ idToken: "id-token-B" }),
    });
    expect(loginBRes.status).toBe(200);
    const loginBBody = (await loginBRes.json()) as { user: { id: string; email: string } };
    expect(loginBBody.user.email).toBe("account.b@example.com");
    expect(loginBBody.user.id).not.toBe(testAccountId);

    // Must clear stale host-only cookie AND set new domain cookie
    jar.applySetCookies(getSetCookies(loginBRes));
    expect(jar.size()).toBe(1);

    // Scenario 3: /api/auth/me MUST return B (never A)
    const meBRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: jar.toCookieHeader() },
    });
    expect(meBRes.status).toBe(200);
    expect(meBRes.headers.get("cache-control")).toContain("no-store");
    const meBBody = (await meBRes.json()) as { user: { id: string; email: string } };
    expect(meBBody.user.id).toBe(loginBBody.user.id);
    expect(meBBody.user.email).toBe("account.b@example.com");

    // Scenario 4: Logging out (even with an expired cookie) clears cookies;
    // logging back in as B returns B and never restores A.
    const expiredCookie = "accessToken=invalid.expired.token";
    const logoutExpiredRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: {
        "x-csrf-protection": "1",
        Cookie: expiredCookie,
      },
    });
    expect(logoutExpiredRes.status).toBe(200);

    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: {
        "x-csrf-protection": "1",
        Cookie: jar.toCookieHeader(),
      },
    });
    expect(logoutRes.status).toBe(200);
    jar.applySetCookies(getSetCookies(logoutRes));
    expect(jar.size()).toBe(0);

    const meAfterLogout = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: jar.toCookieHeader() },
    });
    expect(meAfterLogout.status).toBe(401);

    // Log back in as B
    mockVerifyIdToken.mockResolvedValueOnce({
      getPayload: () => ({
        sub: "google-sub-account-B",
        email: "account.b@example.com",
        email_verified: true,
        name: "User B",
      }),
    });
    const reloginB = await fetch(`${baseUrl}/api/auth/google`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-protection": "1",
      },
      body: JSON.stringify({ idToken: "id-token-B-2" }),
    });
    expect(reloginB.status).toBe(200);
    jar.applySetCookies(getSetCookies(reloginB));

    const meAfterRelogin = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: jar.toCookieHeader() },
    });
    expect(meAfterRelogin.status).toBe(200);
    const reloginBody = (await meAfterRelogin.json()) as { user: { id: string; email: string } };
    expect(reloginBody.user.id).toBe(loginBBody.user.id);
    expect(reloginBody.user.email).toBe("account.b@example.com");
  });

  it("rejects invalid/expired or unverified Google ID tokens with 401 and emits redacted diagnostic logs", async () => {
    const infoSpy = vi.spyOn(logger, "info").mockImplementation(() => logger);
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => logger);

    try {
      mockVerifyIdToken.mockRejectedValueOnce(new Error("Token used too late"));
      const expiredRes = await fetch(`${baseUrl}/api/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-protection": "1" },
        body: JSON.stringify({ idToken: "ya29.secret_id_token_should_never_be_logged" }),
      });
      expect(expiredRes.status).toBe(401);

      mockVerifyIdToken.mockResolvedValueOnce({
        getPayload: () => ({
          sub: "raw-google-sub-999",
          email: "unverified@example.com",
          email_verified: false,
        }),
      });
      const unverifiedRes = await fetch(`${baseUrl}/api/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-protection": "1" },
        body: JSON.stringify({ idToken: "valid-unverified-token" }),
      });
      expect(unverifiedRes.status).toBe(401);

      expect(redactEmail("alice.smith@example.com")).toBe("al***@example.com");
      expect(hashDiagnosticId("raw-google-sub-999")).toHaveLength(12);
      const serializedLogs = JSON.stringify([
        ...infoSpy.mock.calls,
        ...warnSpy.mock.calls,
      ]);
      expect(serializedLogs).not.toContain("ya29.secret_id_token_should_never_be_logged");
      expect(serializedLogs).not.toContain("raw-google-sub-999");
      expect(serializedLogs).not.toContain("unverified@example.com");
    } finally {
      infoSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it("Scenarios 5-6: Google token revocation produces reconnect-required (424, never 500) and Gmail/Calendar reconnect cleanly", async () => {
    const userId = randomUUID();
    store.users.set(userId, {
      id: userId,
      fullName: "Integration User",
      email: "integ@example.com",
      emailVerified: true,
      profileImageUrl: null,
      profileImagePublicId: null,
      passwordHash: null,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    corsairService.clearReconnectRequired(userId);
    store.integrations.set("int-gmail", {
      id: randomUUID(),
      userId,
      provider: "gmail",
      corsairAccountId: userId,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    store.integrations.set("int-cal", {
      id: randomUUID(),
      userId,
      provider: "googlecalendar",
      corsairAccountId: userId,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const token = jwt.sign({ userId, sub: userId }, env.JWT_ACCESS_TOKEN_SECRET, {
      algorithm: "HS256",
      expiresIn: "1h",
    });

    // Simulate Google invalid_grant on refresh for both Gmail and Calendar
    const invalidGrantErr = new Error(
      'Failed to refresh access token: {"error":"invalid_grant","error_description":"Token has been expired or revoked."}'
    );
    mockMessagesList.mockRejectedValueOnce(invalidGrantErr);
    mockEventsGetMany.mockRejectedValueOnce(invalidGrantErr);

    const gmailFail = await fetch(`${baseUrl}/api/gmail/inbox`, {
      headers: { Cookie: `accessToken=${token}` },
    });
    expect(gmailFail.status).toBe(424);
    expect(await gmailFail.json()).toMatchObject({
      code: "INTEGRATION_RECONNECT_REQUIRED",
    });

    const calFail = await fetch(`${baseUrl}/api/calendar/events`, {
      headers: { Cookie: `accessToken=${token}` },
    });
    expect(calFail.status).toBe(424);
    expect(await calFail.json()).toMatchObject({
      code: "INTEGRATION_RECONNECT_REQUIRED",
    });

    // Planner must NOT repeatedly hit Google or report googleConnected=true
    const plannerRes = await fetch(`${baseUrl}/api/productivity/planner`, {
      headers: { Cookie: `accessToken=${token}` },
    });
    expect(plannerRes.status).toBe(200);
    const plannerBody = (await plannerRes.json()) as {
      googleConnected: boolean;
      googleReconnectRequired?: boolean;
    };
    expect(plannerBody.googleConnected).toBe(false);
    expect(plannerBody.googleReconnectRequired).toBe(true);
    expect(mockEventsGetMany).toHaveBeenCalledTimes(1);

    // Integrations status reflects reconnectRequired: true for both
    const statusBefore = await fetch(`${baseUrl}/api/integrations`, {
      headers: { Cookie: `accessToken=${token}` },
    });
    expect(statusBefore.status).toBe(200);
    const beforeJson = (await statusBefore.json()) as {
      integrations: Array<{ provider: string; connected: boolean; reconnectRequired?: boolean }>;
    };
    expect(beforeJson.integrations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ provider: "gmail", connected: false, reconnectRequired: true }),
        expect.objectContaining({
          provider: "googlecalendar",
          connected: false,
          reconnectRequired: true,
        }),
      ])
    );

    // Scenario 6: Reconnect both Gmail and Google Calendar via OAuth callback
    for (const provider of ["gmail", "googlecalendar"] as const) {
      mockGenerateOAuthUrl.mockResolvedValueOnce({
        url: `https://accounts.google.com/o/oauth2/v2/auth?provider=${provider}`,
        state: `state-${provider}`,
      });
      const connectRes = await fetch(`${baseUrl}/api/integrations/${provider}/connect`, {
        method: "POST",
        headers: { Cookie: `accessToken=${token}`, "x-csrf-protection": "1" },
      });
      expect(connectRes.status).toBe(200);

      mockDecodeOAuthState.mockReturnValueOnce({ plugin: provider, tenantId: userId });
      mockProcessOAuthCallback.mockResolvedValueOnce({ plugin: provider, tenantId: userId });

      const cbRes = await fetch(
        `${baseUrl}/api/integrations/callback?code=auth-code&state=state-${provider}`,
        {
          headers: { Cookie: `accessToken=${token}` },
          redirect: "manual",
        }
      );
      expect(cbRes.status).toBe(302);
      expect(cbRes.headers.get("location")).toContain(`/settings?connected=${provider}`);
    }

    const statusAfter = await fetch(`${baseUrl}/api/integrations`, {
      headers: { Cookie: `accessToken=${token}` },
    });
    const afterJson = (await statusAfter.json()) as {
      integrations: Array<{ provider: string; connected: boolean; reconnectRequired?: boolean }>;
    };
    expect(afterJson.integrations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ provider: "gmail", connected: true, reconnectRequired: false }),
        expect.objectContaining({
          provider: "googlecalendar",
          connected: true,
          reconnectRequired: false,
        }),
      ])
    );

    // Recovered API calls succeed
    mockMessagesList.mockResolvedValueOnce({ messages: [] });
    mockEventsGetMany.mockResolvedValueOnce({ items: [] });
    expect((await fetch(`${baseUrl}/api/gmail/inbox`, { headers: { Cookie: `accessToken=${token}` } })).status).toBe(200);
    expect((await fetch(`${baseUrl}/api/calendar/events`, { headers: { Cookie: `accessToken=${token}` } })).status).toBe(200);
  });

  it("serializes concurrent token refresh attempts per user/provider to prevent Corsair config races", async () => {
    const userId = randomUUID();
    corsairService.clearReconnectRequired(userId);
    // Simulate expired access token so needsTokenRefresh() returns true
    mockGmailGetExpiresAt.mockResolvedValue("100");
    let activeCalls = 0;
    let maxConcurrent = 0;

    await Promise.all([
      corsairService.executeProviderCall(userId, "gmail", async () => {
        activeCalls += 1;
        maxConcurrent = Math.max(maxConcurrent, activeCalls);
        await new Promise((r) => setTimeout(r, 25));
        activeCalls -= 1;
        return "ok-1";
      }),
      corsairService.executeProviderCall(userId, "gmail", async () => {
        activeCalls += 1;
        maxConcurrent = Math.max(maxConcurrent, activeCalls);
        await new Promise((r) => setTimeout(r, 25));
        activeCalls -= 1;
        return "ok-2";
      }),
    ]);

    expect(maxConcurrent).toBe(1);

    // KEK/DEK decryption failures also map to 424 INTEGRATION_RECONNECT_REQUIRED
    await expect(
      corsairService.executeProviderCall(userId, "gmail", async () => {
        throw new Error("Unsupported state or unable to authenticate data");
      })
    ).rejects.toMatchObject({
      statusCode: 424,
      code: "INTEGRATION_RECONNECT_REQUIRED",
    });

    // Missing auth error maps cleanly as well
    await expect(
      corsairService.executeProviderCall(userId, "googlecalendar", async () => {
        throw new AuthMissingError("googlecalendar", "oauth_2");
      })
    ).rejects.toMatchObject({
      statusCode: 424,
      code: "INTEGRATION_RECONNECT_REQUIRED",
    });
  });

  it("Scenarios 7-10: preferences, ai_chats, bookmarks work reliably and User A cannot access User B's data", async () => {
    const userA = randomUUID();
    const userB = randomUUID();
    store.users.set(userA, {
      id: userA,
      fullName: "User A",
      email: "user-a@example.com",
      emailVerified: true,
      profileImageUrl: null,
      profileImagePublicId: null,
      passwordHash: null,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    store.users.set(userB, {
      id: userB,
      fullName: "User B",
      email: "user-b@example.com",
      emailVerified: true,
      profileImageUrl: null,
      profileImagePublicId: null,
      passwordHash: null,
      lastLoginAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const tokenA = jwt.sign({ userId: userA, sub: userA }, env.JWT_ACCESS_TOKEN_SECRET, {
      algorithm: "HS256",
      expiresIn: "1h",
    });
    const tokenB = jwt.sign({ userId: userB, sub: userB }, env.JWT_ACCESS_TOKEN_SECRET, {
      algorithm: "HS256",
      expiresIn: "1h",
    });

    // Scenario 7: User preferences create & retrieve
    const getPrefsA = await fetch(`${baseUrl}/api/productivity/preferences`, {
      headers: { Cookie: `accessToken=${tokenA}` },
    });
    expect(getPrefsA.status).toBe(200);
    const prefsABody = (await getPrefsA.json()) as {
      preferences: { userId: string; timezone: string; weatherCity: string };
    };
    expect(prefsABody.preferences.userId).toBe(userA);
    expect(prefsABody.preferences.timezone).toBe("Asia/Kolkata");

    const updatePrefsA = await fetch(`${baseUrl}/api/productivity/preferences`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-protection": "1",
        Cookie: `accessToken=${tokenA}`,
      },
      body: JSON.stringify({ weatherCity: "Bengaluru", currency: "USD" }),
    });
    expect(updatePrefsA.status).toBe(200);
    expect(
      ((await updatePrefsA.json()) as { preferences: { weatherCity: string } }).preferences
        .weatherCity
    ).toBe("Bengaluru");

    // Scenario 8: AI chat insertion works
    const chatRes = await fetch(`${baseUrl}/api/assistant`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-protection": "1",
        Cookie: `accessToken=${tokenA}`,
      },
      body: JSON.stringify({ message: "Hello Stelix assistant" }),
    });
    expect(chatRes.status).toBe(200);
    const userAChats = Array.from(store.aiChats.values()).filter((c) => c.userId === userA);
    expect(userAChats).toHaveLength(2);
    expect(userAChats.map((c) => c.role)).toEqual(["user", "assistant"]);

    // Scenario 9: Bookmark insertion works (and duplicate returns 409, never 500)
    const createBmRes = await fetch(`${baseUrl}/api/productivity/bookmarks`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-protection": "1",
        Cookie: `accessToken=${tokenA}`,
      },
      body: JSON.stringify({
        title: "Stelix Docs",
        url: "https://stelix.akhtarraza.in/",
        folder: "Work",
      }),
    });
    expect(createBmRes.status).toBe(201);
    const bmBody = (await createBmRes.json()) as { bookmark: { id: string; userId: string } };
    expect(bmBody.bookmark.userId).toBe(userA);

    const dupBmRes = await fetch(`${baseUrl}/api/productivity/bookmarks`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-protection": "1",
        Cookie: `accessToken=${tokenA}`,
      },
      body: JSON.stringify({
        title: "Stelix Docs Duplicate",
        url: "https://stelix.akhtarraza.in",
      }),
    });
    expect(dupBmRes.status).toBe(409);

    // Scenario 10: User B cannot view, update, or delete User A's data
    const getPrefsB = await fetch(`${baseUrl}/api/productivity/preferences`, {
      headers: { Cookie: `accessToken=${tokenB}` },
    });
    expect(
      ((await getPrefsB.json()) as { preferences: { userId: string; weatherCity: string } })
        .preferences
    ).toMatchObject({ userId: userB, weatherCity: "Mumbai" });

    const listBmB = await fetch(`${baseUrl}/api/productivity/bookmarks`, {
      headers: { Cookie: `accessToken=${tokenB}` },
    });
    expect(((await listBmB.json()) as { bookmarks: unknown[] }).bookmarks).toEqual([]);

    const patchBmB = await fetch(
      `${baseUrl}/api/productivity/bookmarks/${bmBody.bookmark.id}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-protection": "1",
          Cookie: `accessToken=${tokenB}`,
        },
        body: JSON.stringify({ title: "Hijacked" }),
      }
    );
    expect(patchBmB.status).toBe(404);

    const deleteBmB = await fetch(
      `${baseUrl}/api/productivity/bookmarks/${bmBody.bookmark.id}`,
      {
        method: "DELETE",
        headers: {
          "x-csrf-protection": "1",
          Cookie: `accessToken=${tokenB}`,
        },
      }
    );
    expect(deleteBmB.status).toBe(404);

    // Stale JWT referencing a deleted/nonexistent user fails cleanly with 401 SESSION_INVALID (never 500)
    const ghostId = randomUUID();
    const ghostToken = jwt.sign({ userId: ghostId, sub: ghostId }, env.JWT_ACCESS_TOKEN_SECRET, {
      algorithm: "HS256",
      expiresIn: "1h",
    });
    const ghostPrefs = await fetch(`${baseUrl}/api/productivity/preferences`, {
      headers: { Cookie: `accessToken=${ghostToken}` },
    });
    expect(ghostPrefs.status).toBe(401);
    expect(await ghostPrefs.json()).toMatchObject({ code: "SESSION_INVALID" });
  });

  it("errorMiddleware translates PostgreSQL schema/constraint codes cleanly without 500s", () => {
    const errSpy = vi.spyOn(logger, "error").mockImplementation(() => logger);
    const warnSpy = vi.spyOn(logger, "warn").mockImplementation(() => logger);
    try {
      const makeRes = () => ({
        status: vi.fn().mockReturnThis(),
        json: vi.fn().mockReturnThis(),
      });

      // Missing table / enum type -> 503 DATABASE_MIGRATION_REQUIRED
      for (const code of ["42P01", "42704"]) {
        const res = makeRes();
        errorMiddleware(
          makePgError(code, 'relation "user_preferences" does not exist', {
            table: "user_preferences",
          }),
          { path: "/api/productivity/preferences", requestId: "r1" } as any,
          res as any,
          vi.fn()
        );
        expect(res.status).toHaveBeenCalledWith(503);
        expect(res.json).toHaveBeenCalledWith(
          expect.objectContaining({ code: "DATABASE_MIGRATION_REQUIRED" })
        );
      }

      // User FK violation (23503) -> 401 SESSION_INVALID
      const fkRes = makeRes();
      errorMiddleware(
        makePgError("23503", "fk error", {
          table: "ai_chats",
          constraint: "ai_chats_user_id_users_id_fk",
        }),
        { path: "/api/assistant", requestId: "r2" } as any,
        fkRes as any,
        vi.fn()
      );
      expect(fkRes.status).toHaveBeenCalledWith(401);
      expect(fkRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ code: "SESSION_INVALID" })
      );

      // Unique violation (23505) -> 409 CONFLICT
      const dupRes = makeRes();
      errorMiddleware(
        makePgError("23505", "unique violation", {
          table: "bookmarks",
          constraint: "bookmarks_user_normalized_url_unique",
        }),
        { path: "/api/productivity/bookmarks", requestId: "r3" } as any,
        dupRes as any,
        vi.fn()
      );
      expect(dupRes.status).toHaveBeenCalledWith(409);
      expect(dupRes.json).toHaveBeenCalledWith(
        expect.objectContaining({ code: "CONFLICT" })
      );
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });
});
