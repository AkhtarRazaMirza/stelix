"use client";

import { useCallback, useRef, useState } from "react";

import { sendAgentMessage } from "@/lib/api/agent";
import { ApiError } from "@/lib/api/client";
import type { ChatMessage } from "@/components/agent/types";

function createId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
}

interface UseAgentChat {
  messages: ChatMessage[];
  loading: boolean;
  send: (message: string) => Promise<void>;
  reset: () => void;
}

/**
 * Shared agent chat state. Used by both the full /agent page and the inline
 * Command Center AI panel so there is a single chat implementation.
 */
export function useAgentChat(): UseAgentChat {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const failedAttemptRef = useRef<{ prompt: string; key: string } | null>(null);

  const send = useCallback(
    async (message: string) => {
      const trimmed = message.trim();
      if (trimmed.length === 0 || loading) {
        return;
      }

      // Reuse the same idempotencyKey when retrying the immediately preceding
      // failed/partial prompt so completed side effects are never duplicated.
      const reusable = failedAttemptRef.current;
      const idempotencyKey =
        reusable && reusable.prompt === trimmed ? reusable.key : createId();

      const userMessage: ChatMessage = {
        id: createId(),
        role: "user",
        content: trimmed,
      };

      setMessages((prev) => [...prev, userMessage]);
      setLoading(true);

      try {
        const result = await sendAgentMessage(trimmed, idempotencyKey);

        if (result.ambiguous) {
          failedAttemptRef.current = null;
        } else if (result.partialSuccess) {
          failedAttemptRef.current = { prompt: trimmed, key: idempotencyKey };
        } else {
          failedAttemptRef.current = null;
        }

        setMessages((prev) => [
          ...prev,
          {
            id: createId(),
            role: "assistant",
            content: result.response,
            actions: result.actions,
            partialSuccess: Boolean(result.partialSuccess || result.ambiguous),
          },
        ]);
      } catch (error) {
        failedAttemptRef.current = { prompt: trimmed, key: idempotencyKey };

        const content =
          error instanceof ApiError
            ? error.message
            : "Something went wrong. Please try again.";

        setMessages((prev) => [
          ...prev,
          {
            id: createId(),
            role: "assistant",
            content,
            error: true,
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [loading]
  );

  const reset = useCallback(() => {
    failedAttemptRef.current = null;
    setMessages([]);
  }, []);

  return { messages, loading, send, reset };
}
