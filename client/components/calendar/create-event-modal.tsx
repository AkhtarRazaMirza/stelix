"use client";

import { useEffect, useState } from "react";
import { X, Loader2 } from "lucide-react";

import { createEvent, inviteAttendees } from "@/lib/api/calendar";
import { ApiError } from "@/lib/api/client";
import type { CreateEventInput } from "@/types/calendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBanner } from "@/components/ui/status-banner";

interface CreateEventModalProps {
  defaultStart: string;
  defaultEnd: string;
  onClose: () => void;
  onCreated: () => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface FormState {
  title: string;
  description: string;
  location: string;
  start: string;
  end: string;
  attendees: string;
}

function parseAttendees(raw: string): string[] {
  return raw
    .split(/[,\s]+/)
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

export function CreateEventModal({
  defaultStart,
  defaultEnd,
  onClose,
  onCreated,
}: CreateEventModalProps) {
  const [form, setForm] = useState<FormState>({
    title: "",
    description: "",
    location: "",
    start: defaultStart,
    end: defaultEnd,
    attendees: "",
  });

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

  function update(field: keyof FormState, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (form.title.trim().length === 0) {
      setError("Title is required.");
      return;
    }

    const start = new Date(form.start);
    const end = new Date(form.end);

    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
      setError("Valid start and end times are required.");
      return;
    }

    if (end.getTime() <= start.getTime()) {
      setError("End time must be after start time.");
      return;
    }

    const attendees = parseAttendees(form.attendees);
    const invalid = attendees.filter((email) => !EMAIL_PATTERN.test(email));

    if (invalid.length > 0) {
      setError(`Invalid attendee email: ${invalid[0]}`);
      return;
    }

    const payload: CreateEventInput = {
      title: form.title.trim(),
      description: form.description.trim() || undefined,
      location: form.location.trim() || undefined,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      attendees: attendees.length > 0 ? attendees : undefined,
    };

    setSaving(true);
    setError("");

    try {
      if (attendees.length > 0) {
        await inviteAttendees(payload);
      } else {
        await createEvent(payload);
      }

      onCreated();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to create event. Please try again."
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
        aria-label="New Event"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-popover shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <h2 className="text-lg font-semibold text-foreground">New Event</h2>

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

            <div className="space-y-1.5">
              <Label htmlFor="google-event-title">Event title</Label>
              <Input
                id="google-event-title"
                value={form.title}
                onChange={(event) => update("title", event.target.value)}
                placeholder="Event title"
                disabled={saving}
                autoFocus
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="google-event-start">Start</Label>
                <Input
                  id="google-event-start"
                  type="datetime-local"
                  value={form.start}
                  onChange={(event) => update("start", event.target.value)}
                  disabled={saving}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="google-event-end">End</Label>
                <Input
                  id="google-event-end"
                  type="datetime-local"
                  value={form.end}
                  onChange={(event) => update("end", event.target.value)}
                  disabled={saving}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="google-event-location">Location</Label>
              <Input
                id="google-event-location"
                value={form.location}
                onChange={(event) => update("location", event.target.value)}
                placeholder="Location (optional)"
                disabled={saving}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="google-event-attendees">Attendees</Label>
              <Input
                id="google-event-attendees"
                value={form.attendees}
                onChange={(event) => update("attendees", event.target.value)}
                placeholder="Attendees (comma separated emails)"
                disabled={saving}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="google-event-desc">Description</Label>
              <Textarea
                id="google-event-desc"
                value={form.description}
                onChange={(event) => update("description", event.target.value)}
                placeholder="Description (optional)"
                rows={3}
                disabled={saving}
              />
            </div>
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
              {saving ? "Saving..." : "Create Event"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
