"use client";

import { Paperclip, Reply } from "lucide-react";
import type { EmailDetail } from "@/types/gmail";
import { Button } from "@/components/ui/button";

interface EmailViewerProps {
  email: EmailDetail;
  onReply: (email: EmailDetail) => void;
}

function formatFullDate(value: string): string {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function EmailViewer({ email, onReply }: EmailViewerProps) {
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-border p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="min-w-0 flex-1 text-lg font-semibold text-foreground sm:text-xl">
            {email.subject || "(no subject)"}
          </h2>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onReply(email)}
          >
            <Reply className="h-4 w-4" aria-hidden="true" />
            Reply
          </Button>
        </div>

        <div className="mt-4 space-y-1 text-sm">
          <p className="break-words text-foreground/90">
            <span className="text-muted-foreground">From: </span>
            {email.from}
          </p>

          {email.to && (
            <p className="break-words text-foreground/90">
              <span className="text-muted-foreground">To: </span>
              {email.to}
            </p>
          )}

          <p className="text-xs text-muted-foreground">
            {formatFullDate(email.receivedAt)}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5 sm:p-6">
        {email.htmlBody ? (
          <iframe
            title="Email message content"
            sandbox=""
            referrerPolicy="no-referrer"
            srcDoc={email.htmlBody}
            className="h-full min-h-[24rem] w-full rounded-lg border border-border bg-white"
          />
        ) : (
          <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-foreground/90">
            {email.body || "(no content)"}
          </pre>
        )}

        {email.attachments.length > 0 && (
          <div className="mt-6 border-t border-border pt-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Attachments ({email.attachments.length})
            </p>

            <ul className="space-y-1.5">
              {email.attachments.map((attachment) => (
                <li
                  key={attachment.attachmentId}
                  className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-recessed px-3 py-1.5 text-xs text-foreground"
                >
                  <Paperclip className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  <span>{attachment.filename}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
