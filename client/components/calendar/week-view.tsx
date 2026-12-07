"use client";

import type { EventSummary } from "@/types/calendar";
import {
  addDays,
  eventsForDay,
  isSameDay,
  startOfWeek,
  timeLabel,
} from "./calendar-utils";

interface WeekViewProps {
  cursor: Date;
  events: EventSummary[];
  onSelectEvent: (eventId: string) => void;
}

export function WeekView({ cursor, events, onSelectEvent }: WeekViewProps) {
  const weekStart = startOfWeek(cursor);
  const days = Array.from({ length: 7 }, (_, index) =>
    addDays(weekStart, index)
  );
  const today = new Date();

  return (
    <div className="overflow-x-auto pb-1">
      <div className="grid min-w-[680px] grid-cols-7 gap-2">
        {days.map((day) => {
          const dayEvents = eventsForDay(events, day);
          const isToday = isSameDay(day, today);

          return (
            <div
              key={day.toISOString()}
              className={`min-h-[320px] rounded-xl border p-2.5 ${
                isToday
                  ? "border-emerald-500/35 bg-emerald-500/[0.04]"
                  : "border-border bg-card"
              }`}
            >
              <div className="mb-2 text-center">
                <p className="text-xs text-muted-foreground">
                  {day.toLocaleDateString(undefined, { weekday: "short" })}
                </p>
                <p
                  className={`mt-0.5 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${
                    isToday
                      ? "bg-primary font-semibold text-primary-foreground"
                      : "text-foreground/90"
                  }`}
                >
                  {day.getDate()}
                </p>
              </div>

              <div className="space-y-1.5">
                {dayEvents.map((event) => (
                  <button
                    key={event.id}
                    type="button"
                    onClick={() => onSelectEvent(event.id)}
                    className="block w-full rounded-lg border border-emerald-500/20 bg-emerald-500/12 p-2 text-left transition hover:bg-emerald-500/22 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <p className="truncate text-xs font-medium text-emerald-100">
                      {event.title}
                    </p>
                    <p className="text-[11px] text-emerald-200/80">
                      {timeLabel(event.startTime)}
                    </p>
                  </button>
                ))}

                {dayEvents.length === 0 && (
                  <p className="px-1 text-center text-[11px] text-muted-foreground">
                    —
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
