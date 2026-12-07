import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, gte, inArray, ne, or, sql } from "drizzle-orm";

import { db } from "../config/db.js";
import {
  agentActionExecutionsTable,
  agentRunsTable,
  aiChatsTable,
} from "../db/schema.js";
import { ConflictError } from "../errors/app.errors.js";
import type { AgentAction, AgentActionCategory, AgentMessage } from "./agent.types.js";

const HISTORY_LIMIT = 6;
/** Window for recovering active/partial runs when caller omits idempotencyKey. */
const AUTO_RECOVERY_WINDOW_MS = 15 * 60 * 1000;
/** Window for cross-run dedup scoped strictly to same user + same requestHash. */
const CROSS_RUN_RECOVERY_WINDOW_MS = 10 * 60 * 1000;

export type AgentActionStatus =
  | "in_progress"
  | "succeeded"
  | "failed"
  | "ambiguous";

export interface AgentRunRecord {
  id: string;
  userId: string;
  idempotencyKey: string;
  requestHash: string;
  userMessage: string;
  status: string;
  assistantResponse: string | null;
  errorCode: string | null;
}

export interface StoredToolExecution {
  id: string;
  toolName: string;
  category: string;
  actionHash: string;
  stepKey: string;
  status: string;
  summary: string;
  resultData: Record<string, unknown> | null;
  detail: Record<string, unknown> | null;
  errorMessage: string | null;
}

export type BeginRunResult =
  | {
      kind: "acquired";
      run: AgentRunRecord;
      priorActions: StoredToolExecution[];
      resumedFromPartial: boolean;
    }
  | {
      kind: "completed";
      run: AgentRunRecord;
      response: string;
      actions: AgentAction[];
    };

export type ClaimToolResult =
  | {
      kind: "execute";
      executionId: string;
    }
  | {
      kind: "reused";
      action: AgentAction;
      data: Record<string, unknown>;
    }
  | {
      kind: "concurrent_conflict";
      message: string;
    }
  | {
      kind: "ambiguous_blocked";
      message: string;
      reconciliation: string;
    };

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(",")}}`;
}

export function computeRequestHash(message: string): string {
  return createHash("sha256").update(message.trim()).digest("hex");
}

export function computeActionHash(
  toolName: string,
  args: Record<string, unknown>
): string {
  return createHash("sha256")
    .update(`${toolName}:${stableStringify(args)}`)
    .digest("hex");
}

function isUniqueConstraintError(error: unknown, constraintName?: string): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
    const pgErr = current as {
      code?: unknown;
      constraint?: unknown;
      message?: unknown;
      cause?: unknown;
    };
    if (pgErr.code === "23505") {
      if (!constraintName) {
        return true;
      }
      return (
        pgErr.constraint === constraintName ||
        String(pgErr.message ?? "").includes(constraintName)
      );
    }
    current = pgErr.cause;
  }
  return false;
}

export function reconciliationGuidanceForTool(toolName: string): string {
  switch (toolName) {
    case "send_email":
      return "Check your Gmail Sent folder to confirm whether the message was delivered before trying again.";
    case "create_calendar_event":
    case "update_calendar_event":
    case "delete_calendar_event":
      return "Check your Google Calendar to verify the event state before retrying.";
    case "create_task":
    case "complete_task":
    case "delete_task":
      return "Check your Tasks list before retrying this operation.";
    case "start_focus_session":
      return "Check your Focus timer status before starting a new session.";
    case "capture_quick_note":
      return "Check your Notes inbox before capturing this entry again.";
    default:
      return "Verify the target service directly before retrying this action.";
  }
}

export function mapRowToAction(
  row: {
    toolName: string;
    category: string;
    status?: string;
    summary: string;
    detail: Record<string, unknown> | null;
  },
  deduplicated = false
): AgentAction {
  const status: AgentAction["status"] =
    row.status === "ambiguous" || row.status === "in_progress"
      ? "ambiguous"
      : row.status === "failed"
        ? "error"
        : "success";

  const detail = deduplicated
    ? { ...(row.detail ?? {}), deduplicated: true }
    : row.detail ?? undefined;

  return {
    tool: row.toolName,
    category: row.category as AgentActionCategory,
    summary: row.summary,
    status,
    ...(detail ? { detail } : {}),
  };
}

export class AgentExecutionStore {
  async loadHistory(userId: string): Promise<AgentMessage[]> {
    const rows = await db
      .select({
        role: aiChatsTable.role,
        message: aiChatsTable.message,
      })
      .from(aiChatsTable)
      .where(eq(aiChatsTable.userId, userId))
      .orderBy(desc(aiChatsTable.createdAt))
      .limit(HISTORY_LIMIT);

    return rows
      .reverse()
      .filter((row) => row.role === "user" || row.role === "assistant")
      .map((row) => ({
        role: row.role === "assistant" ? "assistant" : "user",
        content: row.message,
      }));
  }

  /**
   * Acquires or resumes a durable agent_runs row atomically inside a Postgres
   * transaction.
   *
   * Intentional separate-request behavior:
   * - Reusing an explicit idempotencyKey returns cached results for completed runs,
   *   resumes partial_success/failed runs, and rejects mismatched prompts (409) or
   *   ambiguous/in_progress runs (409).
   * - Submitting the identical prompt with a NEW idempotencyKey (or omitting one)
   *   after a prior run has already COMPLETED executes as an intentional new request.
   * - Omitting idempotencyKey while an active in_progress, partial_success, or
   *   ambiguous run for the exact same requestHash exists resumes/blocks atomically.
   */
  async beginOrResumeRun(params: {
    userId: string;
    message: string;
    idempotencyKey?: string | undefined;
  }): Promise<BeginRunResult> {
    const normalizedMessage = params.message.trim();
    const requestHash = computeRequestHash(normalizedMessage);

    if (params.idempotencyKey) {
      return db.transaction(async (tx) => {
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtext(${params.userId}), hashtext(${`key:${params.idempotencyKey}`}))`
        );

        const existingRows = await tx
          .select()
          .from(agentRunsTable)
          .where(
            and(
              eq(agentRunsTable.userId, params.userId),
              eq(agentRunsTable.idempotencyKey, params.idempotencyKey!)
            )
          )
          .limit(1);

        const existing = existingRows[0];
        if (!existing) {
          const [created] = await tx
            .insert(agentRunsTable)
            .values({
              userId: params.userId,
              idempotencyKey: params.idempotencyKey!,
              requestHash,
              userMessage: normalizedMessage,
              status: "in_progress",
            })
            .returning();

          return {
            kind: "acquired",
            run: created!,
            priorActions: [],
            resumedFromPartial: false,
          };
        }

        if (existing.requestHash !== requestHash) {
          throw new ConflictError(
            "This idempotency key was already used with a different message.",
            "IDEMPOTENCY_CONFLICT"
          );
        }

        if (existing.status === "completed") {
          const succeededRows = await tx
            .select()
            .from(agentActionExecutionsTable)
            .where(
              and(
                eq(agentActionExecutionsTable.userId, params.userId),
                eq(agentActionExecutionsTable.runId, existing.id),
                eq(agentActionExecutionsTable.status, "succeeded")
              )
            )
            .orderBy(agentActionExecutionsTable.createdAt);

          return {
            kind: "completed",
            run: existing,
            response: existing.assistantResponse ?? "Completed.",
            actions: succeededRows.map((r) => mapRowToAction(r, true)),
          };
        }

        if (existing.status === "ambiguous") {
          throw new ConflictError(
            existing.assistantResponse ||
              "A previous attempt had an uncertain external outcome and cannot be automatically retried. Verify directly before submitting a new request.",
            "AMBIGUOUS_EXECUTION"
          );
        }

        if (existing.status === "in_progress") {
          throw new ConflictError(
            "This request is already in progress. Please wait before retrying.",
            "REQUEST_IN_PROGRESS"
          );
        }

        const [resumed] = await tx
          .update(agentRunsTable)
          .set({ status: "in_progress", errorCode: null })
          .where(
            and(
              eq(agentRunsTable.id, existing.id),
              eq(agentRunsTable.userId, params.userId),
              inArray(agentRunsTable.status, ["partial_success", "failed"])
            )
          )
          .returning();

        const priorActions = await tx
          .select({
            id: agentActionExecutionsTable.id,
            toolName: agentActionExecutionsTable.toolName,
            category: agentActionExecutionsTable.category,
            actionHash: agentActionExecutionsTable.actionHash,
            stepKey: agentActionExecutionsTable.stepKey,
            status: agentActionExecutionsTable.status,
            summary: agentActionExecutionsTable.summary,
            resultData: agentActionExecutionsTable.resultData,
            detail: agentActionExecutionsTable.detail,
            errorMessage: agentActionExecutionsTable.errorMessage,
          })
          .from(agentActionExecutionsTable)
          .where(
            and(
              eq(agentActionExecutionsTable.userId, params.userId),
              eq(agentActionExecutionsTable.runId, existing.id),
              eq(agentActionExecutionsTable.status, "succeeded")
            )
          )
          .orderBy(agentActionExecutionsTable.createdAt);

        return {
          kind: "acquired",
          run: resumed!,
          priorActions,
          resumedFromPartial: existing.status === "partial_success",
        };
      });
    }

    // No explicit idempotency key: serialize per (userId, requestHash) atomically.
    return db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${params.userId}), hashtext(${`req:${requestHash}`}))`
      );

      const windowStart = new Date(Date.now() - AUTO_RECOVERY_WINDOW_MS);
      const recentMatching = await tx
        .select()
        .from(agentRunsTable)
        .where(
          and(
            eq(agentRunsTable.userId, params.userId),
            eq(agentRunsTable.requestHash, requestHash),
            gte(agentRunsTable.createdAt, windowStart),
            inArray(agentRunsTable.status, [
              "in_progress",
              "partial_success",
              "ambiguous",
            ])
          )
        )
        .orderBy(desc(agentRunsTable.createdAt))
        .limit(1);

      const existing = recentMatching[0];
      if (existing) {
        if (existing.status === "in_progress") {
          throw new ConflictError(
            "An identical request is already in progress. Please wait before retrying.",
            "REQUEST_IN_PROGRESS"
          );
        }

        if (existing.status === "ambiguous") {
          throw new ConflictError(
            existing.assistantResponse ||
              "A previous attempt had an uncertain outcome and requires manual verification before sending again.",
            "AMBIGUOUS_EXECUTION"
          );
        }

        const [resumed] = await tx
          .update(agentRunsTable)
          .set({ status: "in_progress", errorCode: null })
          .where(
            and(
              eq(agentRunsTable.id, existing.id),
              eq(agentRunsTable.userId, params.userId),
              eq(agentRunsTable.status, "partial_success")
            )
          )
          .returning();

        const priorActions = await tx
          .select({
            id: agentActionExecutionsTable.id,
            toolName: agentActionExecutionsTable.toolName,
            category: agentActionExecutionsTable.category,
            actionHash: agentActionExecutionsTable.actionHash,
            stepKey: agentActionExecutionsTable.stepKey,
            status: agentActionExecutionsTable.status,
            summary: agentActionExecutionsTable.summary,
            resultData: agentActionExecutionsTable.resultData,
            detail: agentActionExecutionsTable.detail,
            errorMessage: agentActionExecutionsTable.errorMessage,
          })
          .from(agentActionExecutionsTable)
          .where(
            and(
              eq(agentActionExecutionsTable.userId, params.userId),
              eq(agentActionExecutionsTable.runId, existing.id),
              eq(agentActionExecutionsTable.status, "succeeded")
            )
          )
          .orderBy(agentActionExecutionsTable.createdAt);

        return {
          kind: "acquired",
          run: resumed!,
          priorActions,
          resumedFromPartial: true,
        };
      }

      const [created] = await tx
        .insert(agentRunsTable)
        .values({
          userId: params.userId,
          idempotencyKey: `auto:${randomUUID()}`,
          requestHash,
          userMessage: normalizedMessage,
          status: "in_progress",
        })
        .returning();

      return {
        kind: "acquired",
        run: created!,
        priorActions: [],
        resumedFromPartial: false,
      };
    });
  }

  async getExecutionsForRun(
    userId: string,
    runId: string
  ): Promise<StoredToolExecution[]> {
    return db
      .select({
        id: agentActionExecutionsTable.id,
        toolName: agentActionExecutionsTable.toolName,
        category: agentActionExecutionsTable.category,
        actionHash: agentActionExecutionsTable.actionHash,
        stepKey: agentActionExecutionsTable.stepKey,
        status: agentActionExecutionsTable.status,
        summary: agentActionExecutionsTable.summary,
        resultData: agentActionExecutionsTable.resultData,
        detail: agentActionExecutionsTable.detail,
        errorMessage: agentActionExecutionsTable.errorMessage,
      })
      .from(agentActionExecutionsTable)
      .where(
        and(
          eq(agentActionExecutionsTable.userId, userId),
          eq(agentActionExecutionsTable.runId, runId)
        )
      )
      .orderBy(agentActionExecutionsTable.createdAt);
  }

  /**
   * Atomically inspects prior steps and claims an execution lock inside ONE
   * Postgres transaction holding pg_advisory_xact_lock(userId, actionHash),
   * eliminating the SELECT-then-INSERT race condition completely.
   */
  async claimToolExecution(params: {
    runId: string;
    userId: string;
    requestHash: string;
    stepKey: string;
    toolName: string;
    category: AgentActionCategory;
    actionHash: string;
    isSideEffect: boolean;
  }): Promise<ClaimToolResult> {
    const reconciliation = reconciliationGuidanceForTool(params.toolName);

    return db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${params.userId}), hashtext(${params.actionHash}))`
      );

      // 1. Same-run durability check
      const sameRunRows = await tx
        .select()
        .from(agentActionExecutionsTable)
        .where(
          and(
            eq(agentActionExecutionsTable.runId, params.runId),
            eq(agentActionExecutionsTable.userId, params.userId),
            eq(agentActionExecutionsTable.stepKey, params.stepKey)
          )
        )
        .limit(1);

      const existingStep = sameRunRows[0];
      if (existingStep) {
        if (existingStep.status === "succeeded") {
          return {
            kind: "reused",
            action: mapRowToAction(existingStep, true),
            data: existingStep.resultData ?? {},
          };
        }

        if (
          existingStep.status === "in_progress" ||
          existingStep.status === "ambiguous"
        ) {
          return {
            kind: "ambiguous_blocked",
            message: `Previous attempt to execute "${params.toolName}" has an uncertain external outcome and will not be automatically retried. ${reconciliation}`,
            reconciliation,
          };
        }

        // Only definitively safe `failed` rows may be reclaimed automatically
        const [reclaimed] = await tx
          .update(agentActionExecutionsTable)
          .set({
            status: "in_progress",
            errorMessage: null,
            completedAt: null,
          })
          .where(
            and(
              eq(agentActionExecutionsTable.id, existingStep.id),
              eq(agentActionExecutionsTable.status, "failed")
            )
          )
          .returning({ id: agentActionExecutionsTable.id });

        if (!reclaimed) {
          return {
            kind: "concurrent_conflict",
            message: `Action "${params.toolName}" is already in progress and was not duplicated.`,
          };
        }

        return { kind: "execute", executionId: reclaimed.id };
      }

      // 2. Cross-run check scoped strictly to the SAME (userId, requestHash, actionHash)
      if (params.isSideEffect) {
        const recoverySince = new Date(
          Date.now() - CROSS_RUN_RECOVERY_WINDOW_MS
        );

        const sameLogicalRequestRows = await tx
          .select({
            status: agentActionExecutionsTable.status,
            toolName: agentActionExecutionsTable.toolName,
            category: agentActionExecutionsTable.category,
            summary: agentActionExecutionsTable.summary,
            resultData: agentActionExecutionsTable.resultData,
            detail: agentActionExecutionsTable.detail,
            runStatus: agentRunsTable.status,
          })
          .from(agentActionExecutionsTable)
          .innerJoin(
            agentRunsTable,
            eq(agentActionExecutionsTable.runId, agentRunsTable.id)
          )
          .where(
            and(
              eq(agentActionExecutionsTable.userId, params.userId),
              eq(agentActionExecutionsTable.actionHash, params.actionHash),
              eq(agentActionExecutionsTable.isSideEffect, true),
              ne(agentActionExecutionsTable.runId, params.runId),
              eq(agentRunsTable.requestHash, params.requestHash),
              gte(agentActionExecutionsTable.createdAt, recoverySince),
              or(
                inArray(agentActionExecutionsTable.status, [
                  "in_progress",
                  "ambiguous",
                ]),
                and(
                  eq(agentActionExecutionsTable.status, "succeeded"),
                  inArray(agentRunsTable.status, [
                    "in_progress",
                    "partial_success",
                  ])
                )
              )
            )
          )
          .orderBy(desc(agentActionExecutionsTable.createdAt))
          .limit(1);

        const matched = sameLogicalRequestRows[0];
        if (matched) {
          if (matched.status === "succeeded") {
            return {
              kind: "reused",
              action: mapRowToAction(matched, true),
              data: matched.resultData ?? {},
            };
          }

          if (matched.status === "ambiguous") {
            return {
              kind: "ambiguous_blocked",
              message: `A prior attempt for this request has an uncertain external outcome for "${params.toolName}". ${reconciliation}`,
              reconciliation,
            };
          }

          return {
            kind: "concurrent_conflict",
            message: `Action "${params.toolName}" is already executing concurrently for this request and was not duplicated.`,
          };
        }
      }

      // 3. Acquire in-flight row (partial unique index also guards concurrent cross-prompt side effects)
      try {
        const [inserted] = await tx
          .insert(agentActionExecutionsTable)
          .values({
            runId: params.runId,
            userId: params.userId,
            stepKey: params.stepKey,
            toolName: params.toolName,
            category: params.category,
            actionHash: params.actionHash,
            isSideEffect: params.isSideEffect,
            status: "in_progress",
          })
          .returning({ id: agentActionExecutionsTable.id });

        return { kind: "execute", executionId: inserted!.id };
      } catch (error) {
        if (
          isUniqueConstraintError(
            error,
            "agent_actions_inflight_side_effect_uidx"
          )
        ) {
          return {
            kind: "concurrent_conflict",
            message: `Action "${params.toolName}" is already executing in another request and was not duplicated.`,
          };
        }
        if (isUniqueConstraintError(error, "agent_actions_run_step_uidx")) {
          return {
            kind: "concurrent_conflict",
            message: `Action "${params.toolName}" step already claimed in this run.`,
          };
        }
        throw error;
      }
    });
  }

  async markToolSucceeded(params: {
    executionId: string;
    summary: string;
    resultData: Record<string, unknown>;
    detail?: Record<string, unknown> | undefined;
  }): Promise<void> {
    await db
      .update(agentActionExecutionsTable)
      .set({
        status: "succeeded",
        summary: params.summary,
        resultData: params.resultData,
        detail: params.detail ?? null,
        completedAt: new Date(),
      })
      .where(eq(agentActionExecutionsTable.id, params.executionId));
  }

  async markToolFailed(params: {
    executionId: string;
    summary: string;
    errorMessage: string;
  }): Promise<void> {
    await db
      .update(agentActionExecutionsTable)
      .set({
        status: "failed",
        summary: params.summary,
        errorMessage: params.errorMessage,
        completedAt: new Date(),
      })
      .where(
        and(
          eq(agentActionExecutionsTable.id, params.executionId),
          eq(agentActionExecutionsTable.status, "in_progress")
        )
      );
  }

  async markToolAmbiguous(params: {
    executionId: string;
    summary: string;
    errorMessage: string;
    detail?: Record<string, unknown> | undefined;
  }): Promise<void> {
    await db
      .update(agentActionExecutionsTable)
      .set({
        status: "ambiguous",
        summary: params.summary,
        errorMessage: params.errorMessage,
        ...(params.detail ? { detail: params.detail } : {}),
        completedAt: new Date(),
      })
      .where(
        and(
          eq(agentActionExecutionsTable.id, params.executionId),
          inArray(agentActionExecutionsTable.status, ["in_progress", "ambiguous"])
        )
      );
  }

  async completeRun(params: {
    runId: string;
    userId: string;
    userMessage: string;
    assistantResponse: string;
    skipUserChatInsert?: boolean;
  }): Promise<void> {
    const userCreatedAt = new Date();
    const assistantCreatedAt = new Date(userCreatedAt.getTime() + 1);

    await db.transaction(async (tx) => {
      await tx
        .update(agentRunsTable)
        .set({
          status: "completed",
          assistantResponse: params.assistantResponse,
          errorCode: null,
        })
        .where(
          and(
            eq(agentRunsTable.id, params.runId),
            eq(agentRunsTable.userId, params.userId)
          )
        );

      if (params.skipUserChatInsert) {
        await tx.insert(aiChatsTable).values({
          userId: params.userId,
          role: "assistant",
          message: params.assistantResponse,
          createdAt: assistantCreatedAt,
        });
      } else {
        await tx.insert(aiChatsTable).values([
          {
            userId: params.userId,
            role: "user",
            message: params.userMessage,
            createdAt: userCreatedAt,
          },
          {
            userId: params.userId,
            role: "assistant",
            message: params.assistantResponse,
            createdAt: assistantCreatedAt,
          },
        ]);
      }
    });
  }

  async markPartialSuccess(params: {
    runId: string;
    userId: string;
    userMessage: string;
    partialResponse: string;
    errorCode: string;
    skipUserChatInsert?: boolean;
  }): Promise<void> {
    const userCreatedAt = new Date();
    const assistantCreatedAt = new Date(userCreatedAt.getTime() + 1);

    await db.transaction(async (tx) => {
      await tx
        .update(agentRunsTable)
        .set({
          status: "partial_success",
          assistantResponse: params.partialResponse,
          errorCode: params.errorCode,
        })
        .where(
          and(
            eq(agentRunsTable.id, params.runId),
            eq(agentRunsTable.userId, params.userId)
          )
        );

      if (!params.skipUserChatInsert) {
        await tx.insert(aiChatsTable).values([
          {
            userId: params.userId,
            role: "user",
            message: params.userMessage,
            createdAt: userCreatedAt,
          },
          {
            userId: params.userId,
            role: "assistant",
            message: params.partialResponse,
            createdAt: assistantCreatedAt,
          },
        ]);
      }
    });
  }

  async markRunAmbiguous(params: {
    runId: string;
    userId: string;
    userMessage: string;
    assistantResponse: string;
    errorCode: string;
    skipUserChatInsert?: boolean;
  }): Promise<void> {
    const userCreatedAt = new Date();
    const assistantCreatedAt = new Date(userCreatedAt.getTime() + 1);

    await db.transaction(async (tx) => {
      await tx
        .update(agentRunsTable)
        .set({
          status: "ambiguous",
          assistantResponse: params.assistantResponse,
          errorCode: params.errorCode,
        })
        .where(
          and(
            eq(agentRunsTable.id, params.runId),
            eq(agentRunsTable.userId, params.userId)
          )
        );

      if (!params.skipUserChatInsert) {
        await tx.insert(aiChatsTable).values([
          {
            userId: params.userId,
            role: "user",
            message: params.userMessage,
            createdAt: userCreatedAt,
          },
          {
            userId: params.userId,
            role: "assistant",
            message: params.assistantResponse,
            createdAt: assistantCreatedAt,
          },
        ]);
      }
    });
  }

  async markRunFailed(params: {
    runId: string;
    userId: string;
    errorCode: string;
  }): Promise<void> {
    await db
      .update(agentRunsTable)
      .set({
        status: "failed",
        errorCode: params.errorCode,
      })
      .where(
        and(
          eq(agentRunsTable.id, params.runId),
          eq(agentRunsTable.userId, params.userId)
        )
      );
  }
}
