"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bookmark,
  Bot,
  Calendar,
  CalendarPlus,
  CheckSquare,
  CloudSun,
  Flame,
  Inbox,
  LayoutDashboard,
  Mail,
  NotebookPen,
  PenSquare,
  Settings,
  Sparkles,
  Timer,
  Users,
  Wallet,
} from "lucide-react";

import dynamic from "next/dynamic";

import { AppShell } from "@/components/layout/app-shell";
import { toDateTimeLocalValue } from "@/components/calendar/calendar-utils";

import { CommandBar } from "@/components/command-center/command-bar";
import { QuickActions } from "@/components/command-center/quick-actions";
import { InboxWidget } from "@/components/command-center/inbox-widget";
import { CalendarWidget } from "@/components/command-center/calendar-widget";
import { UpcomingMeetings } from "@/components/command-center/upcoming-meetings";
import { ProductivitySummary } from "@/components/command-center/productivity-summary";
import { ActivityFeed } from "@/components/command-center/activity-feed";
import { AiAssistantPanel } from "@/components/command-center/ai-assistant-panel";
import type { CommandItem } from "@/components/command-center/command-palette";

const ComposeEmailModal = dynamic(
  () => import("@/components/mail/compose-email-modal").then((m) => m.ComposeEmailModal),
  { ssr: false }
);
const CreateEventModal = dynamic(
  () => import("@/components/calendar/create-event-modal").then((m) => m.CreateEventModal),
  { ssr: false }
);
const EventDetails = dynamic(
  () => import("@/components/calendar/event-details").then((m) => m.EventDetails),
  { ssr: false }
);
const RescheduleModal = dynamic(
  () => import("@/components/calendar/reschedule-modal").then((m) => m.RescheduleModal),
  { ssr: false }
);
const CommandPalette = dynamic(
  () => import("@/components/command-center/command-palette").then((m) => m.CommandPalette),
  { ssr: false }
);

import { useCommandCenter } from "@/hooks/use-command-center";
import { getEvent } from "@/lib/api/calendar";
import { ApiError } from "@/lib/api/client";
import type { EventDetail } from "@/types/calendar";
import { toast } from "sonner";

function greetingForHour(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export default function CommandCenterPage() {
  const router = useRouter();
  const {
    integrations,
    integrationsReady,
    inbox,
    sent,
    calendar,
    metrics,
    refreshing,
    refresh,
  } = useCommandCenter();

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createWithAttendees, setCreateWithAttendees] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<EventDetail | null>(null);
  const [rescheduleEvent, setRescheduleEvent] = useState<EventDetail | null>(
    null
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && selectedEvent) {
        event.preventDefault();
        setSelectedEvent(null);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }

      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const typing =
        target?.isContentEditable ||
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT";

      const overlayOpen =
        paletteOpen || composeOpen || createOpen || selectedEvent !== null;

      if (typing || overlayOpen) {
        return;
      }

      const key = event.key.toLowerCase();
      if (key === "c") {
        event.preventDefault();
        setComposeOpen(true);
      } else if (key === "m") {
        event.preventDefault();
        setCreateWithAttendees(true);
        setCreateOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [paletteOpen, composeOpen, createOpen, selectedEvent]);

  const openEvent = useCallback(async (eventId: string) => {
    try {
      const { event } = await getEvent(eventId);
      setSelectedEvent(event);
    } catch (error) {
      if (error instanceof ApiError) {
        toast.error(error.message);
        setSelectedEvent(null);
      }
    }
  }, []);

  const openCompose = useCallback(() => setComposeOpen(true), []);

  const openCreateEvent = useCallback(() => {
    setCreateWithAttendees(false);
    setCreateOpen(true);
  }, []);

  const openScheduleMeeting = useCallback(() => {
    setCreateWithAttendees(true);
    setCreateOpen(true);
  }, []);

  const defaultStart = useMemo(
    () => toDateTimeLocalValue(new Date(new Date().setMinutes(0, 0, 0))),
    []
  );
  const defaultEnd = useMemo(
    () => toDateTimeLocalValue(new Date(new Date().setMinutes(60, 0, 0))),
    []
  );

  const staticCommands: CommandItem[] = useMemo(
    () => [
      {
        id: "nav-dashboard",
        label: "Go to Dashboard",
        group: "Pages",
        icon: LayoutDashboard,
        keywords: "home overview",
        onSelect: () => router.push("/dashboard"),
      },
      {
        id: "nav-inbox",
        label: "Go to Inbox",
        group: "Pages",
        icon: Inbox,
        onSelect: () => router.push("/inbox"),
      },
      {
        id: "nav-mail",
        label: "Go to Mail",
        group: "Pages",
        icon: Mail,
        keywords: "email gmail",
        onSelect: () => router.push("/mail"),
      },
      {
        id: "nav-calendar",
        label: "Go to Calendar",
        group: "Pages",
        icon: Calendar,
        keywords: "events meetings schedule",
        onSelect: () => router.push("/calendar"),
      },
      {
        id: "nav-agent",
        label: "Go to Agent",
        group: "Pages",
        icon: Sparkles,
        keywords: "ai chat",
        onSelect: () => router.push("/agent"),
      },
      {
        id: "nav-assistant",
        label: "Go to Assistant",
        group: "Pages",
        icon: Bot,
        keywords: "ai chat",
        onSelect: () => router.push("/assistant"),
      },
      {
        id: "nav-tasks",
        label: "Go to Tasks",
        group: "Productivity",
        icon: CheckSquare,
        keywords: "todo kanban workflow deadlines",
        onSelect: () => router.push("/tasks"),
      },
      {
        id: "nav-focus",
        label: "Go to Focus Timer",
        group: "Productivity",
        icon: Timer,
        keywords: "pomodoro timer session",
        onSelect: () => router.push("/focus"),
      },
      {
        id: "nav-finance",
        label: "Go to Finance",
        group: "Productivity",
        icon: Wallet,
        keywords: "expenses budgets income",
        onSelect: () => router.push("/finance"),
      },
      {
        id: "nav-bookmarks",
        label: "Go to Bookmarks",
        group: "Productivity",
        icon: Bookmark,
        keywords: "links saved urls",
        onSelect: () => router.push("/bookmarks"),
      },
      {
        id: "nav-habits",
        label: "Go to Habits",
        group: "Productivity",
        icon: Flame,
        keywords: "routines streaks",
        onSelect: () => router.push("/habits"),
      },
      {
        id: "nav-notes",
        label: "Go to Notes & Daily Review",
        group: "Productivity",
        icon: NotebookPen,
        keywords: "inbox capture review",
        onSelect: () => router.push("/notes"),
      },
      {
        id: "nav-weather",
        label: "Go to Weather",
        group: "Productivity",
        icon: CloudSun,
        keywords: "forecast temperature",
        onSelect: () => router.push("/weather"),
      },
      {
        id: "nav-settings",
        label: "Go to Settings",
        group: "Pages",
        icon: Settings,
        keywords: "integrations connect",
        onSelect: () => router.push("/settings"),
      },
      {
        id: "action-compose",
        label: "Compose Email",
        group: "Actions",
        icon: PenSquare,
        keywords: "new message send write",
        onSelect: openCompose,
      },
      {
        id: "action-create-event",
        label: "Create Event",
        group: "Actions",
        icon: CalendarPlus,
        keywords: "new calendar add",
        onSelect: openCreateEvent,
      },
      {
        id: "action-schedule-meeting",
        label: "Schedule Meeting",
        group: "Actions",
        icon: Users,
        keywords: "invite attendees",
        onSelect: openScheduleMeeting,
      },
    ],
    [router, openCompose, openCreateEvent, openScheduleMeeting]
  );

  const hour = new Date().getHours();
  const greeting = greetingForHour(hour);

  const subtitleParts: string[] = [];
  if (integrations.gmail && inbox.status === "connected") {
    subtitleParts.push(
      `${inbox.unreadCount} unread email${inbox.unreadCount === 1 ? "" : "s"}`
    );
  }
  if (integrations.calendar && calendar.status === "connected") {
    subtitleParts.push(
      `${calendar.todayCount} meeting${calendar.todayCount === 1 ? "" : "s"} today`
    );
  }
  const subtitle =
    !integrationsReady
      ? "Syncing your workspace..."
      : subtitleParts.length > 0
        ? `You have ${subtitleParts.join(" and ")}.`
        : "Connect Gmail and Calendar in Settings to power up your command center.";

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6">
        <CommandBar
          greeting={greeting}
          subtitle={subtitle}
          onOpenPalette={() => setPaletteOpen(true)}
          onRefresh={refresh}
          refreshing={refreshing}
        />

        <QuickActions
          onCompose={openCompose}
          onCreateEvent={openCreateEvent}
          onScheduleMeeting={openScheduleMeeting}
          onOpenInbox={() => router.push("/mail")}
          onOpenCalendar={() => router.push("/calendar")}
        />

        <ProductivitySummary
          metrics={metrics}
          gmailConnected={integrations.gmail}
          calendarConnected={integrations.calendar}
          loading={!integrationsReady}
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <InboxWidget
            status={inbox.status}
            emails={inbox.emails}
            unreadCount={inbox.unreadCount}
            onViewAll={() => router.push("/mail")}
            onConnect={() => router.push("/settings")}
            onRetry={refresh}
          />

          <CalendarWidget
            status={calendar.status}
            events={calendar.events}
            todayCount={calendar.todayCount}
            onSelectEvent={openEvent}
            onViewAll={() => router.push("/calendar")}
            onConnect={() => router.push("/settings")}
            onRetry={refresh}
          />
        </div>

        <UpcomingMeetings
          events={calendar.upcoming}
          onSelectEvent={openEvent}
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ActivityFeed
            sentEmails={sent.emails}
            recentEvents={calendar.upcoming}
          />

          <AiAssistantPanel onActionsCompleted={refresh} />
        </div>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        staticItems={staticCommands}
        gmailConnected={integrations.gmail}
        calendarConnected={integrations.calendar}
        onSelectEmail={() => router.push("/mail")}
        onSelectEvent={openEvent}
      />

      {composeOpen && (
        <ComposeEmailModal
          onClose={() => setComposeOpen(false)}
          onSent={() => {
            toast.success("Email sent");
            void refresh();
          }}
        />
      )}

      {createOpen && (
        <CreateEventModal
          key={createWithAttendees ? "meeting" : "event"}
          defaultStart={defaultStart}
          defaultEnd={defaultEnd}
          onClose={() => setCreateOpen(false)}
          onCreated={() => {
            toast.success("Calendar event created");
            void refresh();
          }}
        />
      )}

      {selectedEvent && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-xs"
          onClick={() => setSelectedEvent(null)}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Event details"
            className="h-full w-full max-w-md border-l border-border bg-popover shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <EventDetails
              event={selectedEvent}
              onClose={() => setSelectedEvent(null)}
              onReschedule={(event) => {
                setSelectedEvent(null);
                setRescheduleEvent(event);
              }}
              onUpdated={() => {
                toast.success("Event updated");
                void refresh();
              }}
              onDeleted={() => {
                toast.success("Event deleted");
                setSelectedEvent(null);
                void refresh();
              }}
            />
          </div>
        </div>
      )}

      {rescheduleEvent && (
        <RescheduleModal
          event={rescheduleEvent}
          onClose={() => setRescheduleEvent(null)}
          onRescheduled={() => {
            toast.success("Event rescheduled");
            void refresh();
          }}
        />
      )}
    </AppShell>
  );
}
