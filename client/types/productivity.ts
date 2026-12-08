export type TaskStatus = "todo" | "in_progress" | "done";
export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type TaskRecurrence = "none" | "daily" | "weekly" | "monthly";

export interface UserPreferences {
  userId: string;
  timezone: string;
  currency: "INR" | "USD" | "EUR" | "GBP" | "JPY";
  weatherCity: string;
  tempUnit: "metric" | "imperial";
  pomodoroWorkMin: number;
  pomodoroBreakMin: number;
  pomodoroLongBreakMin: number;
  pomodoroAutoSwitch: boolean;
  soundEnabled: boolean;
  notificationsEnabled: boolean;
  theme: "dark" | "light" | "system";
  updatedAt: string;
}

export interface TaskItem {
  id: string;
  userId: string;
  title: string;
  description: string;
  notes: string;
  status: TaskStatus;
  priority: TaskPriority;
  category: string;
  tags: string[];
  deadline: string | null;
  recurrence: TaskRecurrence;
  recurrenceParentId: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PomodoroState {
  userId: string;
  mode: "work" | "short_break" | "long_break";
  status: "idle" | "running" | "paused";
  durationSeconds: number;
  startedAt: string | null;
  targetEndAt: string | null;
  remainingSecondsOnPause: number | null;
  remainingSeconds: number;
  taskId: string | null;
  label: string;
  completedWorkCount: number;
  updatedAt: string;
}

export interface PomodoroSessionItem {
  id: string;
  userId: string;
  mode: "work" | "short_break" | "long_break";
  durationSeconds: number;
  taskId: string | null;
  label: string;
  startedAt: string;
  completedAt: string;
  createdAt: string;
}

export interface PomodoroOverview {
  state: PomodoroState;
  preferences: UserPreferences;
  stats: {
    todaySessions: number;
    todayMinutes: number;
    weekSessions: number;
    weekMinutes: number;
    totalSessions: number;
  };
  sessions: PomodoroSessionItem[];
}

export interface BookmarkItem {
  id: string;
  userId: string;
  title: string;
  url: string;
  normalizedUrl: string;
  description: string;
  folder: string;
  tags: string[];
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseItem {
  id: string;
  userId: string;
  type: "expense" | "income";
  amount: string;
  category: string;
  date: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetItem {
  id: string;
  userId: string;
  category: string;
  monthlyLimit: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceOverview {
  currency: string;
  activeMonth: string;
  monthlyIncome: number;
  monthlyExpense: number;
  netCashflow: number;
  spendingByCategory: Array<{ category: string; amount: number }>;
  cashflowByMonth: Array<{ month: string; income: number; expense: number }>;
  expenses: ExpenseItem[];
  allMonths: string[];
  budgets: BudgetItem[];
}

export type WeatherResult =
  | {
      configured: true;
      location: string;
      country: string;
      unit: "metric" | "imperial";
      temp: number;
      feelsLike: number;
      humidity: number;
      windSpeed: number;
      condition: string;
      description: string;
      icon: string;
      cachedAt: string;
      forecast: Array<{
        date: string;
        label: string;
        tempMin: number;
        tempMax: number;
        condition: string;
        icon: string;
      }>;
    }
  | { configured: false; message: string }
  | { configured: true; error: string };

export interface HabitItem {
  id: string;
  userId: string;
  name: string;
  description: string;
  color: "emerald" | "blue" | "amber" | "violet" | "rose";
  weeklyGoal: number;
  archived: boolean;
  streak: number;
  completedThisWeek: number;
  completedToday: boolean;
  logDates: string[];
  createdAt: string;
}

export interface PersonalPlannerEvent {
  id: string;
  title: string;
  description: string;
  location: string;
  startTime: string;
  endTime: string;
  category: string;
  allDay: boolean;
  taskId: string | null;
  source: "personal";
}

export interface GooglePlannerEvent {
  id: string;
  title: string;
  startTime: string;
  endTime: string;
  location: string;
  status: string;
  htmlLink?: string;
  source: "google_calendar";
}

export interface TaskDeadlineEvent {
  id: string;
  taskId: string;
  title: string;
  startTime: string;
  endTime: string;
  priority: TaskPriority;
  category: string;
  source: "task_deadline";
}

export interface UnifiedPlannerData {
  googleConnected: boolean;
  googleReconnectRequired?: boolean;
  googleEvents: GooglePlannerEvent[];
  personalEvents: PersonalPlannerEvent[];
  taskDeadlines: TaskDeadlineEvent[];
}

export interface NoteItem {
  id: string;
  userId: string;
  kind: "inbox" | "note" | "daily_review";
  title: string;
  content: string;
  reviewDate: string | null;
  mood: string | null;
  taskId: string | null;
  plannerEventId: string | null;
  convertedToTaskId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UnifiedDashboardData {
  range: "today" | "7d" | "30d" | "90d" | "custom";
  from: string;
  to: string;
  preferences: UserPreferences;
  tasks: {
    total: number;
    todo: number;
    inProgress: number;
    done: number;
    doneToday: number;
    overdue: number;
    dueToday: number;
  };
  focus: {
    rangeSessions: number;
    rangeMinutes: number;
    todaySessions: number;
    todayMinutes: number;
  };
  bookmarks: {
    total: number;
    favorites: number;
  };
  finance: {
    monthlyIncome: number;
    monthlyExpense: number;
    monthlyBudget: number;
    budgetUtilizationPct: number;
    rangeIncome: number;
    rangeExpense: number;
    spendingByCategory: Array<{ category: string; amount: number }>;
  };
  habits: {
    activeCount: number;
    completedToday: number;
  };
  upcomingTasks: TaskItem[];
  recentNotes: NoteItem[];
  weather: WeatherResult;
  integrations: {
    gmailConnected: boolean;
    calendarConnected: boolean;
    count: number;
    recentEmails: Array<{
      id: string;
      from: string;
      subject: string;
      snippet: string;
      receivedAt: string;
      isRead: boolean;
    }>;
    unreadEmailCount: number;
    upcomingGoogleEvents: Array<{
      id: string;
      title: string;
      start: string;
      end: string;
      status: string;
      htmlLink: string;
    }>;
  };
}
