import type { Response } from "express";
import type { AuthRequest } from "../../middleware/auth.middleware.js";
import { AuthService } from "../../services/auth.service.js";
import { ProductivityService } from "../../services/productivity/productivity.service.js";
import type {
  dashboardQuerySchema,
  listTasksQuerySchema,
  weatherQuerySchema,
} from "../../validations/productivity/productivity.validation.js";
import type { z } from "zod";

const productivityService = new ProductivityService();
const authService = new AuthService();

export class ProductivityController {
  // ---- Dashboard ----
  async getDashboard(req: AuthRequest, res: Response) {
    const query = req.query as unknown as z.infer<typeof dashboardQuerySchema>;
    const data = await productivityService.getUnifiedDashboard(
      req.userId!,
      query
    );
    res.status(200).json(data);
  }

  // ---- Preferences ----
  async getPreferences(req: AuthRequest, res: Response) {
    const preferences = await productivityService.getPreferences(req.userId!);
    res.status(200).json({ preferences });
  }

  async updatePreferences(req: AuthRequest, res: Response) {
    const preferences = await productivityService.updatePreferences(
      req.userId!,
      req.body
    );
    res.status(200).json({ preferences });
  }

  // ---- Tasks ----
  async listTasks(req: AuthRequest, res: Response) {
    const query = req.query as unknown as z.infer<typeof listTasksQuerySchema>;
    const tasks = await productivityService.listTasks(req.userId!, query);
    res.status(200).json({ tasks });
  }

  async createTask(req: AuthRequest, res: Response) {
    const task = await productivityService.createTask(req.userId!, req.body);
    res.status(201).json({ task });
  }

  async updateTask(req: AuthRequest, res: Response) {
    const result = await productivityService.updateTask(
      req.userId!,
      req.params.id as string,
      req.body
    );
    res.status(200).json(result);
  }

  async deleteTask(req: AuthRequest, res: Response) {
    await productivityService.deleteTask(req.userId!, req.params.id as string);
    res.status(200).json({ success: true });
  }

  async bulkUpdateTasks(req: AuthRequest, res: Response) {
    const { ids, status } = req.body as {
      ids: string[];
      status: "todo" | "in_progress" | "done";
    };
    const result = await productivityService.bulkUpdateTasks(
      req.userId!,
      ids,
      status
    );
    res.status(200).json(result);
  }

  // ---- Pomodoro ----
  async getPomodoro(req: AuthRequest, res: Response) {
    const overview = await productivityService.getPomodoroOverview(req.userId!);
    res.status(200).json(overview);
  }

  async updatePomodoroState(req: AuthRequest, res: Response) {
    const state = await productivityService.updatePomodoroState(
      req.userId!,
      req.body
    );
    res.status(200).json({ state });
  }

  async completePomodoro(req: AuthRequest, res: Response) {
    const result = await productivityService.completePomodoroSession(
      req.userId!,
      req.body
    );
    res.status(result.duplicate ? 200 : 201).json(result);
  }

  async deletePomodoroSession(req: AuthRequest, res: Response) {
    await productivityService.deletePomodoroSession(
      req.userId!,
      req.params.id as string
    );
    res.status(200).json({ success: true });
  }

  // ---- Bookmarks ----
  async listBookmarks(req: AuthRequest, res: Response) {
    const bookmarks = await productivityService.listBookmarks(req.userId!);
    res.status(200).json({ bookmarks });
  }

  async createBookmark(req: AuthRequest, res: Response) {
    const bookmark = await productivityService.createBookmark(
      req.userId!,
      req.body
    );
    res.status(201).json({ bookmark });
  }

  async updateBookmark(req: AuthRequest, res: Response) {
    const bookmark = await productivityService.updateBookmark(
      req.userId!,
      req.params.id as string,
      req.body
    );
    res.status(200).json({ bookmark });
  }

  async deleteBookmark(req: AuthRequest, res: Response) {
    await productivityService.deleteBookmark(
      req.userId!,
      req.params.id as string
    );
    res.status(200).json({ success: true });
  }

  async exportBookmarksCsv(req: AuthRequest, res: Response) {
    const csv = await productivityService.exportBookmarksCsv(req.userId!);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="stelix-bookmarks.csv"'
    );
    res.setHeader("Cache-Control", "no-store");
    res.status(200).send(csv);
  }

  // ---- Expenses & Budgets ----
  async getFinanceOverview(req: AuthRequest, res: Response) {
    const month =
      typeof req.query.month === "string" ? req.query.month : undefined;
    const overview = await productivityService.getFinanceOverview(
      req.userId!,
      month
    );
    res.status(200).json(overview);
  }

  async createExpense(req: AuthRequest, res: Response) {
    const expense = await productivityService.createExpense(
      req.userId!,
      req.body
    );
    res.status(201).json({ expense });
  }

  async deleteExpense(req: AuthRequest, res: Response) {
    await productivityService.deleteExpense(
      req.userId!,
      req.params.id as string
    );
    res.status(200).json({ success: true });
  }

  async upsertBudget(req: AuthRequest, res: Response) {
    const { category, monthlyLimit } = req.body as {
      category: string;
      monthlyLimit: number;
    };
    const budget = await productivityService.upsertBudget(
      req.userId!,
      category,
      monthlyLimit
    );
    res.status(200).json({ budget });
  }

  async deleteBudget(req: AuthRequest, res: Response) {
    await productivityService.deleteBudget(
      req.userId!,
      req.params.id as string
    );
    res.status(200).json({ success: true });
  }

  async exportExpensesCsv(req: AuthRequest, res: Response) {
    const csv = await productivityService.exportExpensesCsv(req.userId!);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="stelix-expenses.csv"'
    );
    res.setHeader("Cache-Control", "no-store");
    res.status(200).send(csv);
  }

  // ---- Weather ----
  async getWeather(req: AuthRequest, res: Response) {
    const query = req.query as unknown as z.infer<typeof weatherQuerySchema>;
    const weather = await productivityService.getWeather(req.userId!, query);
    res.status(200).json({ weather });
  }

  // ---- Habits ----
  async listHabits(req: AuthRequest, res: Response) {
    const includeArchived = req.query.includeArchived === "true";
    const overview = await productivityService.getHabitsOverview(
      req.userId!,
      includeArchived
    );
    res.status(200).json(overview);
  }

  async createHabit(req: AuthRequest, res: Response) {
    const habit = await productivityService.createHabit(req.userId!, req.body);
    res.status(201).json({ habit });
  }

  async updateHabit(req: AuthRequest, res: Response) {
    const habit = await productivityService.updateHabit(
      req.userId!,
      req.params.id as string,
      req.body
    );
    res.status(200).json({ habit });
  }

  async toggleHabitLog(req: AuthRequest, res: Response) {
    const { logDate } = req.body as { logDate: string };
    const result = await productivityService.toggleHabitLog(
      req.userId!,
      req.params.id as string,
      logDate
    );
    res.status(200).json(result);
  }

  async deleteHabit(req: AuthRequest, res: Response) {
    await productivityService.deleteHabit(
      req.userId!,
      req.params.id as string
    );
    res.status(200).json({ success: true });
  }

  // ---- Planner ----
  async getPlanner(req: AuthRequest, res: Response) {
    const planner = await productivityService.getUnifiedPlanner(req.userId!);
    res.status(200).json(planner);
  }

  async createPlannerEvent(req: AuthRequest, res: Response) {
    const event = await productivityService.createPlannerEvent(
      req.userId!,
      req.body
    );
    res.status(201).json({ event });
  }

  async updatePlannerEvent(req: AuthRequest, res: Response) {
    const event = await productivityService.updatePlannerEvent(
      req.userId!,
      req.params.id as string,
      req.body
    );
    res.status(200).json({ event });
  }

  async deletePlannerEvent(req: AuthRequest, res: Response) {
    await productivityService.deletePlannerEvent(
      req.userId!,
      req.params.id as string
    );
    res.status(200).json({ success: true });
  }

  // ---- Notes & Daily Review ----
  async listNotes(req: AuthRequest, res: Response) {
    const kind =
      typeof req.query.kind === "string" ? req.query.kind : undefined;
    const search =
      typeof req.query.search === "string" ? req.query.search : undefined;
    const notes = await productivityService.listNotes(
      req.userId!,
      kind,
      search
    );
    res.status(200).json({ notes });
  }

  async createNote(req: AuthRequest, res: Response) {
    const note = await productivityService.createNote(req.userId!, req.body);
    res.status(201).json({ note });
  }

  async updateNote(req: AuthRequest, res: Response) {
    const note = await productivityService.updateNote(
      req.userId!,
      req.params.id as string,
      req.body
    );
    res.status(200).json({ note });
  }

  async convertNoteToTask(req: AuthRequest, res: Response) {
    const result = await productivityService.convertNoteToTask(
      req.userId!,
      req.params.id as string
    );
    res.status(200).json(result);
  }

  async deleteNote(req: AuthRequest, res: Response) {
    await productivityService.deleteNote(req.userId!, req.params.id as string);
    res.status(200).json({ success: true });
  }

  // ---- Export & Account Deletion ----
  async exportAll(req: AuthRequest, res: Response) {
    const payload = await productivityService.exportAllJson(req.userId!);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="stelix-account-export.json"'
    );
    res.setHeader("Cache-Control", "no-store");
    res.status(200).send(JSON.stringify(payload, null, 2));
  }

  async deleteAccount(req: AuthRequest, res: Response) {
    await productivityService.deleteAccount(req.userId!);
    authService.clearAuthCookies(res);
    res.status(200).json({ success: true });
  }
}
