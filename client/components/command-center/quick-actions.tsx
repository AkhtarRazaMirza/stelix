"use client";

import { memo, useMemo } from "react";
import {
  PenSquare,
  CalendarPlus,
  Users,
  Inbox,
  Calendar,
  type LucideIcon,
} from "lucide-react";

export interface QuickAction {
  id: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  onSelect: () => void;
}

interface QuickActionsProps {
  onCompose: () => void;
  onCreateEvent: () => void;
  onScheduleMeeting: () => void;
  onOpenInbox: () => void;
  onOpenCalendar: () => void;
}

export function buildQuickActions({
  onCompose,
  onCreateEvent,
  onScheduleMeeting,
  onOpenInbox,
  onOpenCalendar,
}: QuickActionsProps): QuickAction[] {
  return [
    {
      id: "compose",
      label: "Compose Email",
      hint: "Write a new message",
      icon: PenSquare,
      onSelect: onCompose,
    },
    {
      id: "create-event",
      label: "Create Event",
      hint: "Add to calendar",
      icon: CalendarPlus,
      onSelect: onCreateEvent,
    },
    {
      id: "schedule-meeting",
      label: "Schedule Meeting",
      hint: "Invite attendees",
      icon: Users,
      onSelect: onScheduleMeeting,
    },
    {
      id: "open-inbox",
      label: "Open Inbox",
      hint: "Go to Mail",
      icon: Inbox,
      onSelect: onOpenInbox,
    },
    {
      id: "open-calendar",
      label: "Open Calendar",
      hint: "View schedule",
      icon: Calendar,
      onSelect: onOpenCalendar,
    },
  ];
}

function QuickActionsComponent({
  onCompose,
  onCreateEvent,
  onScheduleMeeting,
  onOpenInbox,
  onOpenCalendar,
}: QuickActionsProps) {
  const actions = useMemo(
    () =>
      buildQuickActions({
        onCompose,
        onCreateEvent,
        onScheduleMeeting,
        onOpenInbox,
        onOpenCalendar,
      }),
    [
      onCompose,
      onCreateEvent,
      onScheduleMeeting,
      onOpenInbox,
      onOpenCalendar,
    ]
  );

  return (
    <section aria-label="Quick actions">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {actions.map((action) => {
          const Icon = action.icon;

          return (
            <button
              key={action.id}
              type="button"
              onClick={action.onSelect}
              className="group flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4 text-left transition-all hover:border-emerald-500/35 hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface-recessed text-muted-foreground transition group-hover:border-emerald-500/30 group-hover:text-emerald-300">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>

              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-foreground">
                  {action.label}
                </span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                  {action.hint}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export const QuickActions = memo(QuickActionsComponent);
