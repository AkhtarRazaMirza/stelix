import { z } from "zod";
import { ProductivityService } from "../../services/productivity/productivity.service.js";
import type { ToolDefinition, ToolExecutionResult } from "../agent.types.js";
import { ToolArgumentError } from "./tool-helpers.js";
import {
  TASK_PRIORITIES,
  TASK_RECURRENCES,
  TASK_STATUSES,
} from "../../validations/productivity/productivity.validation.js";

function parseWithZod<T>(schema: z.ZodType<T>, args: Record<string, unknown>): T {
  const result = schema.safeParse(args);
  if (!result.success) {
    throw new ToolArgumentError(
      result.error.issues.map((i) => i.message).join(", ")
    );
  }
  return result.data;
}

export function createProductivityTools(
  productivityService: ProductivityService = new ProductivityService()
): ToolDefinition[] {
  const getSummary: ToolDefinition = {
    name: "get_productivity_summary",
    category: "planner",
    schema: {
      type: "function",
      function: {
        name: "get_productivity_summary",
        description:
          "Get a read-only summary of the user's productivity metrics: tasks (pending, overdue, completed), focus time today, monthly spending vs budget, and habit completion.",
        parameters: {
          type: "object",
          properties: {
            range: {
              type: "string",
              enum: ["today", "7d", "30d", "90d"],
              description: "Time range to summarize. Defaults to 'today'.",
            },
          },
          required: [],
        },
      },
    },
    execute: async (userId, args): Promise<ToolExecutionResult> => {
      const { range } = parseWithZod(
        z.object({
          range: z.enum(["today", "7d", "30d", "90d"]).default("today"),
        }),
        args
      );

      const data = await productivityService.getUnifiedDashboard(userId, {
        range,
      });

      return {
        status: "success",
        category: "planner",
        summary: `Loaded ${range} productivity summary`,
        data: {
          range: data.range,
          currency: data.preferences.currency,
          tasks: data.tasks,
          focus: data.focus,
          finance: {
            monthlyIncome: data.finance.monthlyIncome,
            monthlyExpense: data.finance.monthlyExpense,
            monthlyBudget: data.finance.monthlyBudget,
            budgetUtilizationPct: data.finance.budgetUtilizationPct,
          },
          habits: data.habits,
          upcomingTasks: data.upcomingTasks.map((t) => ({
            id: t.id,
            title: t.title,
            priority: t.priority,
            status: t.status,
            deadline: t.deadline?.toISOString() ?? null,
          })),
        },
        detail: {
          overdueTasks: data.tasks.overdue,
          todayMinutes: data.focus.todayMinutes,
        },
      };
    },
  };

  const listTasks: ToolDefinition = {
    name: "list_tasks",
    category: "tasks",
    schema: {
      type: "function",
      function: {
        name: "list_tasks",
        description:
          "List the user's personal tasks with optional filters for status ('todo', 'in_progress', 'done'), priority, or due date ('overdue', 'today', 'upcoming').",
        parameters: {
          type: "object",
          properties: {
            status: {
              type: "string",
              enum: ["all", ...TASK_STATUSES],
            },
            due: {
              type: "string",
              enum: ["all", "today", "upcoming", "overdue"],
            },
            priority: {
              type: "string",
              enum: ["all", ...TASK_PRIORITIES],
            },
          },
          required: [],
        },
      },
    },
    execute: async (userId, args): Promise<ToolExecutionResult> => {
      const filters = parseWithZod(
        z.object({
          status: z.enum(["all", ...TASK_STATUSES]).optional(),
          due: z.enum(["all", "today", "upcoming", "overdue"]).optional(),
          priority: z.enum(["all", ...TASK_PRIORITIES]).optional(),
        }),
        args
      );

      const tasks = await productivityService.listTasks(userId, filters);
      const top = tasks.slice(0, 15).map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        priority: t.priority,
        category: t.category,
        deadline: t.deadline?.toISOString() ?? null,
      }));

      return {
        status: "success",
        category: "tasks",
        summary: `Found ${tasks.length} task${tasks.length === 1 ? "" : "s"}`,
        data: { count: tasks.length, tasks: top },
        detail: { count: tasks.length },
      };
    },
  };

  const createTask: ToolDefinition = {
    name: "create_task",
    category: "tasks",
    sideEffect: true,
    schema: {
      type: "function",
      function: {
        name: "create_task",
        description:
          "Create a new personal task. Resolve relative dates (e.g. 'tomorrow') to ISO 8601 date-time with timezone before calling.",
        parameters: {
          type: "object",
          properties: {
            title: { type: "string", description: "Short task title" },
            priority: {
              type: "string",
              enum: [...TASK_PRIORITIES],
            },
            category: { type: "string" },
            deadline: {
              type: "string",
              description: "Optional ISO 8601 deadline with timezone",
            },
            recurrence: {
              type: "string",
              enum: [...TASK_RECURRENCES],
            },
            notes: { type: "string" },
          },
          required: ["title"],
        },
      },
    },
    execute: async (userId, args): Promise<ToolExecutionResult> => {
      const input = parseWithZod(
        z.object({
          title: z.string().trim().min(1).max(200),
          priority: z.enum(TASK_PRIORITIES).default("medium"),
          category: z.string().trim().min(1).max(50).default("General"),
          deadline: z.string().datetime({ offset: true }).nullable().optional(),
          recurrence: z.enum(TASK_RECURRENCES).default("none"),
          notes: z.string().trim().max(5000).default(""),
        }),
        args
      );

      const task = await productivityService.createTask(userId, {
        title: input.title,
        description: "",
        notes: input.notes,
        status: "todo",
        priority: input.priority,
        category: input.category,
        tags: [],
        deadline: input.deadline ?? null,
        recurrence: input.recurrence,
      });

      return {
        status: "success",
        category: "tasks",
        summary: `Created task "${task.title}"`,
        data: {
          id: task.id,
          title: task.title,
          priority: task.priority,
          status: task.status,
          deadline: task.deadline?.toISOString() ?? null,
        },
        detail: {
          title: task.title,
          priority: task.priority,
        },
      };
    },
  };

  const completeTask: ToolDefinition = {
    name: "complete_task",
    category: "tasks",
    sideEffect: true,
    schema: {
      type: "function",
      function: {
        name: "complete_task",
        description:
          "Mark an existing task as done by taskId. Call list_tasks first to find the exact taskId.",
        parameters: {
          type: "object",
          properties: {
            taskId: { type: "string" },
          },
          required: ["taskId"],
        },
      },
    },
    execute: async (userId, args): Promise<ToolExecutionResult> => {
      const { taskId } = parseWithZod(
        z.object({ taskId: z.string().uuid("taskId must be a valid UUID") }),
        args
      );
      const res = await productivityService.updateTask(userId, taskId, {
        status: "done",
      });

      return {
        status: "success",
        category: "tasks",
        summary: `Completed task "${res.task.title}"`,
        data: {
          id: res.task.id,
          title: res.task.title,
          status: res.task.status,
          spawnedNextTaskId: res.spawnedNextTask?.id ?? null,
        },
        detail: { title: res.task.title },
      };
    },
  };

  const deleteTask: ToolDefinition = {
    name: "delete_task",
    category: "tasks",
    sideEffect: true,
    schema: {
      type: "function",
      function: {
        name: "delete_task",
        description:
          "Permanently delete a task. Destructive action: ONLY pass confirmed=true after the user explicitly confirmed deleting that specific task.",
        parameters: {
          type: "object",
          properties: {
            taskId: { type: "string" },
            confirmed: { type: "boolean" },
          },
          required: ["taskId"],
        },
      },
    },
    execute: async (userId, args): Promise<ToolExecutionResult> => {
      const { taskId, confirmed } = parseWithZod(
        z.object({
          taskId: z.string().uuid("taskId must be a valid UUID"),
          confirmed: z.boolean().default(false),
        }),
        args
      );

      if (!confirmed) {
        return {
          status: "error",
          category: "tasks",
          summary: "Confirmation required before deleting task",
          data: {
            requiresConfirmation: true,
            message:
              "Ask the user to explicitly confirm deleting this task before calling delete_task with confirmed=true.",
          },
        };
      }

      await productivityService.deleteTask(userId, taskId);
      return {
        status: "success",
        category: "tasks",
        summary: "Task deleted",
        data: { taskId, deleted: true },
        detail: { taskId },
      };
    },
  };

  const startFocusSession: ToolDefinition = {
    name: "start_focus_session",
    category: "focus",
    sideEffect: true,
    schema: {
      type: "function",
      function: {
        name: "start_focus_session",
        description:
          "Start a Pomodoro focus session for the user, optionally linked to a taskId and label.",
        parameters: {
          type: "object",
          properties: {
            label: { type: "string" },
            taskId: { type: "string" },
          },
          required: [],
        },
      },
    },
    execute: async (userId, args): Promise<ToolExecutionResult> => {
      const parsed = parseWithZod(
        z.object({
          label: z.string().trim().min(1).max(120).optional(),
          taskId: z.string().uuid().optional(),
        }),
        args
      );

      const state = await productivityService.updatePomodoroState(userId, {
        action: "start",
        mode: "work",
        ...(parsed.label !== undefined ? { label: parsed.label } : {}),
        ...(parsed.taskId !== undefined ? { taskId: parsed.taskId } : {}),
      });

      return {
        status: "success",
        category: "focus",
        summary: `Started ${Math.round(state.durationSeconds / 60)}m focus session`,
        data: {
          mode: state.mode,
          status: state.status,
          durationSeconds: state.durationSeconds,
          label: state.label,
          targetEndAt: state.targetEndAt?.toISOString() ?? null,
        },
        detail: {
          label: state.label,
          durationMinutes: Math.round(state.durationSeconds / 60),
        },
      };
    },
  };

  const getBudgetStatus: ToolDefinition = {
    name: "get_budget_status",
    category: "finance",
    schema: {
      type: "function",
      function: {
        name: "get_budget_status",
        description:
          "Get the user's monthly income, expenses, remaining category budgets, and spending breakdown.",
        parameters: {
          type: "object",
          properties: {
            month: {
              type: "string",
              description: "Optional YYYY-MM month string",
            },
          },
          required: [],
        },
      },
    },
    execute: async (userId, args): Promise<ToolExecutionResult> => {
      const { month } = parseWithZod(
        z.object({
          month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
        }),
        args
      );

      const finance = await productivityService.getFinanceOverview(userId, month);
      const totalBudget = finance.budgets.reduce(
        (sum, b) => sum + Number(b.monthlyLimit),
        0
      );
      const remainingBudget = totalBudget - finance.monthlyExpense;

      return {
        status: "success",
        category: "finance",
        summary: `Loaded finance summary for ${finance.activeMonth}`,
        data: {
          currency: finance.currency,
          month: finance.activeMonth,
          monthlyIncome: finance.monthlyIncome,
          monthlyExpense: finance.monthlyExpense,
          netCashflow: finance.netCashflow,
          totalBudget,
          remainingBudget,
          spendingByCategory: finance.spendingByCategory,
          budgets: finance.budgets.map((b) => ({
            category: b.category,
            monthlyLimit: Number(b.monthlyLimit),
          })),
        },
        detail: {
          currency: finance.currency,
          monthlyExpense: finance.monthlyExpense,
        },
      };
    },
  };

  const getHabitStatus: ToolDefinition = {
    name: "get_habit_status",
    category: "planner",
    schema: {
      type: "function",
      function: {
        name: "get_habit_status",
        description:
          "Check which daily habits are completed today, which are still missing, and each habit's current streak.",
        parameters: {
          type: "object",
          properties: {},
          required: [],
        },
      },
    },
    execute: async (userId): Promise<ToolExecutionResult> => {
      const overview = await productivityService.getHabitsOverview(userId);
      const missingToday = overview.habits.filter((h) => !h.completedToday);

      return {
        status: "success",
        category: "planner",
        summary: `${overview.habits.length - missingToday.length}/${
          overview.habits.length
        } habits done today`,
        data: {
          today: overview.todayStr,
          totalHabits: overview.habits.length,
          missingCount: missingToday.length,
          habits: overview.habits.map((h) => ({
            id: h.id,
            name: h.name,
            completedToday: h.completedToday,
            streak: h.streak,
            completedThisWeek: h.completedThisWeek,
            weeklyGoal: h.weeklyGoal,
          })),
        },
        detail: { missingCount: missingToday.length },
      };
    },
  };

  const captureQuickNote: ToolDefinition = {
    name: "capture_quick_note",
    category: "planner",
    sideEffect: true,
    schema: {
      type: "function",
      function: {
        name: "capture_quick_note",
        description: "Save a quick note or idea to the user's Quick Capture inbox.",
        parameters: {
          type: "object",
          properties: {
            content: { type: "string" },
            title: { type: "string" },
          },
          required: ["content"],
        },
      },
    },
    execute: async (userId, args): Promise<ToolExecutionResult> => {
      const parsed = parseWithZod(
        z.object({
          content: z.string().trim().min(1).max(10000),
          title: z.string().trim().max(160).default(""),
        }),
        args
      );
      const note = await productivityService.createNote(userId, {
        kind: "inbox",
        title: parsed.title,
        content: parsed.content,
      });

      return {
        status: "success",
        category: "planner",
        summary: "Saved to Quick Capture inbox",
        data: { id: note.id, content: note.content },
        detail: { title: note.title || "Inbox note" },
      };
    },
  };

  return [
    getSummary,
    listTasks,
    createTask,
    completeTask,
    deleteTask,
    startFocusSession,
    getBudgetStatus,
    getHabitStatus,
    captureQuickNote,
  ];
}
