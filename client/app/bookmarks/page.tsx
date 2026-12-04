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
import {
  createBookmark,
  deleteBookmark,
  downloadAuthenticatedExport,
  listBookmarks,
  updateBookmark,
} from "@/lib/api/productivity";
import type { BookmarkItem } from "@/types/productivity";
import {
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
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [folderFilter, setFolderFilter] = useState("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<BookmarkItem | null>(null);
  const [form, setForm] = useState<BookmarkFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadBookmarks = useCallback(async () => {
    try {
      setError(null);
      const res = await listBookmarks();
      setBookmarks(res.bookmarks);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load bookmarks"
      );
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

  async function handleDelete(item: BookmarkItem) {
    try {
      await deleteBookmark(item.id);
      toast.success("Bookmark removed");
      await loadBookmarks();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to delete bookmark"
      );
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
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <PageHeader
            title="Bookmarks"
            description="Organize reference links by folder and tags with unique URL deduplication."
          />

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={handleExportCsv}>
              <Download className="mr-1.5 h-4 w-4" />
              Export CSV
            </Button>
            <Button onClick={openCreate}>
              <Plus className="mr-1.5 h-4 w-4" />
              Add Bookmark
            </Button>
          </div>
        </div>

        {/* Filter Bar */}
        <Card className="p-4">
          <div className="grid gap-3 md:grid-cols-4">
            <div className="relative md:col-span-2">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, URL, description, or tag..."
                aria-label="Search bookmarks"
                className="border-white/10 bg-black pl-9 text-white"
              />
            </div>

            <Select value={folderFilter} onValueChange={setFolderFilter}>
              <SelectTrigger
                aria-label="Filter by folder"
                className="w-full border-white/10 bg-black text-white"
              >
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
                <SelectTrigger
                  aria-label="Filter by tag"
                  className="w-full border-white/10 bg-black text-white"
                >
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
                onClick={() => setFavoritesOnly((prev) => !prev)}
                aria-label="Filter favorites"
              >
                <Star className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </Card>

        {loading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState
            title="Could not load bookmarks"
            description={error}
            onRetry={loadBookmarks}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No bookmarks found"
            description="Save technical docs, tools, or reading links for fast search and filtering."
          >
            <Button onClick={openCreate}>
              <Plus className="mr-1.5 h-4 w-4" />
              Add Bookmark
            </Button>
          </EmptyState>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((item) => (
              <Card key={item.id} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group inline-flex items-center gap-1.5 font-semibold text-white hover:text-blue-400"
                    >
                      <span className="line-clamp-1">{item.title}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-60 group-hover:opacity-100" />
                    </a>

                    <button
                      type="button"
                      onClick={() => toggleFavorite(item)}
                      aria-label={`Favorite ${item.title}`}
                      className="rounded p-1 text-zinc-400 transition hover:bg-white/10"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          item.isFavorite
                            ? "fill-amber-400 text-amber-400"
                            : "text-zinc-500"
                        }`}
                      />
                    </button>
                  </div>

                  <p className="mt-1 truncate text-xs text-zinc-500">
                    {item.url}
                  </p>

                  {item.description && (
                    <p className="mt-2.5 line-clamp-2 text-sm text-zinc-300">
                      {item.description}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant="outline"
                      className="border-white/10 text-zinc-300"
                    >
                      <Folder className="mr-1 h-3 w-3" />
                      {item.folder}
                    </Badge>
                    {item.tags.map((tag) => (
                      <Badge
                        key={tag}
                        variant="outline"
                        className="border-blue-500/30 bg-blue-500/10 text-blue-300"
                      >
                        #{tag}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-end gap-1 border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="rounded p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
                    aria-label={`Edit ${item.title}`}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    className="rounded p-1.5 text-zinc-400 transition hover:bg-red-500/10 hover:text-red-400"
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
        <DialogContent className="border-white/10 bg-[#111111] text-white sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit Bookmark" : "Add Bookmark"}
            </DialogTitle>
            <DialogDescription className="text-zinc-400">
              URLs are normalized per account to prevent duplicates.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            {formError && (
              <div
                role="alert"
                className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300"
              >
                {formError}
              </div>
            )}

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
                className="border-white/10 bg-black text-white"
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
                className="border-white/10 bg-black text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="bm-folder">Folder</Label>
                <Input
                  id="bm-folder"
                  value={form.folder}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, folder: e.target.value }))
                  }
                  placeholder="Engineering"
                  className="border-white/10 bg-black text-white"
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
                  className="border-white/10 bg-black text-white"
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
                className="border-white/10 bg-black text-white"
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
    </AppShell>
  );
}
