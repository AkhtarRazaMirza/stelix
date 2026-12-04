"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Link2,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import dynamic from "next/dynamic";

import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { SearchEvents } from "@/components/calendar/search-events";
import { UpcomingEvents } from "@/components/calendar/upcoming-events";
import { MonthView } from "@/components/calendar/month-view";
import { WeekView } from "@/components/calendar/week-view";
import { DayView } from "@/components/calendar/day-view";
import { AgendaView } from "@/components/calendar/agenda-view";
import { CalendarLoadingState } from "@/components/calendar/loading-state";
import { CalendarEmptyState } from "@/components/calendar/empty-state";
import { CalendarErrorState } from "@/components/calendar/error-state";
import {
  addDays,
  monthLabel,
  toDateTimeLocalValue,
} from "@/components/calendar/calendar-utils";

import { getEvent, searchEvents } from "@/lib/api/calendar";
import {
  createPlannerEvent,
  deletePlannerEvent,
  getUnifiedPlanner,
} from "@/lib/api/productivity";
import { ApiError } from "@/lib/api/client";
import type {
  CalendarView,
  EventDetail,
  EventSummary,
} from "@/types/calendar";
import type { PersonalPlannerEvent, UnifiedPlannerData } from "@/types/productivity";
import { toast } from "sonner";

const EventDetails = dynamic(
  () => import("@/components/calendar/event-details").then((m) => m.EventDetails),
  { ssr: false }
);
const CreateEventModal = dynamic(
  () =>
    import("@/components/calendar/create-event-modal").then(
      (m) => m.CreateEventModal
    ),
  { ssr: false }
);
const RescheduleModal = dynamic(
  () =>
    import("@/components/calendar/reschedule-modal").then(
      (m) => m.RescheduleModal
    ),
  { ssr: false }
);

const VIEWS: { value: CalendarView; label: string }[] = [
  { value: "month", label: "Month" },
  { value: "week", label: "Week" },
  { value: "day", label: "Day" },
  { value: "agenda", label: "Agenda" },
];

export default function CalendarPage() {
  const router = useRouter();

  const [view, setView] = useState<CalendarView>("month");
  const [cursor, setCursor] = useState<Date>(() => new Date());
  const [nowMs, setNowMs] = useState<number>(0);

  const [planner, setPlanner] = useState<UnifiedPlannerData | null>(null);
  const [searchOverrideEvents, setSearchOverrideEvents] = useState<
    EventSummary[] | null
  >(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [searching, setSearching] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showPersonal, setShowPersonal] = useState(true);
  const [showTasks, setShowTasks] = useState(true);
  const [showGoogle, setShowGoogle] = useState(true);

  const [selectedGoogle, setSelectedGoogle] = useState<EventDetail | null>(
    null
  );
  const [selectedPersonal, setSelectedPersonal] =
    useState<PersonalPlannerEvent | null>(null);

  const [googleCreateOpen, setGoogleCreateOpen] = useState(false);
  const [rescheduleTarget, setRescheduleTarget] = useState<EventDetail | null>(
    null
  );

  // Local personal planner event modal
  const [personalCreateOpen, setPersonalCreateOpen] = useState(false);
  const [pTitle, setPTitle] = useState("");
  const [pLocation, setPLocation] = useState("");
  const [pCategory, setPCategory] = useState("Personal");
  const [pStart, setPStart] = useState("");
  const [pEnd, setPEnd] = useState("");
  const [pDesc, setPDesc] = useState("");
  const [pSubmitting, setPSubmitting] = useState(false);

  const loadPlanner = useCallback(async () => {
    try {
      setError(false);
      const data = await getUnifiedPlanner();
      setPlanner(data);
      setSearchOverrideEvents(null);
      setNowMs(Date.now());
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadPlanner();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadPlanner]);

  const events: EventSummary[] = useMemo(() => {
    if (searchOverrideEvents) return searchOverrideEvents;
    if (!planner) return [];

    const combined: EventSummary[] = [];

    if (showGoogle) {
      for (const ge of planner.googleEvents) {
        combined.push({
          id: ge.id,
          title: ge.title,
          startTime: ge.startTime,
          endTime: ge.endTime,
          location: ge.location || "",
          status: ge.status || "confirmed",
          attendeeCount: 0,
          htmlLink: ge.htmlLink || "",
        });
      }
    }

    if (showPersonal) {
      for (const pe of planner.personalEvents) {
        combined.push({
          id: `personal:${pe.id}`,
          title: `[Plan] ${pe.title}`,
          startTime: pe.startTime,
          endTime: pe.endTime,
          location: pe.location || "",
          status: pe.category,
          attendeeCount: 0,
          htmlLink: "",
        });
      }
    }

    if (showTasks) {
      for (const td of planner.taskDeadlines) {
        combined.push({
          id: `task:${td.taskId}`,
          title: `[Task Due] ${td.title}`,
          startTime: td.startTime,
          endTime: td.endTime,
          location: td.category,
          status: td.priority,
          attendeeCount: 0,
          htmlLink: "",
        });
      }
    }

    return combined;
  }, [planner, searchOverrideEvents, showGoogle, showPersonal, showTasks]);

  const upcomingEvents = useMemo(() => {
    if (nowMs === 0) return [];
    return events
      .filter((event) => {
        const start = new Date(event.startTime).getTime();
        return Number.isFinite(start) && start >= nowMs;
      })
      .sort(
        (a, b) =>
          new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
      )
      .slice(0, 6);
  }, [events, nowMs]);

  async function handleRefresh() {
    setRefreshing(true);
    await loadPlanner();
    setRefreshing(false);
  }

  const handleSearch = useCallback(async (query: string) => {
    setSearching(true);
    try {
      const data = await searchEvents(query);
      setSearchOverrideEvents(data.events);
      setView("agenda");
    } catch {
      toast.error("Google Calendar search failed");
    } finally {
      setSearching(false);
    }
  }, []);

  const handleClearSearch = useCallback(() => {
    setSearchOverrideEvents(null);
    void loadPlanner();
  }, [loadPlanner]);

  const handleSelectEvent = useCallback(
    async (eventId: string) => {
      if (eventId.startsWith("personal:")) {
        const rawId = eventId.slice("personal:".length);
        const match =
          planner?.personalEvents.find((item) => item.id === rawId) ?? null;
        setSelectedPersonal(match);
        return;
      }

      if (eventId.startsWith("task:")) {
        router.push("/tasks");
        return;
      }

      try {
        const { event } = await getEvent(eventId);
        setSelectedGoogle(event);
      } catch (err) {
        if (err instanceof ApiError) {
          setSelectedGoogle(null);
        }
      }
    },
    [planner, router]
  );

  function openPersonalCreate() {
    const start = new Date();
    start.setMinutes(0, 0, 0);
    const end = new Date(start.getTime() + 60 * 60_000);
    setPTitle("");
    setPLocation("");
    setPCategory("Personal");
    setPStart(toDateTimeLocalValue(start));
    setPEnd(toDateTimeLocalValue(end));
    setPDesc("");
    setPersonalCreateOpen(true);
  }

  async function handleCreatePersonalEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!pTitle.trim() || !pStart || !pEnd) return;
    setPSubmitting(true);
    try {
      await createPlannerEvent({
        title: pTitle.trim(),
        description: pDesc.trim(),
        location: pLocation.trim(),
        category: pCategory.trim() || "Personal",
        startAt: new Date(pStart).toISOString(),
        endAt: new Date(pEnd).toISOString(),
      });
      toast.success("Personal planner event created");
      setPersonalCreateOpen(false);
      await loadPlanner();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to create event"
      );
    } finally {
      setPSubmitting(false);
    }
  }

  async function handleDeletePersonal(id: string) {
    try {
      await deletePlannerEvent(id);
      setSelectedPersonal(null);
      toast.success("Personal event removed");
      await loadPlanner();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to delete event"
      );
    }
  }

  function shiftCursor(direction: number) {
    if (view === "month") {
      setCursor(
        new Date(cursor.getFullYear(), cursor.getMonth() + direction, 1)
      );
    } else if (view === "week") {
      setCursor(addDays(cursor, direction * 7));
    } else {
      setCursor(addDays(cursor, direction));
    }
  }

  function rangeLabel(): string {
    if (view === "day") {
      return cursor.toLocaleDateString(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
      });
    }
    if (view === "agenda") return "All events";
    return monthLabel(cursor);
  }

  const defaultStart = toDateTimeLocalValue(
    new Date(new Date().setMinutes(0, 0, 0))
  );
  const defaultEnd = toDateTimeLocalValue(
    new Date(new Date().setMinutes(60, 0, 0))
  );

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <PageHeader
            title="Unified Calendar & Planner"
            description="Combine Google Calendar meetings, personal time blocks, and task deadlines in one schedule."
          />

          <div className="flex flex-wrap items-center gap-2">
            {planner?.googleConnected && (
              <SearchEvents
                onSearch={handleSearch}
                onClear={handleClearSearch}
                searching={searching}
              />
            )}

            <button
              onClick={handleRefresh}
              disabled={refreshing || loading}
              className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm transition hover:bg-white/5 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
              />
              Refresh
            </button>

            <Button variant="outline" onClick={openPersonalCreate}>
              <Plus className="mr-1.5 h-4 w-4" />
              Personal Event
            </Button>

            {planner?.googleConnected && (
              <button
                onClick={() => setGoogleCreateOpen(true)}
                className="flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-medium text-black transition hover:bg-zinc-200"
              >
                <Plus className="h-4 w-4" />
                Google Event
              </button>
            )}
          </div>
        </div>

        {/* Source toggles + optional Google Connect prompt */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Layers:</span>
            <button
              type="button"
              onClick={() => setShowPersonal((v) => !v)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                showPersonal
                  ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
                  : "border border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              Personal Blocks ({planner?.personalEvents.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setShowTasks((v) => !v)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                showTasks
                  ? "border border-amber-500/30 bg-amber-500/15 text-amber-200"
                  : "border border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              Task Deadlines ({planner?.taskDeadlines.length ?? 0})
            </button>
            {planner?.googleConnected && (
              <button
                type="button"
                onClick={() => setShowGoogle((v) => !v)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  showGoogle
                    ? "border border-sky-500/30 bg-sky-500/15 text-sky-200"
                    : "border border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                Google Calendar ({planner?.googleEvents.length ?? 0})
              </button>
            )}
          </div>

          {planner && !planner.googleConnected && (
            <button
              type="button"
              onClick={() => router.push("/settings")}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300 hover:text-emerald-200"
            >
              <Link2 className="h-3.5 w-3.5" />
              Connect Google Calendar in Settings
            </button>
          )}
        </div>

        {loading ? (
          <CalendarLoadingState />
        ) : error ? (
          <CalendarErrorState
            title="Unable to load planner"
            description="Something went wrong while loading your calendar."
            onRetry={loadPlanner}
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_300px]">
            <div className="space-y-4">
              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => shiftCursor(-1)}
                    className="rounded-lg border border-white/10 p-2 transition hover:bg-white/5"
                    aria-label="Previous"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>

                  <button
                    onClick={() => setCursor(new Date())}
                    className="rounded-lg border border-white/10 px-3 py-2 text-sm transition hover:bg-white/5"
                  >
                    Today
                  </button>

                  <button
                    onClick={() => shiftCursor(1)}
                    className="rounded-lg border border-white/10 p-2 transition hover:bg-white/5"
                    aria-label="Next"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>

                  <span className="ml-2 text-sm font-medium text-white">
                    {rangeLabel()}
                  </span>
                </div>

                <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#111111] p-1">
                  {VIEWS.map((item) => (
                    <button
                      key={item.value}
                      onClick={() => setView(item.value)}
                      className={`rounded-md px-3 py-1.5 text-sm transition ${
                        view === item.value
                          ? "bg-white/10 text-white"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {events.length === 0 ? (
                <CalendarEmptyState
                  title="No scheduled items yet"
                  description="Create a personal block, schedule a task deadline, or connect Google Calendar."
                >
                  <Button onClick={openPersonalCreate}>
                    <Plus className="mr-1.5 h-4 w-4" />
                    Add Personal Event
                  </Button>
                </CalendarEmptyState>
              ) : view === "month" ? (
                <MonthView
                  cursor={cursor}
                  events={events}
                  onSelectEvent={handleSelectEvent}
                />
              ) : view === "week" ? (
                <WeekView
                  cursor={cursor}
                  events={events}
                  onSelectEvent={handleSelectEvent}
                />
              ) : view === "day" ? (
                <DayView
                  cursor={cursor}
                  events={events}
                  onSelectEvent={handleSelectEvent}
                />
              ) : (
                <AgendaView
                  events={events}
                  onSelectEvent={handleSelectEvent}
                />
              )}
            </div>

            <div className="space-y-4">
              <UpcomingEvents
                events={upcomingEvents}
                onSelect={handleSelectEvent}
              />
            </div>
          </div>
        )}
      </div>

      {/* Google Event Details Drawer */}
      {selectedGoogle && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/50">
          <div className="h-full w-full max-w-md border-l border-white/10 bg-[#0A0A0A]">
            <EventDetails
              event={selectedGoogle}
              onClose={() => setSelectedGoogle(null)}
              onReschedule={(event) => {
                setSelectedGoogle(null);
                setRescheduleTarget(event);
              }}
              onUpdated={loadPlanner}
              onDeleted={() => {
                setSelectedGoogle(null);
                void loadPlanner();
              }}
            />
          </div>
        </div>
      )}

      {/* Personal Event Detail Modal */}
      <Dialog
        open={Boolean(selectedPersonal)}
        onOpenChange={(open) => {
          if (!open) setSelectedPersonal(null);
        }}
      >
        <DialogContent className="border-white/10 bg-[#111111] text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{selectedPersonal?.title}</DialogTitle>
            <DialogDescription className="text-zinc-400">
              Personal time block ({selectedPersonal?.category})
            </DialogDescription>
          </DialogHeader>
          {selectedPersonal && (
            <div className="space-y-3 text-sm text-zinc-300">
              <Badge variant="outline" className="border-white/10 text-zinc-300">
                {new Date(selectedPersonal.startTime).toLocaleString()} –{" "}
                {new Date(selectedPersonal.endTime).toLocaleTimeString()}
              </Badge>
              {selectedPersonal.location && (
                <p>Location: {selectedPersonal.location}</p>
              )}
              {selectedPersonal.description && (
                <p className="text-zinc-400">{selectedPersonal.description}</p>
              )}
            </div>
          )}
          <DialogFooter>
            {selectedPersonal && (
              <Button
                variant="destructive"
                onClick={() => handleDeletePersonal(selectedPersonal.id)}
              >
                <Trash2 className="mr-1.5 h-4 w-4" />
                Delete Event
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Personal Event Modal */}
      <Dialog open={personalCreateOpen} onOpenChange={setPersonalCreateOpen}>
        <DialogContent className="border-white/10 bg-[#111111] text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New Personal Planner Event</DialogTitle>
            <DialogDescription className="text-zinc-400">
              Stored in your Stelix PostgreSQL planner.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreatePersonalEvent} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="p-title">Title</Label>
              <Input
                id="p-title"
                required
                value={pTitle}
                onChange={(e) => setPTitle(e.target.value)}
                placeholder="Deep work sprint / Doctor appointment"
                className="border-white/10 bg-black text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="p-start">Start</Label>
                <Input
                  id="p-start"
                  required
                  type="datetime-local"
                  value={pStart}
                  onChange={(e) => setPStart(e.target.value)}
                  className="border-white/10 bg-black text-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-end">End</Label>
                <Input
                  id="p-end"
                  required
                  type="datetime-local"
                  value={pEnd}
                  onChange={(e) => setPEnd(e.target.value)}
                  className="border-white/10 bg-black text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="p-cat">Category</Label>
                <Input
                  id="p-cat"
                  value={pCategory}
                  onChange={(e) => setPCategory(e.target.value)}
                  placeholder="Focus, Health, Personal"
                  className="border-white/10 bg-black text-white"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-loc">Location</Label>
                <Input
                  id="p-loc"
                  value={pLocation}
                  onChange={(e) => setPLocation(e.target.value)}
                  placeholder="Optional"
                  className="border-white/10 bg-black text-white"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="p-desc">Notes</Label>
              <Textarea
                id="p-desc"
                rows={2}
                value={pDesc}
                onChange={(e) => setPDesc(e.target.value)}
                className="border-white/10 bg-black text-white"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPersonalCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={pSubmitting}>
                {pSubmitting ? "Saving..." : "Create Event"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {googleCreateOpen && (
        <CreateEventModal
          defaultStart={defaultStart}
          defaultEnd={defaultEnd}
          onClose={() => setGoogleCreateOpen(false)}
          onCreated={loadPlanner}
        />
      )}

      {rescheduleTarget && (
        <RescheduleModal
          event={rescheduleTarget}
          onClose={() => setRescheduleTarget(null)}
          onRescheduled={loadPlanner}
        />
      )}
    </AppShell>
  );
}
