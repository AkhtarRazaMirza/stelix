import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcrypt";
import { eq } from "drizzle-orm";
import jwt from "jsonwebtoken";

const { mockVerifyIdToken } = vi.hoisted(() => ({
  mockVerifyIdToken: vi.fn(),
}));

vi.mock("../config/google.auth.js", () => ({
  googleOAuth2Client: {
    verifyIdToken: mockVerifyIdToken,
  },
}));

// Simulate production shared-domain cookie configuration safely in tests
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
      GOOGLE_OAUTH_CLIENT_ID: "test-google-client-id",
    },
  };
});

import { db } from "../config/db.js";
import { assertSafeTestDatabaseUrl } from "../config/test-db-guard.js";
import { usersTable } from "../db/schema.js";
import { serverConfig } from "../config/server.js";
import { env } from "../env.js";

const TEST_EMAIL = "cookie-prod-parity@stelix.test";
const TEST_PASSWORD = "Password123!";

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

describe("Production Auth Cookie & Session Lifecycle (HTTP Integration)", () => {
  let baseUrl = "";
  let closeServer: (() => Promise<void>) | null = null;
  let testUserId = "";

  beforeAll(async () => {
    assertSafeTestDatabaseUrl(process.env.DATABASE_URL, "test");
    await db.delete(usersTable).where(eq(usersTable.email, TEST_EMAIL));

    const app = serverConfig();
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const port = (server.address() as { port: number }).port;
    baseUrl = `http://127.0.0.1:${port}`;
    closeServer = () =>
      new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await db.delete(usersTable).where(eq(usersTable.email, TEST_EMAIL));
    const passwordHash = await bcrypt.hash(TEST_PASSWORD, 10);
    const [created] = await db
      .insert(usersTable)
      .values({
        fullName: "Prod Cookie User",
        email: TEST_EMAIL,
        passwordHash,
        emailVerified: true,
      })
      .returning();
    testUserId = created!.id;
  });

  afterAll(async () => {
    assertSafeTestDatabaseUrl(process.env.DATABASE_URL, "test");
    await db.delete(usersTable).where(eq(usersTable.email, TEST_EMAIL));
    if (closeServer) await closeServer();
  });

  it("password login issues shared-domain HttpOnly Secure SameSite=Lax cookie and clears stale host-only cookie", async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-protection": "1",
      },
      body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
    });

    expect(res.status).toBe(200);
    const cookies = getSetCookies(res);
    const domainSet = cookies.find(
      (c) => c.startsWith("accessToken=") && !c.includes("accessToken=;")
    );
    expect(domainSet).toBeDefined();
    expect(domainSet).toContain("Domain=.stelix.akhtarraza.in");
    expect(domainSet).toContain("Path=/");
    expect(domainSet).toContain("HttpOnly");
    expect(domainSet).toContain("Secure");
    expect(domainSet).toContain("SameSite=Lax");

    // Must also clear any legacy host-only accessToken cookie
    const hostClear = cookies.find(
      (c) => c.startsWith("accessToken=;") && !c.includes("Domain=")
    );
    expect(hostClear).toBeDefined();
  });

  it("Google Sign-In issues matching shared-domain HttpOnly Secure SameSite=Lax cookie", async () => {
    mockVerifyIdToken.mockResolvedValueOnce({
      getPayload: () => ({
        email: TEST_EMAIL,
        name: "Prod Cookie User",
        picture: "https://lh3.googleusercontent.com/test",
      }),
    });

    const res = await fetch(`${baseUrl}/api/auth/google`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-csrf-protection": "1",
      },
      body: JSON.stringify({ idToken: "valid-google-id-token" }),
    });

    expect(res.status).toBe(200);
    const cookies = getSetCookies(res);
    const domainSet = cookies.find(
      (c) => c.startsWith("accessToken=") && !c.includes("accessToken=;")
    );
    expect(domainSet).toContain("Domain=.stelix.akhtarraza.in");
    expect(domainSet).toContain("Path=/");
    expect(domainSet).toContain("HttpOnly");
    expect(domainSet).toContain("Secure");
    expect(domainSet).toContain("SameSite=Lax");
  });

  it("logout clears both the shared-domain cookie and any stale host-only cookie", async () => {
    const token = jwt.sign({ userId: testUserId }, env.JWT_ACCESS_TOKEN_SECRET, {
      algorithm: "HS256",
      expiresIn: "1h",
    });

    const res = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: {
        Cookie: `accessToken=${token}`,
        "x-csrf-protection": "1",
      },
    });

    expect(res.status).toBe(200);
    const cookies = getSetCookies(res);
    const domainClear = cookies.find(
      (c) =>
        c.startsWith("accessToken=;") &&
        c.includes("Domain=.stelix.akhtarraza.in") &&
        c.includes("Path=/") &&
        c.includes("HttpOnly") &&
        c.includes("Secure") &&
        c.includes("SameSite=Lax")
    );
    const hostClear = cookies.find(
      (c) => c.startsWith("accessToken=;") && !c.includes("Domain=")
    );
    expect(domainClear).toBeDefined();
    expect(hostClear).toBeDefined();
  });

  it("rejects invalid and expired JWTs cleanly with 401", async () => {
    const expired = jwt.sign({ userId: testUserId }, env.JWT_ACCESS_TOKEN_SECRET, {
      algorithm: "HS256",
      expiresIn: -10,
    });

    for (const badToken of ["not-a-jwt", expired]) {
      const res = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Cookie: `accessToken=${badToken}` },
      });
      expect(res.status).toBe(401);
    }
  });
});
