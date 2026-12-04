"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import {
  bulkUpdateTaskStatus,
  createTask,
  deleteTask,
  listTasks,
  updateTask,
} from "@/lib/api/productivity";
import type {
  TaskItem,
  TaskPriority,
  TaskRecurrence,
  TaskStatus,
} from "@/types/productivity";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Columns3,
  Edit3,
  List as ListIcon,
  Plus,
  Repeat,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

const STATUS_COLUMNS: Array<{
  value: TaskStatus;
  label: string;
  accent: string;
}> = [
  { value: "todo", label: "Todo", accent: "border-zinc-500/40 text-zinc-300" },
  {
    value: "in_progress",
    label: "In Progress",
    accent: "border-blue-500/40 text-blue-300",
  },
  {
    value: "done",
    label: "Done",
    accent: "border-emerald-500/40 text-emerald-300",
  },
];

const PRIORITY_STYLE: Record<TaskPriority, string> = {
  low: "border-zinc-700 bg-zinc-800/70 text-zinc-300",
  medium: "border-blue-500/30 bg-blue-500/10 text-blue-300",
  high: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  urgent: "border-red-500/40 bg-red-500/15 text-red-300",
};

interface TaskFormState {
  title: string;
  description: string;
  notes: string;
  status: TaskStatus;
  priority: TaskPriority;
  category: string;
  tags: string;
  deadline: string;
  recurrence: TaskRecurrence;
}

const EMPTY_FORM: TaskFormState = {
  title: "",
  description: "",
  notes: "",
  status: "todo",
  priority: "medium",
  category: "General",
  tags: "",
  deadline: "",
  recurrence: "none",
};

function toLocalDatetimeInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const offset = d.getTimezoneOffset();
  const local = new Date(d.getTime() - offset * 60_000);
  return local.toISOString().slice(0, 16);
}

export default function TasksPage() {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(0);

  const [viewMode, setViewMode] = useState<"kanban" | "list">("kanban");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [dueFilter, setDueFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<string>("created");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [form, setForm] = useState<TaskFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);

  const fetchTasks = useCallback(async () => {
    try {
      setError(null);
      const res = await listTasks({
        status: statusFilter !== "all" ? statusFilter : undefined,
        priority: priorityFilter !== "all" ? priorityFilter : undefined,
        search: search.trim() || undefined,
        due: dueFilter !== "all" ? dueFilter : undefined,
        sort: sortBy,
      });
      setTasks(res.tasks);
      setNowMs(Date.now());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load tasks");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priorityFilter, search, dueFilter, sortBy]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchTasks();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [fetchTasks]);

  const counts = useMemo(() => {
    let todo = 0;
    let inProgress = 0;
    let done = 0;
    let overdue = 0;
    for (const t of tasks) {
      if (t.status === "todo") todo += 1;
      else if (t.status === "in_progress") inProgress += 1;
      else done += 1;
      if (
        nowMs > 0 &&
        t.deadline &&
        t.status !== "done" &&
        new Date(t.deadline).getTime() < nowMs
      ) {
        overdue += 1;
      }
    }
    return { todo, inProgress, done, overdue };
  }, [tasks, nowMs]);

  function openCreateDialog(defaultStatus: TaskStatus = "todo") {
    setEditingTask(null);
    setForm({ ...EMPTY_FORM, status: defaultStatus });
    setDialogOpen(true);
  }

  function openEditDialog(task: TaskItem) {
    setEditingTask(task);
    setForm({
      title: task.title,
      description: task.description,
      notes: task.notes,
      status: task.status,
      priority: task.priority,
      category: task.category,
      tags: task.tags.join(", "),
      deadline: toLocalDatetimeInput(task.deadline),
      recurrence: task.recurrence,
    });
    setDialogOpen(true);
  }

  async function handleSaveTask(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error("Task title is required");
      return;
    }

    setSubmitting(true);
    const parsedTags = form.tags
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
    const deadlineIso = form.deadline
      ? new Date(form.deadline).toISOString()
      : null;

    try {
      if (editingTask) {
        const res = await updateTask(editingTask.id, {
          title: form.title.trim(),
          description: form.description.trim(),
          notes: form.notes.trim(),
          status: form.status,
          priority: form.priority,
          category: form.category.trim() || "General",
          tags: parsedTags,
          deadline: deadlineIso,
          recurrence: form.recurrence,
        });
        toast.success(
          res.spawnedNextTask
            ? "Task updated and next recurring instance created"
            : "Task updated"
        );
      } else {
        await createTask({
          title: form.title.trim(),
          description: form.description.trim(),
          notes: form.notes.trim(),
          status: form.status,
          priority: form.priority,
          category: form.category.trim() || "General",
          tags: parsedTags,
          deadline: deadlineIso,
          recurrence: form.recurrence,
        });
        toast.success("Task created");
      }
      setDialogOpen(false);
      await fetchTasks();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save task");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusChange(task: TaskItem, nextStatus: TaskStatus) {
    try {
      const res = await updateTask(task.id, { status: nextStatus });
      if (res.spawnedNextTask) {
        toast.success("Completed! Next recurring task scheduled.");
      } else {
        toast.success(`Moved "${task.title}" to ${nextStatus.replace("_", " ")}`);
      }
      await fetchTasks();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update task status"
      );
    }
  }

  async function handleDelete(task: TaskItem) {
    try {
      await deleteTask(task.id);
      setSelectedIds((prev) => prev.filter((id) => id !== task.id));
      toast.success("Task deleted");
      await fetchTasks();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete task");
    }
  }

  async function handleBulkStatus(status: TaskStatus) {
    if (selectedIds.length === 0) return;
    try {
      const res = await bulkUpdateTaskStatus(selectedIds, status);
      toast.success(`Updated ${res.updatedCount} tasks`);
      setSelectedIds([]);
      await fetchTasks();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to run bulk update"
      );
    }
  }

  function toggleSelection(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function isOverdue(task: TaskItem): boolean {
    if (!task.deadline || task.status === "done" || nowMs === 0) return false;
    return new Date(task.deadline).getTime() < nowMs;
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <PageHeader
            title="Tasks & Workflows"
            description="Manage Todo, In Progress, and Done workflows with deadlines, priorities, and recurring schedules."
          />

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-white/10 bg-[#111111] p-1">
              <button
                type="button"
                onClick={() => setViewMode("kanban")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  viewMode === "kanban"
                    ? "bg-white text-black"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <Columns3 className="h-3.5 w-3.5" />
                Board
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  viewMode === "list"
                    ? "bg-white text-black"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <ListIcon className="h-3.5 w-3.5" />
                List
              </button>
            </div>

            <Button onClick={() => openCreateDialog("todo")}>
              <Plus className="mr-1.5 h-4 w-4" />
              New Task
            </Button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Card className="p-4">
            <p className="text-xs text-zinc-400">Todo</p>
            <p className="mt-1 text-2xl font-semibold text-white">
              {counts.todo}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-zinc-400">In Progress</p>
            <p className="mt-1 text-2xl font-semibold text-blue-400">
              {counts.inProgress}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-zinc-400">Completed</p>
            <p className="mt-1 text-2xl font-semibold text-emerald-400">
              {counts.done}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-zinc-400">Overdue</p>
            <p className="mt-1 text-2xl font-semibold text-red-400">
              {counts.overdue}
            </p>
          </Card>
        </div>

        {/* Filter & Search Bar */}
        <Card className="p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <div className="relative min-w-0 sm:col-span-2 lg:col-span-3 xl:col-span-2">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, category, or notes..."
                aria-label="Search tasks"
                className="border-border bg-background/80 pl-9 text-foreground"
              />
            </div>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger
                aria-label="Filter by status"
                className="w-full min-w-0 border-border bg-background/80 text-foreground"
              >
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="todo">Todo</SelectItem>
                <SelectItem value="in_progress">In Progress</SelectItem>
                <SelectItem value="done">Done</SelectItem>
              </SelectContent>
            </Select>

            <Select value={priorityFilter} onValueChange={setPriorityFilter}>
              <SelectTrigger
                aria-label="Filter by priority"
                className="w-full min-w-0 border-border bg-background/80 text-foreground"
              >
                <SelectValue placeholder="Priority" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Priorities</SelectItem>
                <SelectItem value="urgent">Urgent</SelectItem>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="low">Low</SelectItem>
              </SelectContent>
            </Select>

            <Select value={dueFilter} onValueChange={setDueFilter}>
              <SelectTrigger
                aria-label="Filter by due date"
                className="w-full min-w-0 border-border bg-background/80 text-foreground"
              >
                <SelectValue placeholder="Due Date" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any Due Date</SelectItem>
                <SelectItem value="overdue">Overdue</SelectItem>
                <SelectItem value="today">Due Today</SelectItem>
                <SelectItem value="upcoming">Upcoming</SelectItem>
              </SelectContent>
            </Select>

            <Select value={sortBy} onValueChange={setSortBy}>
              <SelectTrigger
                aria-label="Sort tasks"
                className="w-full min-w-0 border-border bg-background/80 text-foreground"
              >
                <SelectValue placeholder="Sort" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="created">Newest</SelectItem>
                <SelectItem value="deadline">Deadline</SelectItem>
                <SelectItem value="priority">Priority</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {selectedIds.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-500/30 bg-blue-500/10 px-4 py-2.5">
              <span className="text-xs font-medium text-blue-200">
                {selectedIds.length} task(s) selected
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleBulkStatus("todo")}
                >
                  Move to Todo
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleBulkStatus("in_progress")}
                >
                  Move to In Progress
                </Button>
                <Button size="sm" onClick={() => handleBulkStatus("done")}>
                  Mark Done
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelectedIds([])}
                >
                  Clear
                </Button>
              </div>
            </div>
          )}
        </Card>

        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState
            title="Could not load tasks"
            description={error}
            onRetry={fetchTasks}
          />
        ) : tasks.length === 0 ? (
          <EmptyState
            title="No tasks match your filters"
            description="Create your first task or relax your search filters to see your productivity queue."
          >
            <Button onClick={() => openCreateDialog("todo")}>
              <Plus className="mr-1.5 h-4 w-4" />
              Create Task
            </Button>
          </EmptyState>
        ) : viewMode === "kanban" ? (
          <div className="grid gap-5 lg:grid-cols-3">
            {STATUS_COLUMNS.map((col) => {
              const columnTasks = tasks.filter((t) => t.status === col.value);
              return (
                <div
                  key={col.value}
                  className="flex flex-col rounded-xl border border-white/10 bg-[#111111] p-4"
                >
                  <div className="mb-4 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${col.accent}`}
                      >
                        {col.label}
                      </span>
                      <span className="text-xs text-zinc-500">
                        {columnTasks.length}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCreateDialog(col.value)}
                      className="rounded-md p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
                      aria-label={`Add task to ${col.label}`}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="space-y-3">
                    {columnTasks.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-white/10 p-6 text-center text-xs text-zinc-500">
                        No tasks in {col.label}
                      </div>
                    ) : (
                      columnTasks.map((task) => {
                        const overdue = isOverdue(task);
                        const selected = selectedIds.includes(task.id);
                        return (
                          <div
                            key={task.id}
                            className={`rounded-lg border p-3.5 transition ${
                              overdue
                                ? "border-red-500/40 bg-red-500/5"
                                : "border-white/10 bg-black/50 hover:border-white/20"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2.5">
                                <Checkbox
                                  checked={selected}
                                  onCheckedChange={() => toggleSelection(task.id)}
                                  aria-label={`Select ${task.title}`}
                                  className="mt-0.5"
                                />
                                <div>
                                  <p
                                    className={`text-sm font-medium ${
                                      task.status === "done"
                                        ? "text-zinc-500 line-through"
                                        : "text-white"
                                    }`}
                                  >
                                    {task.title}
                                  </p>
                                  {task.description && (
                                    <p className="mt-1 line-clamp-2 text-xs text-zinc-400">
                                      {task.description}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="mt-3 flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className={PRIORITY_STYLE[task.priority]}
                              >
                                {task.priority}
                              </Badge>
                              <Badge
                                variant="outline"
                                className="border-white/10 text-zinc-300"
                              >
                                {task.category}
                              </Badge>
                              {task.recurrence !== "none" && (
                                <Badge
                                  variant="outline"
                                  className="border-violet-500/30 bg-violet-500/10 text-violet-300"
                                >
                                  <Repeat className="mr-1 h-3 w-3" />
                                  {task.recurrence}
                                </Badge>
                              )}
                              {overdue && (
                                <Badge
                                  variant="outline"
                                  className="border-red-500/40 bg-red-500/15 text-red-300"
                                >
                                  <AlertTriangle className="mr-1 h-3 w-3" />
                                  Overdue
                                </Badge>
                              )}
                            </div>

                            {task.deadline && (
                              <div className="mt-2.5 flex items-center gap-1.5 text-xs text-zinc-400">
                                <Calendar className="h-3.5 w-3.5" />
                                <span>
                                  {new Date(task.deadline).toLocaleString()}
                                </span>
                              </div>
                            )}

                            <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5">
                              <div className="flex items-center gap-1">
                                {STATUS_COLUMNS.filter(
                                  (target) => target.value !== task.status
                                ).map((target) => (
                                  <button
                                    key={target.value}
                                    type="button"
                                    onClick={() =>
                                      handleStatusChange(task, target.value)
                                    }
                                    className="rounded border border-white/10 px-2 py-1 text-[11px] text-zinc-300 transition hover:bg-white/10 hover:text-white"
                                  >
                                    {target.label}
                                  </button>
                                ))}
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditDialog(task)}
                                  className="rounded p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
                                  aria-label={`Edit ${task.title}`}
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(task)}
                                  className="rounded p-1 text-zinc-400 transition hover:bg-red-500/10 hover:text-red-400"
                                  aria-label={`Delete ${task.title}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <Card className="p-0 overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="border-white/10 hover:bg-transparent">
                  <TableHead className="w-10" />
                  <TableHead>Task</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Deadline</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tasks.map((task) => {
                  const overdue = isOverdue(task);
                  return (
                    <TableRow
                      key={task.id}
                      className={`border-white/10 ${
                        overdue ? "bg-red-500/5" : ""
                      }`}
                    >
                      <TableCell>
                        <Checkbox
                          checked={selectedIds.includes(task.id)}
                          onCheckedChange={() => toggleSelection(task.id)}
                          aria-label={`Select ${task.title}`}
                        />
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {task.status === "done" && (
                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                          )}
                          <div>
                            <p
                              className={`font-medium ${
                                task.status === "done"
                                  ? "text-zinc-500 line-through"
                                  : "text-white"
                              }`}
                            >
                              {task.title}
                            </p>
                            {task.recurrence !== "none" && (
                              <span className="text-xs text-violet-300">
                                Repeats {task.recurrence}
                              </span>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Select
                          value={task.status}
                          onValueChange={(val) =>
                            handleStatusChange(task, val as TaskStatus)
                          }
                        >
                          <SelectTrigger
                            aria-label={`Status for ${task.title}`}
                            className="h-8 w-36 border-border bg-background/80 text-xs text-foreground"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="todo">Todo</SelectItem>
                            <SelectItem value="in_progress">
                              In Progress
                            </SelectItem>
                            <SelectItem value="done">Done</SelectItem>
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={PRIORITY_STYLE[task.priority]}
                        >
                          {task.priority}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-zinc-300">
                        {task.category}
                      </TableCell>
                      <TableCell>
                        {task.deadline ? (
                          <span
                            className={
                              overdue ? "text-red-400 font-medium" : "text-zinc-300"
                            }
                          >
                            {new Date(task.deadline).toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-zinc-500">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openEditDialog(task)}
                          >
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-red-400 hover:text-red-300"
                            onClick={() => handleDelete(task)}
                          >
                            Delete
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="border-white/10 bg-[#111111] text-white sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingTask ? "Edit Task" : "Create Task"}
            </DialogTitle>
            <DialogDescription className="text-zinc-400">
              Configure status, deadline, priority, tags, and recurring schedule.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveTask} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="task-title">Title</Label>
              <Input
                id="task-title"
                required
                value={form.title}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, title: e.target.value }))
                }
                placeholder="Finalize Q4 roadmap presentation"
                className="border-white/10 bg-black text-white"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="task-description">Description</Label>
              <Input
                id="task-description"
                value={form.description}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, description: e.target.value }))
                }
                placeholder="Optional short summary"
                className="border-white/10 bg-black text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="task-status">Status</Label>
                <Select
                  value={form.status}
                  onValueChange={(val) =>
                    setForm((prev) => ({ ...prev, status: val as TaskStatus }))
                  }
                >
                  <SelectTrigger
                    id="task-status"
                    aria-label="Task status"
                    className="w-full border-border bg-background/80 text-foreground"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todo">Todo</SelectItem>
                    <SelectItem value="in_progress">In Progress</SelectItem>
                    <SelectItem value="done">Done</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="task-priority">Priority</Label>
                <Select
                  value={form.priority}
                  onValueChange={(val) =>
                    setForm((prev) => ({
                      ...prev,
                      priority: val as TaskPriority,
                    }))
                  }
                >
                  <SelectTrigger
                    id="task-priority"
                    aria-label="Task priority"
                    className="w-full border-border bg-background/80 text-foreground"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="task-category">Category</Label>
                <Input
                  id="task-category"
                  value={form.category}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, category: e.target.value }))
                  }
                  placeholder="Work, Personal, Finance..."
                  className="border-white/10 bg-black text-white"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="task-recurrence">Recurrence</Label>
                <Select
                  value={form.recurrence}
                  onValueChange={(val) =>
                    setForm((prev) => ({
                      ...prev,
                      recurrence: val as TaskRecurrence,
                    }))
                  }
                >
                  <SelectTrigger
                    id="task-recurrence"
                    aria-label="Task recurrence"
                    className="w-full border-border bg-background/80 text-foreground"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    <SelectItem value="daily">Daily</SelectItem>
                    <SelectItem value="weekly">Weekly</SelectItem>
                    <SelectItem value="monthly">Monthly</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="task-deadline">Deadline</Label>
                <Input
                  id="task-deadline"
                  type="datetime-local"
                  value={form.deadline}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, deadline: e.target.value }))
                  }
                  className="border-white/10 bg-black text-white"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="task-tags">Tags (comma separated)</Label>
                <Input
                  id="task-tags"
                  value={form.tags}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, tags: e.target.value }))
                  }
                  placeholder="deep-work, q4"
                  className="border-white/10 bg-black text-white"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="task-notes">Notes</Label>
              <Textarea
                id="task-notes"
                rows={3}
                value={form.notes}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, notes: e.target.value }))
                }
                placeholder="Additional details, links, or checklist context..."
                className="border-white/10 bg-black text-white"
              />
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
                {submitting
                  ? "Saving..."
                  : editingTask
                  ? "Save Changes"
                  : "Create Task"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
