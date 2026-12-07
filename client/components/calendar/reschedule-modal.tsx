"use client";

import { useEffect, useState } from "react";
import { X, Loader2 } from "lucide-react";

import { rescheduleEvent } from "@/lib/api/calendar";
import { ApiError } from "@/lib/api/client";
import type { EventDetail } from "@/types/calendar";
import { toDateTimeLocalValue } from "./calendar-utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBanner } from "@/components/ui/status-banner";

interface RescheduleModalProps {
  event: EventDetail;
  onClose: () => void;
  onRescheduled: () => void;
}

export function RescheduleModal({
  event,
  onClose,
  onRescheduled,
}: RescheduleModalProps) {
  const [start, setStart] = useState(() =>
    toDateTimeLocalValue(new Date(event.startTime))
  );
  const [end, setEnd] = useState(() =>
    toDateTimeLocalValue(new Date(event.endTime))
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !saving) {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, saving]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const startDate = new Date(start);
    const endDate = new Date(end);

    if (
      !Number.isFinite(startDate.getTime()) ||
      !Number.isFinite(endDate.getTime())
    ) {
      setError("Valid start and end times are required.");
      return;
    }

    if (endDate.getTime() <= startDate.getTime()) {
      setError("End time must be after start time.");
      return;
    }

    setSaving(true);
    setError("");

    try {
      await rescheduleEvent({
        eventId: event.id,
        startTime: startDate.toISOString(),
        endTime: endDate.toISOString(),
      });

      onRescheduled();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to reschedule. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="presentation"
      onClick={() => !saving && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Reschedule event"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-border bg-popover shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <h2 className="text-lg font-semibold text-foreground">Reschedule</h2>

          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="space-y-4 p-6">
            {error && <StatusBanner tone="error">{error}</StatusBanner>}

            <p className="truncate text-sm font-medium text-foreground">
              {event.title}
            </p>

            <div className="space-y-1.5">
              <Label htmlFor="reschedule-start">Start</Label>
              <Input
                id="reschedule-start"
                type="datetime-local"
                value={start}
                onChange={(ev) => setStart(ev.target.value)}
                disabled={saving}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reschedule-end">End</Label>
              <Input
                id="reschedule-end"
                type="datetime-local"
                value={end}
                onChange={(ev) => setEnd(ev.target.value)}
                disabled={saving}
              />
            </div>

            <p className="text-xs text-muted-foreground">
              Attendees will be notified of the new time.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-border px-6 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </Button>

            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {saving ? "Saving..." : "Reschedule"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
