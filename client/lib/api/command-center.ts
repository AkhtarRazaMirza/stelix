import { getInbox, getSentEmails } from "./gmail";
import { getEventsList } from "./calendar";
import { getIntegrations } from "./integrations";
import { isIntegrationAuthError } from "./client";
import {
  getOrLoadCommandCenterCache,
} from "./command-center-cache";
import type { EmailSummary } from "@/types/gmail";
import type { EventSummary } from "@/types/calendar";

export type SectionStatus =
  | "loading"
  | "connected"
  | "not-connected"
  | "reconnect-required"
  | "error";

export interface CommandCenterMetrics {
  unreadEmails: number;
  meetingsToday: number;
  emailsSent: number;
  upcomingInvites: number;
}

export interface CommandCenterData {
  integrations: {
    gmail: boolean;
    calendar: boolean;
  };
  inbox: {
    status: SectionStatus;
    emails: EmailSummary[];
    unreadCount: number;
  };
  sentEmails: EmailSummary[];
  calendar: {
    status: SectionStatus;
    events: EventSummary[];
    upcoming: EventSummary[];
    todayCount: number;
  };
  metrics: CommandCenterMetrics;
}

function isToday(value: string): boolean {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return false;
  }
  const now = new Date();
  return date.toDateString() === now.toDateString();
}

function sortUpcoming(events: EventSummary[]): EventSummary[] {
  const now = Date.now();
  return events
    .filter((event) => {
      const start = new Date(event.startTime).getTime();
      return Number.isFinite(start) && start >= now;
    })
    .sort(
      (a, b) =>
        new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
    );
}

/**
 * Aggregates inbox, calendar and integration data in parallel.
 * Each section degrades independently: a failure in one provider never
 * blocks the others, so the dashboard renders whatever is available.
 * Reuses the existing Gmail / Calendar / Integration API layer — no new
 * backend endpoints are introduced.
 */
export async function getCommandCenterData(): Promise<CommandCenterData> {
  const { integrations } = await getIntegrations();

  const gmailItem = integrations.find((item) => item.provider === "gmail");
  const calendarItem = integrations.find(
    (item) => item.provider === "googlecalendar"
  );
  const gmailConnected = Boolean(gmailItem?.connected && !gmailItem?.reconnectRequired);
  const calendarConnected = Boolean(
    calendarItem?.connected && !calendarItem?.reconnectRequired
  );
  const gmailReconnect = Boolean(gmailItem?.reconnectRequired);
  const calendarReconnect = Boolean(calendarItem?.reconnectRequired);

  const [inboxResult, sentResult, eventsResult] = await Promise.allSettled([
    gmailConnected ? getInbox() : Promise.resolve(null),
    gmailConnected ? getSentEmails() : Promise.resolve(null),
    calendarConnected ? getEventsList() : Promise.resolve(null),
  ]);

  const inboxEmails =
    inboxResult.status === "fulfilled" && inboxResult.value
      ? inboxResult.value.emails
      : [];

  const inboxStatus: SectionStatus = gmailReconnect
    ? "reconnect-required"
    : !gmailConnected
      ? "not-connected"
      : inboxResult.status === "rejected"
        ? isIntegrationAuthError(inboxResult.reason)
          ? "reconnect-required"
          : "error"
        : "connected";

  const unreadCount = inboxEmails.filter((email) => !email.isRead).length;

  const emailsSent =
    sentResult.status === "fulfilled" && sentResult.value
      ? sentResult.value.emails.length
      : 0;

  const sentEmails =
    sentResult.status === "fulfilled" && sentResult.value
      ? sentResult.value.emails
      : [];

  const calendarEvents =
    eventsResult.status === "fulfilled" && eventsResult.value
      ? eventsResult.value.events
      : [];

  const calendarStatus: SectionStatus = calendarReconnect
    ? "reconnect-required"
    : !calendarConnected
      ? "not-connected"
      : eventsResult.status === "rejected"
        ? isIntegrationAuthError(eventsResult.reason)
          ? "reconnect-required"
          : "error"
        : "connected";

  const upcoming = sortUpcoming(calendarEvents);
  const todayCount = calendarEvents.filter((event) =>
    isToday(event.startTime)
  ).length;

  return {
    integrations: {
      gmail: gmailConnected,
      calendar: calendarConnected,
    },
    inbox: {
      status: inboxStatus,
      emails: inboxEmails,
      unreadCount,
    },
    sentEmails,
    calendar: {
      status: calendarStatus,
      events: calendarEvents,
      upcoming,
      todayCount,
    },
    metrics: {
      unreadEmails: unreadCount,
      meetingsToday: todayCount,
      emailsSent,
      upcomingInvites: upcoming.length,
    },
  };
}

/* ------------------------------------------------------------------ *
 * Granular section fetchers.
 *
 * These power progressive rendering: the hook resolves integrations
 * first, then loads each section independently so the slowest provider
 * never blocks the others. They reuse the exact same API layer and
 * sub-shapes as getCommandCenterData() above — no new endpoints.
 * ------------------------------------------------------------------ */

export interface IntegrationsState {
  gmail: boolean;
  calendar: boolean;
  gmailReconnectRequired?: boolean;
  calendarReconnectRequired?: boolean;
}

export interface InboxSection {
  emails: EmailSummary[];
  unreadCount: number;
}

export interface CalendarSection {
  events: EventSummary[];
  upcoming: EventSummary[];
  todayCount: number;
}

import { CACHE_TTL_MS } from "./command-center-cache";

export async function fetchIntegrationsState(): Promise<IntegrationsState> {
  return getOrLoadCommandCenterCache("integrations", CACHE_TTL_MS.integrations, async () => {
    const { integrations } = await getIntegrations();
    const gmailItem = integrations.find((item) => item.provider === "gmail");
    const calendarItem = integrations.find(
      (item) => item.provider === "googlecalendar"
    );
    return {
      gmail: Boolean(gmailItem?.connected && !gmailItem?.reconnectRequired),
      calendar: Boolean(
        calendarItem?.connected && !calendarItem?.reconnectRequired
      ),
      gmailReconnectRequired: Boolean(gmailItem?.reconnectRequired),
      calendarReconnectRequired: Boolean(calendarItem?.reconnectRequired),
    };
  });
}

export async function fetchInboxSection(): Promise<InboxSection> {
  return getOrLoadCommandCenterCache("inbox-preview", CACHE_TTL_MS["inbox-preview"], async () => {
    const { emails } = await getInbox();
    return { emails, unreadCount: emails.filter((email) => !email.isRead).length };
  });
}

export async function fetchSentEmails(): Promise<EmailSummary[]> {
  return getOrLoadCommandCenterCache(
    "sent-preview", CACHE_TTL_MS["sent-preview"], async () => (await getSentEmails()).emails
  );
}

export async function fetchCalendarSection(): Promise<CalendarSection> {
  return getOrLoadCommandCenterCache("todays-events", CACHE_TTL_MS["todays-events"], async () => {
    const { events } = await getEventsList();
    return {
      events,
      upcoming: sortUpcoming(events),
      todayCount: events.filter((event) => isToday(event.startTime)).length,
    };
  });
}
