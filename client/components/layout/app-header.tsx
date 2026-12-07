"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronRight,
  Command,
  Loader2,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
} from "lucide-react";
import { toast } from "sonner";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { getCurrentUser, logout } from "@/lib/api/auth";
import { createNote } from "@/lib/api/productivity";
import { NAV_GROUPS } from "./app-sidebar";
import { useAppShell } from "./app-shell";

type User = {
  id: string;
  full_name: string;
  email: string;
};

const ROUTE_META: Record<string, { section: string; title: string }> = {
  "/command-center": { section: "Workspace", title: "Command Center" },
  "/dashboard": { section: "Workspace", title: "Overview Dashboard" },
  "/mail": { section: "Workspace", title: "Mail" },
  "/inbox": { section: "Workspace", title: "Inbox" },
  "/calendar": { section: "Workspace", title: "Calendar & Planner" },
  "/tasks": { section: "Productivity", title: "Task Manager" },
  "/focus": { section: "Productivity", title: "Focus & Pomodoro" },
  "/finance": { section: "Productivity", title: "Finance & Budgets" },
  "/bookmarks": { section: "Productivity", title: "Bookmark Vault" },
  "/habits": { section: "Productivity", title: "Habits & Routines" },
  "/notes": { section: "Productivity", title: "Notes & Daily Review" },
  "/weather": { section: "Productivity", title: "Weather" },
  "/agent": { section: "Workspace", title: "Stelix AI Agent" },
  "/assistant": { section: "Workspace", title: "AI Assistant" },
  "/settings": { section: "System", title: "Settings" },
};

export function AppHeader() {
  const router = useRouter();
  const pathname = usePathname();
  const { mobileOpen, setMobileOpen } = useAppShell();

  const [user, setUser] = useState<User | null>(null);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureText, setCaptureText] = useState("");
  const [capturing, setCapturing] = useState(false);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [jumpQuery, setJumpQuery] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

  const isCommandCenter = pathname === "/command-center";

  useEffect(() => {
    if (isCommandCenter) return;
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setJumpOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isCommandCenter]);

  useEffect(() => {
    let ignore = false;
    async function loadUser() {
      try {
        const data = await getCurrentUser();
        if (!ignore) {
          setUser(data.user);
        }
      } catch {
        // Ignore unauthenticated header load; apiFetch handles redirect if needed
      }
    }
    void loadUser();
    return () => {
      ignore = true;
    };
  }, []);

  async function handleLogout() {
    try {
      setLoggingOut(true);
      await logout();
      router.push("/login");
    } catch {
      toast.error("Logout failed");
      setLoggingOut(false);
    }
  }

  async function handleQuickCapture(e: React.FormEvent) {
    e.preventDefault();
    if (!captureText.trim()) return;
    try {
      setCapturing(true);
      await createNote({ kind: "inbox", content: captureText.trim() });
      toast.success("Captured to inbox");
      setCaptureText("");
      setCaptureOpen(false);
    } catch {
      toast.error("Could not save quick capture");
    } finally {
      setCapturing(false);
    }
  }

  const meta = ROUTE_META[pathname] ?? { section: "Workspace", title: "Workspace" };
  const initials =
    user?.full_name
      ?.split(" ")
      .filter(Boolean)
      .map((name) => name[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "U";

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-border bg-background/85 px-3.5 backdrop-blur-md sm:px-6 lg:px-8">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation menu"
          aria-expanded={mobileOpen}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground/85 transition hover:border-emerald-500/30 hover:bg-accent md:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Menu className="h-4 w-4" />
        </button>

        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
          <span className="hidden text-muted-foreground sm:inline">
            {meta.section}
          </span>
          <ChevronRight
            className="hidden h-3.5 w-3.5 shrink-0 text-subtle-foreground sm:inline"
            aria-hidden="true"
          />
          <span className="truncate font-semibold text-foreground">
            {meta.title}
          </span>
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        {!isCommandCenter && (
          <Dialog
            open={jumpOpen}
            onOpenChange={(next) => {
              setJumpOpen(next);
              if (!next) setJumpQuery("");
            }}
          >
            <DialogTrigger asChild>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="text-muted-foreground hover:text-foreground px-2 sm:px-2.5"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">
                  Jump to<span aria-hidden="true">...</span>
                </span>
                <span className="sr-only"> workspace page</span>
                <kbd
                  aria-hidden="true"
                  className="ml-1 hidden rounded border border-border bg-surface-recessed px-1.5 py-0.5 font-mono text-[10px] text-subtle-foreground lg:inline-block"
                >
                  ⌘K
                </kbd>
              </Button>
            </DialogTrigger>
            <DialogContent className="p-0 overflow-hidden sm:max-w-lg">
              <DialogHeader className="sr-only">
                <DialogTitle>Jump to Page</DialogTitle>
                <DialogDescription>
                  Navigate directly to any Stelix module.
                </DialogDescription>
              </DialogHeader>
              <div className="flex items-center gap-2 border-b border-border px-3.5 py-2.5">
                <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <Input
                  aria-label="Filter pages"
                  placeholder="Type a module name..."
                  value={jumpQuery}
                  onChange={(e) => setJumpQuery(e.target.value)}
                  autoFocus
                  className="border-0 bg-transparent px-1 focus-visible:ring-0"
                />
              </div>
              <div className="max-h-72 overflow-y-auto p-2 space-y-2">
                {NAV_GROUPS.map((group) => {
                  const matches = group.items.filter((item) =>
                    item.label.toLowerCase().includes(jumpQuery.trim().toLowerCase())
                  );
                  if (matches.length === 0) return null;
                  return (
                    <div key={group.id} className="space-y-1">
                      <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-subtle-foreground">
                        {group.label}
                      </p>
                      {matches.map((item) => {
                        const Icon = item.icon;
                        const active = pathname === item.href;
                        return (
                          <button
                            key={item.href}
                            type="button"
                            onClick={() => {
                              setJumpOpen(false);
                              setJumpQuery("");
                              router.push(item.href);
                            }}
                            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition ${
                              active
                                ? "bg-emerald-500/12 font-medium text-emerald-200"
                                : "text-foreground/90 hover:bg-accent"
                            }`}
                          >
                            <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                            <span className="truncate">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </DialogContent>
          </Dialog>
        )}

        <Dialog open={captureOpen} onOpenChange={setCaptureOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Quick Capture</span>
              <span className="sm:hidden">Capture</span>
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Quick Capture</DialogTitle>
              <DialogDescription>
                Jot down a thought, task, or follow-up directly into your Notes inbox.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleQuickCapture} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="quick-capture-input">Inbox Note</Label>
                <Input
                  id="quick-capture-input"
                  aria-label="Quick capture content"
                  placeholder="e.g. Renew cloud hosting before Friday..."
                  value={captureText}
                  onChange={(e) => setCaptureText(e.target.value)}
                  autoFocus
                  required
                />
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCaptureOpen(false)}
                  disabled={capturing}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={capturing || !captureText.trim()}>
                  {capturing && (
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  )}
                  Save to Inbox
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`${initials} account menu`}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card transition hover:border-emerald-500/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-emerald-500/15 text-xs font-semibold text-emerald-200">
                  {initials}
                </AvatarFallback>
              </Avatar>
            </button>
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  {user?.full_name || "Stelix User"}
                </p>
                {user?.email && (
                  <p className="truncate text-xs font-normal text-muted-foreground">
                    {user.email}
                  </p>
                )}
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/command-center" className="flex items-center gap-2">
                <Command className="h-3.5 w-3.5" />
                <span>Command Center</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/settings" className="flex items-center gap-2">
                <Settings className="h-3.5 w-3.5" />
                <span>Profile &amp; Settings</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              disabled={loggingOut}
              onClick={handleLogout}
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{loggingOut ? "Signing out..." : "Logout"}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
