import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  numeric,
  date,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { usersTable } from "./user.js";

// ---- Enums ----
export const taskStatusEnum = pgEnum("task_status", [
  "todo",
  "in_progress",
  "done",
]);

export const taskPriorityEnum = pgEnum("task_priority", [
  "low",
  "medium",
  "high",
  "urgent",
]);

export const taskRecurrenceEnum = pgEnum("task_recurrence", [
  "none",
  "daily",
  "weekly",
  "monthly",
]);

export const pomodoroModeEnum = pgEnum("pomodoro_mode", [
  "work",
  "short_break",
  "long_break",
]);

export const pomodoroRunStatusEnum = pgEnum("pomodoro_run_status", [
  "idle",
  "running",
  "paused",
]);

export const expenseTypeEnum = pgEnum("expense_type", ["expense", "income"]);

export const noteKindEnum = pgEnum("note_kind", [
  "inbox",
  "note",
  "daily_review",
]);

// ---- 1. User Productivity Preferences ----
export const userPreferencesTable = pgTable("user_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  currency: text("currency").notNull().default("INR"),
  weatherCity: text("weather_city").notNull().default("Mumbai"),
  tempUnit: text("temp_unit").notNull().default("metric"),
  pomodoroWorkMin: integer("pomodoro_work_min").notNull().default(25),
  pomodoroBreakMin: integer("pomodoro_break_min").notNull().default(5),
  pomodoroLongBreakMin: integer("pomodoro_long_break_min").notNull().default(15),
  pomodoroAutoSwitch: boolean("pomodoro_auto_switch").notNull().default(true),
  soundEnabled: boolean("sound_enabled").notNull().default(true),
  notificationsEnabled: boolean("notifications_enabled")
    .notNull()
    .default(false),
  theme: text("theme").notNull().default("dark"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

// ---- 2. Tasks ----
export const tasksTable = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    notes: text("notes").notNull().default(""),
    status: taskStatusEnum("status").notNull().default("todo"),
    priority: taskPriorityEnum("priority").notNull().default("medium"),
    category: text("category").notNull().default("General"),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    deadline: timestamp("deadline", { withTimezone: true }),
    recurrence: taskRecurrenceEnum("recurrence").notNull().default("none"),
    recurrenceParentId: uuid("recurrence_parent_id"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("tasks_user_status_idx").on(table.userId, table.status),
    index("tasks_user_deadline_idx").on(table.userId, table.deadline),
    index("tasks_user_priority_idx").on(table.userId, table.priority),
    index("tasks_user_category_idx").on(table.userId, table.category),
    uniqueIndex("tasks_recurrence_parent_unique")
      .on(table.userId, table.recurrenceParentId)
      .where(sql`${table.recurrenceParentId} IS NOT NULL`),
  ]
);

// ---- 3. Pomodoro State & Sessions ----
export const pomodoroStatesTable = pgTable("pomodoro_states", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  mode: pomodoroModeEnum("mode").notNull().default("work"),
  status: pomodoroRunStatusEnum("status").notNull().default("idle"),
  durationSeconds: integer("duration_seconds").notNull().default(1500),
  startedAt: timestamp("started_at", { withTimezone: true }),
  targetEndAt: timestamp("target_end_at", { withTimezone: true }),
  remainingSecondsOnPause: integer("remaining_seconds_on_pause"),
  taskId: uuid("task_id").references(() => tasksTable.id, {
    onDelete: "set null",
  }),
  label: text("label").notNull().default("Deep Focus"),
  completedWorkCount: integer("completed_work_count").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const pomodoroSessionsTable = pgTable(
  "pomodoro_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    mode: pomodoroModeEnum("mode").notNull().default("work"),
    durationSeconds: integer("duration_seconds").notNull(),
    taskId: uuid("task_id").references(() => tasksTable.id, {
      onDelete: "set null",
    }),
    label: text("label").notNull().default("Focus Session"),
    idempotencyKey: text("idempotency_key"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("pomodoro_sessions_user_completed_idx").on(
      table.userId,
      table.completedAt
    ),
    uniqueIndex("pomodoro_sessions_idempotency_unique")
      .on(table.userId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    check("pomodoro_duration_positive", sql`${table.durationSeconds} > 0`),
  ]
);

// ---- 4. Bookmarks ----
export const bookmarksTable = pgTable(
  "bookmarks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    url: text("url").notNull(),
    normalizedUrl: text("normalized_url").notNull(),
    description: text("description").notNull().default(""),
    folder: text("folder").notNull().default("General"),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    isFavorite: boolean("is_favorite").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("bookmarks_user_normalized_url_unique").on(
      table.userId,
      table.normalizedUrl
    ),
    index("bookmarks_user_folder_idx").on(table.userId, table.folder),
    index("bookmarks_user_fav_idx").on(table.userId, table.isFavorite),
  ]
);

// ---- 5. Expenses & Budgets ----
export const expensesTable = pgTable(
  "expenses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    type: expenseTypeEnum("type").notNull().default("expense"),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    category: text("category").notNull().default("Other"),
    date: date("date", { mode: "string" }).notNull(),
    note: text("note").notNull().default(""),
    idempotencyKey: text("idempotency_key"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("expenses_user_date_idx").on(table.userId, table.date),
    index("expenses_user_category_idx").on(table.userId, table.category),
    uniqueIndex("expenses_idempotency_unique")
      .on(table.userId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    check("expenses_amount_positive", sql`${table.amount} > 0`),
  ]
);

export const budgetsTable = pgTable(
  "budgets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    monthlyLimit: numeric("monthly_limit", {
      precision: 12,
      scale: 2,
    }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("budgets_user_category_unique").on(
      table.userId,
      table.category
    ),
    check("budgets_limit_positive", sql`${table.monthlyLimit} > 0`),
  ]
);

// ---- 6. Personal Planner Events ----
export const plannerEventsTable = pgTable(
  "planner_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    location: text("location").notNull().default(""),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    category: text("category").notNull().default("Personal"),
    allDay: boolean("all_day").notNull().default(false),
    taskId: uuid("task_id").references(() => tasksTable.id, {
      onDelete: "set null",
    }),
    externalProvider: text("external_provider"),
    externalEventId: text("external_event_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("planner_events_user_start_idx").on(table.userId, table.startAt),
    uniqueIndex("planner_events_external_unique")
      .on(table.userId, table.externalProvider, table.externalEventId)
      .where(
        sql`${table.externalProvider} IS NOT NULL AND ${table.externalEventId} IS NOT NULL`
      ),
  ]
);

// ---- 7. Habits & Logs ----
export const habitsTable = pgTable(
  "habits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    color: text("color").notNull().default("emerald"),
    weeklyGoal: integer("weekly_goal").notNull().default(7),
    archived: boolean("archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("habits_user_archived_idx").on(table.userId, table.archived),
    check("habits_weekly_goal_range", sql`${table.weeklyGoal} BETWEEN 1 AND 7`),
  ]
);

export const habitLogsTable = pgTable(
  "habit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    habitId: uuid("habit_id")
      .notNull()
      .references(() => habitsTable.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    logDate: date("log_date", { mode: "string" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("habit_logs_habit_user_date_unique").on(
      table.habitId,
      table.userId,
      table.logDate
    ),
    index("habit_logs_user_date_idx").on(table.userId, table.logDate),
  ]
);

// ---- 8. Quick Capture, Notes & Daily Reviews ----
export const notesTable = pgTable(
  "notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    kind: noteKindEnum("kind").notNull().default("inbox"),
    title: text("title").notNull().default(""),
    content: text("content").notNull(),
    reviewDate: date("review_date", { mode: "string" }),
    mood: text("mood"),
    taskId: uuid("task_id").references(() => tasksTable.id, {
      onDelete: "set null",
    }),
    plannerEventId: uuid("planner_event_id").references(
      () => plannerEventsTable.id,
      { onDelete: "set null" }
    ),
    convertedToTaskId: uuid("converted_to_task_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("notes_user_kind_idx").on(table.userId, table.kind),
    index("notes_user_review_date_idx").on(table.userId, table.reviewDate),
  ]
);

export type UserPreferences = typeof userPreferencesTable.$inferSelect;
export type Task = typeof tasksTable.$inferSelect;
export type PomodoroState = typeof pomodoroStatesTable.$inferSelect;
export type PomodoroSession = typeof pomodoroSessionsTable.$inferSelect;
export type Bookmark = typeof bookmarksTable.$inferSelect;
export type Expense = typeof expensesTable.$inferSelect;
export type Budget = typeof budgetsTable.$inferSelect;
export type PlannerEvent = typeof plannerEventsTable.$inferSelect;
export type Habit = typeof habitsTable.$inferSelect;
export type HabitLog = typeof habitLogsTable.$inferSelect;
export type Note = typeof notesTable.$inferSelect;
