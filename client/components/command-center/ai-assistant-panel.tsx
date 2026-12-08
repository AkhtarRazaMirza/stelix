"use client";

import { useCallback } from "react";
import { Sparkles, RotateCcw } from "lucide-react";

import { useAgentChat } from "@/hooks/use-agent-chat";
import { MessageList } from "@/components/agent/message-list";
import { MessageInput } from "@/components/agent/message-input";
import { Button } from "@/components/ui/button";

const EXAMPLE_PROMPTS = [
  "Give me today's productivity summary",
  "Create a high-priority task to review Q4 budget",
  "Send an email to John",
  "Schedule a meeting tomorrow at 3 PM",
];

interface AiAssistantPanelProps {
  onActionsCompleted?: () => void;
}

export function AiAssistantPanel({
  onActionsCompleted,
}: AiAssistantPanelProps) {
  const { messages, loading, send, reset } = useAgentChat();
  const active = messages.length > 0;

  const handleSend = useCallback(
    async (prompt: string) => {
      await send(prompt);
      onActionsCompleted?.();
    },
    [send, onActionsCompleted]
  );

  return (
    <section
      aria-label="AI assistant"
      className="relative flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.35)]"
    >
      <div className="flex items-center gap-2.5 border-b border-border/70 px-5 py-3.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-500/25 bg-emerald-500/12 text-emerald-300">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        </span>

        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">Ask Stelix</h2>
          <p className="truncate text-xs text-muted-foreground">
            Natural language for email, calendar &amp; productivity.
          </p>
        </div>

        {active && (
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={reset}
            aria-label="Start a new conversation"
            className="ml-auto"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            New
          </Button>
        )}
      </div>

      {active ? (
        <div className="max-h-96 flex-1 overflow-y-auto p-4">
          <MessageList messages={messages} loading={loading} compact />
        </div>
      ) : (
        <div className="p-5">
          <p className="text-sm text-muted-foreground">
            Try one of these to get started:
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            {EXAMPLE_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => handleSend(prompt)}
                disabled={loading}
                className="rounded-full border border-border bg-surface-recessed px-3 py-1.5 text-left text-xs text-muted-foreground transition hover:border-emerald-500/35 hover:text-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="border-t border-border/70 p-3">
        <MessageInput onSend={handleSend} disabled={loading} />
      </div>
    </section>
  );
}
