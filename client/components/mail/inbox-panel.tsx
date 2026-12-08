"use client";

import { memo } from "react";
import type { EmailSummary } from "@/types/gmail";

interface InboxPanelProps {
  emails: EmailSummary[];
  selectedId: string | null;
  onSelect: (email: EmailSummary) => void;
}

function senderName(from: string): string {
  const match = from.match(/^(.*?)</);
  const name = match ? match[1].trim().replace(/^"|"$/g, "") : from;
  return name.length > 0 ? name : from;
}

function formatDate(value: string): string {
  const date = new Date(value);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();

  return sameDay
    ? date.toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
      })
    : date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      });
}

function InboxPanelComponent({
  emails,
  selectedId,
  onSelect,
}: InboxPanelProps) {
  return (
    <div className="divide-y divide-border/70">
      {emails.map((email) => {
        const active = email.id === selectedId;

        return (
          <button
            key={email.id}
            type="button"
            onClick={() => onSelect(email)}
            aria-current={active ? "true" : undefined}
            className={`flex w-full flex-col gap-1 px-4 py-3.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${
              active
                ? "border-l-2 border-l-emerald-400 bg-emerald-500/10"
                : "hover:bg-muted/40"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                {!email.isRead && (
                  <span
                    className="h-2 w-2 shrink-0 rounded-full bg-emerald-400"
                    aria-label="Unread"
                  />
                )}

                <span
                  className={`truncate text-sm ${
                    email.isRead
                      ? "text-muted-foreground"
                      : "font-semibold text-foreground"
                  }`}
                >
                  {senderName(email.from)}
                </span>
              </div>

              <span className="shrink-0 text-xs text-muted-foreground">
                {formatDate(email.receivedAt)}
              </span>
            </div>

            <span
              className={`truncate text-sm ${
                email.isRead ? "text-foreground/80" : "font-medium text-foreground"
              }`}
            >
              {email.subject || "(no subject)"}
            </span>

            <span className="truncate text-xs text-muted-foreground">
              {email.snippet}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export const InboxPanel = memo(InboxPanelComponent);
