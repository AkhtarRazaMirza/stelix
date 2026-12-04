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
  Bookmark,
  Calendar,
  CheckSquare,
  CloudSun,
  Command,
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
  const [error, setError] = useState("");
  const [greeting, setGreeting] = useState("Welcome back");

  const loadDashboard = useCallback(async () => {
    try {
      setError("");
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
      setError(
        err instanceof Error ? err.message : "Failed to load unified dashboard"
      );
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
        <LoadingState />
      </AppShell>
    );
  }

  if (error || !data) {
    return (
      <AppShell>
        <ErrorState
          title="Unable to load dashboard"
          description={error || "Unexpected error"}
          onRetry={loadDashboard}
        />
      </AppShell>
    );
  }

  const currency = data.preferences.currency;
  const pendingTasks = data.tasks.todo + data.tasks.inProgress;

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header & Range Selector */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-white">
              {greeting}
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              {insight ||
                "Your personal operating system for work, focus, and everyday life."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
                onClick={() => setRange(preset.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  range === preset.id
                    ? "bg-white text-black"
                    : "border border-white/10 text-zinc-400 hover:bg-white/5 hover:text-white"
                }`}
              >
                {preset.label}
              </button>
            ))}

            {range === "custom" && (
              <div className="flex items-center gap-2">
                <Input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  aria-label="Custom start date"
                  className="h-8 w-36 border-white/10 bg-[#111111] text-xs text-white"
                />
                <Input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  aria-label="Custom end date"
                  className="h-8 w-36 border-white/10 bg-[#111111] text-xs text-white"
                />
              </div>
            )}
          </div>
        </div>

        {/* Quick Navigation Pills */}
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() => router.push("/command-center")}
          >
            <Command className="mr-1.5 h-3.5 w-3.5" />
            Command Center
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => router.push("/tasks")}
          >
            <CheckSquare className="mr-1.5 h-3.5 w-3.5" />
            Tasks
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => router.push("/focus")}
          >
            <Timer className="mr-1.5 h-3.5 w-3.5" />
            Start Focus
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => router.push("/finance")}
          >
            <Wallet className="mr-1.5 h-3.5 w-3.5" />
            Finance
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => router.push("/notes")}
          >
            <NotebookPen className="mr-1.5 h-3.5 w-3.5" />
            Inbox & Review
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => router.push("/calendar")}
          >
            <Calendar className="mr-1.5 h-3.5 w-3.5" />
            Unified Calendar
          </Button>
        </div>

        {/* Primary KPI Row */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            title="Tasks Queue"
            value={pendingTasks}
            description={`${data.tasks.done} done • ${data.tasks.overdue} overdue`}
          />
          <StatCard
            title={`Focus (${range.toUpperCase()})`}
            value={`${data.focus.rangeMinutes}m`}
            description={`${data.focus.rangeSessions} sessions • ${data.focus.todayMinutes}m today`}
          />
          <StatCard
            title="Monthly Spending"
            value={formatCurrency(data.finance.monthlyExpense, currency)}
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
            description={`Habits today • ${data.integrations.unreadEmailCount} unread emails`}
          />
        </div>

        {/* Analytics Charts & Workflow Breakdown */}
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">
                Spending Breakdown
              </h2>
              <Link
                href="/finance"
                className="text-xs text-blue-400 hover:text-blue-300"
              >
                Open Finance →
              </Link>
            </div>
            {data.finance.spendingByCategory.length === 0 ? (
              <EmptyState
                title="No spending recorded in this period"
                description="Log expenses in Finance to visualize category cashflow."
              />
            ) : (
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.finance.spendingByCategory}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                    <XAxis dataKey="category" stroke="#a1a1aa" fontSize={12} />
                    <YAxis stroke="#a1a1aa" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#111111",
                        borderColor: "rgba(255,255,255,0.1)",
                        color: "#ffffff",
                      }}
                      formatter={(val) =>
                        formatCurrency(Number(val ?? 0), currency)
                      }
                    />
                    <Bar
                      dataKey="amount"
                      fill="#60a5fa"
                      radius={[6, 6, 0, 0]}
                      name="Spent"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card className="lg:col-span-5 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">
                Workspace Pulse
              </h2>
              <Badge variant="outline" className="border-white/10 text-zinc-300">
                {data.bookmarks.total} bookmarks
              </Badge>
            </div>

            <div className="space-y-3">
              <div>
                <div className="mb-1 flex justify-between text-xs text-zinc-400">
                  <span>Todo</span>
                  <span>{data.tasks.todo}</span>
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
                <div className="mb-1 flex justify-between text-xs text-zinc-400">
                  <span>In Progress</span>
                  <span>{data.tasks.inProgress}</span>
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
                <div className="mb-1 flex justify-between text-xs text-zinc-400">
                  <span>Done</span>
                  <span>{data.tasks.done}</span>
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

            {/* Weather Compact Widget */}
            <div className="rounded-lg border border-white/10 bg-black/50 p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-medium text-white">
                  <CloudSun className="h-4 w-4 text-amber-400" />
                  Weather Snapshot
                </div>
                <Link
                  href="/weather"
                  className="text-xs text-blue-400 hover:text-blue-300"
                >
                  Details →
                </Link>
              </div>
              {data.weather.configured === false ? (
                <p className="mt-2 text-xs text-zinc-400">
                  OpenWeatherMap key not configured on server.
                </p>
              ) : "error" in data.weather ? (
                <p className="mt-2 text-xs text-zinc-400">
                  {data.weather.error}
                </p>
              ) : (
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-sm text-zinc-300">
                    {data.weather.location} • {data.weather.condition}
                  </span>
                  <span className="text-lg font-semibold text-white">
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
          {/* Priority Tasks */}
          <Card>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">
                Active Tasks
              </h2>
              <Link
                href="/tasks"
                className="text-xs text-blue-400 hover:text-blue-300"
              >
                View All →
              </Link>
            </div>

            {data.upcomingTasks.length === 0 ? (
              <p className="text-sm text-zinc-400">
                No pending tasks. Enjoy the clear queue!
              </p>
            ) : (
              <div className="space-y-2.5">
                {data.upcomingTasks.map((task) => (
                  <div
                    key={task.id}
                    className="rounded-lg border border-white/10 bg-black/50 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-medium text-white">
                        {task.title}
                      </p>
                      <Badge
                        variant="outline"
                        className="border-white/10 text-[11px] text-zinc-300"
                      >
                        {task.status.replace("_", " ")}
                      </Badge>
                    </div>
                    {task.deadline && (
                      <p className="mt-1 flex items-center gap-1 text-xs text-zinc-400">
                        <AlertTriangle className="h-3 w-3 text-amber-400" />
                        Due {new Date(task.deadline).toLocaleDateString()}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Google Calendar & Gmail */}
          <Card>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">
                Gmail & Calendar
              </h2>
              <Link
                href="/settings"
                className="text-xs text-blue-400 hover:text-blue-300"
              >
                Integrations →
              </Link>
            </div>

            {!data.integrations.gmailConnected &&
            !data.integrations.calendarConnected ? (
              <div className="rounded-lg border border-dashed border-white/10 p-5 text-center">
                <p className="text-sm text-zinc-400">
                  Connect Gmail and Google Calendar in Settings to sync emails
                  and meetings directly alongside your tasks.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3"
                  onClick={() => router.push("/settings")}
                >
                  Connect Services
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {data.integrations.upcomingGoogleEvents.slice(0, 3).map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-lg border border-white/10 bg-black/50 p-3"
                  >
                    <div className="flex items-center gap-2 text-sm font-medium text-white">
                      <Calendar className="h-3.5 w-3.5 text-blue-400" />
                      <span className="truncate">{ev.title}</span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-400">
                      {new Date(ev.start).toLocaleString()}
                    </p>
                  </div>
                ))}
                {data.integrations.recentEmails.slice(0, 2).map((mail) => (
                  <div
                    key={mail.id}
                    className="rounded-lg border border-white/10 bg-black/50 p-3"
                  >
                    <div className="flex items-center gap-2 text-sm font-medium text-white">
                      <Mail className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="truncate">{mail.subject}</span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-zinc-400">
                      {mail.from}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Recent Notes & Bookmarks */}
          <Card>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">
                Inbox & Bookmarks
              </h2>
              <Link
                href="/notes"
                className="text-xs text-blue-400 hover:text-blue-300"
              >
                Open Notes →
              </Link>
            </div>

            <div className="space-y-2.5">
              {data.recentNotes.length === 0 ? (
                <p className="text-sm text-zinc-400">
                  No recent quick captures.
                </p>
              ) : (
                data.recentNotes.map((note) => (
                  <div
                    key={note.id}
                    className="rounded-lg border border-white/10 bg-black/50 p-3"
                  >
                    <p className="truncate text-sm font-medium text-white">
                      {note.title || note.kind.replace("_", " ")}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-zinc-400">
                      {note.content}
                    </p>
                  </div>
                ))
              )}

              <Link
                href="/bookmarks"
                className="flex items-center justify-between rounded-lg border border-white/10 bg-black/40 p-3 text-sm text-zinc-300 hover:border-white/25 hover:text-white"
              >
                <span className="flex items-center gap-2">
                  <Bookmark className="h-4 w-4 text-blue-400" />
                  Saved Bookmarks
                </span>
                <span className="text-xs text-zinc-400">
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
