"use client";

import { memo, useMemo } from "react";
import { Calendar, ArrowRight, MapPin } from "lucide-react";

import type { EventSummary } from "@/types/calendar";
import { WidgetCard } from "./widget-card";
import { CommandCenterEmptyState } from "./empty-state";
import { CommandCenterErrorState } from "./error-state";
import { WidgetSkeleton } from "./loading-state";
import type { SectionStatus } from "@/lib/api/command-center";
import { clockTime } from "./utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface CalendarWidgetProps {
  status: SectionStatus;
  events: EventSummary[];
  todayCount: number;
  onSelectEvent: (eventId: string) => void;
  onViewAll: () => void;
  onConnect: () => void;
  onRetry?: () => void;
}

function isToday(value: string): boolean {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return false;
  }
  return date.toDateString() === new Date().toDateString();
}

function eventStatus(startTime: string, endTime: string): "ended" | "live" | "upcoming" {
  const now = Date.now();
  const start = new Date(startTime).getTime();
  const end = new Date(endTime).getTime();
  if (Number.isFinite(end) && end < now) {
    return "ended";
  }
  if (Number.isFinite(start) && start <= now) {
    return "live";
  }
  return "upcoming";
}

const MAX_VISIBLE = 5;

function CalendarWidgetComponent({
  status,
  events,
  todayCount,
  onSelectEvent,
  onViewAll,
  onConnect,
  onRetry,
}: CalendarWidgetProps) {
  const todayEvents = useMemo(
    () =>
      events
        .filter((event) => isToday(event.startTime))
        .sort(
          (a, b) =>
            new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
        )
        .slice(0, MAX_VISIBLE),
    [events]
  );

  return (
    <WidgetCard
      title="Today"
      icon={Calendar}
      badge={
        <Badge variant="outline">
          {todayCount} meeting{todayCount === 1 ? "" : "s"}
        </Badge>
      }
      action={
        status === "connected" ? (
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
        <WidgetSkeleton rows={4} />
      ) : status === "not-connected" ? (
        <div className="p-5">
          <CommandCenterEmptyState
            icon={Calendar}
            title="No calendar connected"
            description="Connect Google Calendar in Settings to see today's schedule."
            compact
          >
            <Button size="sm" onClick={onConnect}>
              Connect Calendar
            </Button>
          </CommandCenterEmptyState>
        </div>
      ) : status === "reconnect-required" ? (
        <div className="p-5">
          <CommandCenterErrorState
            title="Calendar needs reconnection"
            description="Your Google Calendar authorization expired or was revoked. Reconnect to view today's schedule."
            actionLabel="Reconnect Calendar"
            onAction={onConnect}
            compact
          />
        </div>
      ) : status === "error" ? (
        <div className="p-5">
          <CommandCenterErrorState
            title="Unable to load calendar"
            description="Google Calendar is temporarily unavailable."
            onRetry={onRetry}
            compact
          />
        </div>
      ) : todayEvents.length === 0 ? (
        <div className="p-5">
          <CommandCenterEmptyState
            icon={Calendar}
            title="Nothing scheduled today"
            description="Enjoy the open calendar."
            compact
          />
        </div>
      ) : (
        <ul className="space-y-2 p-3">
          {todayEvents.map((event) => {
            const phase = eventStatus(event.startTime, event.endTime);
            const live = phase === "live";
            const ended = phase === "ended";

            return (
              <li key={event.id}>
                <button
                  type="button"
                  onClick={() => onSelectEvent(event.id)}
                  className="flex w-full items-stretch gap-3 rounded-xl border border-border/70 bg-surface-recessed p-3 text-left transition hover:border-emerald-500/30 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    className={`w-1 shrink-0 rounded-full ${
                      live
                        ? "bg-emerald-400"
                        : ended
                          ? "bg-muted-foreground/30"
                          : "bg-emerald-500/45"
                    }`}
                    aria-hidden="true"
                  />

                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span
                        className={`truncate text-sm font-medium ${
                          ended ? "text-muted-foreground" : "text-foreground"
                        }`}
                      >
                        {event.title}
                      </span>

                      {live && (
                        <Badge variant="success" className="text-[10px] uppercase">
                          Now
                        </Badge>
                      )}
                    </span>

                    <span className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                      <span>
                        {clockTime(event.startTime)} – {clockTime(event.endTime)}
                      </span>

                      {event.location && (
                        <span className="flex min-w-0 items-center gap-1">
                          <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{event.location}</span>
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </WidgetCard>
  );
}

export const CalendarWidget = memo(CalendarWidgetComponent);
