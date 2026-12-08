"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, X } from "lucide-react";

import { sendEmail } from "@/lib/api/gmail";
import { ApiError } from "@/lib/api/client";
import type { SendEmailInput } from "@/types/gmail";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBanner } from "@/components/ui/status-banner";

interface ComposeEmailModalProps {
  initialTo?: string;
  initialSubject?: string;
  onClose: () => void;
  onSent: () => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ComposeEmailModal({
  initialTo = "",
  initialSubject = "",
  onClose,
  onSent,
}: ComposeEmailModalProps) {
  const router = useRouter();
  const [form, setForm] = useState<SendEmailInput>({
    to: initialTo,
    subject: initialSubject,
    body: "",
  });

  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [needsGmailConnect, setNeedsGmailConnect] = useState(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !sending) {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, sending]);

  function update(field: keyof SendEmailInput, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setNeedsGmailConnect(false);

    if (!EMAIL_PATTERN.test(form.to.trim())) {
      setError("Enter a valid recipient email address.");
      return;
    }

    if (form.subject.trim().length === 0) {
      setError("Subject is required.");
      return;
    }

    if (form.body.trim().length === 0) {
      setError("Message body is required.");
      return;
    }

    setSending(true);
    setError("");

    try {
      await sendEmail({
        to: form.to.trim(),
        subject: form.subject.trim(),
        body: form.body,
      });

      onSent();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (
          err.code === "INTEGRATION_NOT_CONNECTED" ||
          err.code === "INTEGRATION_RECONNECT_REQUIRED" ||
          err.code === "INTEGRATION_SCOPE_MISSING" ||
          err.message.toLowerCase().includes("not connected")
        ) {
          setNeedsGmailConnect(true);
        }
        setError(err.message);
      } else {
        setError("Failed to send email. Please try again.");
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="presentation"
      onClick={() => !sending && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="New Message"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-popover shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <h2 className="text-lg font-semibold text-foreground">New Message</h2>

          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            onClick={onClose}
            disabled={sending}
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form onSubmit={handleSend}>
          <div className="space-y-4 p-6">
            {error && (
              <StatusBanner
                tone="error"
                action={
                  needsGmailConnect ? (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => {
                        onClose();
                        router.push("/settings");
                      }}
                    >
                      Connect Gmail
                    </Button>
                  ) : undefined
                }
              >
                {error}
              </StatusBanner>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="compose-to">To</Label>
              <Input
                id="compose-to"
                value={form.to}
                onChange={(event) => update("to", event.target.value)}
                placeholder="recipient@example.com"
                type="email"
                disabled={sending}
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="compose-subject">Subject</Label>
              <Input
                id="compose-subject"
                value={form.subject}
                onChange={(event) => update("subject", event.target.value)}
                placeholder="Subject"
                disabled={sending}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="compose-body">Message</Label>
              <Textarea
                id="compose-body"
                value={form.body}
                onChange={(event) => update("body", event.target.value)}
                placeholder="Write your message..."
                rows={9}
                disabled={sending}
                className="min-h-[200px]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-border px-6 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={sending}
            >
              Cancel
            </Button>

            <Button type="submit" disabled={sending}>
              {sending && <Loader2 className="h-4 w-4 animate-spin" />}
              {sending ? "Sending..." : "Send"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
