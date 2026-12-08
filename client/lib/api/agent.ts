import { apiFetch } from "./client";

export type AgentActionCategory =
  | "email"
  | "calendar"
  | "search"
  | "tasks"
  | "focus"
  | "finance"
  | "planner";

export interface AgentAction {
  tool: string;
  category: AgentActionCategory;
  summary: string;
  status: "success" | "error" | "ambiguous";
  detail?: Record<string, unknown>;
}

export interface AgentChatResponse {
  response: string;
  actions: AgentAction[];
  partialSuccess?: boolean;
  ambiguous?: boolean;
  deduplicated?: boolean;
  runId?: string;
}

export function sendAgentMessage(message: string, idempotencyKey?: string) {
  return apiFetch<AgentChatResponse>("/agent/chat", {
    method: "POST",
    body: JSON.stringify(
      idempotencyKey ? { message, idempotencyKey } : { message }
    ),
  });
}
