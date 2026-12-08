import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

import { usersTable } from "./user.js";

export const aiChatsTable = pgTable(
  "ai_chats",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),

    role: text("role").notNull(),

    message: text("message").notNull(),

    createdAt: timestamp("created_at")
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("ai_chats_user_id_idx").on(table.userId),
  ]
);

/**
 * Durable ledger for an AI Agent invocation. Ensures duplicate retries with the
 * same idempotency key or concurrent in-flight runs fail closed cleanly and
 * preserves partial-success state when a downstream LLM call fails after tools run.
 */
export const agentRunsTable = pgTable(
  "agent_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    idempotencyKey: text("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    userMessage: text("user_message").notNull(),
    status: text("status").notNull().default("in_progress"),
    assistantResponse: text("assistant_response"),
    errorCode: text("error_code"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("agent_runs_user_idempotency_uidx").on(
      table.userId,
      table.idempotencyKey
    ),
    index("agent_runs_user_hash_created_idx").on(
      table.userId,
      table.requestHash,
      table.createdAt
    ),
  ]
);

/**
 * Durable per-tool execution record persisted immediately before and after
 * each tool invocation, independently of final LLM summary generation.
 */
export const agentActionExecutionsTable = pgTable(
  "agent_action_executions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => agentRunsTable.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    stepKey: text("step_key").notNull(),
    toolName: text("tool_name").notNull(),
    category: text("category").notNull(),
    actionHash: text("action_hash").notNull(),
    isSideEffect: boolean("is_side_effect").notNull().default(true),
    status: text("status").notNull().default("in_progress"),
    summary: text("summary").notNull().default(""),
    resultData: jsonb("result_data").$type<Record<string, unknown>>(),
    detail: jsonb("detail").$type<Record<string, unknown>>(),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("agent_actions_run_step_uidx").on(table.runId, table.stepKey),
    // Database-level mutex preventing two concurrent requests for the same user
    // from executing the exact same side-effecting tool simultaneously.
    uniqueIndex("agent_actions_inflight_side_effect_uidx")
      .on(table.userId, table.actionHash)
      .where(sql`status = 'in_progress' AND is_side_effect = true`),
    index("agent_actions_user_hash_created_idx").on(
      table.userId,
      table.actionHash,
      table.createdAt
    ),
  ]
);
