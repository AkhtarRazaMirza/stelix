"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  fetchIntegrationsState,
  fetchInboxSection,
  fetchSentEmails,
  fetchCalendarSection,
  type CommandCenterData,
  type CommandCenterMetrics,
  type IntegrationsState,
  type SectionStatus,
} from "@/lib/api/command-center";
import { isIntegrationAuthError } from "@/lib/api/client";
import {
  invalidateCommandCenterCache,
  registerCommandCenterCacheReset,
} from "@/lib/api/command-center-cache";
import type { EmailSummary } from "@/types/gmail";
import type { EventSummary } from "@/types/calendar";

interface InboxState {
  status: SectionStatus;
  emails: EmailSummary[];
  unreadCount: number;
}

interface CalendarState {
  status: SectionStatus;
  events: EventSummary[];
  upcoming: EventSummary[];
  todayCount: number;
}

interface SentState {
  status: SectionStatus;
  emails: EmailSummary[];
}

export interface CommandCenterState {
  /** Best-known integration connection state. */
  integrations: { gmail: boolean; calendar: boolean };
  /** True once the integrations request has resolved (success or failure). */
  integrationsReady: boolean;
  inbox: InboxState;
  sent: SentState;
  calendar: CalendarState;
  /** Derived from whatever section data has arrived so far. */
  metrics: CommandCenterMetrics;
  /** Background refresh in flight (cache already shown). */
  refreshing: boolean;
  refresh: () => Promise<void>;
}

// Module-level cache so navigating away and back is instant; the hook
// shows cached data immediately and revalidates in the background.
const CACHE_TTL_MS = 60_000;
let cache: { data: CommandCenterData; fetchedAt: number } | null = null;

registerCommandCenterCacheReset(() => {
  cache = null;
});

const INITIAL_INBOX: InboxState = {
  status: "loading",
  emails: [],
  unreadCount: 0,
};
const INITIAL_SENT: SentState = { status: "loading", emails: [] };
const INITIAL_CALENDAR: CalendarState = {
  status: "loading",
  events: [],
  upcoming: [],
  todayCount: 0,
};

function inboxFromCache(data: CommandCenterData): InboxState {
  return {
    status: data.inbox.status,
    emails: data.inbox.emails,
    unreadCount: data.inbox.unreadCount,
  };
}

function sentFromCache(data: CommandCenterData): SentState {
  return {
    status: data.inbox.status,
    emails: data.sentEmails,
  };
}

function calendarFromCache(data: CommandCenterData): CalendarState {
  return {
    status: data.calendar.status,
    events: data.calendar.events,
    upcoming: data.calendar.upcoming,
    todayCount: data.calendar.todayCount,
  };
}

function deriveMetrics(
  inbox: InboxState,
  sent: SentState,
  calendar: CalendarState
): CommandCenterMetrics {
  return {
    unreadEmails: inbox.unreadCount,
    meetingsToday: calendar.todayCount,
    emailsSent: sent.emails.length,
    upcomingInvites: calendar.upcoming.length,
  };
}

export function useCommandCenter(): CommandCenterState {
  const [integrations, setIntegrations] = useState(
    cache ? cache.data.integrations : { gmail: false, calendar: false }
  );
  const [integrationsReady, setIntegrationsReady] = useState(Boolean(cache));

  const [inbox, setInbox] = useState<InboxState>(
    cache ? inboxFromCache(cache.data) : INITIAL_INBOX
  );
  const [sent, setSent] = useState<SentState>(
    cache ? sentFromCache(cache.data) : INITIAL_SENT
  );
  const [calendar, setCalendar] = useState<CalendarState>(
    cache ? calendarFromCache(cache.data) : INITIAL_CALENDAR
  );

  const [refreshing, setRefreshing] = useState(false);
  const mounted = useRef(true);

  // Tracks the latest load so a stale in-flight request can't overwrite
  // newer state after a refresh.
  const runId = useRef(0);

  const load = useCallback(async (background: boolean) => {
    const id = ++runId.current;
    const isCurrent = () => mounted.current && id === runId.current;

    if (background) {
      setRefreshing(true);
    } else {
      setIntegrationsReady(false);
      setInbox((prev) => ({ ...prev, status: "loading" }));
      setSent((prev) => ({ ...prev, status: "loading" }));
      setCalendar((prev) => ({ ...prev, status: "loading" }));
    }

    // Accumulate the assembled snapshot for the module cache.
    const snapshot: Partial<CommandCenterData> = {};

    // Fetch integration connection state FIRST so we never issue doomed 404
    // requests to /api/gmail/* or /api/calendar/* when a service is disconnected.
    let integrationsState: IntegrationsState;
    try {
      integrationsState = await fetchIntegrationsState();
      if (!isCurrent()) return;
      setIntegrations({
        gmail: integrationsState.gmail,
        calendar: integrationsState.calendar,
      });
      setIntegrationsReady(true);
      snapshot.integrations = {
        gmail: integrationsState.gmail,
        calendar: integrationsState.calendar,
      };
    } catch {
      if (!isCurrent()) return;
      setInbox((prev) => (prev.status === "connected" ? prev : { ...prev, status: "error" }));
      setSent((prev) => (prev.status === "connected" ? prev : { ...prev, status: "error" }));
      setCalendar((prev) => (prev.status === "connected" ? prev : { ...prev, status: "error" }));
      setIntegrationsReady(true);
      setRefreshing(false);
      return;
    }

    const tasks: Promise<unknown>[] = [];

    if (integrationsState.gmail) {
      tasks.push(
        fetchInboxSection()
          .then((data) => {
            if (!isCurrent()) return data;
            setInbox({ status: "connected", ...data });
            snapshot.inbox = { status: "connected", ...data };
            return data;
          })
          .catch((err) => {
            if (isCurrent()) {
              const reconnect = isIntegrationAuthError(err);
              if (reconnect) {
                invalidateCommandCenterCache(["integrations"]);
                setIntegrations((prev) => ({ ...prev, gmail: false }));
              }
              setInbox({
                status: reconnect ? "reconnect-required" : "error",
                emails: [],
                unreadCount: 0,
              });
            }
          }),
        fetchSentEmails()
          .then((emails) => {
            if (!isCurrent()) return emails;
            setSent({ status: "connected", emails });
            snapshot.sentEmails = emails;
            return emails;
          })
          .catch((err) => {
            if (isCurrent()) {
              const reconnect = isIntegrationAuthError(err);
              if (reconnect) {
                invalidateCommandCenterCache(["integrations"]);
                setIntegrations((prev) => ({ ...prev, gmail: false }));
              }
              setSent({
                status: reconnect ? "reconnect-required" : "error",
                emails: [],
              });
            }
          })
      );
    } else {
      const gmailStatus: SectionStatus = integrationsState.gmailReconnectRequired
        ? "reconnect-required"
        : "not-connected";
      setInbox({ status: gmailStatus, emails: [], unreadCount: 0 });
      setSent({ status: gmailStatus, emails: [] });
      snapshot.inbox = { status: gmailStatus, emails: [], unreadCount: 0 };
      snapshot.sentEmails = [];
    }

    if (integrationsState.calendar) {
      tasks.push(
        fetchCalendarSection()
          .then((data) => {
            if (!isCurrent()) return data;
            setCalendar({ status: "connected", ...data });
            snapshot.calendar = { status: "connected", ...data };
            return data;
          })
          .catch((err) => {
            if (isCurrent()) {
              const reconnect = isIntegrationAuthError(err);
              if (reconnect) {
                invalidateCommandCenterCache(["integrations"]);
                setIntegrations((prev) => ({ ...prev, calendar: false }));
              }
              setCalendar({
                status: reconnect ? "reconnect-required" : "error",
                events: [],
                upcoming: [],
                todayCount: 0,
              });
            }
          })
      );
    } else {
      const calendarStatus: SectionStatus =
        integrationsState.calendarReconnectRequired
          ? "reconnect-required"
          : "not-connected";
      setCalendar({
        status: calendarStatus,
        events: [],
        upcoming: [],
        todayCount: 0,
      });
      snapshot.calendar = {
        status: calendarStatus,
        events: [],
        upcoming: [],
        todayCount: 0,
      };
    }

    await Promise.allSettled(tasks);

    if (!isCurrent()) return;

    setRefreshing(false);

    if (
      snapshot.integrations &&
      snapshot.inbox &&
      snapshot.sentEmails &&
      snapshot.calendar
    ) {
      cache = {
        data: {
          integrations: snapshot.integrations,
          inbox: snapshot.inbox,
          sentEmails: snapshot.sentEmails,
          calendar: snapshot.calendar,
          metrics: {
            unreadEmails: snapshot.inbox.unreadCount,
            meetingsToday: snapshot.calendar.todayCount,
            emailsSent: snapshot.sentEmails.length,
            upcomingInvites: snapshot.calendar.upcoming.length,
          },
        },
        fetchedAt: Date.now(),
      };
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    let ignore = false;

    const fresh = cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS;
    if (!fresh) {
      // No cache → cold load; stale cache → background revalidate.
      async function fetchCommandCenter() {
        if (!ignore) {
          await load(Boolean(cache));
        }
      }
      fetchCommandCenter();
    }

    return () => {
      ignore = true;
      mounted.current = false;
    };
  }, [load]);

  const refresh = useCallback(() => {
    invalidateCommandCenterCache();
    return load(true);
  }, [load]);

  const metrics = useMemo(
    () => deriveMetrics(inbox, sent, calendar),
    [inbox, sent, calendar]
  );

  return {
    integrations,
    integrationsReady,
    inbox,
    sent,
    calendar,
    metrics,
    refreshing,
    refresh,
  };
}
