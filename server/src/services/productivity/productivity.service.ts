import {
  ConflictError,
  IntegrationAuthExpiredError,
  IntegrationScopeMissingError,
  NotFoundError,
  ValidationError,
} from "../../errors/app.errors.js";
import { logger } from "../../config/logger.js";
import { IntegrationRepository } from "../../repositories/integration.repository.js";
import { ProductivityRepository } from "../../repositories/productivity/productivity.repository.js";
import { CalendarService } from "../calendar.service.js";
import { CorsairService } from "../corsair.service.js";
import { GmailService } from "../gmail.service.js";
import { WeatherService } from "./weather.service.js";
import {
  buildCsv,
  calculateHabitStreak,
  getLocalDateString,
  normalizeHttpUrl,
} from "../../validations/productivity/productivity.validation.js";

function isUniqueConstraintError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  if ("code" in err && (err as { code?: string }).code === "23505") return true;
  if (
    "cause" in err &&
    typeof (err as { cause?: unknown }).cause === "object" &&
    (err as { cause?: { code?: string } }).cause?.code === "23505"
  ) {
    return true;
  }
  return false;
}

export class ProductivityService {
  constructor(
    private readonly repo = new ProductivityRepository(),
    private readonly weatherService = new WeatherService(),
    private readonly gmailService = new GmailService(),
    private readonly calendarService = new CalendarService(),
    private readonly integrationRepo = new IntegrationRepository(),
    private readonly corsairService = new CorsairService()
  ) {}

  // ---- Preferences ----
  async getPreferences(userId: string) {
    return this.repo.getPreferences(userId);
  }

  async updatePreferences(
    userId: string,
    patch: Parameters<ProductivityRepository["updatePreferences"]>[1]
  ) {
    return this.repo.updatePreferences(userId, patch);
  }

  // ---- Tasks ----
  async listTasks(
    userId: string,
    filters?: {
      status?: string | undefined;
      priority?: string | undefined;
      category?: string | undefined;
      search?: string | undefined;
      due?: string | undefined;
      sort?: string | undefined;
    }
  ) {
    const all = await this.repo.listTasks(userId);
    const prefs = await this.repo.getPreferences(userId);
    const todayStr = getLocalDateString(new Date(), prefs.timezone);
    const now = new Date();
    const priorityRank: Record<string, number> = {
      urgent: 4,
      high: 3,
      medium: 2,
      low: 1,
    };

    const q = filters?.search?.trim().toLowerCase();
    const filtered = all.filter((t) => {
      if (filters?.status && filters.status !== "all" && t.status !== filters.status) {
        return false;
      }
      if (
        filters?.priority &&
        filters.priority !== "all" &&
        t.priority !== filters.priority
      ) {
        return false;
      }
      if (
        filters?.category &&
        filters.category !== "all" &&
        t.category !== filters.category
      ) {
        return false;
      }
      if (q) {
        const hay = `${t.title} ${t.description} ${t.notes} ${t.category} ${t.tags.join(
          " "
        )}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filters?.due === "overdue") {
        return Boolean(
          t.deadline && t.status !== "done" && new Date(t.deadline) < now
        );
      }
      if (filters?.due === "today") {
        return Boolean(
          t.deadline &&
            getLocalDateString(new Date(t.deadline), prefs.timezone) === todayStr
        );
      }
      if (filters?.due === "upcoming") {
        return Boolean(
          t.deadline && t.status !== "done" && new Date(t.deadline) >= now
        );
      }
      return true;
    });

    const sort = filters?.sort ?? "deadline";
    filtered.sort((a, b) => {
      if (sort === "priority") {
        return (
          (priorityRank[b.priority] ?? 0) - (priorityRank[a.priority] ?? 0)
        );
      }
      if (sort === "deadline") {
        const at = a.deadline
          ? new Date(a.deadline).getTime()
          : Number.MAX_SAFE_INTEGER;
        const bt = b.deadline
          ? new Date(b.deadline).getTime()
          : Number.MAX_SAFE_INTEGER;
        return at - bt;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return filtered;
  }

  async createTask(
    userId: string,
    input: {
      title: string;
      description: string;
      notes: string;
      status: "todo" | "in_progress" | "done";
      priority: "low" | "medium" | "high" | "urgent";
      category: string;
      tags: string[];
      deadline?: string | null;
      recurrence: "none" | "daily" | "weekly" | "monthly";
    }
  ) {
    return this.repo.createTask(userId, {
      title: input.title,
      description: input.description,
      notes: input.notes,
      status: input.status,
      priority: input.priority,
      category: input.category,
      tags: input.tags,
      deadline: input.deadline ? new Date(input.deadline) : null,
      recurrence: input.recurrence,
    });
  }

  async updateTask(
    userId: string,
    taskId: string,
    input: {
      title?: string;
      description?: string;
      notes?: string;
      status?: "todo" | "in_progress" | "done";
      priority?: "low" | "medium" | "high" | "urgent";
      category?: string;
      tags?: string[];
      deadline?: string | null;
      recurrence?: "none" | "daily" | "weekly" | "monthly";
    }
  ) {
    const patch: Parameters<ProductivityRepository["updateTask"]>[2] = {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.tags !== undefined ? { tags: input.tags } : {}),
      ...(input.recurrence !== undefined
        ? { recurrence: input.recurrence }
        : {}),
      ...(input.deadline !== undefined
        ? { deadline: input.deadline ? new Date(input.deadline) : null }
        : {}),
    };

    const result = await this.repo.updateTask(userId, taskId, patch);
    if (!result) {
      throw new NotFoundError("Task not found");
    }
    return result;
  }

  async deleteTask(userId: string, taskId: string) {
    const ok = await this.repo.deleteTask(userId, taskId);
    if (!ok) throw new NotFoundError("Task not found");
  }

  async bulkUpdateTasks(
    userId: string,
    ids: string[],
    status: "todo" | "in_progress" | "done"
  ) {
    const count = await this.repo.bulkUpdateTaskStatus(userId, ids, status);
    return { updatedCount: count };
  }

  // ---- Pomodoro ----
  async getPomodoroOverview(userId: string) {
    const [prefs, state, sessions] = await Promise.all([
      this.repo.getPreferences(userId),
      this.repo.getOrCreatePomodoroState(userId),
      this.repo.listPomodoroSessions(userId, 100),
    ]);

    const todayStr = getLocalDateString(new Date(), prefs.timezone);
    const workSessions = sessions.filter((s) => s.mode === "work");
    const todaySessions = workSessions.filter(
      (s) =>
        getLocalDateString(new Date(s.completedAt), prefs.timezone) === todayStr
    );

    const weekAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const weekSessions = workSessions.filter(
      (s) => new Date(s.completedAt).getTime() >= weekAgoMs
    );

    const hydratedState = this.withRemainingSeconds(state, prefs);

    return {
      state: hydratedState,
      preferences: prefs,
      stats: {
        todaySessions: todaySessions.length,
        todayMinutes: Math.round(
          todaySessions.reduce((sum, s) => sum + s.durationSeconds, 0) / 60
        ),
        weekSessions: weekSessions.length,
        weekMinutes: Math.round(
          weekSessions.reduce((sum, s) => sum + s.durationSeconds, 0) / 60
        ),
        totalSessions: workSessions.length,
      },
      sessions,
    };
  }

  private modeDurationSeconds(
    mode: "work" | "short_break" | "long_break",
    prefs: {
      pomodoroWorkMin: number;
      pomodoroBreakMin: number;
      pomodoroLongBreakMin: number;
    }
  ): number {
    const rawMin =
      mode === "work"
        ? prefs.pomodoroWorkMin
        : mode === "short_break"
          ? prefs.pomodoroBreakMin
          : prefs.pomodoroLongBreakMin;
    const fallbackMin = mode === "work" ? 25 : mode === "short_break" ? 5 : 15;
    const safeMin =
      Number.isFinite(rawMin) && rawMin > 0 ? Math.floor(rawMin) : fallbackMin;
    return safeMin * 60;
  }

  private computeRemainingSeconds(
    state: {
      mode: "work" | "short_break" | "long_break";
      status: "idle" | "running" | "paused";
      durationSeconds: number;
      targetEndAt: Date | string | null;
      remainingSecondsOnPause: number | null;
    },
    prefs: {
      pomodoroWorkMin: number;
      pomodoroBreakMin: number;
      pomodoroLongBreakMin: number;
    },
    nowMs = Date.now()
  ): number {
    const safeDuration =
      Number.isFinite(state.durationSeconds) && state.durationSeconds > 0
        ? Math.floor(state.durationSeconds)
        : this.modeDurationSeconds(state.mode, prefs);

    if (state.status === "running" && state.targetEndAt) {
      const targetMs = new Date(state.targetEndAt).getTime();
      if (Number.isFinite(targetMs)) {
        return Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
      }
      return safeDuration;
    }

    if (
      state.status === "paused" &&
      state.remainingSecondsOnPause !== null &&
      Number.isFinite(state.remainingSecondsOnPause)
    ) {
      return Math.max(0, Math.floor(state.remainingSecondsOnPause));
    }

    return safeDuration;
  }

  private withRemainingSeconds<
    T extends {
      mode: "work" | "short_break" | "long_break";
      status: "idle" | "running" | "paused";
      durationSeconds: number;
      targetEndAt: Date | string | null;
      remainingSecondsOnPause: number | null;
    },
  >(
    state: T,
    prefs: {
      pomodoroWorkMin: number;
      pomodoroBreakMin: number;
      pomodoroLongBreakMin: number;
    }
  ): T & { remainingSeconds: number } {
    const safeDuration =
      Number.isFinite(state.durationSeconds) && state.durationSeconds > 0
        ? Math.floor(state.durationSeconds)
        : this.modeDurationSeconds(state.mode, prefs);
    const remainingSeconds = this.computeRemainingSeconds(
      { ...state, durationSeconds: safeDuration },
      prefs
    );
    return {
      ...state,
      durationSeconds: safeDuration,
      remainingSeconds,
    };
  }

  async updatePomodoroState(
    userId: string,
    input: {
      action:
        | "start"
        | "pause"
        | "resume"
        | "reset"
        | "switch_mode"
        | "set_meta";
      mode?: "work" | "short_break" | "long_break";
      durationSeconds?: number;
      taskId?: string | null;
      label?: string;
    }
  ) {
    if (input.taskId) {
      await this.repo.assertTaskOwnership(userId, input.taskId);
    }

    const [prefs, current] = await Promise.all([
      this.repo.getPreferences(userId),
      this.repo.getOrCreatePomodoroState(userId),
    ]);

    const nextMode = input.mode ?? current.mode;
    const rawBase =
      input.durationSeconds ?? this.modeDurationSeconds(nextMode, prefs);
    const baseDuration =
      Number.isFinite(rawBase) && rawBase > 0
        ? Math.floor(rawBase)
        : this.modeDurationSeconds(nextMode, prefs);
    const now = new Date();

    if (input.action === "start") {
      const updated = await this.repo.updatePomodoroState(userId, {
        mode: nextMode,
        status: "running",
        durationSeconds: baseDuration,
        startedAt: now,
        targetEndAt: new Date(now.getTime() + baseDuration * 1000),
        remainingSecondsOnPause: null,
        ...(input.taskId !== undefined ? { taskId: input.taskId } : {}),
        ...(input.label !== undefined ? { label: input.label } : {}),
      });
      return this.withRemainingSeconds(updated, prefs);
    }

    if (input.action === "pause") {
      const remaining = this.computeRemainingSeconds(
        current,
        prefs,
        now.getTime()
      );
      const updated = await this.repo.updatePomodoroState(userId, {
        status: "paused",
        targetEndAt: null,
        remainingSecondsOnPause: remaining,
      });
      return this.withRemainingSeconds(updated, prefs);
    }

    if (input.action === "resume") {
      const pausedRemaining =
        current.remainingSecondsOnPause !== null &&
        Number.isFinite(current.remainingSecondsOnPause) &&
        current.remainingSecondsOnPause > 0
          ? Math.floor(current.remainingSecondsOnPause)
          : this.modeDurationSeconds(current.mode, prefs);
      const updated = await this.repo.updatePomodoroState(userId, {
        status: "running",
        startedAt: current.startedAt ?? now,
        targetEndAt: new Date(now.getTime() + pausedRemaining * 1000),
        remainingSecondsOnPause: null,
      });
      return this.withRemainingSeconds(updated, prefs);
    }

    if (input.action === "reset" || input.action === "switch_mode") {
      const updated = await this.repo.updatePomodoroState(userId, {
        mode: nextMode,
        status: "idle",
        durationSeconds: baseDuration,
        startedAt: null,
        targetEndAt: null,
        remainingSecondsOnPause: null,
      });
      return this.withRemainingSeconds(updated, prefs);
    }

    // set_meta
    const updated = await this.repo.updatePomodoroState(userId, {
      ...(input.taskId !== undefined ? { taskId: input.taskId } : {}),
      ...(input.label !== undefined ? { label: input.label } : {}),
    });
    return this.withRemainingSeconds(updated, prefs);
  }

  async completePomodoroSession(
    userId: string,
    input: {
      mode: "work" | "short_break" | "long_break";
      durationSeconds: number;
      taskId?: string | null;
      label: string;
      startedAt?: string;
      completedAt?: string;
      idempotencyKey?: string;
      autoSwitch?: boolean;
    }
  ) {
    if (input.taskId) {
      await this.repo.assertTaskOwnership(userId, input.taskId);
    }

    const [prefs, currentState] = await Promise.all([
      this.repo.getPreferences(userId),
      this.repo.getOrCreatePomodoroState(userId),
    ]);

    const rawCompleted = input.completedAt
      ? new Date(input.completedAt)
      : new Date();
    const completedAt = Number.isFinite(rawCompleted.getTime())
      ? rawCompleted
      : new Date();
    const safeDuration =
      Number.isFinite(input.durationSeconds) && input.durationSeconds > 0
        ? Math.floor(input.durationSeconds)
        : this.modeDurationSeconds(input.mode, prefs);
    const rawStarted = input.startedAt
      ? new Date(input.startedAt)
      : new Date(completedAt.getTime() - safeDuration * 1000);
    const startedAt = Number.isFinite(rawStarted.getTime())
      ? rawStarted
      : new Date(completedAt.getTime() - safeDuration * 1000);

    const { session, duplicate } = await this.repo.createPomodoroSession(
      userId,
      {
        mode: input.mode,
        durationSeconds: safeDuration,
        taskId: input.taskId ?? currentState.taskId ?? null,
        label: input.label,
        ...(input.idempotencyKey !== undefined
          ? { idempotencyKey: input.idempotencyKey }
          : {}),
        startedAt,
        completedAt,
      }
    );

    if (duplicate) {
      return {
        session,
        state: this.withRemainingSeconds(currentState, prefs),
        duplicate: true,
      };
    }

    const nextWorkCount =
      input.mode === "work"
        ? currentState.completedWorkCount + 1
        : currentState.completedWorkCount;

    const nextMode: "work" | "short_break" | "long_break" =
      input.mode === "work"
        ? nextWorkCount % 4 === 0
          ? "long_break"
          : "short_break"
        : "work";

    const nextDur = this.modeDurationSeconds(nextMode, prefs);

    const shouldAutoSwitch = input.autoSwitch ?? prefs.pomodoroAutoSwitch;
    const now = new Date();

    const updatedState = await this.repo.updatePomodoroState(userId, {
      mode: nextMode,
      status: shouldAutoSwitch ? "running" : "idle",
      durationSeconds: nextDur,
      startedAt: shouldAutoSwitch ? now : null,
      targetEndAt: shouldAutoSwitch
        ? new Date(now.getTime() + nextDur * 1000)
        : null,
      remainingSecondsOnPause: null,
      completedWorkCount: nextWorkCount,
    });

    return {
      session,
      state: this.withRemainingSeconds(updatedState, prefs),
      duplicate: false,
    };
  }

  async deletePomodoroSession(userId: string, sessionId: string) {
    const ok = await this.repo.deletePomodoroSession(userId, sessionId);
    if (!ok) throw new NotFoundError("Pomodoro session not found");
  }

  // ---- Bookmarks ----
  async listBookmarks(userId: string) {
    return this.repo.listBookmarks(userId);
  }

  async createBookmark(
    userId: string,
    input: {
      title: string;
      url: string;
      description: string;
      folder: string;
      tags: string[];
      isFavorite: boolean;
    }
  ) {
    const normalizedUrl = normalizeHttpUrl(input.url);
    if (!normalizedUrl) {
      throw new ValidationError("URL must be a valid http:// or https:// URL");
    }

    try {
      return await this.repo.createBookmark(userId, {
        title: input.title,
        url: normalizedUrl,
        normalizedUrl,
        description: input.description,
        folder: input.folder,
        tags: input.tags,
        isFavorite: input.isFavorite,
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new ConflictError("Bookmark already exists");
      }
      throw err;
    }
  }

  async updateBookmark(
    userId: string,
    bookmarkId: string,
    input: {
      title?: string;
      url?: string;
      description?: string;
      folder?: string;
      tags?: string[];
      isFavorite?: boolean;
    }
  ) {
    let normalizedUrl: string | undefined;
    if (input.url !== undefined) {
      const parsed = normalizeHttpUrl(input.url);
      if (!parsed) {
        throw new ValidationError(
          "URL must be a valid http:// or https:// URL"
        );
      }
      normalizedUrl = parsed;
    }

    try {
      const updated = await this.repo.updateBookmark(userId, bookmarkId, {
        ...input,
        ...(normalizedUrl
          ? { url: normalizedUrl, normalizedUrl }
          : {}),
      });
      if (!updated) throw new NotFoundError("Bookmark not found");
      return updated;
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new ConflictError("Bookmark already exists");
      }
      throw err;
    }
  }

  async deleteBookmark(userId: string, bookmarkId: string) {
    const ok = await this.repo.deleteBookmark(userId, bookmarkId);
    if (!ok) throw new NotFoundError("Bookmark not found");
  }

  async exportBookmarksCsv(userId: string) {
    const rows = await this.repo.listBookmarks(userId);
    return buildCsv(
      ["Title", "URL", "Folder", "Tags", "Favorite", "Description", "CreatedAt"],
      rows.map((r) => [
        r.title,
        r.url,
        r.folder,
        r.tags.join("; "),
        r.isFavorite ? "Yes" : "No",
        r.description,
        r.createdAt.toISOString(),
      ])
    );
  }

  // ---- Expenses & Budgets ----
  async getFinanceOverview(userId: string, month?: string) {
    const [prefs, allExpenses, budgets] = await Promise.all([
      this.repo.getPreferences(userId),
      this.repo.listExpenses(userId),
      this.repo.listBudgets(userId),
    ]);

    const todayStr = getLocalDateString(new Date(), prefs.timezone);
    const activeMonth = month ?? todayStr.slice(0, 7);
    const monthItems = allExpenses.filter((e) =>
      e.date.startsWith(activeMonth)
    );

    const monthlyIncome = monthItems
      .filter((e) => e.type === "income")
      .reduce((s, e) => s + Number(e.amount), 0);
    const monthlyExpense = monthItems
      .filter((e) => e.type === "expense")
      .reduce((s, e) => s + Number(e.amount), 0);

    const categorySpendMap = new Map<string, number>();
    for (const item of monthItems) {
      if (item.type !== "expense") continue;
      categorySpendMap.set(
        item.category,
        (categorySpendMap.get(item.category) ?? 0) + Number(item.amount)
      );
    }

    const monthlyMap = new Map<
      string,
      { month: string; income: number; expense: number }
    >();
    for (const e of allExpenses) {
      const m = e.date.slice(0, 7);
      const bucket = monthlyMap.get(m) ?? { month: m, income: 0, expense: 0 };
      if (e.type === "income") bucket.income += Number(e.amount);
      else bucket.expense += Number(e.amount);
      monthlyMap.set(m, bucket);
    }

    return {
      currency: prefs.currency,
      activeMonth,
      monthlyIncome,
      monthlyExpense,
      netCashflow: monthlyIncome - monthlyExpense,
      spendingByCategory: Array.from(categorySpendMap.entries())
        .map(([category, amount]) => ({
          category,
          amount: Math.round(amount * 100) / 100,
        }))
        .sort((a, b) => b.amount - a.amount),
      cashflowByMonth: Array.from(monthlyMap.values())
        .sort((a, b) => a.month.localeCompare(b.month))
        .slice(-12),
      expenses: monthItems,
      allMonths: Array.from(
        new Set([todayStr.slice(0, 7), ...allExpenses.map((e) => e.date.slice(0, 7))])
      )
        .sort()
        .reverse(),
      budgets,
    };
  }

  async createExpense(
    userId: string,
    input: {
      type: "expense" | "income";
      amount: number;
      category: string;
      date: string;
      note: string;
      idempotencyKey?: string;
    }
  ) {
    return this.repo.createExpense(userId, {
      type: input.type,
      amount: input.amount.toFixed(2),
      category: input.category,
      date: input.date,
      note: input.note,
      ...(input.idempotencyKey !== undefined
        ? { idempotencyKey: input.idempotencyKey }
        : {}),
    });
  }

  async deleteExpense(userId: string, expenseId: string) {
    const ok = await this.repo.deleteExpense(userId, expenseId);
    if (!ok) throw new NotFoundError("Expense entry not found");
  }

  async upsertBudget(userId: string, category: string, monthlyLimit: number) {
    return this.repo.upsertBudget(userId, category, monthlyLimit.toFixed(2));
  }

  async deleteBudget(userId: string, budgetId: string) {
    const ok = await this.repo.deleteBudget(userId, budgetId);
    if (!ok) throw new NotFoundError("Budget not found");
  }

  async exportExpensesCsv(userId: string) {
    const [prefs, rows] = await Promise.all([
      this.repo.getPreferences(userId),
      this.repo.listExpenses(userId),
    ]);
    return buildCsv(
      ["Date", "Type", "Category", "Amount", "Currency", "Note"],
      rows.map((r) => [
        r.date,
        r.type,
        r.category,
        r.amount,
        prefs.currency,
        r.note,
      ])
    );
  }

  // ---- Weather ----
  async getWeather(
    userId: string,
    params: {
      city?: string | undefined;
      lat?: number | undefined;
      lon?: number | undefined;
      unit?: "metric" | "imperial" | undefined;
      persist?: boolean | undefined;
    }
  ) {
    const prefs = await this.repo.getPreferences(userId);
    const unit =
      params.unit ?? (prefs.tempUnit === "imperial" ? "imperial" : "metric");
    const result = await this.weatherService.getWeather({
      city: params.city ?? prefs.weatherCity,
      ...(params.lat !== undefined ? { lat: params.lat } : {}),
      ...(params.lon !== undefined ? { lon: params.lon } : {}),
      unit,
    });

    if (params.persist && result.configured && !("error" in result)) {
      await this.repo.updatePreferences(userId, {
        weatherCity: result.location,
        tempUnit: unit,
      });
    }

    return result;
  }

  // ---- Habits ----
  async getHabitsOverview(userId: string, includeArchived = false) {
    const [prefs, habits, logs] = await Promise.all([
      this.repo.getPreferences(userId),
      this.repo.listHabits(userId, includeArchived),
      this.repo.listHabitLogs(userId),
    ]);

    const todayStr = getLocalDateString(new Date(), prefs.timezone);
    const weekDates = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(`${todayStr}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() - i);
      return d.toISOString().slice(0, 10);
    });
    const weekSet = new Set(weekDates);

    const enriched = habits.map((habit) => {
      const habitDates = logs
        .filter((l) => l.habitId === habit.id)
        .map((l) => l.logDate);
      const streak = calculateHabitStreak(habitDates, todayStr);
      const completedThisWeek = habitDates.filter((d) => weekSet.has(d)).length;
      const completedToday = habitDates.includes(todayStr);

      return {
        ...habit,
        streak,
        completedThisWeek,
        completedToday,
        logDates: habitDates.slice(0, 60),
      };
    });

    return { todayStr, habits: enriched };
  }

  async createHabit(
    userId: string,
    input: { name: string; description: string; color: string; weeklyGoal: number }
  ) {
    return this.repo.createHabit(userId, input);
  }

  async updateHabit(
    userId: string,
    habitId: string,
    input: {
      name?: string;
      description?: string;
      color?: string;
      weeklyGoal?: number;
      archived?: boolean;
    }
  ) {
    const updated = await this.repo.updateHabit(userId, habitId, input);
    if (!updated) throw new NotFoundError("Habit not found");
    return updated;
  }

  async toggleHabitLog(userId: string, habitId: string, logDate: string) {
    const res = await this.repo.toggleHabitLog(userId, habitId, logDate);
    if (!res) throw new NotFoundError("Habit not found");
    return res;
  }

  async deleteHabit(userId: string, habitId: string) {
    const ok = await this.repo.deleteHabit(userId, habitId);
    if (!ok) throw new NotFoundError("Habit not found");
  }

  // ---- Unified Calendar & Personal Planner ----
  async getUnifiedPlanner(userId: string) {
    const [localEvents, tasks, integrations] = await Promise.all([
      this.repo.listPlannerEvents(userId),
      this.repo.listTasks(userId),
      this.integrationRepo.getByUserId(userId),
    ]);

    const hasGoogleCalendarRow = integrations.some(
      (i) => i.provider === "googlecalendar"
    );
    let googleReconnectRequired =
      hasGoogleCalendarRow &&
      typeof this.corsairService.isReconnectRequired === "function"
        ? await this.corsairService.isReconnectRequired(userId, "googlecalendar")
        : false;
    let hasGoogleCalendar = hasGoogleCalendarRow && !googleReconnectRequired;

    let googleEvents: Array<{
      id: string;
      title: string;
      startTime: string;
      endTime: string;
      location: string;
      status: string;
      htmlLink?: string;
      source: "google_calendar";
    }> = [];

    if (hasGoogleCalendar) {
      try {
        const res = await this.calendarService.listEvents(userId);
        googleEvents = res.events.map((e) => ({
          id: e.id,
          title: e.title,
          startTime: e.startTime,
          endTime: e.endTime,
          location: e.location ?? "",
          status: e.status ?? "confirmed",
          htmlLink: e.htmlLink,
          source: "google_calendar" as const,
        }));
      } catch (err) {
        if (
          err instanceof IntegrationAuthExpiredError ||
          err instanceof IntegrationScopeMissingError
        ) {
          hasGoogleCalendar = false;
          googleReconnectRequired = true;
        }
        logger.warn("Could not fetch Google Calendar events for planner", {
          userId,
          reconnectRequired: googleReconnectRequired,
          error: err instanceof Error ? err.message : "Unknown error",
        });
      }
    }

    const personalEvents = localEvents.map((e) => ({
      id: e.id,
      title: e.title,
      description: e.description,
      location: e.location,
      startTime: e.startAt.toISOString(),
      endTime: e.endAt.toISOString(),
      category: e.category,
      allDay: e.allDay,
      taskId: e.taskId,
      source: "personal" as const,
    }));

    const taskDeadlines = tasks
      .filter((t) => t.deadline !== null && t.status !== "done")
      .map((t) => ({
        id: `task-${t.id}`,
        taskId: t.id,
        title: `Due: ${t.title}`,
        startTime: t.deadline!.toISOString(),
        endTime: t.deadline!.toISOString(),
        priority: t.priority,
        category: t.category,
        source: "task_deadline" as const,
      }));

    return {
      googleConnected: hasGoogleCalendar,
      googleReconnectRequired,
      googleEvents,
      personalEvents,
      taskDeadlines,
    };
  }

  async createPlannerEvent(
    userId: string,
    input: {
      title: string;
      description: string;
      location: string;
      startAt: string;
      endAt: string;
      category: string;
      allDay: boolean;
      taskId?: string | null;
    }
  ) {
    if (input.taskId) {
      await this.repo.assertTaskOwnership(userId, input.taskId);
    }

    return this.repo.createPlannerEvent(userId, {
      title: input.title,
      description: input.description,
      location: input.location,
      startAt: new Date(input.startAt),
      endAt: new Date(input.endAt),
      category: input.category,
      allDay: input.allDay,
      taskId: input.taskId ?? null,
    });
  }

  async updatePlannerEvent(
    userId: string,
    eventId: string,
    input: {
      title?: string;
      description?: string;
      location?: string;
      startAt?: string;
      endAt?: string;
      category?: string;
      allDay?: boolean;
      taskId?: string | null;
    }
  ) {
    if (input.taskId) {
      await this.repo.assertTaskOwnership(userId, input.taskId);
    }

    const updated = await this.repo.updatePlannerEvent(userId, eventId, {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      ...(input.location !== undefined ? { location: input.location } : {}),
      ...(input.startAt !== undefined
        ? { startAt: new Date(input.startAt) }
        : {}),
      ...(input.endAt !== undefined ? { endAt: new Date(input.endAt) } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.allDay !== undefined ? { allDay: input.allDay } : {}),
      ...(input.taskId !== undefined ? { taskId: input.taskId } : {}),
    });
    if (!updated) throw new NotFoundError("Planner event not found");
    return updated;
  }

  async deletePlannerEvent(userId: string, eventId: string) {
    const ok = await this.repo.deletePlannerEvent(userId, eventId);
    if (!ok) throw new NotFoundError("Planner event not found");
  }

  // ---- Notes, Quick Capture & Daily Reviews ----
  async listNotes(userId: string, kind?: string, search?: string) {
    const notes = await this.repo.listNotes(userId);
    const q = search?.trim().toLowerCase();
    return notes.filter((n) => {
      if (kind && kind !== "all" && n.kind !== kind) return false;
      if (q) {
        const hay = `${n.title} ${n.content} ${n.mood ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  async createNote(
    userId: string,
    input: {
      kind: "inbox" | "note" | "daily_review";
      title: string;
      content: string;
      reviewDate?: string | null;
      mood?: string | null;
      taskId?: string | null;
      plannerEventId?: string | null;
    }
  ) {
    if (input.taskId) {
      await this.repo.assertTaskOwnership(userId, input.taskId);
    }
    if (input.plannerEventId) {
      await this.repo.assertPlannerEventOwnership(userId, input.plannerEventId);
    }

    return this.repo.createNote(userId, {
      kind: input.kind,
      title: input.title,
      content: input.content,
      reviewDate: input.reviewDate ?? null,
      mood: input.mood ?? null,
      taskId: input.taskId ?? null,
      plannerEventId: input.plannerEventId ?? null,
    });
  }

  async updateNote(
    userId: string,
    noteId: string,
    input: {
      kind?: "inbox" | "note" | "daily_review";
      title?: string;
      content?: string;
      reviewDate?: string | null;
      mood?: string | null;
      taskId?: string | null;
      plannerEventId?: string | null;
    }
  ) {
    if (input.taskId) {
      await this.repo.assertTaskOwnership(userId, input.taskId);
    }
    if (input.plannerEventId) {
      await this.repo.assertPlannerEventOwnership(userId, input.plannerEventId);
    }

    const updated = await this.repo.updateNote(userId, noteId, input);
    if (!updated) throw new NotFoundError("Note not found");
    return updated;
  }

  async convertNoteToTask(userId: string, noteId: string) {
    const res = await this.repo.convertNoteToTask(userId, noteId);
    if (!res) throw new NotFoundError("Note not found");
    return res;
  }

  async deleteNote(userId: string, noteId: string) {
    const ok = await this.repo.deleteNote(userId, noteId);
    if (!ok) throw new NotFoundError("Note not found");
  }

  // ---- Unified Dashboard Analytics ----
  async getUnifiedDashboard(
    userId: string,
    query: {
      range: "today" | "7d" | "30d" | "90d" | "custom";
      from?: string | undefined;
      to?: string | undefined;
    }
  ) {
    const prefs = await this.repo.getPreferences(userId);
    const todayDate = getLocalDateString(new Date(), prefs.timezone);

    let sinceDate = todayDate;
    let untilDate = todayDate;

    if (query.range === "custom" && query.from && query.to) {
      sinceDate = query.from <= query.to ? query.from : query.to;
      untilDate = query.to >= query.from ? query.to : query.from;
    } else if (query.range === "7d") {
      const d = new Date(`${todayDate}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() - 6);
      sinceDate = d.toISOString().slice(0, 10);
    } else if (query.range === "30d") {
      const d = new Date(`${todayDate}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() - 29);
      sinceDate = d.toISOString().slice(0, 10);
    } else if (query.range === "90d") {
      const d = new Date(`${todayDate}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() - 89);
      sinceDate = d.toISOString().slice(0, 10);
    }

    const sinceTimestamp = new Date(`${sinceDate}T00:00:00Z`);
    const untilTimestamp = new Date(`${untilDate}T23:59:59Z`);

    const [aggregated, integrations, weather] = await Promise.all([
      this.repo.getAggregatedDashboardMetrics(userId, {
        sinceTimestamp,
        untilTimestamp,
        sinceDate,
        untilDate,
        todayDate,
        monthPrefix: todayDate.slice(0, 7),
      }),
      this.integrationRepo.getByUserId(userId),
      this.weatherService
        .getWeather({
          city: prefs.weatherCity,
          unit: prefs.tempUnit === "imperial" ? "imperial" : "metric",
        })
        .catch(() => ({
          configured: true as const,
          error: "Weather unavailable",
        })),
    ]);

    const hasGmailRow = integrations.some((i) => i.provider === "gmail");
    const hasCalendarRow = integrations.some(
      (i) => i.provider === "googlecalendar"
    );

    const [gmailReconnect, calendarReconnect] = await Promise.all([
      hasGmailRow && typeof this.corsairService.isReconnectRequired === "function"
        ? this.corsairService.isReconnectRequired(userId, "gmail")
        : Promise.resolve(false),
      hasCalendarRow &&
      typeof this.corsairService.isReconnectRequired === "function"
        ? this.corsairService.isReconnectRequired(userId, "googlecalendar")
        : Promise.resolve(false),
    ]);

    const hasGmail = hasGmailRow && !gmailReconnect;
    const hasCalendar = hasCalendarRow && !calendarReconnect;

    // Fetch Gmail & Google Calendar summaries gracefully in parallel without blocking DB analytics
    const [emailResult, calendarResult] = await Promise.allSettled([
      hasGmail ? this.gmailService.getInbox(userId) : Promise.resolve({ emails: [] }),
      hasCalendar
        ? this.calendarService.getUpcomingEvents(userId, 5)
        : Promise.resolve([]),
    ]);

    const recentEmails =
      emailResult.status === "fulfilled" ? emailResult.value.emails : [];
    const unreadEmailCount = recentEmails.filter((e) => !e.isRead).length;
    const upcomingGoogleEvents =
      calendarResult.status === "fulfilled" ? calendarResult.value : [];

    return {
      range: query.range,
      from: sinceDate,
      to: untilDate,
      preferences: prefs,
      ...aggregated,
      weather,
      integrations: {
        gmailConnected: hasGmail,
        calendarConnected: hasCalendar,
        count: integrations.length,
        recentEmails: recentEmails.slice(0, 5),
        unreadEmailCount,
        upcomingGoogleEvents: upcomingGoogleEvents.slice(0, 5),
      },
    };
  }

  // ---- Export & Account Deletion ----
  async exportAllJson(userId: string) {
    return this.repo.exportAllUserData(userId);
  }

  async deleteAccount(userId: string) {
    const deleted = await this.repo.deleteUserAccount(userId);
    if (!deleted) throw new NotFoundError("Account not found");
    this.corsairService.clearConnectionStatusCache(userId);
    this.gmailService.clearCache?.(userId);
    this.calendarService.clearCache?.(userId);
  }
}
