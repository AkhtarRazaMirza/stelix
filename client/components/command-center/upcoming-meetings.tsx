"use client";

import { memo } from "react";
import { Clock3, Users } from "lucide-react";

import type { EventSummary } from "@/types/calendar";
import { WidgetCard } from "./widget-card";
import { CommandCenterEmptyState } from "./empty-state";
import { relativeCountdown, dayAndTime } from "./utils";

interface UpcomingMeetingsProps {
  events: EventSummary[];
  onSelectEvent: (eventId: string) => void;
}

const MAX_VISIBLE = 4;

function isImminent(startTime: string): boolean {
  const diff = new Date(startTime).getTime() - Date.now();
  return diff > 0 && diff <= 15 * 60_000;
}

function UpcomingMeetingsComponent({
  events,
  onSelectEvent,
}: UpcomingMeetingsProps) {
  const visible = events.slice(0, MAX_VISIBLE);

  return (
    <WidgetCard title="Upcoming Meetings" icon={Clock3} className="min-h-[12rem]">
      {visible.length === 0 ? (
        <div className="p-5">
          <CommandCenterEmptyState
            icon={Clock3}
            title="No upcoming meetings"
            description="Your schedule is clear ahead."
            compact
          />
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
          {visible.map((event) => {
            const imminent = isImminent(event.startTime);

            return (
              <li key={event.id}>
                <button
                  type="button"
                  onClick={() => onSelectEvent(event.id)}
                  className={`flex w-full flex-col gap-1.5 rounded-xl border p-4 text-left transition hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    imminent
                      ? "border-emerald-500/35 bg-emerald-500/[0.07]"
                      : "border-border/70 bg-surface-recessed hover:border-emerald-500/30"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="truncate text-sm font-medium text-foreground">
                      {event.title}
                    </span>
                  </div>

                  <span
                    className={`text-sm font-semibold ${
                      imminent ? "text-emerald-300" : "text-foreground/85"
                    }`}
                  >
                    Starts {relativeCountdown(event.startTime)}
                  </span>

                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span>{dayAndTime(event.startTime)}</span>

                    {event.attendeeCount > 0 && (
                      <span className="flex items-center gap-1">
                        <Users className="h-3 w-3" aria-hidden="true" />
                        {event.attendeeCount} attendee
                        {event.attendeeCount === 1 ? "" : "s"}
                      </span>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </WidgetCard>
  );
}

export const UpcomingMeetings = memo(UpcomingMeetingsComponent);
