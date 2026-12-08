"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { StatusBanner } from "@/components/ui/status-banner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  createBookmark,
  deleteBookmark,
  downloadAuthenticatedExport,
  listBookmarks,
  updateBookmark,
} from "@/lib/api/productivity";
import type { BookmarkItem } from "@/types/productivity";
import {
  Bookmark,
  Download,
  Edit3,
  ExternalLink,
  Folder,
  Plus,
  Search,
  Star,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

interface BookmarkFormState {
  title: string;
  url: string;
  description: string;
  folder: string;
  tags: string;
  isFavorite: boolean;
}

const EMPTY_FORM: BookmarkFormState = {
  title: "",
  url: "",
  description: "",
  folder: "General",
  tags: "",
  isFavorite: false,
};

export default function BookmarksPage() {
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const [search, setSearch] = useState("");
  const [folderFilter, setFolderFilter] = useState("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<BookmarkItem | null>(null);
  const [form, setForm] = useState<BookmarkFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [bookmarkToDelete, setBookmarkToDelete] = useState<BookmarkItem | null>(
    null
  );
  const [deletingBookmark, setDeletingBookmark] = useState(false);

  const loadBookmarks = useCallback(async () => {
    try {
      setError(null);
      const res = await listBookmarks();
      setBookmarks(res.bookmarks);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadBookmarks();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadBookmarks]);

  const folders = useMemo(() => {
    const set = new Set<string>();
    for (const b of bookmarks) {
      if (b.folder) set.add(b.folder);
    }
    return Array.from(set).sort();
  }, [bookmarks]);

  const tags = useMemo(() => {
    const set = new Set<string>();
    for (const b of bookmarks) {
      for (const t of b.tags) set.add(t);
    }
    return Array.from(set).sort();
  }, [bookmarks]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookmarks.filter((b) => {
      if (favoritesOnly && !b.isFavorite) return false;
      if (folderFilter !== "all" && b.folder !== folderFilter) return false;
      if (tagFilter !== "all" && !b.tags.includes(tagFilter)) return false;
      if (q) {
        const matches =
          b.title.toLowerCase().includes(q) ||
          b.url.toLowerCase().includes(q) ||
          b.description.toLowerCase().includes(q) ||
          b.tags.some((t) => t.toLowerCase().includes(q));
        if (!matches) return false;
      }
      return true;
    });
  }, [bookmarks, favoritesOnly, folderFilter, tagFilter, search]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setDialogOpen(true);
  }

  function openEdit(item: BookmarkItem) {
    setEditing(item);
    setForm({
      title: item.title,
      url: item.url,
      description: item.description,
      folder: item.folder,
      tags: item.tags.join(", "),
      isFavorite: item.isFavorite,
    });
    setFormError(null);
    setDialogOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!form.title.trim() || !form.url.trim()) {
      setFormError("Title and URL are required");
      return;
    }

    setSubmitting(true);
    const parsedTags = form.tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    try {
      if (editing) {
        await updateBookmark(editing.id, {
          title: form.title.trim(),
          url: form.url.trim(),
          description: form.description.trim(),
          folder: form.folder.trim() || "General",
          tags: parsedTags,
          isFavorite: form.isFavorite,
        });
        toast.success("Bookmark updated");
      } else {
        await createBookmark({
          title: form.title.trim(),
          url: form.url.trim(),
          description: form.description.trim(),
          folder: form.folder.trim() || "General",
          tags: parsedTags,
          isFavorite: form.isFavorite,
        });
        toast.success("Bookmark saved");
      }
      setDialogOpen(false);
      await loadBookmarks();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to save bookmark";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleFavorite(item: BookmarkItem) {
    try {
      await updateBookmark(item.id, { isFavorite: !item.isFavorite });
      await loadBookmarks();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update favorite"
      );
    }
  }

  async function handleConfirmDelete() {
    if (!bookmarkToDelete) return;
    setDeletingBookmark(true);
    try {
      await deleteBookmark(bookmarkToDelete.id);
      toast.success("Bookmark removed");
      setBookmarkToDelete(null);
      await loadBookmarks();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to delete bookmark"
      );
    } finally {
      setDeletingBookmark(false);
    }
  }

  async function handleExportCsv() {
    try {
      await downloadAuthenticatedExport("bookmarks", "stelix-bookmarks.csv");
      toast.success("Bookmarks CSV exported");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed");
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6">
        <PageHeader
          title="Bookmarks"
          description="Organize reference links by folder and tags with unique URL deduplication."
          actions={
            <>
              <Button variant="outline" onClick={handleExportCsv}>
                <Download className="h-4 w-4" aria-hidden="true" />
                Export CSV
              </Button>
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Bookmark
              </Button>
            </>
          }
        />

        {/* Filter Bar */}
        <Card className="p-4">
          <div className="grid gap-3 md:grid-cols-4">
            <div className="relative md:col-span-2">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, URL, description, or tag..."
                aria-label="Search bookmarks"
                className="pl-9"
              />
            </div>

            <Select value={folderFilter} onValueChange={setFolderFilter}>
              <SelectTrigger aria-label="Filter by folder" className="w-full">
                <SelectValue placeholder="Folder" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Folders</SelectItem>
                {folders.map((folder) => (
                  <SelectItem key={folder} value={folder}>
                    {folder}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex gap-2">
              <Select value={tagFilter} onValueChange={setTagFilter}>
                <SelectTrigger aria-label="Filter by tag" className="w-full">
                  <SelectValue placeholder="Tag" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Tags</SelectItem>
                  {tags.map((tag) => (
                    <SelectItem key={tag} value={tag}>
                      #{tag}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                type="button"
                variant={favoritesOnly ? "default" : "outline"}
                size="icon"
                onClick={() => setFavoritesOnly((prev) => !prev)}
                aria-label="Filter favorites"
                aria-pressed={favoritesOnly}
              >
                <Star className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </Card>

        {loading ? (
          <LoadingState variant="cards" label="Loading bookmarks..." />
        ) : error ? (
          <ErrorState
            error={error}
            onRetry={loadBookmarks}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Bookmark}
            title="No bookmarks found"
            description="Save technical docs, tools, or reading links for fast search and filtering."
          >
            {(search || folderFilter !== "all" || tagFilter !== "all" || favoritesOnly) && (
              <Button
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setFolderFilter("all");
                  setTagFilter("all");
                  setFavoritesOnly(false);
                }}
              >
                Reset Filters
              </Button>
            )}
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Bookmark
            </Button>
          </EmptyState>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((item) => (
              <Card
                key={item.id}
                className="flex min-w-0 flex-col justify-between p-5"
              >
                <div className="min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group inline-flex min-w-0 items-center gap-1.5 font-semibold text-foreground transition hover:text-emerald-300"
                    >
                      <span className="line-clamp-1">{item.title}</span>
                      <ExternalLink
                        className="h-3.5 w-3.5 shrink-0 opacity-60 group-hover:opacity-100"
                        aria-hidden="true"
                      />
                    </a>

                    <button
                      type="button"
                      onClick={() => toggleFavorite(item)}
                      aria-label={`Favorite ${item.title}`}
                      aria-pressed={item.isFavorite}
                      className="rounded-md p-1 text-muted-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          item.isFavorite
                            ? "fill-amber-400 text-amber-400"
                            : "text-muted-foreground"
                        }`}
                      />
                    </button>
                  </div>

                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {item.url}
                  </p>

                  {item.description && (
                    <p className="mt-2.5 line-clamp-2 text-sm text-foreground/85">
                      {item.description}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline">
                      <Folder className="mr-1 h-3 w-3" aria-hidden="true" />
                      {item.folder}
                    </Badge>
                    {item.tags.map((tag) => (
                      <Badge key={tag} variant="info">
                        #{tag}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-end gap-1 border-t border-border/70 pt-3">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="rounded-md p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`Edit ${item.title}`}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookmarkToDelete(item)}
                    className="rounded-md p-1.5 text-muted-foreground transition hover:bg-red-500/15 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`Delete ${item.title}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit Bookmark" : "Add Bookmark"}
            </DialogTitle>
            <DialogDescription>
              URLs are normalized per account to prevent duplicates.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            {formError && <StatusBanner tone="error">{formError}</StatusBanner>}

            <div className="space-y-1.5">
              <Label htmlFor="bm-title">Title</Label>
              <Input
                id="bm-title"
                required
                value={form.title}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, title: e.target.value }))
                }
                placeholder="Drizzle ORM Documentation"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bm-url">URL</Label>
              <Input
                id="bm-url"
                required
                type="url"
                value={form.url}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, url: e.target.value }))
                }
                placeholder="https://orm.drizzle.team/docs"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="bm-folder">Folder</Label>
                <Input
                  id="bm-folder"
                  value={form.folder}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, folder: e.target.value }))
                  }
                  placeholder="Engineering"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bm-tags">Tags (comma separated)</Label>
                <Input
                  id="bm-tags"
                  value={form.tags}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, tags: e.target.value }))
                  }
                  placeholder="sql, orm, docs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bm-desc">Description</Label>
              <Textarea
                id="bm-desc"
                rows={2}
                value={form.description}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, description: e.target.value }))
                }
                placeholder="Optional note about why this link is useful"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Saving..." : editing ? "Save" : "Add Bookmark"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(bookmarkToDelete)}
        onOpenChange={(open) => {
          if (!open) setBookmarkToDelete(null);
        }}
        title="Delete bookmark"
        description={
          bookmarkToDelete
            ? `Remove "${bookmarkToDelete.title}" from your bookmark vault?`
            : ""
        }
        confirmLabel="Delete Bookmark"
        loading={deletingBookmark}
        onConfirm={handleConfirmDelete}
      />
    </AppShell>
  );
}
