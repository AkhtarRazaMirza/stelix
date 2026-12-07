import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "groq-sdk/resources/chat/completions";

import { getGroqClient } from "../config/ai.js";
import { logger } from "../config/logger.js";
import { AppError, IntegrationNotConnectedError } from "../errors/app.errors.js";
import { GmailService } from "../services/gmail.service.js";
import { CalendarService } from "../services/calendar.service.js";
import { ProductivityService } from "../services/productivity/productivity.service.js";

import { createGmailTools } from "./tools/gmail.tool.js";
import { createCalendarTools } from "./tools/calendar.tool.js";
import { createSearchTool } from "./tools/search.tool.js";
import { createProductivityTools } from "./tools/productivity.tool.js";
import { ToolArgumentError } from "./tools/tool-helpers.js";
import {
  AgentExecutionStore,
  computeActionHash,
  mapRowToAction,
  reconciliationGuidanceForTool,
  type StoredToolExecution,
} from "./agent-execution.store.js";

import type {
  AgentAction,
  AgentResponse,
  ToolDefinition,
  ToolExecutionResult,
} from "./agent.types.js";

const MODEL = "openai/gpt-oss-20b";
/** Max LLM round-trips per request — bounds latency and cost for multi-step. */
const MAX_ITERATIONS = 5;

export interface AgentChatOptions {
  idempotencyKey?: string | undefined;
}

class AmbiguousExecutionStopError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AmbiguousExecutionStopError";
  }
}

function systemPrompt(priorActions: StoredToolExecution[]): string {
  const now = new Date();
  const base = `You are Stelix, an AI productivity operating system assistant that manages the user's Gmail, Google Calendar, tasks, focus sessions, budgets, habits, and notes through tools.

Current date and time: ${now.toISOString()} (${now.toLocaleString()}).

Guidelines:
- Understand the user's intent and use the provided tools to actually perform actions. Do not claim an action is done unless a tool confirmed it.
- For multi-step requests (e.g. "schedule a meeting with John and email him" or "check my overdue tasks and start focus"), call the necessary tools in sequence.
- Resolve relative dates ("tomorrow", "next Thursday at 3pm") into absolute ISO 8601 date-times using the current date above before calling calendar or task tools.
- When scheduling with attendees, include their email addresses so invitations are sent.
- Ask for explicit user confirmation before destructive operations (such as deleting tasks or cancelling events) or sending external emails if the user did not explicitly request sending right away.
- If a required detail is genuinely missing (e.g. no recipient for an email), ask the user a brief clarifying question instead of guessing.
- Keep final replies concise, friendly, and confirm what was done. Do not invent data that no tool returned.`;

  if (priorActions.length === 0) {
    return base;
  }

  const completedSummary = priorActions
    .map(
      (action) =>
        `- ${action.toolName}: ${action.summary} (result: ${JSON.stringify(action.resultData ?? {})})`
    )
    .join("\n");

  return `${base}

CRITICAL RECOVERY NOTICE:
The following action(s) already SUCCEEDED in an interrupted attempt of this exact request. Do NOT re-execute these already-completed side effects; summarize their results accurately or continue only with remaining unexecuted steps:
${completedSummary}`;
}

function buildPartialSuccessMessage(succeededActions: AgentAction[]): string {
  const summaries = succeededActions.map((a) => a.summary).join("; ");
  const plural = succeededActions.length === 1 ? "" : "s";
  const pronoun = succeededActions.length === 1 ? "It was" : "They were";
  return `Completed ${succeededActions.length} action${plural} (${summaries}), but the AI summary step was interrupted before a final reply could be generated. ${pronoun} executed safely and will not be duplicated if you retry.`;
}

function buildAmbiguousOutcomeMessage(actions: AgentAction[]): string {
  const ambiguous = actions.filter((a) => a.status === "ambiguous");
  const succeeded = actions.filter((a) => a.status === "success");
  const ambiguousSummary = ambiguous.map((a) => a.summary).join(" ");
  const prefix =
    succeeded.length > 0
      ? `Completed ${succeeded.length} action${succeeded.length === 1 ? "" : "s"} (${succeeded.map((a) => a.summary).join("; ")}), however another action ended in an uncertain state. `
      : "An external action ended in an uncertain state and was not retried automatically to prevent duplicates. ";
  return `${prefix}${ambiguousSummary}`.trim();
}

export class AgentService {
  private readonly tools: ToolDefinition[];
  private readonly toolMap: Map<string, ToolDefinition>;
  private readonly toolSchemas: ChatCompletionTool[];

  constructor(
    gmailService: GmailService = new GmailService(),
    calendarService: CalendarService = new CalendarService(),
    productivityService: ProductivityService = new ProductivityService(),
    private readonly executionStore: AgentExecutionStore = new AgentExecutionStore()
  ) {
    this.tools = [
      ...createGmailTools(gmailService),
      ...createCalendarTools(calendarService),
      createSearchTool(gmailService, calendarService),
      ...createProductivityTools(productivityService),
    ];
    this.toolMap = new Map(this.tools.map((tool) => [tool.name, tool]));
    this.toolSchemas = this.tools.map((tool) => tool.schema);
  }

  async chat(
    userId: string,
    message: string,
    options: AgentChatOptions = {}
  ): Promise<AgentResponse> {
    logger.info("Agent request received", {
      userId,
      messageLength: message.length,
    });

    const begin = await this.executionStore.beginOrResumeRun({
      userId,
      message,
      ...(options.idempotencyKey
        ? { idempotencyKey: options.idempotencyKey }
        : {}),
    });

    if (begin.kind === "completed") {
      logger.info("Agent request served from idempotent cache", {
        userId,
        runId: begin.run.id,
        actionCount: begin.actions.length,
      });
      return {
        response: begin.response,
        actions: begin.actions,
        deduplicated: true,
        runId: begin.run.id,
      };
    }

    const { run, priorActions, resumedFromPartial } = begin;
    const history = await this.executionStore.loadHistory(userId);

    const messages: ChatCompletionMessageParam[] = [
      { role: "system", content: systemPrompt(priorActions) },
      ...history.map(
        (entry): ChatCompletionMessageParam => ({
          role: entry.role,
          content: entry.content,
        })
      ),
      { role: "user", content: message },
    ];

    const actions: AgentAction[] = [];
    const stepCounts = new Map<string, number>();

    let response: string;
    try {
      response = await this.runLoop(
        userId,
        run.id,
        run.requestHash,
        messages,
        actions,
        stepCounts
      );
    } catch (error) {
      if (error instanceof IntegrationNotConnectedError) {
        response = error.message;
      } else {
        let durableRows: StoredToolExecution[] = [];
        try {
          durableRows = await this.executionStore.getExecutionsForRun(
            userId,
            run.id
          );
        } catch {
          durableRows = [];
        }

        const mergedActions = this.mergeActions(durableRows, actions);
        const ambiguousActions = mergedActions.filter(
          (a) => a.status === "ambiguous"
        );
        const succeededActions = mergedActions.filter(
          (a) => a.status === "success"
        );

        if (
          error instanceof AmbiguousExecutionStopError ||
          ambiguousActions.length > 0
        ) {
          const ambiguousResponse = buildAmbiguousOutcomeMessage(mergedActions);
          try {
            await this.executionStore.markRunAmbiguous({
              runId: run.id,
              userId,
              userMessage: message,
              assistantResponse: ambiguousResponse,
              errorCode: "AMBIGUOUS_EXECUTION",
              skipUserChatInsert: resumedFromPartial,
            });
          } catch (persistErr) {
            logger.error("Failed to persist ambiguous run state", {
              userId,
              runId: run.id,
              error:
                persistErr instanceof Error ? persistErr.message : "Unknown error",
            });
          }

          logger.warn("Agent stopped with ambiguous outcome (fail-closed)", {
            userId,
            runId: run.id,
            ambiguousCount: ambiguousActions.length,
            succeededCount: succeededActions.length,
          });

          return {
            response: ambiguousResponse,
            actions: mergedActions,
            ambiguous: true,
            ...(succeededActions.length > 0 ? { partialSuccess: true } : {}),
            ...(resumedFromPartial ? { deduplicated: true } : {}),
            runId: run.id,
          };
        }

        const errorCode =
          error instanceof AppError ? error.code : "AI_SERVICE_ERROR";

        if (succeededActions.length > 0) {
          const partialResponse = buildPartialSuccessMessage(succeededActions);
          await this.executionStore.markPartialSuccess({
            runId: run.id,
            userId,
            userMessage: message,
            partialResponse,
            errorCode,
            skipUserChatInsert: resumedFromPartial,
          });

          logger.warn("Agent returned partial success after LLM failure", {
            userId,
            runId: run.id,
            errorCode,
            completedActionCount: succeededActions.length,
          });

          return {
            response: partialResponse,
            actions: mergedActions,
            partialSuccess: true,
            ...(resumedFromPartial ? { deduplicated: true } : {}),
            runId: run.id,
          };
        }

        await this.executionStore.markRunFailed({
          runId: run.id,
          userId,
          errorCode,
        });

        if (error instanceof AppError) {
          logger.warn("Agent request failed with application error", {
            userId,
            runId: run.id,
            code: error.code,
            statusCode: error.statusCode,
          });
          throw error;
        }

        logger.error("Agent request failed", {
          userId,
          runId: run.id,
          error: error instanceof Error ? error.message : "Unknown error",
        });
        throw new AppError(
          "AI service is temporarily unavailable. Please try again.",
          503,
          "AI_SERVICE_ERROR"
        );
      }
    }

    const durableRows = await this.executionStore.getExecutionsForRun(
      userId,
      run.id
    );
    const finalActions = this.mergeActions(durableRows, actions);

    await this.executionStore.completeRun({
      runId: run.id,
      userId,
      userMessage: message,
      assistantResponse: response,
      skipUserChatInsert: resumedFromPartial,
    });

    logger.info("Agent request completed", {
      userId,
      runId: run.id,
      actionCount: finalActions.length,
    });

    return {
      response,
      actions: finalActions,
      ...(resumedFromPartial ? { deduplicated: true } : {}),
      runId: run.id,
    };
  }

  private mergeActions(
    durableRows: StoredToolExecution[],
    turnActions: AgentAction[]
  ): AgentAction[] {
    const succeededOrAmbiguous = durableRows.filter(
      (r) => r.status === "succeeded" || r.status === "ambiguous"
    );
    if (succeededOrAmbiguous.length === 0) {
      return turnActions;
    }
    if (turnActions.length === 0) {
      return succeededOrAmbiguous.map((row) => mapRowToAction(row, true));
    }
    const seen = new Set(turnActions.map((a) => `${a.tool}:${a.summary}`));
    const missingPrior = succeededOrAmbiguous
      .map((row) => mapRowToAction(row, true))
      .filter((a) => !seen.has(`${a.tool}:${a.summary}`));

    return [...missingPrior, ...turnActions];
  }

  private async runLoop(
    userId: string,
    runId: string,
    requestHash: string,
    messages: ChatCompletionMessageParam[],
    actions: AgentAction[],
    stepCounts: Map<string, number>
  ): Promise<string> {
    const groq = getGroqClient();

    for (let iteration = 0; iteration < MAX_ITERATIONS; iteration += 1) {
      const completion = await groq.chat.completions.create({
        model: MODEL,
        messages,
        tools: this.toolSchemas,
        tool_choice: "auto",
        temperature: 0.2,
      });

      const choice = completion.choices?.[0]?.message;
      if (!choice) {
        return "I couldn't generate a response. Please try again.";
      }

      const toolCalls = choice.tool_calls ?? [];

      if (toolCalls.length === 0) {
        return (
          choice.content?.trim() ||
          "Done. Let me know if there's anything else."
        );
      }

      messages.push({
        role: "assistant",
        content: choice.content ?? "",
        tool_calls: toolCalls,
      });

      const results = await Promise.all(
        toolCalls.map((call) =>
          this.executeToolCall(userId, runId, requestHash, call, actions, stepCounts)
        )
      );

      // Fail closed immediately without giving the LLM another iteration to
      // repeat or guess around an ambiguous external execution.
      if (results.some((r) => r.ambiguous)) {
        throw new AmbiguousExecutionStopError(
          "Halted agent loop after ambiguous tool outcome."
        );
      }

      for (const result of results) {
        messages.push({
          role: "tool",
          tool_call_id: result.toolCallId,
          content: result.content,
        });
      }
    }

    const finalCompletion = await groq.chat.completions.create({
      model: MODEL,
      messages,
      temperature: 0.2,
    });

    return (
      finalCompletion.choices?.[0]?.message?.content?.trim() ||
      "I completed the available steps. Let me know if you'd like to continue."
    );
  }

  private async executeToolCall(
    userId: string,
    runId: string,
    requestHash: string,
    call: { id: string; function: { name: string; arguments: string } },
    actions: AgentAction[],
    stepCounts: Map<string, number>
  ): Promise<{ toolCallId: string; content: string; ambiguous?: boolean }> {
    const toolName = call.function.name;
    const tool = this.toolMap.get(toolName);

    if (!tool) {
      logger.warn("Agent requested unknown tool", { userId, runId, toolName });
      return {
        toolCallId: call.id,
        content: JSON.stringify({
          status: "error",
          error: `Unknown tool "${toolName}".`,
        }),
      };
    }

    let args: Record<string, unknown>;
    try {
      args = this.parseArguments(call.function.arguments);
    } catch {
      return {
        toolCallId: call.id,
        content: JSON.stringify({
          status: "error",
          error: "Tool arguments were not valid JSON.",
        }),
      };
    }

    const actionHash = computeActionHash(toolName, args);
    const occurrence = stepCounts.get(actionHash) ?? 0;
    stepCounts.set(actionHash, occurrence + 1);
    const stepKey = `${toolName}:${actionHash}:${occurrence}`;
    const isSideEffect = Boolean(tool.sideEffect);

    const claim = await this.executionStore.claimToolExecution({
      runId,
      userId,
      requestHash,
      stepKey,
      toolName,
      category: tool.category,
      actionHash,
      isSideEffect,
    });

    if (claim.kind === "reused") {
      logger.info("Reusing previously succeeded agent action", {
        userId,
        runId,
        toolName,
      });
      actions.push(claim.action);
      return {
        toolCallId: call.id,
        content: JSON.stringify({
          status: "success",
          deduplicated: true,
          ...claim.data,
        }),
      };
    }

    if (claim.kind === "ambiguous_blocked") {
      logger.warn("Blocked execution on ambiguous/in-flight prior step", {
        userId,
        runId,
        toolName,
      });
      actions.push({
        tool: toolName,
        category: tool.category,
        summary: claim.message,
        status: "ambiguous",
        detail: { ambiguous: true, reconciliation: claim.reconciliation },
      });
      return {
        toolCallId: call.id,
        ambiguous: true,
        content: JSON.stringify({
          status: "ambiguous",
          error: claim.message,
        }),
      };
    }

    if (claim.kind === "concurrent_conflict") {
      logger.warn("Blocked concurrent duplicate agent tool execution", {
        userId,
        runId,
        toolName,
      });
      actions.push({
        tool: toolName,
        category: tool.category,
        summary: claim.message,
        status: "error",
      });
      return {
        toolCallId: call.id,
        content: JSON.stringify({
          status: "error",
          error: claim.message,
        }),
      };
    }

    const { executionId } = claim;

    // Step 1: Isolate external provider execution errors from ledger persistence
    let result: ToolExecutionResult;
    try {
      logger.info("Agent executing tool", { userId, runId, toolName });
      // userId comes strictly from authenticated request — never model arguments.
      result = await tool.execute(userId, args);
    } catch (execError) {
      if (this.isDefinitePreExecutionFailure(execError, isSideEffect)) {
        const message = this.toolErrorMessage(execError);
        await this.markToolFailedSafely(executionId, message, message);
        logger.warn("Agent tool failed before external side effect", {
          userId,
          runId,
          toolName,
          error: message,
        });
        actions.push({
          tool: toolName,
          category: tool.category,
          summary: message,
          status: "error",
        });
        return {
          toolCallId: call.id,
          content: JSON.stringify({ status: "error", error: message }),
        };
      }

      // Timeout, network loss, 5xx, or unknown provider error on side-effecting tool:
      // treat as AMBIGUOUS and fail closed — NEVER mark failed / reclaimable!
      const reconciliation = reconciliationGuidanceForTool(toolName);
      const causeLabel = this.safeCauseLabel(execError);
      const message = `Action "${toolName}" could not be confirmed (${causeLabel}) and was not automatically retried. ${reconciliation}`;

      await this.markToolAmbiguousSafely(executionId, message, message, {
        ambiguous: true,
        reconciliation,
      });

      logger.error("Agent side-effect tool ended with ambiguous outcome", {
        userId,
        runId,
        toolName,
        causeLabel,
      });

      actions.push({
        tool: toolName,
        category: tool.category,
        summary: message,
        status: "ambiguous",
        detail: { ambiguous: true, reconciliation },
      });

      return {
        toolCallId: call.id,
        ambiguous: true,
        content: JSON.stringify({ status: "ambiguous", error: message }),
      };
    }

    // Step 2: Persist provider-confirmed result separately from tool.execute() catch.
    if (result.status === "success") {
      try {
        await this.executionStore.markToolSucceeded({
          executionId,
          summary: result.summary,
          resultData: result.data,
          ...(result.detail ? { detail: result.detail } : {}),
        });
      } catch (ledgerError) {
        // Provider confirmed success, but Postgres ledger persistence failed.
        // NEVER overwrite as `failed` — preserve in_progress / ambiguous so retries fail closed!
        const reconciliation = reconciliationGuidanceForTool(toolName);
        const message = `The provider accepted "${toolName}", but recording the confirmation failed; automatic retry is blocked to prevent duplicate execution. ${reconciliation}`;

        logger.error(
          "Provider confirmed success but markToolSucceeded failed; preserving ambiguous state",
          {
            userId,
            runId,
            toolName,
            executionId,
            error:
              ledgerError instanceof Error
                ? ledgerError.message
                : "Unknown ledger error",
          }
        );

        await this.markToolAmbiguousSafely(executionId, message, message, {
          ambiguous: true,
          ledgerPersistenceFailed: true,
          reconciliation,
        });

        actions.push({
          tool: toolName,
          category: tool.category,
          summary: message,
          status: "ambiguous",
          detail: {
            ...(result.detail ?? {}),
            ambiguous: true,
            ledgerPersistenceFailed: true,
            reconciliation,
          },
        });

        return {
          toolCallId: call.id,
          ambiguous: true,
          content: JSON.stringify({ status: "ambiguous", error: message }),
        };
      }
    } else {
      await this.markToolFailedSafely(
        executionId,
        result.summary,
        result.summary
      );
    }

    actions.push({
      tool: toolName,
      category: result.category,
      summary: result.summary,
      status: result.status,
      ...(result.detail ? { detail: result.detail } : {}),
    });

    return {
      toolCallId: call.id,
      content: JSON.stringify({ status: result.status, ...result.data }),
    };
  }

  private async markToolFailedSafely(
    executionId: string,
    summary: string,
    errorMessage: string
  ): Promise<void> {
    try {
      await this.executionStore.markToolFailed({
        executionId,
        summary,
        errorMessage,
      });
    } catch (error) {
      logger.warn("Could not mark tool failed in ledger", {
        executionId,
        error: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }

  private async markToolAmbiguousSafely(
    executionId: string,
    summary: string,
    errorMessage: string,
    detail?: Record<string, unknown>
  ): Promise<void> {
    try {
      await this.executionStore.markToolAmbiguous({
        executionId,
        summary,
        errorMessage,
        ...(detail ? { detail } : {}),
      });
    } catch (error) {
      // Failing closed relies on the prior `in_progress` row remaining locked if
      // the DB itself is unreachable during error recording.
      logger.warn("Could not transition ledger row to ambiguous; row remains in_progress", {
        executionId,
        error: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }

  private isDefinitePreExecutionFailure(
    error: unknown,
    isSideEffect: boolean
  ): boolean {
    if (!isSideEffect) {
      return true;
    }
    if (error instanceof ToolArgumentError) {
      return true;
    }
    if (error instanceof IntegrationNotConnectedError) {
      return true;
    }
    if (
      error instanceof AppError &&
      error.statusCode >= 400 &&
      error.statusCode < 500
    ) {
      return true;
    }
    return false;
  }

  private safeCauseLabel(error: unknown): string {
    const msg = error instanceof Error ? error.message.toLowerCase() : "";
    if (msg.includes("timeout") || msg.includes("timed out") || msg.includes("etimedout")) {
      return "request timed out";
    }
    if (msg.includes("econnreset") || msg.includes("econnrefused") || msg.includes("network")) {
      return "connection interrupted";
    }
    return "upstream error";
  }

  private parseArguments(raw: string): Record<string, unknown> {
    if (!raw || raw.trim().length === 0) {
      return {};
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("Arguments must be a JSON object.");
    }
    return parsed as Record<string, unknown>;
  }

  private toolErrorMessage(error: unknown): string {
    if (error instanceof ToolArgumentError) {
      return error.message;
    }
    if (error instanceof IntegrationNotConnectedError) {
      return error.message;
    }
    if (error instanceof AppError) {
      return error.message;
    }
    return "That action could not be completed. Please try again.";
  }
}
