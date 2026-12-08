import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "../../config/db.js";
import {
  aiChatsTable,
  bookmarksTable,
  budgetsTable,
  corsairAccounts,
  corsairEntities,
  corsairEvents,
  expensesTable,
  habitLogsTable,
  habitsTable,
  integrationsTable,
  notesTable,
  plannerEventsTable,
  pomodoroSessionsTable,
  pomodoroStatesTable,
  tasksTable,
  userPreferencesTable,
  usersTable,
  type Bookmark,
  type Budget,
  type Expense,
  type Habit,
  type HabitLog,
  type Note,
  type PlannerEvent,
  type PomodoroSession,
  type PomodoroState,
  type Task,
  type UserPreferences,
} from "../../db/schema.js";
import { NotFoundError, ValidationError } from "../../errors/app.errors.js";
import { computeNextRecurrenceDate } from "../../validations/productivity/productivity.validation.js";

export class ProductivityRepository {
  async assertTaskOwnership(userId: string, taskId: string): Promise<void> {
    const [row] = await db
      .select({ id: tasksTable.id })
      .from(tasksTable)
      .where(and(eq(tasksTable.id, taskId), eq(tasksTable.userId, userId)))
      .limit(1);
    if (!row) {
      throw new NotFoundError("Referenced task not found");
    }
  }

  async assertPlannerEventOwnership(
    userId: string,
    eventId: string
  ): Promise<void> {
    const [row] = await db
      .select({ id: plannerEventsTable.id })
      .from(plannerEventsTable)
      .where(
        and(
          eq(plannerEventsTable.id, eventId),
          eq(plannerEventsTable.userId, userId)
        )
      )
      .limit(1);
    if (!row) {
      throw new NotFoundError("Referenced planner event not found");
    }
  }
  // ---- Preferences ----
  async getPreferences(userId: string): Promise<UserPreferences> {
    const [existing] = await db
      .select()
      .from(userPreferencesTable)
      .where(eq(userPreferencesTable.userId, userId))
      .limit(1);

    if (existing) return existing;

    const [created] = await db
      .insert(userPreferencesTable)
      .values({ userId })
      .onConflictDoNothing()
      .returning();

    if (created) return created;

    const [retry] = await db
      .select()
      .from(userPreferencesTable)
      .where(eq(userPreferencesTable.userId, userId))
      .limit(1);
    return retry!;
  }

  async updatePreferences(
    userId: string,
    patch: Partial<Omit<UserPreferences, "userId" | "updatedAt">>
  ): Promise<UserPreferences> {
    await this.getPreferences(userId);
    const [updated] = await db
      .update(userPreferencesTable)
      .set(patch)
      .where(eq(userPreferencesTable.userId, userId))
      .returning();
    return updated!;
  }

  // ---- Tasks ----
  async listTasks(userId: string): Promise<Task[]> {
    return db
      .select()
      .from(tasksTable)
      .where(eq(tasksTable.userId, userId))
      .orderBy(desc(tasksTable.createdAt));
  }

  async getTaskById(userId: string, taskId: string): Promise<Task | null> {
    const [row] = await db
      .select()
      .from(tasksTable)
      .where(and(eq(tasksTable.id, taskId), eq(tasksTable.userId, userId)))
      .limit(1);
    return row ?? null;
  }

  async createTask(
    userId: string,
    data: {
      title: string;
      description: string;
      notes: string;
      status: "todo" | "in_progress" | "done";
      priority: "low" | "medium" | "high" | "urgent";
      category: string;
      tags: string[];
      deadline: Date | null;
      recurrence: "none" | "daily" | "weekly" | "monthly";
    }
  ): Promise<Task> {
    const [created] = await db
      .insert(tasksTable)
      .values({
        userId,
        ...data,
        completedAt: data.status === "done" ? new Date() : null,
      })
      .returning();
    return created!;
  }

  async updateTask(
    userId: string,
    taskId: string,
    patch: Partial<{
      title: string;
      description: string;
      notes: string;
      status: "todo" | "in_progress" | "done";
      priority: "low" | "medium" | "high" | "urgent";
      category: string;
      tags: string[];
      deadline: Date | null;
      recurrence: "none" | "daily" | "weekly" | "monthly";
    }>
  ): Promise<{ task: Task; spawnedNextTask: Task | null } | null> {
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(tasksTable)
        .where(and(eq(tasksTable.id, taskId), eq(tasksTable.userId, userId)))
        .limit(1);

      if (!existing) return null;

      const nextStatus = patch.status ?? existing.status;
      const nextRecurrence = patch.recurrence ?? existing.recurrence;
      const nextDeadline =
        patch.deadline !== undefined ? patch.deadline : existing.deadline;
      const transitioningToDone =
        existing.status !== "done" && nextStatus === "done";

      const completedAt =
        nextStatus === "done" ? existing.completedAt ?? new Date() : null;

      const [updated] = await tx
        .update(tasksTable)
        .set({
          ...patch,
          deadline: nextDeadline,
          completedAt,
        })
        .where(and(eq(tasksTable.id, taskId), eq(tasksTable.userId, userId)))
        .returning();

      let spawnedNextTask: Task | null = null;
      if (transitioningToDone && nextRecurrence !== "none") {
        const nextDue = computeNextRecurrenceDate(
          nextDeadline,
          nextRecurrence,
          new Date()
        );
        const [spawned] = await tx
          .insert(tasksTable)
          .values({
            userId,
            title: patch.title ?? existing.title,
            description: patch.description ?? existing.description,
            notes: patch.notes ?? existing.notes,
            status: "todo",
            priority: patch.priority ?? existing.priority,
            category: patch.category ?? existing.category,
            tags: patch.tags ?? existing.tags,
            deadline: nextDue,
            recurrence: nextRecurrence,
            recurrenceParentId: existing.id,
          })
          .onConflictDoNothing()
          .returning();
        spawnedNextTask = spawned ?? null;
      }

      return { task: updated!, spawnedNextTask };
    });
  }

  async deleteTask(userId: string, taskId: string): Promise<boolean> {
    const deleted = await db
      .delete(tasksTable)
      .where(and(eq(tasksTable.id, taskId), eq(tasksTable.userId, userId)))
      .returning({ id: tasksTable.id });
    return deleted.length > 0;
  }

  async bulkUpdateTaskStatus(
    userId: string,
    ids: string[],
    status: "todo" | "in_progress" | "done"
  ): Promise<number> {
    const updated = await db
      .update(tasksTable)
      .set({
        status,
        completedAt: status === "done" ? new Date() : null,
      })
      .where(and(eq(tasksTable.userId, userId), inArray(tasksTable.id, ids)))
      .returning({ id: tasksTable.id });
    return updated.length;
  }

  // ---- Pomodoro ----
  async getOrCreatePomodoroState(userId: string): Promise<PomodoroState> {
    const [existing] = await db
      .select()
      .from(pomodoroStatesTable)
      .where(eq(pomodoroStatesTable.userId, userId))
      .limit(1);

    if (existing) return existing;

    const prefs = await this.getPreferences(userId);
    const [created] = await db
      .insert(pomodoroStatesTable)
      .values({
        userId,
        durationSeconds: prefs.pomodoroWorkMin * 60,
      })
      .onConflictDoNothing()
      .returning();

    if (created) return created;

    const [retry] = await db
      .select()
      .from(pomodoroStatesTable)
      .where(eq(pomodoroStatesTable.userId, userId))
      .limit(1);
    return retry!;
  }

  async updatePomodoroState(
    userId: string,
    patch: Partial<Omit<PomodoroState, "userId" | "updatedAt">>
  ): Promise<PomodoroState> {
    await this.getOrCreatePomodoroState(userId);
    const [updated] = await db
      .update(pomodoroStatesTable)
      .set(patch)
      .where(eq(pomodoroStatesTable.userId, userId))
      .returning();
    return updated!;
  }

  async listPomodoroSessions(
    userId: string,
    limit: number | null = 100
  ): Promise<PomodoroSession[]> {
    const query = db
      .select()
      .from(pomodoroSessionsTable)
      .where(eq(pomodoroSessionsTable.userId, userId))
      .orderBy(desc(pomodoroSessionsTable.completedAt));

    if (limit !== null) {
      return query.limit(limit);
    }
    return query;
  }

  async createPomodoroSession(
    userId: string,
    data: {
      mode: "work" | "short_break" | "long_break";
      durationSeconds: number;
      taskId: string | null;
      label: string;
      idempotencyKey?: string;
      startedAt: Date;
      completedAt: Date;
    }
  ): Promise<{ session: PomodoroSession; duplicate: boolean }> {
    if (data.idempotencyKey) {
      const [existing] = await db
        .select()
        .from(pomodoroSessionsTable)
        .where(
          and(
            eq(pomodoroSessionsTable.userId, userId),
            eq(pomodoroSessionsTable.idempotencyKey, data.idempotencyKey)
          )
        )
        .limit(1);
      if (existing) return { session: existing, duplicate: true };
    }

    const [created] = await db
      .insert(pomodoroSessionsTable)
      .values({ userId, ...data })
      .onConflictDoNothing()
      .returning();

    if (created) return { session: created, duplicate: false };

    const [fallback] = await db
      .select()
      .from(pomodoroSessionsTable)
      .where(
        and(
          eq(pomodoroSessionsTable.userId, userId),
          eq(pomodoroSessionsTable.idempotencyKey, data.idempotencyKey!)
        )
      )
      .limit(1);
    return { session: fallback!, duplicate: true };
  }

  async deletePomodoroSession(
    userId: string,
    sessionId: string
  ): Promise<boolean> {
    const deleted = await db
      .delete(pomodoroSessionsTable)
      .where(
        and(
          eq(pomodoroSessionsTable.id, sessionId),
          eq(pomodoroSessionsTable.userId, userId)
        )
      )
      .returning({ id: pomodoroSessionsTable.id });
    return deleted.length > 0;
  }

  // ---- Bookmarks ----
  async listBookmarks(userId: string): Promise<Bookmark[]> {
    return db
      .select()
      .from(bookmarksTable)
      .where(eq(bookmarksTable.userId, userId))
      .orderBy(desc(bookmarksTable.isFavorite), desc(bookmarksTable.createdAt));
  }

  async createBookmark(
    userId: string,
    data: {
      title: string;
      url: string;
      normalizedUrl: string;
      description: string;
      folder: string;
      tags: string[];
      isFavorite: boolean;
    }
  ): Promise<Bookmark> {
    const [created] = await db
      .insert(bookmarksTable)
      .values({ userId, ...data })
      .returning();
    return created!;
  }

  async updateBookmark(
    userId: string,
    bookmarkId: string,
    patch: Partial<{
      title: string;
      url: string;
      normalizedUrl: string;
      description: string;
      folder: string;
      tags: string[];
      isFavorite: boolean;
    }>
  ): Promise<Bookmark | null> {
    const [updated] = await db
      .update(bookmarksTable)
      .set(patch)
      .where(
        and(
          eq(bookmarksTable.id, bookmarkId),
          eq(bookmarksTable.userId, userId)
        )
      )
      .returning();
    return updated ?? null;
  }

  async deleteBookmark(userId: string, bookmarkId: string): Promise<boolean> {
    const deleted = await db
      .delete(bookmarksTable)
      .where(
        and(
          eq(bookmarksTable.id, bookmarkId),
          eq(bookmarksTable.userId, userId)
        )
      )
      .returning({ id: bookmarksTable.id });
    return deleted.length > 0;
  }

  // ---- Expenses & Budgets ----
  async listExpenses(
    userId: string,
    filters?: { month?: string }
  ): Promise<Expense[]> {
    const conditions = [eq(expensesTable.userId, userId)];
    if (filters?.month) {
      const startDate = `${filters.month}-01`;
      const [y, m] = filters.month.split("-").map(Number);
      const lastDay = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
      const endDate = `${filters.month}-${String(lastDay).padStart(2, "0")}`;
      conditions.push(gte(expensesTable.date, startDate));
      conditions.push(lte(expensesTable.date, endDate));
    }

    return db
      .select()
      .from(expensesTable)
      .where(and(...conditions))
      .orderBy(desc(expensesTable.date), desc(expensesTable.createdAt));
  }

  async createExpense(
    userId: string,
    data: {
      type: "expense" | "income";
      amount: string;
      category: string;
      date: string;
      note: string;
      idempotencyKey?: string;
    }
  ): Promise<Expense> {
    if (data.idempotencyKey) {
      const [existing] = await db
        .select()
        .from(expensesTable)
        .where(
          and(
            eq(expensesTable.userId, userId),
            eq(expensesTable.idempotencyKey, data.idempotencyKey)
          )
        )
        .limit(1);
      if (existing) return existing;
    }

    const [created] = await db
      .insert(expensesTable)
      .values({ userId, ...data })
      .returning();
    return created!;
  }

  async deleteExpense(userId: string, expenseId: string): Promise<boolean> {
    const deleted = await db
      .delete(expensesTable)
      .where(
        and(eq(expensesTable.id, expenseId), eq(expensesTable.userId, userId))
      )
      .returning({ id: expensesTable.id });
    return deleted.length > 0;
  }

  async listBudgets(userId: string): Promise<Budget[]> {
    return db
      .select()
      .from(budgetsTable)
      .where(eq(budgetsTable.userId, userId))
      .orderBy(budgetsTable.category);
  }

  async upsertBudget(
    userId: string,
    category: string,
    monthlyLimit: string
  ): Promise<Budget> {
    const [upserted] = await db
      .insert(budgetsTable)
      .values({ userId, category, monthlyLimit })
      .onConflictDoUpdate({
        target: [budgetsTable.userId, budgetsTable.category],
        set: { monthlyLimit },
      })
      .returning();
    return upserted!;
  }

  async deleteBudget(userId: string, budgetId: string): Promise<boolean> {
    const deleted = await db
      .delete(budgetsTable)
      .where(
        and(eq(budgetsTable.id, budgetId), eq(budgetsTable.userId, userId))
      )
      .returning({ id: budgetsTable.id });
    return deleted.length > 0;
  }

  // ---- Habits & Logs ----
  async listHabits(userId: string, includeArchived = false): Promise<Habit[]> {
    const conditions = [eq(habitsTable.userId, userId)];
    if (!includeArchived) {
      conditions.push(eq(habitsTable.archived, false));
    }
    return db
      .select()
      .from(habitsTable)
      .where(and(...conditions))
      .orderBy(habitsTable.createdAt);
  }

  async listHabitLogs(userId: string, sinceDate?: string): Promise<HabitLog[]> {
    const conditions = [eq(habitLogsTable.userId, userId)];
    if (sinceDate) {
      conditions.push(gte(habitLogsTable.logDate, sinceDate));
    }
    return db
      .select()
      .from(habitLogsTable)
      .where(and(...conditions))
      .orderBy(desc(habitLogsTable.logDate));
  }

  async createHabit(
    userId: string,
    data: { name: string; description: string; color: string; weeklyGoal: number }
  ): Promise<Habit> {
    const [created] = await db
      .insert(habitsTable)
      .values({ userId, ...data })
      .returning();
    return created!;
  }

  async updateHabit(
    userId: string,
    habitId: string,
    patch: Partial<{
      name: string;
      description: string;
      color: string;
      weeklyGoal: number;
      archived: boolean;
    }>
  ): Promise<Habit | null> {
    const [updated] = await db
      .update(habitsTable)
      .set(patch)
      .where(and(eq(habitsTable.id, habitId), eq(habitsTable.userId, userId)))
      .returning();
    return updated ?? null;
  }

  async toggleHabitLog(
    userId: string,
    habitId: string,
    logDate: string
  ): Promise<{ completed: boolean } | null> {
    const [habit] = await db
      .select({ id: habitsTable.id })
      .from(habitsTable)
      .where(and(eq(habitsTable.id, habitId), eq(habitsTable.userId, userId)))
      .limit(1);
    if (!habit) return null;

    const [existing] = await db
      .select({ id: habitLogsTable.id })
      .from(habitLogsTable)
      .where(
        and(
          eq(habitLogsTable.habitId, habitId),
          eq(habitLogsTable.userId, userId),
          eq(habitLogsTable.logDate, logDate)
        )
      )
      .limit(1);

    if (existing) {
      await db.delete(habitLogsTable).where(eq(habitLogsTable.id, existing.id));
      return { completed: false };
    }

    await db
      .insert(habitLogsTable)
      .values({ habitId, userId, logDate })
      .onConflictDoNothing();
    return { completed: true };
  }

  async deleteHabit(userId: string, habitId: string): Promise<boolean> {
    const deleted = await db
      .delete(habitsTable)
      .where(and(eq(habitsTable.id, habitId), eq(habitsTable.userId, userId)))
      .returning({ id: habitsTable.id });
    return deleted.length > 0;
  }

  // ---- Planner Events ----
  async listPlannerEvents(userId: string): Promise<PlannerEvent[]> {
    return db
      .select()
      .from(plannerEventsTable)
      .where(eq(plannerEventsTable.userId, userId))
      .orderBy(plannerEventsTable.startAt);
  }

  async createPlannerEvent(
    userId: string,
    data: {
      title: string;
      description: string;
      location: string;
      startAt: Date;
      endAt: Date;
      category: string;
      allDay: boolean;
      taskId: string | null;
    }
  ): Promise<PlannerEvent> {
    const [created] = await db
      .insert(plannerEventsTable)
      .values({ userId, ...data })
      .returning();
    return created!;
  }

  async updatePlannerEvent(
    userId: string,
    eventId: string,
    patch: Partial<{
      title: string;
      description: string;
      location: string;
      startAt: Date;
      endAt: Date;
      category: string;
      allDay: boolean;
      taskId: string | null;
    }>
  ): Promise<PlannerEvent | null> {
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(plannerEventsTable)
        .where(
          and(
            eq(plannerEventsTable.id, eventId),
            eq(plannerEventsTable.userId, userId)
          )
        )
        .limit(1);

      if (!existing) return null;

      const effectiveStart = patch.startAt ?? existing.startAt;
      const effectiveEnd = patch.endAt ?? existing.endAt;
      if (effectiveEnd.getTime() < effectiveStart.getTime()) {
        throw new ValidationError(
          "End time must be after or equal to start time"
        );
      }

      const [updated] = await tx
        .update(plannerEventsTable)
        .set(patch)
        .where(
          and(
            eq(plannerEventsTable.id, eventId),
            eq(plannerEventsTable.userId, userId)
          )
        )
        .returning();
      return updated ?? null;
    });
  }

  async deletePlannerEvent(userId: string, eventId: string): Promise<boolean> {
    const deleted = await db
      .delete(plannerEventsTable)
      .where(
        and(
          eq(plannerEventsTable.id, eventId),
          eq(plannerEventsTable.userId, userId)
        )
      )
      .returning({ id: plannerEventsTable.id });
    return deleted.length > 0;
  }

  // ---- Notes, Quick Capture & Daily Reviews ----
  async listNotes(userId: string): Promise<Note[]> {
    return db
      .select()
      .from(notesTable)
      .where(eq(notesTable.userId, userId))
      .orderBy(desc(notesTable.createdAt));
  }

  async createNote(
    userId: string,
    data: {
      kind: "inbox" | "note" | "daily_review";
      title: string;
      content: string;
      reviewDate: string | null;
      mood: string | null;
      taskId: string | null;
      plannerEventId: string | null;
    }
  ): Promise<Note> {
    const [created] = await db
      .insert(notesTable)
      .values({ userId, ...data })
      .returning();
    return created!;
  }

  async updateNote(
    userId: string,
    noteId: string,
    patch: Partial<{
      kind: "inbox" | "note" | "daily_review";
      title: string;
      content: string;
      reviewDate: string | null;
      mood: string | null;
      taskId: string | null;
      plannerEventId: string | null;
    }>
  ): Promise<Note | null> {
    const [updated] = await db
      .update(notesTable)
      .set(patch)
      .where(and(eq(notesTable.id, noteId), eq(notesTable.userId, userId)))
      .returning();
    return updated ?? null;
  }

  async convertNoteToTask(
    userId: string,
    noteId: string
  ): Promise<{ note: Note; task: Task } | null> {
    return db.transaction(async (tx) => {
      const [note] = await tx
        .select()
        .from(notesTable)
        .where(and(eq(notesTable.id, noteId), eq(notesTable.userId, userId)))
        .limit(1);

      if (!note) return null;

      if (note.convertedToTaskId) {
        const [existingTask] = await tx
          .select()
          .from(tasksTable)
          .where(
            and(
              eq(tasksTable.id, note.convertedToTaskId),
              eq(tasksTable.userId, userId)
            )
          )
          .limit(1);
        if (existingTask) {
          return { note, task: existingTask };
        }
      }

      const [task] = await tx
        .insert(tasksTable)
        .values({
          userId,
          title: (note.title || note.content).slice(0, 180),
          notes: note.content,
          category: "Inbox",
          status: "todo",
          priority: "medium",
        })
        .returning();

      const [updatedNote] = await tx
        .update(notesTable)
        .set({ convertedToTaskId: task!.id, taskId: task!.id })
        .where(and(eq(notesTable.id, noteId), eq(notesTable.userId, userId)))
        .returning();

      return { note: updatedNote!, task: task! };
    });
  }

  async deleteNote(userId: string, noteId: string): Promise<boolean> {
    const deleted = await db
      .delete(notesTable)
      .where(and(eq(notesTable.id, noteId), eq(notesTable.userId, userId)))
      .returning({ id: notesTable.id });
    return deleted.length > 0;
  }

  // ---- SQL-Aggregated Dashboard Analytics ----
  async getAggregatedDashboardMetrics(
    userId: string,
    params: {
      sinceTimestamp: Date;
      untilTimestamp: Date;
      sinceDate: string;
      untilDate: string;
      todayDate: string;
      monthPrefix: string;
    }
  ) {
    const monthStart = `${params.monthPrefix}-01`;
    const [y, m] = params.monthPrefix.split("-").map(Number);
    const monthLastDay = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
    const monthEnd = `${params.monthPrefix}-${String(monthLastDay).padStart(2, "0")}`;

    const [
      taskCountsRow,
      focusAggRow,
      todayFocusAggRow,
      bookmarkAggRow,
      expenseAggRow,
      budgetSumRow,
      spendingByCategoryRows,
      habitCountRow,
      habitTodayLogRow,
      upcomingTasks,
      recentNotes,
    ] = await Promise.all([
      db
        .select({
          total: sql<number>`count(*)::int`,
          todo: sql<number>`count(*) filter (where ${tasksTable.status} = 'todo')::int`,
          inProgress: sql<number>`count(*) filter (where ${tasksTable.status} = 'in_progress')::int`,
          done: sql<number>`count(*) filter (where ${tasksTable.status} = 'done')::int`,
          doneToday: sql<number>`count(*) filter (where ${tasksTable.status} = 'done' and ${tasksTable.completedAt} >= ${new Date(`${params.todayDate}T00:00:00Z`)})::int`,
          overdue: sql<number>`count(*) filter (where ${tasksTable.status} != 'done' and ${tasksTable.deadline} is not null and ${tasksTable.deadline} < now())::int`,
          dueToday: sql<number>`count(*) filter (where ${tasksTable.status} != 'done' and ${tasksTable.deadline} >= ${new Date(`${params.todayDate}T00:00:00Z`)} and ${tasksTable.deadline} <= ${new Date(`${params.todayDate}T23:59:59Z`)})::int`,
        })
        .from(tasksTable)
        .where(eq(tasksTable.userId, userId)),

      db
        .select({
          sessions: sql<number>`count(*)::int`,
          totalSeconds: sql<number>`coalesce(sum(${pomodoroSessionsTable.durationSeconds}), 0)::int`,
        })
        .from(pomodoroSessionsTable)
        .where(
          and(
            eq(pomodoroSessionsTable.userId, userId),
            eq(pomodoroSessionsTable.mode, "work"),
            gte(pomodoroSessionsTable.completedAt, params.sinceTimestamp),
            lte(pomodoroSessionsTable.completedAt, params.untilTimestamp)
          )
        ),

      db
        .select({
          sessions: sql<number>`count(*)::int`,
          totalSeconds: sql<number>`coalesce(sum(${pomodoroSessionsTable.durationSeconds}), 0)::int`,
        })
        .from(pomodoroSessionsTable)
        .where(
          and(
            eq(pomodoroSessionsTable.userId, userId),
            eq(pomodoroSessionsTable.mode, "work"),
            gte(
              pomodoroSessionsTable.completedAt,
              new Date(`${params.todayDate}T00:00:00Z`)
            )
          )
        ),

      db
        .select({
          total: sql<number>`count(*)::int`,
          favorites: sql<number>`count(*) filter (where ${bookmarksTable.isFavorite} = true)::int`,
        })
        .from(bookmarksTable)
        .where(eq(bookmarksTable.userId, userId)),

      db
        .select({
          monthlyIncome: sql<string>`coalesce(sum(${expensesTable.amount}) filter (where ${expensesTable.type} = 'income' and ${expensesTable.date} >= ${monthStart} and ${expensesTable.date} <= ${monthEnd}), 0)::text`,
          monthlyExpense: sql<string>`coalesce(sum(${expensesTable.amount}) filter (where ${expensesTable.type} = 'expense' and ${expensesTable.date} >= ${monthStart} and ${expensesTable.date} <= ${monthEnd}), 0)::text`,
          rangeIncome: sql<string>`coalesce(sum(${expensesTable.amount}) filter (where ${expensesTable.type} = 'income' and ${expensesTable.date} >= ${params.sinceDate} and ${expensesTable.date} <= ${params.untilDate}), 0)::text`,
          rangeExpense: sql<string>`coalesce(sum(${expensesTable.amount}) filter (where ${expensesTable.type} = 'expense' and ${expensesTable.date} >= ${params.sinceDate} and ${expensesTable.date} <= ${params.untilDate}), 0)::text`,
        })
        .from(expensesTable)
        .where(eq(expensesTable.userId, userId)),

      db
        .select({
          totalBudget: sql<string>`coalesce(sum(${budgetsTable.monthlyLimit}), 0)::text`,
        })
        .from(budgetsTable)
        .where(eq(budgetsTable.userId, userId)),

      db
        .select({
          category: expensesTable.category,
          total: sql<string>`coalesce(sum(${expensesTable.amount}), 0)::text`,
        })
        .from(expensesTable)
        .where(
          and(
            eq(expensesTable.userId, userId),
            eq(expensesTable.type, "expense"),
            gte(expensesTable.date, monthStart),
            lte(expensesTable.date, monthEnd)
          )
        )
        .groupBy(expensesTable.category)
        .orderBy(desc(sql`sum(${expensesTable.amount})`)),

      db
        .select({ count: sql<number>`count(*)::int` })
        .from(habitsTable)
        .where(
          and(eq(habitsTable.userId, userId), eq(habitsTable.archived, false))
        ),

      db
        .select({ count: sql<number>`count(*)::int` })
        .from(habitLogsTable)
        .innerJoin(habitsTable, eq(habitLogsTable.habitId, habitsTable.id))
        .where(
          and(
            eq(habitLogsTable.userId, userId),
            eq(habitLogsTable.logDate, params.todayDate),
            eq(habitsTable.archived, false)
          )
        ),

      db
        .select()
        .from(tasksTable)
        .where(
          and(
            eq(tasksTable.userId, userId),
            sql`${tasksTable.status} != 'done'`
          )
        )
        .orderBy(tasksTable.deadline, desc(tasksTable.createdAt))
        .limit(6),

      db
        .select()
        .from(notesTable)
        .where(eq(notesTable.userId, userId))
        .orderBy(desc(notesTable.createdAt))
        .limit(5),
    ]);

    const taskStats = taskCountsRow[0] ?? {
      total: 0,
      todo: 0,
      inProgress: 0,
      done: 0,
      doneToday: 0,
      overdue: 0,
      dueToday: 0,
    };
    const focusAgg = focusAggRow[0] ?? { sessions: 0, totalSeconds: 0 };
    const todayFocusAgg = todayFocusAggRow[0] ?? {
      sessions: 0,
      totalSeconds: 0,
    };
    const bmAgg = bookmarkAggRow[0] ?? { total: 0, favorites: 0 };
    const expAgg = expenseAggRow[0] ?? {
      monthlyIncome: "0",
      monthlyExpense: "0",
      rangeIncome: "0",
      rangeExpense: "0",
    };
    const budgetTotal = Number(budgetSumRow[0]?.totalBudget ?? 0);
    const monthlyExpenseNum = Number(expAgg.monthlyExpense);

    return {
      tasks: taskStats,
      focus: {
        rangeSessions: focusAgg.sessions,
        rangeMinutes: Math.round(focusAgg.totalSeconds / 60),
        todaySessions: todayFocusAgg.sessions,
        todayMinutes: Math.round(todayFocusAgg.totalSeconds / 60),
      },
      bookmarks: bmAgg,
      finance: {
        monthlyIncome: Number(expAgg.monthlyIncome),
        monthlyExpense: monthlyExpenseNum,
        monthlyBudget: budgetTotal,
        budgetUtilizationPct:
          budgetTotal > 0
            ? Math.round((monthlyExpenseNum / budgetTotal) * 100)
            : 0,
        rangeIncome: Number(expAgg.rangeIncome),
        rangeExpense: Number(expAgg.rangeExpense),
        spendingByCategory: spendingByCategoryRows.map((r) => ({
          category: r.category,
          amount: Number(r.total),
        })),
      },
      habits: {
        activeCount: habitCountRow[0]?.count ?? 0,
        completedToday: habitTodayLogRow[0]?.count ?? 0,
      },
      upcomingTasks,
      recentNotes,
    };
  }

  // ---- Export & Account Deletion ----
  async exportAllUserData(userId: string) {
    const [
      userRow,
      preferences,
      tasks,
      pomodoroSessions,
      bookmarks,
      expenses,
      budgets,
      plannerEvents,
      habits,
      habitLogs,
      notes,
      integrations,
      aiChats,
    ] = await Promise.all([
      db
        .select({
          id: usersTable.id,
          fullName: usersTable.fullName,
          email: usersTable.email,
          emailVerified: usersTable.emailVerified,
          createdAt: usersTable.createdAt,
        })
        .from(usersTable)
        .where(eq(usersTable.id, userId))
        .limit(1),
      this.getPreferences(userId),
      this.listTasks(userId),
      this.listPomodoroSessions(userId, null),
      this.listBookmarks(userId),
      this.listExpenses(userId),
      this.listBudgets(userId),
      this.listPlannerEvents(userId),
      this.listHabits(userId, true),
      this.listHabitLogs(userId),
      this.listNotes(userId),
      db
        .select({
          id: integrationsTable.id,
          provider: integrationsTable.provider,
          createdAt: integrationsTable.createdAt,
        })
        .from(integrationsTable)
        .where(eq(integrationsTable.userId, userId)),
      db
        .select({
          id: aiChatsTable.id,
          role: aiChatsTable.role,
          message: aiChatsTable.message,
          createdAt: aiChatsTable.createdAt,
        })
        .from(aiChatsTable)
        .where(eq(aiChatsTable.userId, userId)),
    ]);

    return {
      exportedAt: new Date().toISOString(),
      profile: userRow[0] ?? null,
      preferences,
      tasks,
      pomodoroSessions,
      bookmarks,
      expenses,
      budgets,
      plannerEvents,
      habits,
      habitLogs,
      notes,
      integrations,
      aiChats,
    };
  }

  async deleteUserAccount(userId: string): Promise<boolean> {
    return db.transaction(async (tx) => {
      const accountRows = await tx
        .select({ id: corsairAccounts.id })
        .from(corsairAccounts)
        .where(eq(corsairAccounts.tenantId, userId));

      const accountIds = accountRows.map((a) => a.id);
      if (accountIds.length > 0) {
        await tx
          .delete(corsairEntities)
          .where(inArray(corsairEntities.accountId, accountIds));
        await tx
          .delete(corsairEvents)
          .where(inArray(corsairEvents.accountId, accountIds));
        await tx
          .delete(corsairAccounts)
          .where(inArray(corsairAccounts.id, accountIds));
      }

      const deleted = await tx
        .delete(usersTable)
        .where(eq(usersTable.id, userId))
        .returning({ id: usersTable.id });
      return deleted.length > 0;
    });
  }
}
