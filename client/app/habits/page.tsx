"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  createHabit,
  deleteHabit,
  listHabits,
  toggleHabitLog,
  updateHabit,
} from "@/lib/api/productivity";
import type { HabitItem } from "@/types/productivity";
import {
  Archive,
  Check,
  CheckCircle2,
  Flame,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

type HabitColor = HabitItem["color"];

const COLOR_DOT: Record<HabitColor, string> = {
  emerald: "bg-emerald-400",
  blue: "bg-sky-400",
  amber: "bg-amber-400",
  violet: "bg-violet-400",
  rose: "bg-rose-400",
};

function getLast7Days(todayStr: string): Array<{ iso: string; label: string }> {
  const base = todayStr ? new Date(`${todayStr}T12:00:00Z`) : new Date();
  const list: Array<{ iso: string; label: string }> = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(base);
    d.setUTCDate(d.getUTCDate() - i);
    const iso = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString(undefined, {
      weekday: "short",
      timeZone: "UTC",
    });
    list.push({ iso, label });
  }
  return list;
}

export default function HabitsPage() {
  const [habits, setHabits] = useState<HabitItem[]>([]);
  const [todayStr, setTodayStr] = useState<string>("");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState<HabitColor>("emerald");
  const [weeklyGoal, setWeeklyGoal] = useState(5);
  const [submitting, setSubmitting] = useState(false);
  const [habitToDelete, setHabitToDelete] = useState<HabitItem | null>(null);
  const [deletingHabit, setDeletingHabit] = useState(false);

  const loadHabits = useCallback(async () => {
    try {
      setError(null);
      const res = await listHabits(includeArchived);
      setHabits(res.habits);
      setTodayStr(res.todayStr);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load habits");
    } finally {
      setLoading(false);
    }
  }, [includeArchived]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadHabits();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadHabits]);

  const recentDays = useMemo(() => getLast7Days(todayStr), [todayStr]);

  async function handleCreateHabit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await createHabit({
        name: name.trim(),
        description: description.trim(),
        color,
        weeklyGoal,
      });
      toast.success("Habit created");
      setDialogOpen(false);
      setName("");
      setDescription("");
      setWeeklyGoal(5);
      await loadHabits();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to create habit"
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleDay(habitId: string, logDate: string) {
    try {
      await toggleHabitLog(habitId, logDate);
      await loadHabits();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to toggle habit");
    }
  }

  async function handleToggleArchive(habit: HabitItem) {
    try {
      await updateHabit(habit.id, { archived: !habit.archived });
      toast.success(habit.archived ? "Habit restored" : "Habit archived");
      await loadHabits();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  }

  async function handleConfirmDelete() {
    if (!habitToDelete) return;
    setDeletingHabit(true);
    try {
      await deleteHabit(habitToDelete.id);
      toast.success("Habit deleted");
      setHabitToDelete(null);
      await loadHabits();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeletingHabit(false);
    }
  }

  const completedTodayCount = habits.filter(
    (h) => !h.archived && h.completedToday
  ).length;
  const activeCount = habits.filter((h) => !h.archived).length;
  const longestStreak = habits.reduce((max, h) => Math.max(max, h.streak), 0);

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6">
        <PageHeader
          title="Habits & Routines"
          description="Track daily consistency, weekly targets, and active streaks."
          actions={
            <>
              <Button
                variant="outline"
                onClick={() => setIncludeArchived((prev) => !prev)}
              >
                <Archive className="h-4 w-4" aria-hidden="true" />
                {includeArchived ? "Hide Archived" : "Show Archived"}
              </Button>
              <Button onClick={() => setDialogOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                New Habit
              </Button>
            </>
          }
        />

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          <StatCard
            title="Completed Today"
            value={`${completedTodayCount} / ${activeCount}`}
            icon={CheckCircle2}
            tone="emerald"
          />
          <StatCard
            title="Active Routines"
            value={activeCount}
            icon={Sparkles}
          />
          <StatCard
            title="Longest Active Streak"
            value={`${longestStreak} days`}
            icon={Flame}
            tone="amber"
            className="col-span-2 sm:col-span-1"
          />
        </div>

        {loading ? (
          <LoadingState variant="list" label="Loading habits..." />
        ) : error ? (
          <ErrorState
            title="Could not load habits"
            description={error}
            onRetry={loadHabits}
          />
        ) : habits.length === 0 ? (
          <EmptyState
            icon={Flame}
            title="No habits tracked yet"
            description="Build daily momentum by creating a habit routine with a weekly target."
          >
            <Button onClick={() => setDialogOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create First Habit
            </Button>
          </EmptyState>
        ) : (
          <div className="space-y-4">
            {habits.map((habit) => {
              const goalPct = Math.min(
                100,
                Math.round((habit.completedThisWeek / habit.weeklyGoal) * 100)
              );
              return (
                <Card key={habit.id} className="p-5">
                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                            COLOR_DOT[habit.color]
                          }`}
                          aria-hidden="true"
                        />
                        <h3 className="text-base font-semibold text-foreground">
                          {habit.name}
                        </h3>
                        <Badge variant="warning">
                          <Flame className="mr-1 h-3 w-3" aria-hidden="true" />
                          {habit.streak}d streak
                        </Badge>
                        {habit.archived && (
                          <Badge variant="secondary">Archived</Badge>
                        )}
                      </div>

                      {habit.description && (
                        <p className="text-xs text-muted-foreground">
                          {habit.description}
                        </p>
                      )}

                      <div className="flex items-center gap-3 pt-1">
                        <Progress
                          aria-label={`${habit.name} weekly goal progress`}
                          value={goalPct}
                          className="h-1.5 w-36"
                        />
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {habit.completedThisWeek}/{habit.weeklyGoal} this week
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                      <div className="grid grid-cols-7 gap-1.5 sm:flex sm:flex-wrap sm:gap-2">
                        {recentDays.map((day) => {
                          const checked = habit.logDates.includes(day.iso);
                          return (
                            <button
                              key={day.iso}
                              type="button"
                              aria-pressed={checked}
                              onClick={() => handleToggleDay(habit.id, day.iso)}
                              aria-label={`Toggle ${habit.name} for ${day.iso}`}
                              className={`flex h-12 flex-col items-center justify-center rounded-lg border text-xs transition sm:w-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                                checked
                                  ? "border-emerald-500/45 bg-emerald-500/18 text-emerald-200"
                                  : "border-border bg-surface-recessed text-muted-foreground hover:border-emerald-500/30 hover:text-foreground"
                              }`}
                            >
                              <span className="text-[10px]">{day.label}</span>
                              {checked ? (
                                <Check className="mt-0.5 h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <span className="mt-0.5 text-[10px] tabular-nums text-muted-foreground">
                                  {day.iso.slice(8)}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleToggleArchive(habit)}
                        >
                          {habit.archived ? "Restore" : "Archive"}
                        </Button>

                        <button
                          type="button"
                          onClick={() => setHabitToDelete(habit)}
                          aria-label={`Delete ${habit.name}`}
                          className="rounded-md p-2 text-muted-foreground transition hover:bg-red-500/15 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create Habit</DialogTitle>
            <DialogDescription>
              Define a recurring daily routine and weekly completion goal.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateHabit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="habit-name">Habit Name</Label>
              <Input
                id="habit-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Morning deep work / 30m workout"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="habit-desc">Description</Label>
              <Input
                id="habit-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional reminder or cue"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="habit-color">Color Accent</Label>
                <Select
                  value={color}
                  onValueChange={(v) => setColor(v as HabitColor)}
                >
                  <SelectTrigger
                    id="habit-color"
                    aria-label="Habit color accent"
                    className="w-full"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="emerald">Emerald</SelectItem>
                    <SelectItem value="blue">Blue</SelectItem>
                    <SelectItem value="amber">Amber</SelectItem>
                    <SelectItem value="violet">Violet</SelectItem>
                    <SelectItem value="rose">Rose</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="habit-goal">Weekly Goal (1-7 days)</Label>
                <Input
                  id="habit-goal"
                  type="number"
                  min={1}
                  max={7}
                  value={weeklyGoal}
                  onChange={(e) =>
                    setWeeklyGoal(
                      Math.min(7, Math.max(1, Number(e.target.value) || 5))
                    )
                  }
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Creating..." : "Create Habit"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(habitToDelete)}
        onOpenChange={(open) => {
          if (!open) setHabitToDelete(null);
        }}
        title="Delete habit"
        description={
          habitToDelete
            ? `Permanently delete "${habitToDelete.name}" and its completion history? Consider archiving to keep past logs.`
            : ""
        }
        confirmLabel="Delete Habit"
        loading={deletingHabit}
        onConfirm={handleConfirmDelete}
      />
    </AppShell>
  );
}
