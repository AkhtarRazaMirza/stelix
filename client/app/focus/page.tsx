"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  computeProgressPct,
  computeRemainingSeconds,
  currentEpochMs,
  DEFAULT_TIMER_MINUTES,
  durationSecondsForMode,
  formatClock,
  parseTimestampMs,
  sanitizeDurationSeconds,
  sanitizeMinutes,
  sanitizePomodoroMirror,
} from "@/lib/pomodoro-timer";
import {
  completePomodoroSession,
  deletePomodoroSession,
  getPomodoroOverview,
  listTasks,
  updatePomodoroState,
  updatePreferences,
} from "@/lib/api/productivity";
import type { PomodoroOverview, TaskItem } from "@/types/productivity";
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
  Bell,
  CalendarDays,
  Clock,
  Flame,
  History,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Trash2,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";

type TimerMode = "work" | "short_break" | "long_break";

const MIRROR_STORAGE_KEY = "stelix_pomodoro_mirror_v1";

function playChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.55);
  } catch {
    // Ignore audio context blocks
  }
}

export default function FocusPage() {
  const [overview, setOverview] = useState<PomodoroOverview | null>(null);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [nowMs, setNowMs] = useState<number>(0);
  const [selectedTaskId, setSelectedTaskId] = useState<string>("none");
  const [label, setLabel] = useState("Deep Focus");

  const [workMin, setWorkMin] = useState(25);
  const [shortBreakMin, setShortBreakMin] = useState(5);
  const [longBreakMin, setLongBreakMin] = useState(15);
  const [autoSwitch, setAutoSwitch] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [sessionToDelete, setSessionToDelete] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [deletingSession, setDeletingSession] = useState(false);

  const completingKeyRef = useRef<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [pomoRes, taskRes] = await Promise.all([
        getPomodoroOverview(),
        listTasks(),
      ]);
      const safeWork = sanitizeMinutes(
        pomoRes.preferences.pomodoroWorkMin,
        DEFAULT_TIMER_MINUTES.work,
        1,
        120
      );
      const safeShort = sanitizeMinutes(
        pomoRes.preferences.pomodoroBreakMin,
        DEFAULT_TIMER_MINUTES.short_break,
        1,
        60
      );
      const safeLong = sanitizeMinutes(
        pomoRes.preferences.pomodoroLongBreakMin,
        DEFAULT_TIMER_MINUTES.long_break,
        1,
        90
      );

      setOverview(pomoRes);
      setTasks(taskRes.tasks.filter((t) => t.status !== "done"));
      setWorkMin(safeWork);
      setShortBreakMin(safeShort);
      setLongBreakMin(safeLong);
      setAutoSwitch(Boolean(pomoRes.preferences.pomodoroAutoSwitch));
      setSoundEnabled(Boolean(pomoRes.preferences.soundEnabled));
      setNotificationsEnabled(Boolean(pomoRes.preferences.notificationsEnabled));
      setLabel(pomoRes.state.label || "Deep Focus");
      setSelectedTaskId(pomoRes.state.taskId || "none");
      const now = Date.now();
      setNowMs(now);

      try {
        const existingMirror = localStorage.getItem(MIRROR_STORAGE_KEY);
        if (existingMirror && !sanitizePomodoroMirror(existingMirror)) {
          localStorage.removeItem(MIRROR_STORAGE_KEY);
        }
        const safeDur = sanitizeDurationSeconds(
          pomoRes.state.durationSeconds,
          pomoRes.state.mode,
          {
            workMin: safeWork,
            shortBreakMin: safeShort,
            longBreakMin: safeLong,
          }
        );
        const safeTargetEnd =
          parseTimestampMs(pomoRes.state.targetEndAt) !== null
            ? pomoRes.state.targetEndAt
            : null;
        localStorage.setItem(
          MIRROR_STORAGE_KEY,
          JSON.stringify({
            status: pomoRes.state.status,
            mode: pomoRes.state.mode,
            targetEndAt: safeTargetEnd,
            durationSeconds: safeDur,
            savedAt: now,
          })
        );
      } catch {
        // Ignore storage error
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load focus timer"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData]);

  useEffect(() => {
    if (!overview || overview.state.status !== "running") return;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(interval);
  }, [overview]);

  const timerPrefs = {
    workMin,
    shortBreakMin,
    longBreakMin,
  };

  const remainingSeconds = computeRemainingSeconds(
    overview?.state,
    nowMs,
    timerPrefs
  );

  useEffect(() => {
    if (!overview) return;
    const st = overview.state;
    if (st.status !== "running" || parseTimestampMs(st.targetEndAt) === null) {
      return;
    }
    if (remainingSeconds > 0) return;

    const idempotencyKey = `${st.startedAt || st.targetEndAt}-${st.mode}`;
    if (completingKeyRef.current === idempotencyKey) return;
    completingKeyRef.current = idempotencyKey;

    async function finishTimer() {
      try {
        const safeDuration = sanitizeDurationSeconds(
          st.durationSeconds,
          st.mode,
          { workMin, shortBreakMin, longBreakMin }
        );
        const res = await completePomodoroSession({
          mode: st.mode,
          durationSeconds: safeDuration,
          taskId: st.taskId,
          label: st.label || "Focus Session",
          startedAt:
            parseTimestampMs(st.startedAt) !== null
              ? (st.startedAt ?? undefined)
              : undefined,
          completedAt:
            parseTimestampMs(st.targetEndAt) !== null
              ? (st.targetEndAt ?? new Date(currentEpochMs()).toISOString())
              : new Date(currentEpochMs()).toISOString(),
          idempotencyKey,
          autoSwitch,
        });

        if (!res.duplicate) {
          if (soundEnabled) playChime();
          if (
            notificationsEnabled &&
            typeof Notification !== "undefined" &&
            Notification.permission === "granted"
          ) {
            new Notification("Stelix Focus Timer", {
              body:
                st.mode === "work"
                  ? "Focus block complete! Time for a break."
                  : "Break finished! Ready for the next focus block.",
            });
          }
          toast.success(
            st.mode === "work"
              ? "Focus session logged!"
              : "Break complete! Ready to focus."
          );
        }
        await loadData();
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Failed to complete session"
        );
      } finally {
        completingKeyRef.current = null;
      }
    }

    void finishTimer();
  }, [
    overview,
    remainingSeconds,
    autoSwitch,
    soundEnabled,
    notificationsEnabled,
    workMin,
    shortBreakMin,
    longBreakMin,
    loadData,
  ]);

  function durationForMode(mode: TimerMode): number {
    return durationSecondsForMode(mode, {
      workMin,
      shortBreakMin,
      longBreakMin,
    });
  }

  async function handleAction(
    action: "start" | "pause" | "resume" | "reset" | "switch_mode",
    overrideMode?: TimerMode
  ) {
    if (!overview) return;
    const targetMode = overrideMode ?? overview.state.mode;
    const dur = durationForMode(targetMode);
    try {
      const res = await updatePomodoroState({
        action,
        mode: targetMode,
        durationSeconds: dur,
        taskId: selectedTaskId === "none" ? null : selectedTaskId,
        label: label.trim() || "Deep Focus",
      });
      setOverview((prev) => (prev ? { ...prev, state: res.state } : prev));
      const updatedMs =
        parseTimestampMs(res.state.updatedAt) ?? currentEpochMs();
      setNowMs(updatedMs);
      try {
        localStorage.setItem(
          MIRROR_STORAGE_KEY,
          JSON.stringify({
            status: res.state.status,
            mode: res.state.mode,
            targetEndAt:
              parseTimestampMs(res.state.targetEndAt) !== null
                ? res.state.targetEndAt
                : null,
            durationSeconds: sanitizeDurationSeconds(
              res.state.durationSeconds,
              res.state.mode,
              { workMin, shortBreakMin, longBreakMin }
            ),
            savedAt: updatedMs,
          })
        );
      } catch {
        // Ignore storage error
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Timer update failed");
    }
  }

  async function handleSaveSettings() {
    const safeWork = sanitizeMinutes(workMin, DEFAULT_TIMER_MINUTES.work, 1, 120);
    const safeShort = sanitizeMinutes(
      shortBreakMin,
      DEFAULT_TIMER_MINUTES.short_break,
      1,
      60
    );
    const safeLong = sanitizeMinutes(
      longBreakMin,
      DEFAULT_TIMER_MINUTES.long_break,
      1,
      90
    );
    setWorkMin(safeWork);
    setShortBreakMin(safeShort);
    setLongBreakMin(safeLong);

    try {
      await updatePreferences({
        pomodoroWorkMin: safeWork,
        pomodoroBreakMin: safeShort,
        pomodoroLongBreakMin: safeLong,
        pomodoroAutoSwitch: autoSwitch,
        soundEnabled,
        notificationsEnabled,
      });
      if (overview?.state.status === "idle") {
        await updatePomodoroState({
          action: "reset",
          mode: overview.state.mode,
          durationSeconds: durationSecondsForMode(overview.state.mode, {
            workMin: safeWork,
            shortBreakMin: safeShort,
            longBreakMin: safeLong,
          }),
          taskId: selectedTaskId === "none" ? null : selectedTaskId,
          label: label.trim() || "Deep Focus",
        });
      }
      if (
        notificationsEnabled &&
        typeof Notification !== "undefined" &&
        Notification.permission === "default"
      ) {
        await Notification.requestPermission();
      }
      toast.success("Timer settings saved");
      await loadData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save timer settings"
      );
    }
  }

  async function handleConfirmDeleteSession() {
    if (!sessionToDelete) return;
    setDeletingSession(true);
    try {
      await deletePomodoroSession(sessionToDelete.id);
      toast.success("Session deleted");
      setSessionToDelete(null);
      await loadData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to delete session"
      );
    } finally {
      setDeletingSession(false);
    }
  }

  const chartData = useMemo(() => {
    const days: Array<{ day: string; iso: string; minutes: number }> = [];
    const base = new Date();
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(base);
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      days.push({
        day: d.toLocaleDateString(undefined, { weekday: "short" }),
        iso,
        minutes: 0,
      });
    }
    for (const s of overview?.sessions ?? []) {
      if (s.mode !== "work") continue;
      const iso = new Date(s.completedAt).toISOString().slice(0, 10);
      const bucket = days.find((d) => d.iso === iso);
      if (bucket) {
        bucket.minutes += Math.round(s.durationSeconds / 60);
      }
    }
    return days;
  }, [overview]);

  const progressPct = computeProgressPct(
    overview?.state,
    remainingSeconds,
    timerPrefs
  );

  if (loading) {
    return (
      <AppShell>
        <div className="mx-auto max-w-7xl">
          <LoadingState variant="dashboard" label="Loading Focus Timer..." />
        </div>
      </AppShell>
    );
  }

  if (error || !overview) {
    return (
      <AppShell>
        <div className="mx-auto max-w-7xl">
          <ErrorState
            title="Could not load Pomodoro timer"
            description={error || "Unexpected error"}
            onRetry={loadData}
          />
        </div>
      </AppShell>
    );
  }

  const st = overview.state;

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6">
        <PageHeader
          title="Focus Timer"
          description="Timestamp-backed Pomodoro sessions synced across refreshes with automatic mode transitions and task linking."
        />

        {/* Stats Row */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard
            title="Pomodoros Today"
            value={overview.stats.todaySessions}
            icon={Timer}
          />
          <StatCard
            title="Focus Today"
            value={`${overview.stats.todayMinutes} min`}
            icon={Flame}
            tone="emerald"
          />
          <StatCard
            title="This Week"
            value={`${overview.stats.weekMinutes} min`}
            icon={CalendarDays}
            tone="sky"
          />
          <StatCard
            title="All-Time Sessions"
            value={overview.stats.totalSessions}
            icon={History}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Timer Card */}
          <Card className="flex flex-col justify-between lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  role="group"
                  aria-label="Timer mode"
                  className="inline-flex flex-wrap gap-1 rounded-xl border border-border bg-surface-recessed p-1"
                >
                  {(
                    [
                      { key: "work", text: "Focus" },
                      { key: "short_break", text: "Short Break" },
                      { key: "long_break", text: "Long Break" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      aria-pressed={st.mode === item.key}
                      onClick={() => handleAction("switch_mode", item.key)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        st.mode === item.key
                          ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
                          : "border border-transparent text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {item.text}
                    </button>
                  ))}
                </div>

                <Badge
                  variant={
                    st.status === "running"
                      ? "success"
                      : st.status === "paused"
                        ? "warning"
                        : "outline"
                  }
                >
                  {st.status === "running"
                    ? "Running"
                    : st.status === "paused"
                      ? "Paused"
                      : "Ready"}
                </Badge>
              </div>

              <div className="my-8 text-center">
                <p
                  data-testid="pomodoro-clock"
                  className="font-mono text-5xl font-semibold tracking-tight tabular-nums text-foreground sm:text-7xl"
                >
                  {formatClock(remainingSeconds)}
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {label || "Deep Focus"}
                </p>

                <div className="mx-auto mt-6 h-2 max-w-md overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                {st.status === "running" ? (
                  <Button size="lg" onClick={() => handleAction("pause")}>
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    Pause
                  </Button>
                ) : st.status === "paused" ? (
                  <Button size="lg" onClick={() => handleAction("resume")}>
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Resume
                  </Button>
                ) : (
                  <Button size="lg" onClick={() => handleAction("start")}>
                    <Play className="h-4 w-4" aria-hidden="true" />
                    Start Focus
                  </Button>
                )}

                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => handleAction("reset")}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Reset
                </Button>
              </div>
            </div>

            <div className="mt-8 grid gap-4 border-t border-border pt-6 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="focus-label">Session Label</Label>
                <Input
                  id="focus-label"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Architecture review"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="focus-linked-task">Linked Task</Label>
                <Select
                  value={selectedTaskId}
                  onValueChange={(val) => {
                    setSelectedTaskId(val);
                    const match = tasks.find((t) => t.id === val);
                    if (match) setLabel(match.title);
                  }}
                >
                  <SelectTrigger
                    id="focus-linked-task"
                    aria-label="Linked Task"
                    className="w-full"
                  >
                    <SelectValue placeholder="Optional task link" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No linked task</SelectItem>
                    {tasks.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </Card>

          {/* Timer Configuration */}
          <Card className="space-y-5 lg:col-span-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-foreground">
                Timer Preferences
              </h2>
              <Clock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="work-min">Work (min)</Label>
                <Input
                  id="work-min"
                  type="number"
                  min={1}
                  max={120}
                  value={workMin}
                  onChange={(e) =>
                    setWorkMin(
                      sanitizeMinutes(
                        e.target.value,
                        DEFAULT_TIMER_MINUTES.work,
                        1,
                        120
                      )
                    )
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="short-min">Break (min)</Label>
                <Input
                  id="short-min"
                  type="number"
                  min={1}
                  max={60}
                  value={shortBreakMin}
                  onChange={(e) =>
                    setShortBreakMin(
                      sanitizeMinutes(
                        e.target.value,
                        DEFAULT_TIMER_MINUTES.short_break,
                        1,
                        60
                      )
                    )
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="long-min">Long (min)</Label>
                <Input
                  id="long-min"
                  type="number"
                  min={1}
                  max={90}
                  value={longBreakMin}
                  onChange={(e) =>
                    setLongBreakMin(
                      sanitizeMinutes(
                        e.target.value,
                        DEFAULT_TIMER_MINUTES.long_break,
                        1,
                        90
                      )
                    )
                  }
                />
              </div>
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm text-foreground/90">
                  <Flame className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  Auto-switch focus &amp; breaks
                </div>
                <Switch
                  checked={autoSwitch}
                  onCheckedChange={setAutoSwitch}
                  aria-label="Toggle auto switch"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm text-foreground/90">
                  <Volume2 className="h-4 w-4 text-sky-300" aria-hidden="true" />
                  Completion sound chime
                </div>
                <Switch
                  checked={soundEnabled}
                  onCheckedChange={setSoundEnabled}
                  aria-label="Toggle sound chime"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm text-foreground/90">
                  <Bell className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  Browser notifications
                </div>
                <Switch
                  checked={notificationsEnabled}
                  onCheckedChange={setNotificationsEnabled}
                  aria-label="Toggle browser notifications"
                />
              </div>
            </div>

            <Button onClick={handleSaveSettings} className="w-full">
              Save Timer Preferences
            </Button>
          </Card>
        </div>

        {/* Chart & Session History */}
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="min-w-0 lg:col-span-6">
            <h2 className="mb-4 text-base font-semibold text-foreground">
              Last 7 Days Focus Minutes
            </h2>
            <div className="h-64 min-h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(182, 212, 194, 0.12)" />
                  <XAxis dataKey="day" stroke="#9eb0a5" fontSize={12} />
                  <YAxis stroke="#9eb0a5" fontSize={12} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#131b17",
                      borderColor: "rgba(182, 212, 194, 0.18)",
                      borderRadius: "10px",
                      color: "#edf3ef",
                    }}
                  />
                  <Bar
                    dataKey="minutes"
                    fill="#34d399"
                    radius={[6, 6, 0, 0]}
                    name="Minutes"
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="min-w-0 lg:col-span-6">
            <h2 className="mb-4 text-base font-semibold text-foreground">
              Session History
            </h2>

            {overview.sessions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No completed focus sessions yet. Start a block to log your
                first session.
              </p>
            ) : (
              <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
                {overview.sessions.slice(0, 20).map((session) => (
                  <div
                    key={session.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-surface-recessed px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-medium text-foreground">
                          {session.label}
                        </p>
                        <Badge variant="outline">
                          {session.mode.replace("_", " ")}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {Math.round(session.durationSeconds / 60)} min •{" "}
                        {new Date(session.completedAt).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSessionToDelete({
                          id: session.id,
                          label: session.label,
                        })
                      }
                      className="rounded-md p-1.5 text-muted-foreground transition hover:bg-red-500/15 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={`Delete ${session.label}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(sessionToDelete)}
        onOpenChange={(open) => {
          if (!open) setSessionToDelete(null);
        }}
        title="Delete focus session"
        description={
          sessionToDelete
            ? `Remove recorded session "${sessionToDelete.label}" from your focus history?`
            : ""
        }
        confirmLabel="Delete Session"
        loading={deletingSession}
        onConfirm={handleConfirmDeleteSession}
      />
    </AppShell>
  );
}
