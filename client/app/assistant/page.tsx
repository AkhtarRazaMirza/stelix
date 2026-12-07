"use client";

import { useEffect, useState } from "react";
import { ArrowUp, Loader2, Sparkles } from "lucide-react";

import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { sendMessage } from "@/lib/api/assistant";
import { ApiError } from "@/lib/api/client";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  error?: boolean;
};

const SUGGESTIONS = [
  "Show my recent emails",
  "What is on my calendar today?",
  "Summarize my pending tasks",
];

export default function AssistantPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const prompt = new URLSearchParams(window.location.search).get("prompt");
    if (prompt) {
      // Intentional post-hydration prefill from query param without Suspense gate
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setInput((current) => (current.length === 0 ? prompt : current));
    }
  }, []);

  async function handleSend(overridePrompt?: string) {
    const prompt = (overridePrompt ?? input).trim();
    if (!prompt || loading) return;

    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: prompt,
    };

    setMessages((prev) => [...prev, userMessage]);
    if (!overridePrompt) setInput("");
    setLoading(true);

    try {
      const data = await sendMessage(prompt);
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: data.response,
        },
      ]);
    } catch (error) {
      const content =
        error instanceof ApiError
          ? error.message
          : "Something went wrong. Please try again.";
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content,
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto flex h-[calc(100dvh-7.5rem)] max-w-3xl flex-col gap-5">
        <PageHeader
          title="AI Assistant"
          description="Use natural language to manage email, calendar, and productivity."
        />

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.35)]">
          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-10 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/12 text-emerald-300">
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                </span>
                <h2 className="mt-4 text-base font-semibold text-foreground">
                  How can I help today?
                </h2>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                  Ask about your inbox, upcoming meetings, or daily agenda.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => handleSend(s)}
                      className="rounded-full border border-border bg-surface-recessed px-3 py-1.5 text-xs text-muted-foreground transition hover:border-emerald-500/35 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message) => (
                <div
                  key={message.id}
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap ${
                    message.role === "user"
                      ? "ml-auto rounded-br-sm border border-emerald-400/20 bg-primary text-primary-foreground"
                      : message.error
                        ? "rounded-tl-sm border border-red-500/25 bg-red-500/[0.08] text-red-200"
                        : "rounded-tl-sm border border-border bg-surface-recessed text-foreground"
                  }`}
                >
                  {message.content}
                </div>
              ))
            )}

            {loading && (
              <div
                role="status"
                aria-label="Assistant is thinking"
                className="inline-flex items-center gap-2 rounded-2xl rounded-tl-sm border border-border bg-surface-recessed px-4 py-3 text-sm text-muted-foreground"
              >
                <Loader2 className="h-4 w-4 animate-spin text-emerald-300" />
                Thinking...
              </div>
            )}
          </div>

          <div className="border-t border-border p-3 sm:p-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="flex min-w-0 items-center gap-2 rounded-xl border border-input bg-surface-recessed px-3 py-2 transition focus-within:border-emerald-500/50 focus-within:ring-2 focus-within:ring-ring/40"
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                aria-label="Ask Stelix"
                placeholder="Ask Stelix..."
                className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-subtle-foreground"
              />

              <Button
                type="submit"
                size="icon-sm"
                disabled={loading || !input.trim()}
                aria-label="Send message"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowUp className="h-4 w-4" />
                )}
              </Button>
            </form>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
