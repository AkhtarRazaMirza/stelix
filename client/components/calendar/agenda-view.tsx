"use client";

import { Clock, Users } from "lucide-react";
import type { EventSummary } from "@/types/calendar";
import { timeLabel } from "./calendar-utils";

interface AgendaViewProps {
  events: EventSummary[];
  onSelectEvent: (eventId: string) => void;
}

function dayKey(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return "Undated";
  }
  return date.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export function AgendaView({ events, onSelectEvent }: AgendaViewProps) {
  const sorted = [...events].sort(
    (a, b) =>
      new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
  );

  const groups = new Map<string, EventSummary[]>();
  for (const event of sorted) {
    const key = dayKey(event.startTime);
    const list = groups.get(key) ?? [];
    list.push(event);
    groups.set(key, list);
  }

  return (
    <div className="space-y-6">
      {Array.from(groups.entries()).map(([day, dayEvents]) => (
        <div key={day}>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {day}
          </h3>

          <div className="space-y-2">
            {dayEvents.map((event) => (
              <button
                key={event.id}
                type="button"
                onClick={() => onSelectEvent(event.id)}
                className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-4 text-left transition hover:border-emerald-500/30 hover:bg-muted/40 sm:flex-nowrap sm:gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="w-16 shrink-0 text-sm font-medium tabular-nums text-muted-foreground">
                  {timeLabel(event.startTime)}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-foreground">
                    {event.title}
                  </p>
                  {event.location && (
                    <p className="truncate text-xs text-muted-foreground">
                      {event.location}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {timeLabel(event.startTime)} – {timeLabel(event.endTime)}
                  </span>

                  {event.attendeeCount > 0 && (
                    <span className="flex items-center gap-1">
                      <Users className="h-3 w-3" aria-hidden="true" />
                      {event.attendeeCount}
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
