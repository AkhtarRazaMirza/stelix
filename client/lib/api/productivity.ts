import { apiFetch } from "./client";
import type {
  BookmarkItem,
  BudgetItem,
  ExpenseItem,
  FinanceOverview,
  HabitItem,
  NoteItem,
  PersonalPlannerEvent,
  PomodoroOverview,
  PomodoroSessionItem,
  PomodoroState,
  TaskItem,
  TaskPriority,
  TaskRecurrence,
  TaskStatus,
  UnifiedDashboardData,
  UnifiedPlannerData,
  UserPreferences,
  WeatherResult,
} from "@/types/productivity";

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"
).replace(/\/+$/, "");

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

export function formatCurrency(amount: number | string, currency = "INR"): string {
  const num = typeof amount === "string" ? Number(amount) : amount;
  if (!Number.isFinite(num)) return `${currency} 0`;
  const locale = currency === "INR" ? "en-IN" : "en-US";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(num);
}

export function isTaskOverdue(
  deadline: string | null | undefined,
  status: TaskStatus
): boolean {
  if (!deadline || status === "done") return false;
  return new Date(deadline).getTime() < Date.now();
}

export function getExportUrl(
  kind: "bookmarks" | "expenses" | "account"
): string {
  if (kind === "bookmarks") return `${API_URL}/productivity/bookmarks/export`;
  if (kind === "expenses") return `${API_URL}/productivity/expenses/export`;
  return `${API_URL}/productivity/export`;
}

export async function downloadAuthenticatedExport(
  kind: "bookmarks" | "expenses" | "account",
  filename: string
): Promise<void> {
  const res = await fetch(getExportUrl(kind), {
    method: "GET",
    credentials: "include",
  });
  if (!res.ok) {
    throw new Error(`Export failed (${res.status})`);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

// ---- Dashboard ----
export function getUnifiedDashboard(params?: {
  range?: "today" | "7d" | "30d" | "90d" | "custom";
  from?: string;
  to?: string;
}) {
  const qs = new URLSearchParams();
  if (params?.range) qs.set("range", params.range);
  if (params?.from) qs.set("from", params.from);
  if (params?.to) qs.set("to", params.to);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<UnifiedDashboardData>(`/productivity/dashboard${suffix}`);
}

// ---- Preferences ----
export function getPreferences() {
  return apiFetch<{ preferences: UserPreferences }>("/productivity/preferences");
}

export function updatePreferences(
  patch: Partial<Omit<UserPreferences, "userId" | "updatedAt">>
) {
  return apiFetch<{ preferences: UserPreferences }>("/productivity/preferences", {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

// ---- Tasks ----
export function listTasks(params?: {
  status?: string;
  priority?: string;
  category?: string;
  search?: string;
  due?: string;
  sort?: string;
}) {
  const qs = new URLSearchParams();
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v) qs.set(k, v);
    }
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<{ tasks: TaskItem[] }>(`/productivity/tasks${suffix}`);
}

export function createTask(input: {
  title: string;
  description?: string;
  notes?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  category?: string;
  tags?: string[];
  deadline?: string | null;
  recurrence?: TaskRecurrence;
}) {
  return apiFetch<{ task: TaskItem }>("/productivity/tasks", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateTask(
  id: string,
  patch: Partial<{
    title: string;
    description: string;
    notes: string;
    status: TaskStatus;
    priority: TaskPriority;
    category: string;
    tags: string[];
    deadline: string | null;
    recurrence: TaskRecurrence;
  }>
) {
  return apiFetch<{ task: TaskItem; spawnedNextTask: TaskItem | null }>(
    `/productivity/tasks/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(patch),
    }
  );
}

export function deleteTask(id: string) {
  return apiFetch<{ success: boolean }>(
    `/productivity/tasks/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
}

export function bulkUpdateTaskStatus(ids: string[], status: TaskStatus) {
  return apiFetch<{ updatedCount: number }>("/productivity/tasks/bulk-status", {
    method: "POST",
    body: JSON.stringify({ ids, status }),
  });
}

// ---- Pomodoro ----
export function getPomodoroOverview() {
  return apiFetch<PomodoroOverview>("/productivity/pomodoro");
}

export function updatePomodoroState(input: {
  action: "start" | "pause" | "resume" | "reset" | "switch_mode" | "set_meta";
  mode?: "work" | "short_break" | "long_break";
  durationSeconds?: number;
  taskId?: string | null;
  label?: string;
}) {
  return apiFetch<{ state: PomodoroState }>("/productivity/pomodoro/state", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function completePomodoroSession(input: {
  mode: "work" | "short_break" | "long_break";
  durationSeconds: number;
  taskId?: string | null;
  label: string;
  startedAt?: string;
  completedAt?: string;
  idempotencyKey?: string;
  autoSwitch?: boolean;
}) {
  return apiFetch<{
    session: PomodoroSessionItem;
    state: PomodoroState;
    duplicate: boolean;
  }>("/productivity/pomodoro/complete", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function deletePomodoroSession(id: string) {
  return apiFetch<{ success: boolean }>(
    `/productivity/pomodoro/sessions/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
}

// ---- Bookmarks ----
export function listBookmarks() {
  return apiFetch<{ bookmarks: BookmarkItem[] }>("/productivity/bookmarks");
}

export function createBookmark(input: {
  title: string;
  url: string;
  description?: string;
  folder?: string;
  tags?: string[];
  isFavorite?: boolean;
}) {
  return apiFetch<{ bookmark: BookmarkItem }>("/productivity/bookmarks", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateBookmark(
  id: string,
  patch: Partial<{
    title: string;
    url: string;
    description: string;
    folder: string;
    tags: string[];
    isFavorite: boolean;
  }>
) {
  return apiFetch<{ bookmark: BookmarkItem }>(
    `/productivity/bookmarks/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(patch),
    }
  );
}

export function deleteBookmark(id: string) {
  return apiFetch<{ success: boolean }>(
    `/productivity/bookmarks/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
}

// ---- Finance ----
export function getFinanceOverview(month?: string) {
  const suffix = month ? `?month=${encodeURIComponent(month)}` : "";
  return apiFetch<FinanceOverview>(`/productivity/expenses${suffix}`);
}

export function createExpense(input: {
  type: "expense" | "income";
  amount: number;
  category: string;
  date: string;
  note?: string;
  idempotencyKey?: string;
}) {
  return apiFetch<{ expense: ExpenseItem }>("/productivity/expenses", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function deleteExpense(id: string) {
  return apiFetch<{ success: boolean }>(
    `/productivity/expenses/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
}

export function upsertBudget(category: string, monthlyLimit: number) {
  return apiFetch<{ budget: BudgetItem }>("/productivity/budgets", {
    method: "PUT",
    body: JSON.stringify({ category, monthlyLimit }),
  });
}

export function deleteBudget(id: string) {
  return apiFetch<{ success: boolean }>(
    `/productivity/budgets/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
}

// ---- Weather ----
export function getWeather(params?: {
  city?: string;
  lat?: number;
  lon?: number;
  unit?: "metric" | "imperial";
  persist?: boolean;
}) {
  const qs = new URLSearchParams();
  if (params?.city) qs.set("city", params.city);
  if (params?.lat !== undefined) qs.set("lat", String(params.lat));
  if (params?.lon !== undefined) qs.set("lon", String(params.lon));
  if (params?.unit) qs.set("unit", params.unit);
  if (params?.persist) qs.set("persist", "true");
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<{ weather: WeatherResult }>(`/productivity/weather${suffix}`);
}

// ---- Habits ----
export function listHabits(includeArchived = false) {
  const suffix = includeArchived ? "?includeArchived=true" : "";
  return apiFetch<{ todayStr: string; habits: HabitItem[] }>(
    `/productivity/habits${suffix}`
  );
}

export function createHabit(input: {
  name: string;
  description?: string;
  color?: "emerald" | "blue" | "amber" | "violet" | "rose";
  weeklyGoal?: number;
}) {
  return apiFetch<{ habit: HabitItem }>("/productivity/habits", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateHabit(
  id: string,
  patch: Partial<{
    name: string;
    description: string;
    color: "emerald" | "blue" | "amber" | "violet" | "rose";
    weeklyGoal: number;
    archived: boolean;
  }>
) {
  return apiFetch<{ habit: HabitItem }>(
    `/productivity/habits/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(patch),
    }
  );
}

export function toggleHabitLog(id: string, logDate: string) {
  return apiFetch<{ completed: boolean }>(
    `/productivity/habits/${encodeURIComponent(id)}/toggle`,
    {
      method: "POST",
      body: JSON.stringify({ logDate }),
    }
  );
}

export function deleteHabit(id: string) {
  return apiFetch<{ success: boolean }>(
    `/productivity/habits/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
}

// ---- Planner ----
export function getUnifiedPlanner() {
  return apiFetch<UnifiedPlannerData>("/productivity/planner");
}

export function createPlannerEvent(input: {
  title: string;
  description?: string;
  location?: string;
  startAt: string;
  endAt: string;
  category?: string;
  allDay?: boolean;
  taskId?: string | null;
}) {
  return apiFetch<{ event: PersonalPlannerEvent }>(
    "/productivity/planner/events",
    {
      method: "POST",
      body: JSON.stringify(input),
    }
  );
}

export function updatePlannerEvent(
  id: string,
  patch: Partial<{
    title: string;
    description: string;
    location: string;
    startAt: string;
    endAt: string;
    category: string;
    allDay: boolean;
    taskId: string | null;
  }>
) {
  return apiFetch<{ event: PersonalPlannerEvent }>(
    `/productivity/planner/events/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(patch),
    }
  );
}

export function deletePlannerEvent(id: string) {
  return apiFetch<{ success: boolean }>(
    `/productivity/planner/events/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
}

// ---- Notes & Daily Review ----
export function listNotes(params?: { kind?: string; search?: string }) {
  const qs = new URLSearchParams();
  if (params?.kind) qs.set("kind", params.kind);
  if (params?.search) qs.set("search", params.search);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<{ notes: NoteItem[] }>(`/productivity/notes${suffix}`);
}

export function createNote(input: {
  kind?: "inbox" | "note" | "daily_review";
  title?: string;
  content: string;
  reviewDate?: string | null;
  mood?: string | null;
  taskId?: string | null;
  plannerEventId?: string | null;
}) {
  return apiFetch<{ note: NoteItem }>("/productivity/notes", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function convertNoteToTask(id: string) {
  return apiFetch<{ note: NoteItem; task: TaskItem }>(
    `/productivity/notes/${encodeURIComponent(id)}/convert-to-task`,
    { method: "POST" }
  );
}

export function deleteNote(id: string) {
  return apiFetch<{ success: boolean }>(
    `/productivity/notes/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
}

export function deleteAccount() {
  return apiFetch<{ success: boolean }>("/productivity/account", {
    method: "DELETE",
  });
}
