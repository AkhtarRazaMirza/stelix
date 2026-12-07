import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { db } from "../config/db.js";
import {
  corsairAccounts,
  corsairIntegrations,
  usersTable,
} from "../db/schema.js";
import { ConflictError, NotFoundError, ValidationError } from "../errors/app.errors.js";
import { ProductivityRepository } from "../repositories/productivity/productivity.repository.js";
import { ProductivityService } from "../services/productivity/productivity.service.js";
import { WeatherService } from "../services/productivity/weather.service.js";
import { createProductivityTools } from "../agents/tools/productivity.tool.js";
import { ToolArgumentError } from "../agents/tools/tool-helpers.js";
import {
  buildCsv,
  calculateHabitStreak,
  computeNextRecurrenceDate,
  escapeCsvCell,
  normalizeHttpUrl,
} from "../validations/productivity/productivity.validation.js";
import { serverConfig } from "../config/server.js";
import type { EmailService } from "../services/email.service.js";
import type { CalendarService } from "../services/calendar.service.js";
import type { GmailService } from "../services/gmail.service.js";
import type { IntegrationRepository } from "../repositories/integration.repository.js";
import { assertSafeTestDatabaseUrl } from "../config/test-db-guard.js";
import { env } from "../env.js";

const USER_A = "aaaaaaaa-1111-4111-8111-111111111111";
const USER_B = "bbbbbbbb-2222-4222-8222-222222222222";

const mockGmailService = {
  getInbox: vi.fn(async () => ({
    emails: [
      {
        id: "m1",
        threadId: "t1",
        from: "boss@example.com",
        to: "me@example.com",
        subject: "Q4 Review",
        snippet: "Please review",
        receivedAt: new Date().toISOString(),
        isRead: false,
      },
    ],
    nextPageToken: null,
  })),
} as unknown as GmailService;

const mockCalendarService = {
  listEvents: vi.fn(async () => ({ events: [], nextPageToken: null })),
  getUpcomingEvents: vi.fn(async () => []),
} as unknown as CalendarService;

const mockIntegrationRepo = {
  getByUserId: vi.fn(async () => []),
} as unknown as IntegrationRepository;

describe("Productivity Domain Helpers & Weather Service", () => {
  it("normalizes safe HTTP/HTTPS URLs and rejects unsafe schemes", () => {
    expect(normalizeHttpUrl("https://Example.COM/")).toBe("https://example.com");
    expect(normalizeHttpUrl("https://example.com:443/docs")).toBe(
      "https://example.com/docs"
    );
    expect(normalizeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeHttpUrl("data:text/html,hi")).toBeNull();
    expect(normalizeHttpUrl("https://user:pass@example.com")).toBeNull();
  });

  it("escapes CSV cells against spreadsheet formula injection", () => {
    expect(escapeCsvCell("=CMD()")).toBe("'=CMD()");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-500")).toBe("'-500");
    expect(escapeCsvCell("@SUM")).toBe("'@SUM");
    const csv = buildCsv(["Note"], [["=HYPERLINK(\"x\")"]]);
    expect(csv).toContain("'=HYPERLINK");
  });

  it("computes recurrence dates and habit streaks accurately", () => {
    const base = new Date("2026-12-04T09:00:00.000Z");
    expect(computeNextRecurrenceDate(base, "daily")?.toISOString()).toBe(
      "2026-12-05T09:00:00.000Z"
    );
    expect(computeNextRecurrenceDate(base, "weekly")?.toISOString()).toBe(
      "2026-12-11T09:00:00.000Z"
    );
    expect(computeNextRecurrenceDate(base, "monthly")?.toISOString()).toBe(
      "2027-01-04T09:00:00.000Z"
    );
    expect(
      calculateHabitStreak(
        ["2026-12-02", "2026-12-03", "2026-12-04"],
        "2026-12-04"
      )
    ).toBe(3);
  });

  it("handles missing OWM_API_KEY and caches valid OWM responses", async () => {
    const weatherSvc = new WeatherService();
    weatherSvc.clearCache();

    const orig = env.OWM_API_KEY;
    (env as { OWM_API_KEY: string }).OWM_API_KEY = "";
    const unconfigured = await weatherSvc.getWeather({ city: "Mumbai" });
    expect(unconfigured.configured).toBe(false);

    (env as { OWM_API_KEY: string }).OWM_API_KEY = "mock-key";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      if (String(url).includes("/weather")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              name: "Mumbai",
              sys: { country: "IN" },
              main: { temp: 30, feels_like: 32, humidity: 70 },
              wind: { speed: 3 },
              weather: [{ main: "Clear", description: "clear sky", icon: "01d" }],
            }),
            { status: 200 }
          )
        );
      }
      return Promise.resolve(new Response(JSON.stringify({ list: [] }), { status: 200 }));
    });

    const first = await weatherSvc.getWeather({ city: "Mumbai" });
    const second = await weatherSvc.getWeather({ city: "Mumbai" });
    expect(first.configured).toBe(true);
    expect(second.configured).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    fetchSpy.mockRestore();
    (env as { OWM_API_KEY: string }).OWM_API_KEY = orig;
  });
});

describe("Productivity Services, PostgreSQL Constraints & Tenant Isolation", () => {
  const repo = new ProductivityRepository();
  const weatherSvc = new WeatherService();
  const service = new ProductivityService(
    repo,
    weatherSvc,
    mockGmailService,
    mockCalendarService,
    mockIntegrationRepo
  );

  beforeAll(async () => {
    assertSafeTestDatabaseUrl(process.env.DATABASE_URL, process.env.NODE_ENV);
    await db.delete(usersTable).where(inArray(usersTable.id, [USER_A, USER_B]));
  });

  beforeEach(async () => {
    await db.delete(usersTable).where(inArray(usersTable.id, [USER_A, USER_B]));
    await db.insert(usersTable).values([
      { id: USER_A, fullName: "User Alpha", email: "alpha@stelix.test" },
      { id: USER_B, fullName: "User Beta", email: "beta@stelix.test" },
    ]);
  });

  afterAll(async () => {
    assertSafeTestDatabaseUrl(process.env.DATABASE_URL, process.env.NODE_ENV);
    await db.delete(usersTable).where(inArray(usersTable.id, [USER_A, USER_B]));
  });

  it("isolates tasks per user and spawns exactly one next occurrence for recurring completion", async () => {
    const task = await service.createTask(USER_A, {
      title: "Daily Standup Notes",
      description: "",
      notes: "",
      status: "todo",
      priority: "high",
      category: "Work",
      tags: ["daily"],
      deadline: "2026-12-04T09:00:00.000Z",
      recurrence: "daily",
    });

    // User B cannot update or delete User A's task
    await expect(
      service.updateTask(USER_B, task.id, { status: "done" })
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.deleteTask(USER_B, task.id)).rejects.toBeInstanceOf(
      NotFoundError
    );

    const completed = await service.updateTask(USER_A, task.id, {
      status: "done",
    });
    expect(completed.task.status).toBe("done");
    expect(completed.spawnedNextTask).not.toBeNull();
    expect(completed.spawnedNextTask?.status).toBe("todo");

    // Re-marking done does not create duplicate recurring instance
    const again = await service.updateTask(USER_A, task.id, { status: "done" });
    expect(again.spawnedNextTask).toBeNull();
  });

  it("persists timestamped Pomodoro state and deduplicates completion retries via idempotencyKey", async () => {
    const started = await service.updatePomodoroState(USER_A, {
      action: "start",
      mode: "work",
      durationSeconds: 1500,
      label: "Deep Work",
    });
    expect(started.status).toBe("running");
    expect(started.targetEndAt).not.toBeNull();
    expect(Number.isFinite(started.remainingSeconds)).toBe(true);
    expect(started.remainingSeconds).toBeGreaterThan(0);

    const paused = await service.updatePomodoroState(USER_A, { action: "pause" });
    expect(paused.status).toBe("paused");
    expect(paused.remainingSecondsOnPause).toBeGreaterThan(0);
    expect(paused.remainingSeconds).toBe(paused.remainingSecondsOnPause);

    const switched = await service.updatePomodoroState(USER_A, {
      action: "switch_mode",
      mode: "short_break",
      durationSeconds: 300,
    });
    expect(switched.status).toBe("idle");
    expect(switched.remainingSeconds).toBe(300);

    const resetBack = await service.updatePomodoroState(USER_A, {
      action: "reset",
      mode: "work",
      durationSeconds: 1500,
    });
    expect(resetBack.status).toBe("idle");
    expect(resetBack.remainingSeconds).toBe(1500);

    const firstDone = await service.completePomodoroSession(USER_A, {
      mode: "work",
      durationSeconds: 1500,
      label: "Deep Work",
      idempotencyKey: "idem-pomo-1",
    });
    expect(firstDone.duplicate).toBe(false);
    expect(firstDone.state.mode).toBe("short_break");
    expect(Number.isFinite(firstDone.state.remainingSeconds)).toBe(true);
    expect(firstDone.state.remainingSeconds).toBeGreaterThan(0);

    const retryDone = await service.completePomodoroSession(USER_A, {
      mode: "work",
      durationSeconds: 1500,
      label: "Deep Work",
      idempotencyKey: "idem-pomo-1",
    });
    expect(retryDone.duplicate).toBe(true);
    expect(Number.isFinite(retryDone.state.remainingSeconds)).toBe(true);

    const breakDone = await service.completePomodoroSession(USER_A, {
      mode: "short_break",
      durationSeconds: 300,
      label: "Short Break",
      autoSwitch: false,
    });
    expect(breakDone.duplicate).toBe(false);
    expect(breakDone.state.mode).toBe("work");
    expect(breakDone.state.status).toBe("idle");
    expect(breakDone.state.remainingSeconds).toBe(1500);

    const overview = await service.getPomodoroOverview(USER_A);
    expect(overview.sessions).toHaveLength(2);
    expect(overview.state.remainingSeconds).toBe(1500);
  });

  it("enforces unique normalized bookmark URLs per user while allowing across users", async () => {
    await service.createBookmark(USER_A, {
      title: "Stelix",
      url: "https://stelix.dev/",
      description: "",
      folder: "Work",
      tags: ["app"],
      isFavorite: true,
    });

    await expect(
      service.createBookmark(USER_A, {
        title: "Stelix Dup",
        url: "https://STELIX.dev",
        description: "",
        folder: "Work",
        tags: [],
        isFavorite: false,
      })
    ).rejects.toBeInstanceOf(ConflictError);

    const userBBookmark = await service.createBookmark(USER_B, {
      title: "Stelix B",
      url: "https://stelix.dev",
      description: "",
      folder: "Work",
      tags: [],
      isFavorite: false,
    });
    expect(userBBookmark.userId).toBe(USER_B);
  });

  it("handles expenses, budgets, habits, notes conversion, and unified analytics aggregation", async () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    await service.createExpense(USER_A, {
      type: "income",
      amount: 80000,
      category: "Salary",
      date: todayStr,
      note: "Salary",
    });
    await service.createExpense(USER_A, {
      type: "expense",
      amount: 1200.5,
      category: "Food & Dining",
      date: todayStr,
      note: "Dinner",
    });
    await service.upsertBudget(USER_A, "Food & Dining", 5000);

    const habit = await service.createHabit(USER_A, {
      name: "Walk 5k steps",
      description: "",
      color: "emerald",
      weeklyGoal: 7,
    });
    const toggle1 = await service.toggleHabitLog(USER_A, habit.id, todayStr);
    expect(toggle1.completed).toBe(true);

    const note = await service.createNote(USER_A, {
      kind: "inbox",
      title: "",
      content: "Review server logs",
    });
    const converted = await service.convertNoteToTask(USER_A, note.id);
    expect(converted.task.title).toBe("Review server logs");

    const dashboard = await service.getUnifiedDashboard(USER_A, {
      range: "30d",
    });
    expect(dashboard.preferences.currency).toBe("INR");
    expect(dashboard.finance.monthlyIncome).toBe(80000);
    expect(dashboard.finance.monthlyExpense).toBe(1200.5);
    expect(dashboard.habits.completedToday).toBe(1);
    expect(dashboard.tasks.total).toBe(1);
  });

  it("executes AI productivity tools with strict userId scoping and destructive confirmation", async () => {
    const tools = createProductivityTools(service);
    const createTool = tools.find((t) => t.name === "create_task")!;
    const deleteTool = tools.find((t) => t.name === "delete_task")!;
    const summaryTool = tools.find((t) => t.name === "get_productivity_summary")!;

    const created = await createTool.execute(USER_A, {
      title: "AI Created Task",
      priority: "high",
    });
    expect(created.status).toBe("success");
    const taskId = String(created.data.id);

    // Destructive delete without confirmed=true asks for confirmation
    const unconfirmed = await deleteTool.execute(USER_A, { taskId });
    expect(unconfirmed.status).toBe("error");
    expect(unconfirmed.data.requiresConfirmation).toBe(true);

    // Invalid UUID throws ToolArgumentError
    await expect(
      deleteTool.execute(USER_A, { taskId: "not-a-uuid", confirmed: true })
    ).rejects.toBeInstanceOf(ToolArgumentError);

    const summary = await summaryTool.execute(USER_A, { range: "today" });
    expect(summary.status).toBe("success");
    expect((summary.data.tasks as { total: number }).total).toBe(1);
  });

  it("blocks cross-tenant taskId/plannerEventId linking, inverted planner updates, archived habit inflation, and deletes Corsair accounts on account deletion", async () => {
    const taskA = await service.createTask(USER_A, {
      title: "Alpha Secret Task",
      description: "",
      notes: "",
      status: "todo",
      priority: "high",
      category: "Work",
      tags: [],
      deadline: null,
      recurrence: "none",
    });

    const eventA = await service.createPlannerEvent(USER_A, {
      title: "Alpha Block",
      description: "",
      location: "",
      startAt: "2026-12-04T10:00:00.000Z",
      endAt: "2026-12-04T11:00:00.000Z",
      category: "Personal",
      allDay: false,
      taskId: taskA.id,
    });

    // User B cannot attach User A's taskId or plannerEventId to Pomodoro, Planner, or Notes
    await expect(
      service.updatePomodoroState(USER_B, { action: "set_meta", taskId: taskA.id })
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.createPlannerEvent(USER_B, {
        title: "Probe",
        description: "",
        location: "",
        startAt: "2026-12-04T12:00:00.000Z",
        endAt: "2026-12-04T13:00:00.000Z",
        category: "Personal",
        allDay: false,
        taskId: taskA.id,
      })
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.createNote(USER_B, {
        kind: "note",
        title: "Probe",
        content: "Probe",
        plannerEventId: eventA.id,
      })
    ).rejects.toBeInstanceOf(NotFoundError);

    // Inverted planner update (endAt < startAt) rejected with ValidationError
    await expect(
      service.updatePlannerEvent(USER_A, eventA.id, {
        endAt: "2026-12-04T09:00:00.000Z",
      })
    ).rejects.toBeInstanceOf(ValidationError);

    // Archiving a habit logged today must exclude it from dashboard completedToday
    const todayStr = new Date().toISOString().slice(0, 10);
    const habit = await service.createHabit(USER_A, {
      name: "Temporary Habit",
      description: "",
      color: "emerald",
      weeklyGoal: 7,
    });
    await service.toggleHabitLog(USER_A, habit.id, todayStr);
    await service.updateHabit(USER_A, habit.id, { archived: true });
    const dash = await service.getUnifiedDashboard(USER_A, { range: "today" });
    expect(dash.habits.activeCount).toBe(0);
    expect(dash.habits.completedToday).toBe(0);

    // Account deletion cleans up corsair_accounts as well as user row
    const integId = "test-integ-cleanup";
    await db
      .insert(corsairIntegrations)
      .values({ id: integId, name: "gmail-test-cleanup" })
      .onConflictDoNothing();
    await db
      .insert(corsairAccounts)
      .values({
        id: "test-acct-cleanup-a",
        tenantId: USER_A,
        integrationId: integId,
      })
      .onConflictDoNothing();

    await service.deleteAccount(USER_A);

    const remainingAccounts = await db
      .select()
      .from(corsairAccounts)
      .where(eq(corsairAccounts.tenantId, USER_A));
    expect(remainingAccounts).toHaveLength(0);
  });
});

describe("Productivity HTTP Routes (Auth, CSRF & Validation)", () => {
  it("blocks unauthenticated requests (401), enforces CSRF (403), and serves authenticated endpoints", async () => {
    await db.delete(usersTable).where(inArray(usersTable.id, [USER_A]));
    await db.insert(usersTable).values({
      id: USER_A,
      fullName: "HTTP Tester",
      email: "http@stelix.test",
    });

    const app = serverConfig();
    const server = app.listen(0);
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const base = `http://127.0.0.1:${port}`;
    const token = jwt.sign({ userId: USER_A }, env.JWT_ACCESS_TOKEN_SECRET, {
      expiresIn: "1h",
    });

    try {
      // Unauthenticated GET -> 401
      const unauth = await fetch(`${base}/api/productivity/tasks`);
      expect(unauth.status).toBe(401);

      // Authenticated POST without CSRF header -> 403
      const noCsrf = await fetch(`${base}/api/productivity/tasks`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: `accessToken=${token}`,
        },
        body: JSON.stringify({ title: "CSRF test" }),
      });
      expect(noCsrf.status).toBe(403);

      // Authenticated POST with CSRF header -> 201
      const okCreate = await fetch(`${base}/api/productivity/tasks`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: `accessToken=${token}`,
          "x-csrf-protection": "1",
        },
        body: JSON.stringify({ title: "API Created Task", priority: "urgent" }),
      });
      expect(okCreate.status).toBe(201);

      // Negative expense rejected with 400
      const badExp = await fetch(`${base}/api/productivity/expenses`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: `accessToken=${token}`,
          "x-csrf-protection": "1",
        },
        body: JSON.stringify({
          type: "expense",
          amount: -25,
          category: "Other",
          date: "2026-12-04",
        }),
      });
      expect(badExp.status).toBe(400);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await db.delete(usersTable).where(inArray(usersTable.id, [USER_A]));
    }
  });
});
