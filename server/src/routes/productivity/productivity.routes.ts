import { Router } from "express";
import { ProductivityController } from "../../controllers/productivity/productivity.controller.js";
import {
  requireUserId,
  verifyAccessToken,
} from "../../middleware/auth.middleware.js";
import { rateLimit } from "../../middleware/rate-limit.middleware.js";
import { asyncHandler, validate } from "../../middleware/validate.middleware.js";
import {
  bulkTaskStatusSchema,
  completePomodoroSchema,
  createBookmarkSchema,
  createExpenseSchema,
  createHabitSchema,
  createNoteSchema,
  createPlannerEventSchema,
  createTaskSchema,
  dashboardQuerySchema,
  listExpensesQuerySchema,
  listTasksQuerySchema,
  toggleHabitLogSchema,
  updateBookmarkSchema,
  updateHabitSchema,
  updateNoteSchema,
  updatePlannerEventSchema,
  updatePomodoroStateSchema,
  updatePreferencesSchema,
  updateTaskSchema,
  upsertBudgetSchema,
  uuidParamSchema,
  weatherQuerySchema,
} from "../../validations/productivity/productivity.validation.js";

const router = Router();
const controller = new ProductivityController();

const weatherRateLimit = rateLimit({ windowMs: 60_000, maxRequests: 30 });
const sensitiveActionLimit = rateLimit({ windowMs: 15 * 60_000, maxRequests: 10 });

router.use(verifyAccessToken, requireUserId);

// Unified Dashboard
router.get(
  "/dashboard",
  validate({ query: dashboardQuerySchema }),
  asyncHandler((req, res) => controller.getDashboard(req, res))
);

// Preferences
router.get(
  "/preferences",
  asyncHandler((req, res) => controller.getPreferences(req, res))
);
router.put(
  "/preferences",
  validate({ body: updatePreferencesSchema }),
  asyncHandler((req, res) => controller.updatePreferences(req, res))
);

// Tasks
router.get(
  "/tasks",
  validate({ query: listTasksQuerySchema }),
  asyncHandler((req, res) => controller.listTasks(req, res))
);
router.post(
  "/tasks",
  validate({ body: createTaskSchema }),
  asyncHandler((req, res) => controller.createTask(req, res))
);
router.post(
  "/tasks/bulk-status",
  validate({ body: bulkTaskStatusSchema }),
  asyncHandler((req, res) => controller.bulkUpdateTasks(req, res))
);
router.patch(
  "/tasks/:id",
  validate({ params: uuidParamSchema, body: updateTaskSchema }),
  asyncHandler((req, res) => controller.updateTask(req, res))
);
router.delete(
  "/tasks/:id",
  validate({ params: uuidParamSchema }),
  asyncHandler((req, res) => controller.deleteTask(req, res))
);

// Pomodoro & Focus
router.get(
  "/pomodoro",
  asyncHandler((req, res) => controller.getPomodoro(req, res))
);
router.patch(
  "/pomodoro/state",
  validate({ body: updatePomodoroStateSchema }),
  asyncHandler((req, res) => controller.updatePomodoroState(req, res))
);
router.post(
  "/pomodoro/complete",
  validate({ body: completePomodoroSchema }),
  asyncHandler((req, res) => controller.completePomodoro(req, res))
);
router.delete(
  "/pomodoro/sessions/:id",
  validate({ params: uuidParamSchema }),
  asyncHandler((req, res) => controller.deletePomodoroSession(req, res))
);

// Bookmarks
router.get(
  "/bookmarks",
  asyncHandler((req, res) => controller.listBookmarks(req, res))
);
router.get(
  "/bookmarks/export",
  asyncHandler((req, res) => controller.exportBookmarksCsv(req, res))
);
router.post(
  "/bookmarks",
  validate({ body: createBookmarkSchema }),
  asyncHandler((req, res) => controller.createBookmark(req, res))
);
router.patch(
  "/bookmarks/:id",
  validate({ params: uuidParamSchema, body: updateBookmarkSchema }),
  asyncHandler((req, res) => controller.updateBookmark(req, res))
);
router.delete(
  "/bookmarks/:id",
  validate({ params: uuidParamSchema }),
  asyncHandler((req, res) => controller.deleteBookmark(req, res))
);

// Expenses & Budgets
router.get(
  "/expenses",
  validate({ query: listExpensesQuerySchema }),
  asyncHandler((req, res) => controller.getFinanceOverview(req, res))
);
router.get(
  "/expenses/export",
  asyncHandler((req, res) => controller.exportExpensesCsv(req, res))
);
router.post(
  "/expenses",
  validate({ body: createExpenseSchema }),
  asyncHandler((req, res) => controller.createExpense(req, res))
);
router.delete(
  "/expenses/:id",
  validate({ params: uuidParamSchema }),
  asyncHandler((req, res) => controller.deleteExpense(req, res))
);
router.put(
  "/budgets",
  validate({ body: upsertBudgetSchema }),
  asyncHandler((req, res) => controller.upsertBudget(req, res))
);
router.delete(
  "/budgets/:id",
  validate({ params: uuidParamSchema }),
  asyncHandler((req, res) => controller.deleteBudget(req, res))
);

// Weather
router.get(
  "/weather",
  weatherRateLimit,
  validate({ query: weatherQuerySchema }),
  asyncHandler((req, res) => controller.getWeather(req, res))
);

// Habits
router.get(
  "/habits",
  asyncHandler((req, res) => controller.listHabits(req, res))
);
router.post(
  "/habits",
  validate({ body: createHabitSchema }),
  asyncHandler((req, res) => controller.createHabit(req, res))
);
router.patch(
  "/habits/:id",
  validate({ params: uuidParamSchema, body: updateHabitSchema }),
  asyncHandler((req, res) => controller.updateHabit(req, res))
);
router.post(
  "/habits/:id/toggle",
  validate({ params: uuidParamSchema, body: toggleHabitLogSchema }),
  asyncHandler((req, res) => controller.toggleHabitLog(req, res))
);
router.delete(
  "/habits/:id",
  validate({ params: uuidParamSchema }),
  asyncHandler((req, res) => controller.deleteHabit(req, res))
);

// Planner
router.get(
  "/planner",
  asyncHandler((req, res) => controller.getPlanner(req, res))
);
router.post(
  "/planner/events",
  validate({ body: createPlannerEventSchema }),
  asyncHandler((req, res) => controller.createPlannerEvent(req, res))
);
router.patch(
  "/planner/events/:id",
  validate({ params: uuidParamSchema, body: updatePlannerEventSchema }),
  asyncHandler((req, res) => controller.updatePlannerEvent(req, res))
);
router.delete(
  "/planner/events/:id",
  validate({ params: uuidParamSchema }),
  asyncHandler((req, res) => controller.deletePlannerEvent(req, res))
);

// Notes, Quick Capture & Daily Reviews
router.get(
  "/notes",
  asyncHandler((req, res) => controller.listNotes(req, res))
);
router.post(
  "/notes",
  validate({ body: createNoteSchema }),
  asyncHandler((req, res) => controller.createNote(req, res))
);
router.patch(
  "/notes/:id",
  validate({ params: uuidParamSchema, body: updateNoteSchema }),
  asyncHandler((req, res) => controller.updateNote(req, res))
);
router.post(
  "/notes/:id/convert-to-task",
  validate({ params: uuidParamSchema }),
  asyncHandler((req, res) => controller.convertNoteToTask(req, res))
);
router.delete(
  "/notes/:id",
  validate({ params: uuidParamSchema }),
  asyncHandler((req, res) => controller.deleteNote(req, res))
);

// Export & Account Deletion
router.get(
  "/export",
  sensitiveActionLimit,
  asyncHandler((req, res) => controller.exportAll(req, res))
);
router.delete(
  "/account",
  sensitiveActionLimit,
  asyncHandler((req, res) => controller.deleteAccount(req, res))
);

export const productivityRoutes = router;
