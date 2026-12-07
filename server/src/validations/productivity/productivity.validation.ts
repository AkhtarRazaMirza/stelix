import { z } from "zod";

export const TASK_STATUSES = ["todo", "in_progress", "done"] as const;
export const TASK_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export const TASK_RECURRENCES = ["none", "daily", "weekly", "monthly"] as const;
export const POMODORO_MODES = ["work", "short_break", "long_break"] as const;
export const EXPENSE_TYPES = ["expense", "income"] as const;
export const NOTE_KINDS = ["inbox", "note", "daily_review"] as const;

export const EXPENSE_CATEGORIES = [
  "Food & Dining",
  "Transport",
  "Housing & Utilities",
  "Software & Tools",
  "Health & Fitness",
  "Entertainment",
  "Shopping",
  "Salary",
  "Freelance",
  "Other",
] as const;

export const uuidParamSchema = z.object({
  id: z.string().uuid("Invalid resource ID"),
});

// ---- Preferences ----
export const updatePreferencesSchema = z.object({
  timezone: z.string().trim().min(1).max(80).optional(),
  currency: z.enum(["INR", "USD", "EUR", "GBP", "JPY"]).optional(),
  weatherCity: z.string().trim().min(1).max(100).optional(),
  tempUnit: z.enum(["metric", "imperial"]).optional(),
  pomodoroWorkMin: z.coerce.number().int().min(1).max(120).optional(),
  pomodoroBreakMin: z.coerce.number().int().min(1).max(60).optional(),
  pomodoroLongBreakMin: z.coerce.number().int().min(1).max(90).optional(),
  pomodoroAutoSwitch: z.boolean().optional(),
  soundEnabled: z.boolean().optional(),
  notificationsEnabled: z.boolean().optional(),
  theme: z.enum(["dark", "light", "system"]).optional(),
});

// ---- Tasks ----
export const createTaskSchema = z.object({
  title: z.string().trim().min(1, "Task title is required").max(200),
  description: z.string().trim().max(2000).default(""),
  notes: z.string().trim().max(5000).default(""),
  status: z.enum(TASK_STATUSES).default("todo"),
  priority: z.enum(TASK_PRIORITIES).default("medium"),
  category: z.string().trim().min(1).max(50).default("General"),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).default([]),
  deadline: z.string().datetime({ offset: true }).nullable().optional(),
  recurrence: z.enum(TASK_RECURRENCES).default("none"),
});

export const updateTaskSchema = createTaskSchema.partial();

export const bulkTaskStatusSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(100),
  status: z.enum(TASK_STATUSES),
});

export const listTasksQuerySchema = z.object({
  status: z.enum(["all", ...TASK_STATUSES]).optional(),
  priority: z.enum(["all", ...TASK_PRIORITIES]).optional(),
  category: z.string().trim().max(50).optional(),
  search: z.string().trim().max(120).optional(),
  due: z.enum(["all", "today", "upcoming", "overdue"]).optional(),
  sort: z.enum(["deadline", "priority", "created"]).optional(),
});

// ---- Pomodoro ----
export const updatePomodoroStateSchema = z.object({
  action: z.enum(["start", "pause", "resume", "reset", "switch_mode", "set_meta"]),
  mode: z.enum(POMODORO_MODES).optional(),
  durationSeconds: z.coerce.number().int().min(10).max(14400).optional(),
  taskId: z.string().uuid().nullable().optional(),
  label: z.string().trim().min(1).max(120).optional(),
});

export const completePomodoroSchema = z.object({
  mode: z.enum(POMODORO_MODES).default("work"),
  durationSeconds: z.coerce.number().int().min(10).max(14400),
  taskId: z.string().uuid().nullable().optional(),
  label: z.string().trim().min(1).max(120).default("Deep Focus"),
  startedAt: z.string().datetime({ offset: true }).optional(),
  completedAt: z.string().datetime({ offset: true }).optional(),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
  autoSwitch: z.boolean().optional(),
});

// ---- Bookmarks ----
export function normalizeHttpUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    // Reject credentials embedded in URLs
    if (parsed.username || parsed.password) {
      return null;
    }
    parsed.hostname = parsed.hostname.toLowerCase();
    // Normalize trailing slash on bare origins and strip default ports
    if (
      (parsed.protocol === "http:" && parsed.port === "80") ||
      (parsed.protocol === "https:" && parsed.port === "443")
    ) {
      parsed.port = "";
    }
    const serialized = parsed.toString();
    return serialized.endsWith("/") && parsed.pathname === "/" && !parsed.search && !parsed.hash
      ? serialized.slice(0, -1)
      : serialized;
  } catch {
    return null;
  }
}

export const createBookmarkSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(160),
  url: z
    .string()
    .trim()
    .refine((val) => normalizeHttpUrl(val) !== null, {
      message: "Must be a valid http:// or https:// URL",
    }),
  description: z.string().trim().max(500).default(""),
  folder: z.string().trim().min(1).max(50).default("General"),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).default([]),
  isFavorite: z.boolean().default(false),
});

export const updateBookmarkSchema = createBookmarkSchema.partial();

// ---- Expenses & Budgets ----
export const createExpenseSchema = z.object({
  type: z.enum(EXPENSE_TYPES).default("expense"),
  amount: z.coerce
    .number()
    .positive("Amount must be greater than 0")
    .max(100_000_000, "Amount exceeds maximum limit"),
  category: z.string().trim().min(1).max(60),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"),
  note: z.string().trim().max(300).default(""),
  idempotencyKey: z.string().trim().min(1).max(120).optional(),
});

export const upsertBudgetSchema = z.object({
  category: z.string().trim().min(1).max(60),
  monthlyLimit: z.coerce
    .number()
    .positive("Monthly limit must be greater than 0")
    .max(100_000_000),
});

export const listExpensesQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  type: z.enum(["all", ...EXPENSE_TYPES]).optional(),
  category: z.string().trim().max(60).optional(),
  search: z.string().trim().max(120).optional(),
});

// ---- Weather ----
export const weatherQuerySchema = z.object({
  city: z.string().trim().min(1).max(100).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lon: z.coerce.number().min(-180).max(180).optional(),
  unit: z.enum(["metric", "imperial"]).optional(),
  persist: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

// ---- Habits ----
export const createHabitSchema = z.object({
  name: z.string().trim().min(1, "Habit name is required").max(100),
  description: z.string().trim().max(300).default(""),
  color: z
    .enum(["emerald", "blue", "amber", "violet", "rose"])
    .default("emerald"),
  weeklyGoal: z.coerce.number().int().min(1).max(7).default(7),
});

export const updateHabitSchema = createHabitSchema.partial().extend({
  archived: z.boolean().optional(),
});

export const toggleHabitLogSchema = z.object({
  logDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"),
});

// ---- Planner Events ----
export const createPlannerEventSchema = z
  .object({
    title: z.string().trim().min(1, "Event title is required").max(160),
    description: z.string().trim().max(1000).default(""),
    location: z.string().trim().max(200).default(""),
    startAt: z.string().datetime({ offset: true }),
    endAt: z.string().datetime({ offset: true }),
    category: z.string().trim().min(1).max(40).default("Personal"),
    allDay: z.boolean().default(false),
    taskId: z.string().uuid().nullable().optional(),
  })
  .refine((d) => Date.parse(d.endAt) >= Date.parse(d.startAt), {
    message: "End time must be after or equal to start time",
    path: ["endAt"],
  });

export const updatePlannerEventSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  location: z.string().trim().max(200).optional(),
  startAt: z.string().datetime({ offset: true }).optional(),
  endAt: z.string().datetime({ offset: true }).optional(),
  category: z.string().trim().min(1).max(40).optional(),
  allDay: z.boolean().optional(),
  taskId: z.string().uuid().nullable().optional(),
});

// ---- Notes, Quick Capture & Daily Review ----
export const createNoteSchema = z.object({
  kind: z.enum(NOTE_KINDS).default("inbox"),
  title: z.string().trim().max(160).default(""),
  content: z.string().trim().min(1, "Content is required").max(10000),
  reviewDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  mood: z.string().trim().max(30).nullable().optional(),
  taskId: z.string().uuid().nullable().optional(),
  plannerEventId: z.string().uuid().nullable().optional(),
});

export const updateNoteSchema = createNoteSchema.partial();

function isValidIsoCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [yStr, mStr, dStr] = value.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

const isoCalendarDateSchema = z
  .string()
  .refine(isValidIsoCalendarDate, "Date must be a valid YYYY-MM-DD calendar date");

export const dashboardQuerySchema = z
  .object({
    range: z.enum(["today", "7d", "30d", "90d", "custom"]).default("30d"),
    from: isoCalendarDateSchema.optional(),
    to: isoCalendarDateSchema.optional(),
  })
  .refine(
    (data) => data.range !== "custom" || (Boolean(data.from) && Boolean(data.to)),
    {
      message: "Custom range requires both 'from' and 'to' dates",
      path: ["from"],
    }
  );

// ---- Pure Domain Helpers ----

/**
 * Escapes CSV cell values safely to prevent spreadsheet formula injection
 * (cells starting with =, +, -, @, \t, or \r are prefixed with a single quote).
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsv(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): string {
  const head = headers.map((h) => escapeCsvCell(h)).join(",");
  const body = rows.map((row) => row.map((c) => escapeCsvCell(c)).join(","));
  return [head, ...body].join("\r\n");
}

export function computeNextRecurrenceDate(
  currentDeadline: Date | null,
  recurrence: "none" | "daily" | "weekly" | "monthly",
  referenceDate: Date = new Date()
): Date | null {
  if (recurrence === "none") return null;
  const base = currentDeadline ? new Date(currentDeadline) : new Date(referenceDate);
  if (recurrence === "daily") {
    base.setUTCDate(base.getUTCDate() + 1);
  } else if (recurrence === "weekly") {
    base.setUTCDate(base.getUTCDate() + 7);
  } else if (recurrence === "monthly") {
    base.setUTCMonth(base.getUTCMonth() + 1);
  }
  return base;
}

export function getLocalDateString(
  date: Date = new Date(),
  timezone: string = "UTC"
): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const y = parts.find((p) => p.type === "year")?.value ?? "1970";
    const m = parts.find((p) => p.type === "month")?.value ?? "01";
    const d = parts.find((p) => p.type === "day")?.value ?? "01";
    return `${y}-${m}-${d}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function calculateHabitStreak(
  logDates: string[],
  todayStr: string
): number {
  if (logDates.length === 0) return 0;
  const uniqueSet = new Set(logDates);
  const cursor = new Date(`${todayStr}T12:00:00Z`);

  if (!uniqueSet.has(todayStr)) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
    const yesterdayStr = cursor.toISOString().slice(0, 10);
    if (!uniqueSet.has(yesterdayStr)) {
      return 0;
    }
  }

  let streak = 0;
  while (true) {
    const key = cursor.toISOString().slice(0, 10);
    if (!uniqueSet.has(key)) break;
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}
