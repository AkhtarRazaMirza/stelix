"use client";

import { Sparkles } from "lucide-react";

import type { ChatMessage } from "./types";
import { MessageList } from "./message-list";
import { MessageInput } from "./message-input";

const EXAMPLE_PROMPTS = [
  "Send an email to john@example.com saying I'll be 10 minutes late",
  "Schedule a meeting tomorrow at 3 PM",
  "Find emails from Sarah",
  "What meetings do I have this week?",
];

interface ChatInterfaceProps {
  messages: ChatMessage[];
  loading: boolean;
  onSend: (message: string) => void;
  /** Renders without an outer card border — for embedding inside another card. */
  embedded?: boolean;
  className?: string;
}

export function ChatInterface({
  messages,
  loading,
  onSend,
  embedded = false,
  className = "",
}: ChatInterfaceProps) {
  const empty = messages.length === 0;

  return (
    <div
      className={`flex flex-col ${
        embedded
          ? ""
          : "rounded-2xl border border-border bg-card"
      } ${className}`}
    >
      <div className="flex-1 overflow-y-auto p-4">
        {empty ? (
          <div className="flex h-full flex-col items-center justify-center px-4 py-10 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-300">
              <Sparkles className="h-5 w-5" />
            </span>

            <h3 className="mt-4 text-base font-semibold text-foreground">
              Ask Stelix anything
            </h3>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">
              Control your email, calendar, tasks, focus, and finances with natural language. Try one of
              these:
            </p>

            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {EXAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => onSend(prompt)}
                  disabled={loading}
                  className="rounded-full border border-border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground transition hover:border-emerald-500/30 hover:text-foreground disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <MessageList messages={messages} loading={loading} />
        )}
      </div>

      <div className="border-t border-border p-3">
        <MessageInput onSend={onSend} disabled={loading} />
      </div>
    </div>
  );
}
