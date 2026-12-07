"use client";

import { memo } from "react";
import { Mail, ArrowRight } from "lucide-react";

import type { EmailSummary } from "@/types/gmail";
import { WidgetCard } from "./widget-card";
import { CommandCenterEmptyState } from "./empty-state";
import { CommandCenterErrorState } from "./error-state";
import { WidgetSkeleton } from "./loading-state";
import type { SectionStatus } from "@/lib/api/command-center";
import { senderName, inboxTime } from "./utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface InboxWidgetProps {
  status: SectionStatus;
  emails: EmailSummary[];
  unreadCount: number;
  onViewAll: () => void;
  onConnect: () => void;
  onRetry?: () => void;
}

const MAX_VISIBLE = 6;

function InboxWidgetComponent({
  status,
  emails,
  unreadCount,
  onViewAll,
  onConnect,
  onRetry,
}: InboxWidgetProps) {
  const visible = emails.slice(0, MAX_VISIBLE);

  return (
    <WidgetCard
      title="Inbox"
      icon={Mail}
      badge={
        unreadCount > 0 ? (
          <Badge variant="info">{unreadCount} unread</Badge>
        ) : null
      }
      action={
        status === "connected" && emails.length > 0 ? (
          <button
            type="button"
            onClick={onViewAll}
            className="flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-muted-foreground transition hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            View all
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        ) : null
      }
      className="min-h-[20rem]"
    >
      {status === "loading" ? (
        <WidgetSkeleton rows={5} />
      ) : status === "not-connected" ? (
        <div className="p-5">
          <CommandCenterEmptyState
            icon={Mail}
            title="No connected Gmail account"
            description="Connect Gmail in Settings to view recent messages and unread counts."
            compact
          >
            <Button size="sm" onClick={onConnect}>
              Connect Gmail
            </Button>
          </CommandCenterEmptyState>
        </div>
      ) : status === "reconnect-required" ? (
        <div className="p-5">
          <CommandCenterErrorState
            title="Gmail needs reconnection"
            description="Your Gmail authorization expired or was revoked. Reconnect in Settings to restore your inbox."
            actionLabel="Reconnect Gmail"
            onAction={onConnect}
            compact
          />
        </div>
      ) : status === "error" ? (
        <div className="p-5">
          <CommandCenterErrorState
            title="Unable to load inbox"
            description="Gmail is temporarily unavailable. Check your connection or try again."
            onRetry={onRetry}
            compact
          />
        </div>
      ) : visible.length === 0 ? (
        <div className="p-5">
          <CommandCenterEmptyState
            icon={Mail}
            title="No recent emails"
            description="Your inbox is all caught up."
            compact
          />
        </div>
      ) : (
        <ul className="divide-y divide-border/60">
          {visible.map((email) => (
            <li key={email.id}>
              <button
                type="button"
                onClick={onViewAll}
                className="flex w-full flex-col gap-1 px-5 py-3 text-left transition hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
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
                  </span>

                  <span className="shrink-0 text-xs text-muted-foreground">
                    {inboxTime(email.receivedAt)}
                  </span>
                </div>

                <span
                  className={`truncate text-sm ${
                    email.isRead ? "text-muted-foreground" : "text-foreground"
                  }`}
                >
                  {email.subject || "(no subject)"}
                </span>

                <span className="truncate text-xs text-subtle-foreground">
                  {email.snippet}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </WidgetCard>
  );
}

export const InboxWidget = memo(InboxWidgetComponent);
