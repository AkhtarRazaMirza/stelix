"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { Card } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { formatCurrency, getUnifiedDashboard } from "@/lib/api/productivity";
import type { UnifiedDashboardData } from "@/types/productivity";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Calendar,
  CheckSquare,
  CloudSun,
  Command,
  Flame,
  Mail,
  NotebookPen,
  Timer,
  Wallet,
} from "lucide-react";

type RangePreset = "today" | "7d" | "30d" | "90d" | "custom";

export default function DashboardPage() {
  const router = useRouter();
  const [range, setRange] = useState<RangePreset>("7d");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [data, setData] = useState<UnifiedDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [greeting, setGreeting] = useState("Welcome back");

  const loadDashboard = useCallback(async () => {
    try {
      setError(null);
      const res = await getUnifiedDashboard({
        range,
        from: range === "custom" && customFrom ? customFrom : undefined,
        to: range === "custom" && customTo ? customTo : undefined,
      });
      setData(res);
      const hr = new Date().getHours();
      setGreeting(
        hr < 12 ? "Good Morning" : hr < 18 ? "Good Afternoon" : "Good Evening"
      );
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [range, customFrom, customTo]);

  useEffect(() => {
    if (range === "custom" && (!customFrom || !customTo)) return;
    const id = window.setTimeout(() => {
      void loadDashboard();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadDashboard, range, customFrom, customTo]);

  const insight = useMemo(() => {
    if (!data) return "";
    const parts: string[] = [];
    if (data.tasks.overdue > 0) {
      parts.push(
        `${data.tasks.overdue} overdue task${data.tasks.overdue > 1 ? "s" : ""} need attention`
      );
    } else {
      parts.push("Zero overdue tasks");
    }
    if (data.focus.todayMinutes > 0) {
      parts.push(`${data.focus.todayMinutes} min deep focus today`);
    }
    if (data.finance.monthlyBudget > 0) {
      parts.push(
        `${data.finance.budgetUtilizationPct}% of monthly budget used`
      );
    }
    if (data.habits.activeCount > 0) {
      parts.push(
        `${data.habits.completedToday}/${data.habits.activeCount} habits completed today`
      );
    }
    return parts.join(" • ");
  }, [data]);

  if (loading) {
    return (
      <AppShell>
        <div className="mx-auto max-w-7xl">
          <LoadingState variant="dashboard" label="Loading overview dashboard..." />
        </div>
      </AppShell>
    );
  }

  if (error || !data) {
    return (
      <AppShell>
        <div className="mx-auto max-w-7xl">
          <ErrorState
            error={error}
            title={error ? undefined : "Unable to load dashboard"}
            onRetry={loadDashboard}
          />
        </div>
      </AppShell>
    );
  }

  const currency = data.preferences.currency;
  const pendingTasks = data.tasks.todo + data.tasks.inProgress;

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header & Range Selector */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {greeting}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {insight ||
                "Your personal operating system for work, focus, and everyday life."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Dashboard date range"
              className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border bg-card p-1"
            >
              {(
                [
                  { id: "today", label: "Today" },
                  { id: "7d", label: "7 Days" },
                  { id: "30d", label: "30 Days" },
                  { id: "90d", label: "90 Days" },
                  { id: "custom", label: "Custom" },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={range === preset.id}
                  onClick={() => setRange(preset.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    range === preset.id
                      ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
                      : "border border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {range === "custom" && (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  aria-label="Custom start date"
                  className="h-9 w-36 text-xs"
                />
                <Input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  aria-label="Custom end date"
                  className="h-9 w-36 text-xs"
                />
              </div>
            )}
          </div>
        </div>

        {/* Quick Navigation */}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => router.push("/command-center")}>
            <Command className="h-3.5 w-3.5" aria-hidden="true" />
            Command Center
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => router.push("/tasks")}
          >
            <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
            Tasks
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => router.push("/focus")}
          >
            <Timer className="h-3.5 w-3.5" aria-hidden="true" />
            Start Focus
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => router.push("/finance")}
          >
            <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
            Finance
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => router.push("/notes")}
          >
            <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
            Inbox &amp; Review
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => router.push("/calendar")}
          >
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            Unified Calendar
          </Button>
        </div>

        {/* Primary KPI Row */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            title="Tasks Queue"
            value={pendingTasks}
            icon={CheckSquare}
            tone={data.tasks.overdue > 0 ? "amber" : "default"}
            description={`${data.tasks.done} done • ${data.tasks.overdue} overdue`}
          />
          <StatCard
            title={`Focus (${range.toUpperCase()})`}
            value={`${data.focus.rangeMinutes}m`}
            icon={Timer}
            tone="emerald"
            description={`${data.focus.rangeSessions} sessions • ${data.focus.todayMinutes}m today`}
          />
          <StatCard
            title="Monthly Spending"
            value={formatCurrency(data.finance.monthlyExpense, currency)}
            icon={Wallet}
            description={
              data.finance.monthlyBudget > 0
                ? `${data.finance.budgetUtilizationPct}% of ${formatCurrency(
                    data.finance.monthlyBudget,
                    currency
                  )} budget`
                : `Income: ${formatCurrency(data.finance.monthlyIncome, currency)}`
            }
          />
          <StatCard
            title="Inbox & Habits"
            value={`${data.habits.completedToday}/${data.habits.activeCount}`}
            icon={Flame}
            tone="sky"
            description={`Habits today • ${data.integrations.unreadEmailCount} unread emails`}
          />
        </div>

        {/* Analytics Charts & Workflow Breakdown */}
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="min-w-0 lg:col-span-7">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">
                Spending Breakdown
              </h2>
              <Link
                href="/finance"
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300 transition hover:text-emerald-200"
              >
                <span>Open Finance</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>
            {data.finance.spendingByCategory.length === 0 ? (
              <EmptyState
                compact
                icon={Wallet}
                title="No spending recorded in this period"
                description="Log expenses in Finance to visualize category cashflow."
              >
                <Button size="sm" variant="outline" onClick={() => router.push("/finance")}>
                  Log Expense
                </Button>
              </EmptyState>
            ) : (
              <div className="h-60 min-w-0 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.finance.spendingByCategory}
                    margin={{ top: 8, right: 8, left: -12, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(182, 212, 194, 0.12)" />
                    <XAxis dataKey="category" stroke="#9eb0a5" fontSize={12} />
                    <YAxis stroke="#9eb0a5" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#131b17",
                        borderColor: "rgba(182, 212, 194, 0.18)",
                        borderRadius: "10px",
                        color: "#edf3ef",
                      }}
                      formatter={(val) =>
                        formatCurrency(Number(val ?? 0), currency)
                      }
                    />
                    <Bar
                      dataKey="amount"
                      fill="#34d399"
                      radius={[6, 6, 0, 0]}
                      name="Spent"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card className="min-w-0 space-y-5 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">
                Workspace Pulse
              </h2>
              <Badge variant="outline">{data.bookmarks.total} bookmarks</Badge>
            </div>

            <div className="space-y-3">
              <div>
                <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                  <span>Todo</span>
                  <span className="tabular-nums">{data.tasks.todo}</span>
                </div>
                <Progress
                  aria-label="Todo tasks progress"
                  value={
                    data.tasks.total > 0
                      ? (data.tasks.todo / data.tasks.total) * 100
                      : 0
                  }
                  className="h-2"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                  <span>In Progress</span>
                  <span className="tabular-nums">{data.tasks.inProgress}</span>
                </div>
                <Progress
                  aria-label="In progress tasks progress"
                  value={
                    data.tasks.total > 0
                      ? (data.tasks.inProgress / data.tasks.total) * 100
                      : 0
                  }
                  className="h-2"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                  <span>Done</span>
                  <span className="tabular-nums">{data.tasks.done}</span>
                </div>
                <Progress
                  aria-label="Done tasks progress"
                  value={
                    data.tasks.total > 0
                      ? (data.tasks.done / data.tasks.total) * 100
                      : 0
                  }
                  className="h-2"
                />
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface-recessed p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <CloudSun className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  Weather Snapshot
                </div>
                <Link
                  href="/weather"
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300 transition hover:text-emerald-200"
                >
                  <span>Details</span>
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>
              {data.weather.configured === false ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  OpenWeatherMap key not configured on server.
                </p>
              ) : "error" in data.weather ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  {data.weather.error}
                </p>
              ) : (
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm text-muted-foreground">
                    {data.weather.location} • {data.weather.condition}
                  </span>
                  <span className="shrink-0 text-lg font-semibold tabular-nums text-foreground">
                    {Math.round(data.weather.temp)}°
                    {data.weather.unit === "metric" ? "C" : "F"}
                  </span>
                </div>
              )}
            </div>
          </Card>
        </div>

        {/* Lower Modules: Tasks, Google Integrations, Recent Notes & Bookmarks */}
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="min-w-0">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">
                Active Tasks
              </h2>
              <Link
                href="/tasks"
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300 transition hover:text-emerald-200"
              >
                <span>View All</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            {data.upcomingTasks.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No pending tasks. Enjoy the clear queue!
              </p>
            ) : (
              <div className="space-y-2.5">
                {data.upcomingTasks.map((task) => (
                  <Link
                    key={task.id}
                    href="/tasks"
                    className="block rounded-xl border border-border/80 bg-surface-recessed p-3 transition hover:border-emerald-500/30 hover:bg-muted/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="min-w-0 truncate text-sm font-medium text-foreground">
                        {task.title}
                      </p>
                      <Badge variant="outline">
                        {task.status.replace("_", " ")}
                      </Badge>
                    </div>
                    {task.deadline && (
                      <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
                        <AlertTriangle className="h-3 w-3 text-amber-300" aria-hidden="true" />
                        Due {new Date(task.deadline).toLocaleDateString()}
                      </p>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card className="min-w-0">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">
                Gmail &amp; Calendar
              </h2>
              <Link
                href="/settings"
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300 transition hover:text-emerald-200"
              >
                <span>Integrations</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            {!data.integrations.gmailConnected &&
            !data.integrations.calendarConnected ? (
              <EmptyState
                compact
                icon={Mail}
                title="Google services disconnected"
                description="Connect Gmail and Google Calendar in Settings to sync emails and meetings."
              >
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => router.push("/settings")}
                >
                  Connect Services
                </Button>
              </EmptyState>
            ) : (
              <div className="space-y-2.5">
                {data.integrations.upcomingGoogleEvents.slice(0, 3).map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-border/80 bg-surface-recessed p-3"
                  >
                    <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-sky-400" aria-hidden="true" />
                      <span className="truncate">{ev.title}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {new Date(ev.start).toLocaleString()}
                    </p>
                  </div>
                ))}
                {data.integrations.recentEmails.slice(0, 2).map((mail) => (
                  <div
                    key={mail.id}
                    className="rounded-xl border border-border/80 bg-surface-recessed p-3"
                  >
                    <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                      <Mail className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                      <span className="truncate">{mail.subject}</span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {mail.from}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="min-w-0">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">
                Inbox &amp; Bookmarks
              </h2>
              <Link
                href="/notes"
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300 transition hover:text-emerald-200"
              >
                <span>Open Notes</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            <div className="space-y-2.5">
              {data.recentNotes.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No recent quick captures.
                </p>
              ) : (
                data.recentNotes.map((note) => (
                  <Link
                    key={note.id}
                    href="/notes"
                    className="block rounded-xl border border-border/80 bg-surface-recessed p-3 transition hover:border-emerald-500/30"
                  >
                    <p className="truncate text-sm font-medium text-foreground">
                      {note.title || note.kind.replace("_", " ")}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                      {note.content}
                    </p>
                  </Link>
                ))
              )}

              <Link
                href="/bookmarks"
                className="flex items-center justify-between rounded-xl border border-border bg-surface-recessed p-3 text-sm text-foreground/90 transition hover:border-emerald-500/30 hover:bg-muted/40"
              >
                <span className="flex items-center gap-2">
                  <Bookmark className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  Saved Bookmarks
                </span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {data.bookmarks.favorites} ★ / {data.bookmarks.total}
                </span>
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
