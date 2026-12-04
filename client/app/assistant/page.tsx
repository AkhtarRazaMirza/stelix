"use client";

import { useEffect, useState } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { sendMessage } from "@/lib/api/assistant";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

export default function AssistantPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  // Prefill from ?prompt= (e.g. dashboard quick-actions). Runs once on mount so
  // it never overwrites text the user types. Reading search params here (rather
  // than useSearchParams) keeps this page statically rendered with no Suspense
  // boundary required.
  useEffect(() => {
    const prompt = new URLSearchParams(window.location.search).get("prompt");
    if (prompt) {
      // Intentional setState-in-effect: reading the URL param post-hydration
      // avoids the hydration mismatch a lazy initializer would cause, and only
      // fills an empty field so manual input is never overwritten.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setInput((current) => (current.length === 0 ? prompt : current));
    }
  }, []);

  async function handleSend() {
    if (!input.trim()) return;

    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: input,
    };

    setMessages((prev) => [...prev, userMessage]);

    const prompt = input;
    setInput("");
    setLoading(true);

    try {
      const data = await sendMessage(prompt);

      const assistantMessage: Message = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: data.response,
      };

      setMessages((prev) => [
        ...prev,
        assistantMessage,
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: "Something went wrong. Please try again.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AppShell>
      <div className="space-y-8">
        <PageHeader
          title="AI Assistant"
          description="Use natural language to manage email and calendar."
        />

        <div className="flex h-[calc(100vh-13rem)] min-h-[420px] flex-col rounded-xl border border-border bg-card">
          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
            {messages.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Try:
                <br />
                • Show my emails
                <br />
                • Show my events
              </p>
            )}

            {messages.map((message) => (
              <div
                key={message.id}
                className={`max-w-[85%] rounded-xl p-4 ${message.role === "user"
                  ? "ml-auto bg-primary text-primary-foreground"
                  : "bg-muted text-foreground"
                  }`}
              >
                {message.content}
              </div>
            ))}

            {loading && (
              <div className="rounded-xl bg-muted p-4 text-muted-foreground">
                Thinking...
              </div>
            )}
          </div>

          <div className="border-t border-border p-3 sm:p-4">
            <div className="flex min-w-0 gap-2 sm:gap-3">
              <input
                value={input}
                onChange={(e) =>
                  setInput(e.target.value)
                }
                aria-label="Ask Stelix"
                placeholder="Ask Stelix..."
                className="min-w-0 flex-1 rounded-lg border border-border bg-background/80 px-4 py-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-emerald-500/40"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
              />

              <button
                onClick={handleSend}
                disabled={loading || !input.trim()}
                className="shrink-0 rounded-lg bg-primary px-4 py-3 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
              >
                Send
              </button>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}