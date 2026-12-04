"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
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
  Clock,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";

type TimerMode = "work" | "short_break" | "long_break";

const MIRROR_STORAGE_KEY = "stelix_pomodoro_mirror_v1";

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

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

  // Configurable durations (minutes)
  const [workMin, setWorkMin] = useState(25);
  const [shortBreakMin, setShortBreakMin] = useState(5);
  const [longBreakMin, setLongBreakMin] = useState(15);
  const [autoSwitch, setAutoSwitch] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);

  const completingKeyRef = useRef<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [pomoRes, taskRes] = await Promise.all([
        getPomodoroOverview(),
        listTasks(),
      ]);
      setOverview(pomoRes);
      setTasks(taskRes.tasks.filter((t) => t.status !== "done"));
      setWorkMin(pomoRes.preferences.pomodoroWorkMin);
      setShortBreakMin(pomoRes.preferences.pomodoroBreakMin);
      setLongBreakMin(pomoRes.preferences.pomodoroLongBreakMin);
      setAutoSwitch(pomoRes.preferences.pomodoroAutoSwitch);
      setSoundEnabled(pomoRes.preferences.soundEnabled);
      setNotificationsEnabled(pomoRes.preferences.notificationsEnabled);
      setLabel(pomoRes.state.label || "Deep Focus");
      setSelectedTaskId(pomoRes.state.taskId || "none");
      setNowMs(Date.now());

      try {
        localStorage.setItem(
          MIRROR_STORAGE_KEY,
          JSON.stringify({
            status: pomoRes.state.status,
            mode: pomoRes.state.mode,
            targetEndAt: pomoRes.state.targetEndAt,
            durationSeconds: pomoRes.state.durationSeconds,
            savedAt: Date.now(),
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

  // Live 500ms tick driven by timestamp comparison so reload/tab sleep never drifts
  useEffect(() => {
    if (!overview || overview.state.status !== "running") return;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(interval);
  }, [overview]);

  const remainingSeconds = useMemo(() => {
    if (!overview) return workMin * 60;
    const st = overview.state;
    if (st.status === "running" && st.targetEndAt) {
      const targetMs = new Date(st.targetEndAt).getTime();
      return Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
    }
    return st.remainingSeconds;
  }, [overview, nowMs, workMin]);

  // Automatically log completed session when running timer crosses zero
  useEffect(() => {
    if (!overview) return;
    const st = overview.state;
    if (st.status !== "running" || !st.targetEndAt) return;
    if (remainingSeconds > 0) return;

    const idempotencyKey = `${st.startedAt || st.targetEndAt}-${st.mode}`;
    if (completingKeyRef.current === idempotencyKey) return;
    completingKeyRef.current = idempotencyKey;

    async function finishTimer() {
      try {
        const res = await completePomodoroSession({
          mode: st.mode,
          durationSeconds: st.durationSeconds,
          taskId: st.taskId,
          label: st.label || "Focus Session",
          startedAt: st.startedAt ?? undefined,
          completedAt: st.targetEndAt ?? new Date().toISOString(),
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
    loadData,
  ]);

  function durationForMode(mode: TimerMode): number {
    if (mode === "work") return Math.max(1, workMin) * 60;
    if (mode === "short_break") return Math.max(1, shortBreakMin) * 60;
    return Math.max(1, longBreakMin) * 60;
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
      const updatedMs = new Date(res.state.updatedAt).getTime();
      setNowMs(updatedMs);
      try {
        localStorage.setItem(
          MIRROR_STORAGE_KEY,
          JSON.stringify({
            status: res.state.status,
            mode: res.state.mode,
            targetEndAt: res.state.targetEndAt,
            durationSeconds: res.state.durationSeconds,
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
    try {
      await updatePreferences({
        pomodoroWorkMin: workMin,
        pomodoroBreakMin: shortBreakMin,
        pomodoroLongBreakMin: longBreakMin,
        pomodoroAutoSwitch: autoSwitch,
        soundEnabled,
        notificationsEnabled,
      });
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

  async function handleDeleteSession(id: string) {
    try {
      await deletePomodoroSession(id);
      toast.success("Session deleted");
      await loadData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to delete session"
      );
    }
  }

  // Last 7 days focus chart data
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

  const progressPct = useMemo(() => {
    if (!overview || overview.state.durationSeconds <= 0) return 0;
    const elapsed = overview.state.durationSeconds - remainingSeconds;
    return Math.min(
      100,
      Math.max(0, Math.round((elapsed / overview.state.durationSeconds) * 100))
    );
  }, [overview, remainingSeconds]);

  if (loading) {
    return (
      <AppShell>
        <LoadingState />
      </AppShell>
    );
  }

  if (error || !overview) {
    return (
      <AppShell>
        <ErrorState
          title="Could not load Pomodoro timer"
          description={error || "Unexpected error"}
          onRetry={loadData}
        />
      </AppShell>
    );
  }

  const st = overview.state;

  return (
    <AppShell>
      <div className="space-y-6">
        <PageHeader
          title="Focus Timer"
          description="Timestamp-backed Pomodoro sessions synced across refreshes with automatic mode transitions and task linking."
        />

        {/* Stats Row */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Card className="p-4">
            <p className="text-xs text-zinc-400">Pomodoros Today</p>
            <p className="mt-1 text-2xl font-semibold text-white">
              {overview.stats.todaySessions}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-zinc-400">Focus Today</p>
            <p className="mt-1 text-2xl font-semibold text-emerald-400">
              {overview.stats.todayMinutes} min
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-zinc-400">This Week</p>
            <p className="mt-1 text-2xl font-semibold text-blue-400">
              {overview.stats.weekMinutes} min
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-zinc-400">All-Time Sessions</p>
            <p className="mt-1 text-2xl font-semibold text-violet-400">
              {overview.stats.totalSessions}
            </p>
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Timer Card */}
          <Card className="lg:col-span-7 flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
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
                      onClick={() => handleAction("switch_mode", item.key)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                        st.mode === item.key
                          ? "bg-white text-black"
                          : "border border-white/10 text-zinc-400 hover:bg-white/5 hover:text-white"
                      }`}
                    >
                      {item.text}
                    </button>
                  ))}
                </div>

                <Badge variant="outline" className="border-white/10 text-zinc-300">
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
                  className="font-mono text-6xl font-bold tracking-tight text-white sm:text-7xl"
                >
                  {formatClock(remainingSeconds)}
                </p>
                <p className="mt-2 text-sm text-zinc-400">
                  {label || "Deep Focus"}
                </p>

                <div className="mx-auto mt-6 h-2 max-w-md overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                {st.status === "running" ? (
                  <Button size="lg" onClick={() => handleAction("pause")}>
                    <Pause className="mr-2 h-4 w-4" />
                    Pause
                  </Button>
                ) : st.status === "paused" ? (
                  <Button size="lg" onClick={() => handleAction("resume")}>
                    <Play className="mr-2 h-4 w-4" />
                    Resume
                  </Button>
                ) : (
                  <Button size="lg" onClick={() => handleAction("start")}>
                    <Play className="mr-2 h-4 w-4" />
                    Start Focus
                  </Button>
                )}

                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => handleAction("reset")}
                >
                  <RotateCcw className="mr-2 h-4 w-4" />
                  Reset
                </Button>
              </div>
            </div>

            <div className="mt-8 grid gap-4 border-t border-white/10 pt-6 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="focus-label">Session Label</Label>
                <Input
                  id="focus-label"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Architecture review"
                  className="border-white/10 bg-black text-white"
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
                    className="w-full border-border bg-background/80 text-foreground"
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
          <Card className="lg:col-span-5 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">
                Timer Preferences
              </h2>
              <Clock className="h-4 w-4 text-zinc-400" />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="work-min">Work (min)</Label>
                <Input
                  id="work-min"
                  type="number"
                  min={1}
                  max={180}
                  value={workMin}
                  onChange={(e) => setWorkMin(Number(e.target.value) || 25)}
                  className="border-white/10 bg-black text-white"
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
                  onChange={(e) => setShortBreakMin(Number(e.target.value) || 5)}
                  className="border-white/10 bg-black text-white"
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
                    setLongBreakMin(Number(e.target.value) || 15)
                  }
                  className="border-white/10 bg-black text-white"
                />
              </div>
            </div>

            <div className="space-y-3 border-t border-white/10 pt-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm text-zinc-300">
                  <Flame className="h-4 w-4 text-amber-400" />
                  Auto-switch focus & breaks
                </div>
                <Switch
                  checked={autoSwitch}
                  onCheckedChange={setAutoSwitch}
                  aria-label="Toggle auto switch"
                />
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm text-zinc-300">
                  <Volume2 className="h-4 w-4 text-blue-400" />
                  Completion sound chime
                </div>
                <Switch
                  checked={soundEnabled}
                  onCheckedChange={setSoundEnabled}
                  aria-label="Toggle sound chime"
                />
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm text-zinc-300">
                  <Bell className="h-4 w-4 text-emerald-400" />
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
          <Card className="lg:col-span-6">
            <h2 className="mb-4 text-lg font-semibold text-white">
              Last 7 Days Focus Minutes
            </h2>
            <div className="h-64 min-h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(182, 212, 194, 0.12)" />
                  <XAxis dataKey="day" stroke="#9db0a4" fontSize={12} />
                  <YAxis stroke="#9db0a4" fontSize={12} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#111111",
                      borderColor: "rgba(255,255,255,0.1)",
                      color: "#ffffff",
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

          <Card className="lg:col-span-6">
            <h2 className="mb-4 text-lg font-semibold text-white">
              Session History
            </h2>

            {overview.sessions.length === 0 ? (
              <p className="text-sm text-zinc-400">
                No completed focus sessions yet. Start a block to log your
                first session.
              </p>
            ) : (
              <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
                {overview.sessions.slice(0, 20).map((session) => (
                  <div
                    key={session.id}
                    className="flex items-center justify-between rounded-lg border border-white/10 bg-black/50 px-3.5 py-2.5"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-white">
                          {session.label}
                        </p>
                        <Badge
                          variant="outline"
                          className="border-white/10 text-zinc-400"
                        >
                          {session.mode.replace("_", " ")}
                        </Badge>
                      </div>
                      <p className="text-xs text-zinc-500">
                        {Math.round(session.durationSeconds / 60)} min •{" "}
                        {new Date(session.completedAt).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteSession(session.id)}
                      className="rounded p-1.5 text-zinc-400 transition hover:bg-red-500/10 hover:text-red-400"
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
    </AppShell>
  );
}
