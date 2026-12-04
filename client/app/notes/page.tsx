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
  const [error, setError] = useState<string | null>(null);

  const [todayStats, setTodayStats] = useState<{
    doneToday: number;
    focusMinutes: number;
    habitsDone: number;
  }>({ doneToday: 0, focusMinutes: 0, habitsDone: 0 });

  // Capture form
  const [captureKind, setCaptureKind] = useState<"inbox" | "note">("inbox");
  const [captureTitle, setCaptureTitle] = useState("");
  const [captureContent, setCaptureContent] = useState("");
  const [capturing, setCapturing] = useState(false);

  // Daily Review form
  const [reviewMood, setReviewMood] = useState("Focused");
  const [reviewContent, setReviewContent] = useState("");
  const [savingReview, setSavingReview] = useState(false);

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
      setError(err instanceof Error ? err.message : "Failed to load notes");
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

  async function handleDelete(id: string) {
    try {
      await deleteNote(id);
      toast.success("Note deleted");
      await loadNotes();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <PageHeader
          title="Quick Capture, Notes & Daily Review"
          description="Capture raw thoughts in your inbox, convert them into tasks, and log end-of-day reflections."
        />

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Quick Capture Card */}
          <Card className="lg:col-span-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">
                Quick Capture Inbox
              </h2>
              <NotebookPen className="h-4 w-4 text-zinc-400" />
            </div>

            <form onSubmit={handleCapture} className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2 space-y-1.5">
                  <Label htmlFor="note-title">Title (optional)</Label>
                  <Input
                    id="note-title"
                    value={captureTitle}
                    onChange={(e) => setCaptureTitle(e.target.value)}
                    placeholder="Short headline..."
                    className="border-white/10 bg-black text-white"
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
                      className="w-full border-border bg-background/80 text-foreground"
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
                  className="border-white/10 bg-black text-white"
                />
              </div>

              <Button type="submit" disabled={capturing}>
                {capturing ? "Saving..." : "Capture Entry"}
              </Button>
            </form>
          </Card>

          {/* Daily Review Card */}
          <Card className="lg:col-span-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">
                End-of-Day Review
              </h2>
              <Sparkles className="h-4 w-4 text-amber-400" />
            </div>

            <div className="mb-4 grid grid-cols-3 gap-3">
              <div className="rounded-lg border border-white/10 bg-black/40 p-3">
                <p className="text-[11px] text-zinc-400">Tasks Done</p>
                <p className="text-lg font-semibold text-emerald-400">
                  {todayStats.doneToday}
                </p>
              </div>
              <div className="rounded-lg border border-white/10 bg-black/40 p-3">
                <p className="text-[11px] text-zinc-400">Focus Time</p>
                <p className="text-lg font-semibold text-blue-400">
                  {todayStats.focusMinutes}m
                </p>
              </div>
              <div className="rounded-lg border border-white/10 bg-black/40 p-3">
                <p className="text-[11px] text-zinc-400">Habits Logged</p>
                <p className="text-lg font-semibold text-amber-400">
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
                    className="w-full border-border bg-background/80 text-foreground"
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
                  className="border-white/10 bg-black text-white"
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
            <div className="flex flex-wrap gap-2">
              {[
                { key: "all", label: "All" },
                { key: "inbox", label: "Inbox" },
                { key: "note", label: "Notes" },
                { key: "daily_review", label: "Daily Reviews" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setKindFilter(tab.key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    kindFilter === tab.key
                      ? "bg-white text-black"
                      : "border border-white/10 text-zinc-400 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notes..."
                aria-label="Search notes"
                className="border-white/10 bg-black pl-9 text-white"
              />
            </div>
          </div>
        </Card>

        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState
            title="Could not load notes"
            description={error}
            onRetry={loadNotes}
          />
        ) : notes.length === 0 ? (
          <EmptyState
            title="Inbox is clear"
            description="Capture quick thoughts above or record your end-of-day review."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {notes.map((note) => (
              <Card key={note.id} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="outline"
                          className="border-white/10 text-zinc-300"
                        >
                          {note.kind.replace("_", " ")}
                        </Badge>
                        {note.mood && (
                          <Badge
                            variant="outline"
                            className="border-amber-500/30 bg-amber-500/10 text-amber-300"
                          >
                            {note.mood}
                          </Badge>
                        )}
                        {note.convertedToTaskId && (
                          <Badge
                            variant="outline"
                            className="border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          >
                            <CheckCircle2 className="mr-1 h-3 w-3" />
                            Converted to Task
                          </Badge>
                        )}
                      </div>
                      {note.title && (
                        <h3 className="mt-2 font-semibold text-white">
                          {note.title}
                        </h3>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDelete(note.id)}
                      aria-label={`Delete ${note.title || "note"}`}
                      className="rounded p-1 text-zinc-400 hover:bg-red-500/10 hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-300">
                    {note.content}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
                  <span className="text-xs text-zinc-500">
                    {new Date(note.createdAt).toLocaleString()}
                  </span>

                  {!note.convertedToTaskId && note.kind !== "daily_review" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleConvert(note)}
                    >
                      <ArrowRightCircle className="mr-1.5 h-3.5 w-3.5" />
                      Convert to Task
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
