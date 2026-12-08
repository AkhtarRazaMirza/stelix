"use client";

import { useState } from "react";
import {
  X,
  MapPin,
  Clock,
  Users,
  Trash2,
  CalendarClock,
  ExternalLink,
  Loader2,
  Plus,
  UserPlus,
} from "lucide-react";

import { deleteEvent, updateEvent } from "@/lib/api/calendar";
import { ApiError } from "@/lib/api/client";
import type { CalendarAttendee, EventDetail } from "@/types/calendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBanner } from "@/components/ui/status-banner";

interface EventDetailsProps {
  event: EventDetail;
  onClose: () => void;
  onReschedule: (event: EventDetail) => void;
  onDeleted: () => void;
  onUpdated?: (event: EventDetail) => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatRange(start: string, end: string): string {
  const startDate = new Date(start);
  const endDate = new Date(end);

  if (!Number.isFinite(startDate.getTime())) {
    return "";
  }

  const datePart = startDate.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const startTime = startDate.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });

  const endTime = Number.isFinite(endDate.getTime())
    ? endDate.toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

  return `${datePart} · ${startTime}${endTime ? ` – ${endTime}` : ""}`;
}

export function EventDetails({
  event,
  onClose,
  onReschedule,
  onDeleted,
  onUpdated,
}: EventDetailsProps) {
  const [deleting, setDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState("");
  const [attendees, setAttendees] = useState<CalendarAttendee[]>(
    event.attendees
  );
  const [newAttendee, setNewAttendee] = useState("");
  const [savingAttendees, setSavingAttendees] = useState(false);

  async function handleDelete() {
    setDeleting(true);
    setError("");

    try {
      await deleteEvent(event.id);
      onDeleted();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to delete this event."
      );
      setDeleting(false);
    }
  }

  async function persistAttendees(emails: string[]) {
    setSavingAttendees(true);
    setError("");

    try {
      const { event: updated } = await updateEvent(event.id, {
        attendees: emails,
      });
      setAttendees(updated.attendees);
      onUpdated?.(updated);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Failed to update attendees."
      );
    } finally {
      setSavingAttendees(false);
    }
  }

  async function handleAddAttendee() {
    const email = newAttendee.trim().toLowerCase();

    if (!EMAIL_PATTERN.test(email)) {
      setError("Enter a valid email address.");
      return;
    }

    if (attendees.some((a) => a.email.toLowerCase() === email)) {
      setError("That attendee is already invited.");
      return;
    }

    const emails = [...attendees.map((a) => a.email), email];
    setNewAttendee("");
    await persistAttendees(emails);
  }

  async function handleRemoveAttendee(target: string) {
    const emails = attendees
      .map((a) => a.email)
      .filter((email) => email.toLowerCase() !== target.toLowerCase());
    await persistAttendees(emails);
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-4 border-b border-border p-5">
        <h2 className="text-lg font-semibold text-foreground">{event.title}</h2>

        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          onClick={onClose}
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5 text-sm">
        {error && <StatusBanner tone="error">{error}</StatusBanner>}

        <div className="flex items-start gap-3 text-foreground/90">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>{formatRange(event.startTime, event.endTime)}</span>
        </div>

        {event.location && (
          <div className="flex items-start gap-3 text-foreground/90">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>{event.location}</span>
          </div>
        )}

        {event.description && (
          <p className="whitespace-pre-wrap text-muted-foreground">
            {event.description}
          </p>
        )}

        <div>
          <div className="mb-2 flex items-center gap-2 text-foreground/90">
            <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <span>Attendees ({attendees.length})</span>
            {savingAttendees && (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
            )}
          </div>

          {attendees.length > 0 && (
            <ul className="space-y-1.5">
              {attendees.map((attendee) => (
                <li
                  key={attendee.email}
                  className="flex items-center justify-between gap-2 text-muted-foreground"
                >
                  <span className="truncate">
                    {attendee.displayName || attendee.email}
                  </span>

                  <span className="flex shrink-0 items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      {attendee.responseStatus}
                    </span>
                    {!attendee.organizer && (
                      <button
                        type="button"
                        onClick={() => handleRemoveAttendee(attendee.email)}
                        disabled={savingAttendees}
                        aria-label={`Remove ${attendee.email}`}
                        className="rounded p-1 text-muted-foreground transition hover:bg-red-500/15 hover:text-red-300 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-3 flex items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-recessed text-muted-foreground">
              <UserPlus className="h-4 w-4" aria-hidden="true" />
            </span>
            <Input
              type="email"
              value={newAttendee}
              onChange={(e) => setNewAttendee(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleAddAttendee();
                }
              }}
              placeholder="Add attendee by email"
              disabled={savingAttendees}
              aria-label="Add attendee by email"
              className="flex-1"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleAddAttendee()}
              disabled={savingAttendees || newAttendee.trim().length === 0}
              aria-label="Add attendee"
            >
              <Plus className="h-4 w-4" />
              Add
            </Button>
          </div>
        </div>

        {event.htmlLink && (
          <a
            href={event.htmlLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-sm font-medium text-emerald-300 hover:underline"
          >
            Open in Google Calendar
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border p-4">
        {confirmingDelete ? (
          <>
            <span className="mr-auto text-sm text-muted-foreground">
              Delete this event?
            </span>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setConfirmingDelete(false)}
              disabled={deleting}
            >
              Cancel
            </Button>

            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={handleDelete}
              disabled={deleting}
            >
              {deleting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
              Confirm Delete
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onReschedule(event)}
            >
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
              Reschedule
            </Button>

            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => setConfirmingDelete(true)}
              disabled={deleting}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Delete
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
