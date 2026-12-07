"use client";

import type { EventSummary } from "@/types/calendar";
import {
  addDays,
  eventsForDay,
  isSameDay,
  startOfMonthGrid,
  timeLabel,
} from "./calendar-utils";

interface MonthViewProps {
  cursor: Date;
  events: EventSummary[];
  onSelectEvent: (eventId: string) => void;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function MonthView({ cursor, events, onSelectEvent }: MonthViewProps) {
  const gridStart = startOfMonthGrid(cursor);
  const days = Array.from({ length: 42 }, (_, index) =>
    addDays(gridStart, index)
  );
  const today = new Date();

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <div className="min-w-[640px]">
        <div className="grid grid-cols-7 border-b border-border bg-muted/30">
          {WEEKDAYS.map((day) => (
            <div
              key={day}
              className="px-2 py-2 text-center text-xs font-medium text-muted-foreground"
            >
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {days.map((day) => {
            const dayEvents = eventsForDay(events, day);
            const inMonth = day.getMonth() === cursor.getMonth();
            const isToday = isSameDay(day, today);

            return (
              <div
                key={day.toISOString()}
                className={`min-h-[96px] border-r border-b border-border/60 p-1.5 ${
                  inMonth ? "bg-background/60" : "bg-background/25"
                }`}
              >
                <div
                  className={`mb-1 text-xs ${
                    isToday
                      ? "inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground"
                      : inMonth
                        ? "text-foreground/90"
                        : "text-muted-foreground"
                  }`}
                >
                  {day.getDate()}
                </div>

                <div className="space-y-1">
                  {dayEvents.slice(0, 3).map((event) => (
                    <button
                      key={event.id}
                      type="button"
                      onClick={() => onSelectEvent(event.id)}
                      className="block w-full truncate rounded bg-emerald-500/15 px-1.5 py-0.5 text-left text-[11px] text-emerald-200 transition hover:bg-emerald-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {timeLabel(event.startTime)} {event.title}
                    </button>
                  ))}

                  {dayEvents.length > 3 && (
                    <p className="px-1 text-[11px] text-muted-foreground">
                      +{dayEvents.length - 3} more
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
