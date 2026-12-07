"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  convertNoteToTask,
  createNote,
  deleteNote,
  getUnifiedDashboard,
  listNotes,
} from "@/lib/api/productivity";
import type { NoteItem } from "@/types/productivity";
import {
  ArrowRightCircle,
  CheckCircle2,
  NotebookPen,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

export default function NotesPage() {
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [kindFilter, setKindFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const [todayStats, setTodayStats] = useState<{
    doneToday: number;
    focusMinutes: number;
    habitsDone: number;
  }>({ doneToday: 0, focusMinutes: 0, habitsDone: 0 });

  const [captureKind, setCaptureKind] = useState<"inbox" | "note">("inbox");
  const [captureTitle, setCaptureTitle] = useState("");
  const [captureContent, setCaptureContent] = useState("");
  const [capturing, setCapturing] = useState(false);

  const [reviewMood, setReviewMood] = useState("Focused");
  const [reviewContent, setReviewContent] = useState("");
  const [savingReview, setSavingReview] = useState(false);
  const [noteToDelete, setNoteToDelete] = useState<NoteItem | null>(null);
  const [deletingNote, setDeletingNote] = useState(false);

  useEffect(() => {
    let ignore = false;
    async function fetchStats() {
      try {
        const dashRes = await getUnifiedDashboard({ range: "today" });
        if (!ignore) {
          setTodayStats({
            doneToday: dashRes.tasks.doneToday,
            focusMinutes: dashRes.focus.todayMinutes,
            habitsDone: dashRes.habits.completedToday,
          });
        }
      } catch {
        // Non-critical stats banner; keep defaults if dashboard summary fails
      }
    }
    void fetchStats();
    return () => {
      ignore = true;
    };
  }, []);

  const loadNotes = useCallback(async () => {
    try {
      setError(null);
      const notesRes = await listNotes({
        kind: kindFilter !== "all" ? kindFilter : undefined,
        search: search.trim() || undefined,
      });
      setNotes(notesRes.notes);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [kindFilter, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadNotes();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadNotes]);

  async function handleCapture(e: React.FormEvent) {
    e.preventDefault();
    if (!captureContent.trim()) return;
    setCapturing(true);
    try {
      await createNote({
        kind: captureKind,
        title: captureTitle.trim(),
        content: captureContent.trim(),
      });
      toast.success(
        captureKind === "inbox" ? "Captured to inbox" : "Note saved"
      );
      setCaptureTitle("");
      setCaptureContent("");
      await loadNotes();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save note");
    } finally {
      setCapturing(false);
    }
  }

  async function handleSaveReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewContent.trim()) return;
    setSavingReview(true);
    try {
      await createNote({
        kind: "daily_review",
        title: `Daily Review (${new Date().toISOString().slice(0, 10)})`,
        content: reviewContent.trim(),
        reviewDate: new Date().toISOString().slice(0, 10),
        mood: reviewMood,
      });
      toast.success("Daily review saved");
      setReviewContent("");
      await loadNotes();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save daily review"
      );
    } finally {
      setSavingReview(false);
    }
  }

  async function handleConvert(note: NoteItem) {
    try {
      const res = await convertNoteToTask(note.id);
      toast.success(`Converted to task: ${res.task.title}`);
      await loadNotes();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Conversion failed");
    }
  }

  async function handleConfirmDelete() {
    if (!noteToDelete) return;
    setDeletingNote(true);
    try {
      await deleteNote(noteToDelete.id);
      toast.success("Note deleted");
      setNoteToDelete(null);
      await loadNotes();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeletingNote(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6">
        <PageHeader
          title="Quick Capture, Notes & Daily Review"
          description="Capture raw thoughts in your inbox, convert them into tasks, and log end-of-day reflections."
        />

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Quick Capture Card */}
          <Card className="min-w-0 lg:col-span-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-foreground">
                Quick Capture Inbox
              </h2>
              <NotebookPen className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </div>

            <form onSubmit={handleCapture} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="note-title">Title (optional)</Label>
                  <Input
                    id="note-title"
                    value={captureTitle}
                    onChange={(e) => setCaptureTitle(e.target.value)}
                    placeholder="Short headline..."
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="note-kind">Kind</Label>
                  <Select
                    value={captureKind}
                    onValueChange={(v) =>
                      setCaptureKind(v as "inbox" | "note")
                    }
                  >
                    <SelectTrigger
                      id="note-kind"
                      aria-label="Entry kind"
                      className="w-full"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="inbox">Inbox</SelectItem>
                      <SelectItem value="note">Note</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="note-body">Content</Label>
                <Textarea
                  id="note-body"
                  required
                  rows={3}
                  value={captureContent}
                  onChange={(e) => setCaptureContent(e.target.value)}
                  placeholder="Jot down a quick thought, follow-up, or idea..."
                />
              </div>

              <Button type="submit" disabled={capturing}>
                {capturing ? "Saving..." : "Capture Entry"}
              </Button>
            </form>
          </Card>

          {/* Daily Review Card */}
          <Card className="min-w-0 lg:col-span-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-foreground">
                End-of-Day Review
              </h2>
              <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
            </div>

            <div className="mb-4 grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className="rounded-xl border border-border/80 bg-surface-recessed p-3">
                <p className="text-[11px] text-muted-foreground">Tasks Done</p>
                <p className="mt-0.5 text-lg font-semibold tabular-nums text-emerald-400">
                  {todayStats.doneToday}
                </p>
              </div>
              <div className="rounded-xl border border-border/80 bg-surface-recessed p-3">
                <p className="text-[11px] text-muted-foreground">Focus Time</p>
                <p className="mt-0.5 text-lg font-semibold tabular-nums text-sky-400">
                  {todayStats.focusMinutes}m
                </p>
              </div>
              <div className="rounded-xl border border-border/80 bg-surface-recessed p-3">
                <p className="text-[11px] text-muted-foreground">Habits Logged</p>
                <p className="mt-0.5 text-lg font-semibold tabular-nums text-amber-300">
                  {todayStats.habitsDone}
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveReview} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="review-mood">How did today feel?</Label>
                <Select value={reviewMood} onValueChange={setReviewMood}>
                  <SelectTrigger
                    id="review-mood"
                    aria-label="Daily mood"
                    className="w-full"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Focused">Focused</SelectItem>
                    <SelectItem value="Energized">Energized</SelectItem>
                    <SelectItem value="Balanced">Balanced</SelectItem>
                    <SelectItem value="Stretched">Stretched</SelectItem>
                    <SelectItem value="Drained">Drained</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="review-content">Reflection</Label>
                <Textarea
                  id="review-content"
                  required
                  rows={2}
                  value={reviewContent}
                  onChange={(e) => setReviewContent(e.target.value)}
                  placeholder="Key wins, blockers resolved, and top priority for tomorrow..."
                />
              </div>

              <Button type="submit" variant="outline" disabled={savingReview}>
                {savingReview ? "Saving..." : "Log Daily Review"}
              </Button>
            </form>
          </Card>
        </div>

        {/* Filter & Search Bar */}
        <Card className="p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="group"
              aria-label="Filter notes by type"
              className="flex flex-wrap gap-1.5"
            >
              {[
                { key: "all", label: "All" },
                { key: "inbox", label: "Inbox" },
                { key: "note", label: "Notes" },
                { key: "daily_review", label: "Daily Reviews" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={kindFilter === tab.key}
                  onClick={() => setKindFilter(tab.key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    kindFilter === tab.key
                      ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-200"
                      : "border border-border bg-surface-recessed text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notes..."
                aria-label="Search notes"
                className="pl-9"
              />
            </div>
          </div>
        </Card>

        {loading ? (
          <LoadingState variant="cards" label="Loading notes..." />
        ) : error ? (
          <ErrorState
            error={error}
            onRetry={loadNotes}
          />
        ) : notes.length === 0 ? (
          <EmptyState
            icon={NotebookPen}
            title={kindFilter !== "all" || search ? "No matching notes" : "Inbox is clear"}
            description={
              kindFilter !== "all" || search
                ? "No notes matched your active filter or search."
                : "Capture quick thoughts above or record your end-of-day review."
            }
          >
            {(kindFilter !== "all" || search) && (
              <Button
                variant="outline"
                onClick={() => {
                  setKindFilter("all");
                  setSearch("");
                }}
              >
                Show All Notes
              </Button>
            )}
          </EmptyState>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {notes.map((note) => (
              <Card key={note.id} className="flex min-w-0 flex-col justify-between p-5">
                <div className="min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">
                          {note.kind.replace("_", " ")}
                        </Badge>
                        {note.mood && (
                          <Badge variant="warning">{note.mood}</Badge>
                        )}
                        {note.convertedToTaskId && (
                          <Badge variant="success">
                            <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                            Converted to Task
                          </Badge>
                        )}
                      </div>
                      {note.title && (
                        <h3 className="mt-2 truncate font-semibold text-foreground">
                          {note.title}
                        </h3>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setNoteToDelete(note)}
                      aria-label={`Delete ${note.title || "note"}`}
                      className="rounded-md p-1.5 text-muted-foreground transition hover:bg-red-500/15 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <p className="mt-2 whitespace-pre-wrap text-sm text-foreground/85">
                    {note.content}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
                  <span className="text-xs text-muted-foreground">
                    {new Date(note.createdAt).toLocaleString()}
                  </span>

                  {!note.convertedToTaskId && note.kind !== "daily_review" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleConvert(note)}
                    >
                      <ArrowRightCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Convert to Task
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(noteToDelete)}
        onOpenChange={(open) => {
          if (!open) setNoteToDelete(null);
        }}
        title="Delete note"
        description={
          noteToDelete
            ? `Delete "${noteToDelete.title || "this entry"}" permanently?`
            : ""
        }
        confirmLabel="Delete Entry"
        loading={deletingNote}
        onConfirm={handleConfirmDelete}
      />
    </AppShell>
  );
}
