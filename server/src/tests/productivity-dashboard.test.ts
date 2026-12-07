import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { inArray } from "drizzle-orm";
import jwt from "jsonwebtoken";

import { db } from "../config/db.js";
import { assertSafeTestDatabaseUrl } from "../config/test-db-guard.js";
import {
  bookmarksTable,
  budgetsTable,
  expensesTable,
  habitLogsTable,
  habitsTable,
  notesTable,
  pomodoroSessionsTable,
  tasksTable,
  usersTable,
} from "../db/schema.js";
import { serverConfig } from "../config/server.js";
import { env } from "../env.js";
import { logger } from "../config/logger.js";
import { errorMiddleware } from "../middleware/error.middleware.js";
import { getLocalDateString } from "../validations/productivity/productivity.validation.js";

const USER_A = "77777777-7777-4777-8777-777777777771";
const USER_B = "77777777-7777-4777-8777-777777777772";

describe("GET /api/productivity/dashboard — Analytics, Ranges, Isolation & Failure Handling", () => {
  let baseUrl = "";
  let closeServer: (() => Promise<void>) | null = null;
  let tokenA = "";
  let tokenB = "";

  beforeAll(async () => {
    assertSafeTestDatabaseUrl(process.env.DATABASE_URL, process.env.NODE_ENV);
    await db.delete(usersTable).where(inArray(usersTable.id, [USER_A, USER_B]));

    const app = serverConfig();
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
    closeServer = () =>
      new Promise<void>((resolve) => server.close(() => resolve()));

    tokenA = jwt.sign({ userId: USER_A }, env.JWT_ACCESS_TOKEN_SECRET, {
      algorithm: "HS256",
      expiresIn: "1h",
    });
    tokenB = jwt.sign({ userId: USER_B }, env.JWT_ACCESS_TOKEN_SECRET, {
      algorithm: "HS256",
      expiresIn: "1h",
    });
  });

  beforeEach(async () => {
    await db.delete(usersTable).where(inArray(usersTable.id, [USER_A, USER_B]));
    await db.insert(usersTable).values([
      { id: USER_A, fullName: "Dashboard User A", email: "dash-a@stelix.test" },
      { id: USER_B, fullName: "Dashboard User B", email: "dash-b@stelix.test" },
    ]);
  });

  afterAll(async () => {
    assertSafeTestDatabaseUrl(process.env.DATABASE_URL, process.env.NODE_ENV);
    await db.delete(usersTable).where(inArray(usersTable.id, [USER_A, USER_B]));
    if (closeServer) {
      await closeServer();
    }
  });

  it("rejects unauthenticated requests with 401", async () => {
    const res = await fetch(`${baseUrl}/api/productivity/dashboard?range=7d`);
    expect(res.status).toBe(401);
  });

  it("returns valid empty analytics for a user with no productivity records across all supported ranges", async () => {
    for (const query of [
      "range=7d",
      "range=today",
      "range=30d",
      "range=90d",
      "range=custom&from=2026-12-01&to=2026-12-07",
    ]) {
      const res = await fetch(`${baseUrl}/api/productivity/dashboard?${query}`, {
        headers: { Cookie: `accessToken=${tokenB}` },
      });
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        tasks: { total: number; overdue: number };
        focus: { rangeSessions: number; rangeMinutes: number };
        bookmarks: { total: number };
        finance: { monthlyExpense: number; monthlyBudget: number };
        habits: { activeCount: number; completedToday: number };
        recentNotes: unknown[];
      };
      expect(data.tasks.total).toBe(0);
      expect(data.tasks.overdue).toBe(0);
      expect(data.focus.rangeSessions).toBe(0);
      expect(data.focus.rangeMinutes).toBe(0);
      expect(data.bookmarks.total).toBe(0);
      expect(data.finance.monthlyExpense).toBe(0);
      expect(data.finance.monthlyBudget).toBe(0);
      expect(data.habits.activeCount).toBe(0);
      expect(data.habits.completedToday).toBe(0);
      expect(data.recentNotes).toEqual([]);
    }
  });

  it("aggregates existing productivity records for range=7d and enforces strict per-user isolation", async () => {
    const today = getLocalDateString(new Date(), "Asia/Kolkata");
    const monthPrefix = today.slice(0, 7);

    await db.insert(tasksTable).values([
      { userId: USER_A, title: "User A Todo", status: "todo", priority: "high" },
      {
        userId: USER_A,
        title: "User A Done",
        status: "done",
        priority: "medium",
        completedAt: new Date(),
      },
    ]);
    await db.insert(pomodoroSessionsTable).values({
      userId: USER_A,
      mode: "work",
      durationSeconds: 1500,
      startedAt: new Date(Date.now() - 1_500_000),
      completedAt: new Date(),
    });
    await db.insert(bookmarksTable).values({
      userId: USER_A,
      url: "https://stelix.example.com",
      normalizedUrl: "https://stelix.example.com",
      title: "Stelix Docs",
      isFavorite: true,
    });
    await db.insert(budgetsTable).values({
      userId: USER_A,
      month: monthPrefix,
      category: "Software & Tools",
      monthlyLimit: "500.00",
    });
    await db.insert(expensesTable).values({
      userId: USER_A,
      type: "expense",
      category: "Software & Tools",
      amount: "125.00",
      date: today,
    });
    const [habit] = await db
      .insert(habitsTable)
      .values({ userId: USER_A, name: "Deep Work" })
      .returning();
    await db.insert(habitLogsTable).values({
      userId: USER_A,
      habitId: habit!.id,
      logDate: today,
    });
    await db.insert(notesTable).values({
      userId: USER_A,
      title: "User A Note",
      content: "Private",
      kind: "note",
    });

    const resA = await fetch(`${baseUrl}/api/productivity/dashboard?range=7d`, {
      headers: { Cookie: `accessToken=${tokenA}` },
    });
    expect(resA.status).toBe(200);
    const dataA = (await resA.json()) as {
      range: string;
      tasks: { total: number; todo: number; done: number };
      focus: { rangeSessions: number; rangeMinutes: number };
      bookmarks: { total: number; favorites: number };
      finance: { monthlyExpense: number; monthlyBudget: number; budgetUtilizationPct: number };
      habits: { activeCount: number; completedToday: number };
      recentNotes: Array<{ title: string }>;
    };
    expect(dataA.range).toBe("7d");
    expect(dataA.tasks).toMatchObject({ total: 2, todo: 1, done: 1 });
    expect(dataA.focus).toMatchObject({ rangeSessions: 1, rangeMinutes: 25 });
    expect(dataA.bookmarks).toMatchObject({ total: 1, favorites: 1 });
    expect(dataA.finance).toMatchObject({
      monthlyExpense: 125,
      monthlyBudget: 500,
      budgetUtilizationPct: 25,
    });
    expect(dataA.habits).toMatchObject({ activeCount: 1, completedToday: 1 });
    expect(dataA.recentNotes.map((n) => n.title)).toEqual(["User A Note"]);

    // USER_B must see zero of USER_A's records
    const resB = await fetch(`${baseUrl}/api/productivity/dashboard?range=7d`, {
      headers: { Cookie: `accessToken=${tokenB}` },
    });
    expect(resB.status).toBe(200);
    const dataB = (await resB.json()) as typeof dataA;
    expect(dataB.tasks.total).toBe(0);
    expect(dataB.focus.rangeSessions).toBe(0);
    expect(dataB.bookmarks.total).toBe(0);
    expect(dataB.finance.monthlyExpense).toBe(0);
    expect(dataB.habits.activeCount).toBe(0);
    expect(dataB.recentNotes).toEqual([]);
  });

  it("rejects invalid custom calendar dates and missing custom bounds with 400 VALIDATION_ERROR instead of 500", async () => {
    for (const invalidQuery of [
      "range=custom&from=2026-99-99&to=2026-12-07",
      "range=custom&from=2026-02-30&to=2026-03-01",
      "range=custom",
      "range=invalid",
    ]) {
      const res = await fetch(
        `${baseUrl}/api/productivity/dashboard?${invalidQuery}`,
        { headers: { Cookie: `accessToken=${tokenA}` } }
      );
      expect(res.status).toBe(400);
      const body = (await res.json()) as { code: string };
      expect(body.code).toBe("VALIDATION_ERROR");
    }
  });

  it("translates missing database schema errors (42P01 / 42703) to structured 503 DATABASE_MIGRATION_REQUIRED", () => {
    const logSpy = vi.spyOn(logger, "error").mockImplementation(() => logger);
    const mockRes = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };

    try {
      const missingTableErr = new Error(
        'Failed query: select ... from "user_preferences"'
      ) as Error & { cause?: { code: string; message: string } };
      missingTableErr.cause = {
        code: "42P01",
        message: 'relation "user_preferences" does not exist',
      };

      errorMiddleware(
        missingTableErr,
        { path: "/api/productivity/dashboard", requestId: "req-db-42p01" } as any,
        mockRes as any,
        vi.fn()
      );

      expect(mockRes.status).toHaveBeenCalledWith(503);
      expect(mockRes.json).toHaveBeenCalledWith({
        error:
          "Database schema is out of date. Run database migrations before serving requests.",
        code: "DATABASE_MIGRATION_REQUIRED",
      });
    } finally {
      logSpy.mockRestore();
    }
  });
});
