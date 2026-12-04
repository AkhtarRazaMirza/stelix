"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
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

import { getCurrentUser, logout } from "@/lib/api/auth";
import { createNote } from "@/lib/api/productivity";

type User = {
  id: string;
  full_name: string;
  email: string;
};

const ROUTE_TITLES: Record<string, string> = {
  "/command-center": "Command Center",
  "/dashboard": "Overview Dashboard",
  "/mail": "Mail",
  "/inbox": "Inbox",
  "/calendar": "Calendar & Planner",
  "/tasks": "Task Manager",
  "/focus": "Focus & Pomodoro",
  "/finance": "Finance & Budgets",
  "/bookmarks": "Bookmark Vault",
  "/habits": "Habits & Routines",
  "/notes": "Notes & Daily Review",
  "/weather": "Weather",
  "/agent": "Stelix AI Agent",
  "/assistant": "AI Assistant",
  "/settings": "Settings",
};

export function AppHeader() {
  const router = useRouter();
  const pathname = usePathname();

  const [user, setUser] = useState<User | null>(null);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureText, setCaptureText] = useState("");
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    async function loadUser() {
      try {
        const data = await getCurrentUser();
        setUser(data.user);
      } catch {
        // Ignore unauthenticated header load; apiFetch handles redirect if needed
      }
    }
    loadUser();
  }, []);

  async function handleLogout() {
    try {
      await logout();
      router.push("/login");
    } catch {
      toast.error("Logout failed");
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

  const pageTitle = ROUTE_TITLES[pathname] ?? "Workspace";

  return (
    <header className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-6 pl-16 md:pl-6">
      <div>
        <h2 className="text-base font-semibold text-white sm:text-lg">
          {pageTitle}
        </h2>
      </div>

      <div className="flex items-center gap-3">
        <Dialog open={captureOpen} onOpenChange={setCaptureOpen}>
          <DialogTrigger asChild>
            <Button
              size="sm"
              variant="outline"
              className="border-white/15 bg-white/[0.03] text-zinc-200 hover:bg-white/[0.08] hover:text-white"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              <span className="hidden sm:inline">Quick Capture</span>
              <span className="sm:hidden">Capture</span>
            </Button>
          </DialogTrigger>
          <DialogContent className="border-white/10 bg-[#111111] text-white sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Quick Capture</DialogTitle>
              <DialogDescription className="text-zinc-400">
                Jot down an idea or task immediately without filling out a full
                form.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleQuickCapture} className="space-y-4">
              <Input
                aria-label="Quick capture content"
                placeholder="e.g. Renew cloud hosting before Friday..."
                value={captureText}
                onChange={(e) => setCaptureText(e.target.value)}
                autoFocus
                required
                className="border-white/15 bg-black/50 text-white"
              />
              <DialogFooter>
                <Button type="submit" disabled={capturing}>
                  {capturing && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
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
              aria-label="Open account menu"
              className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <Avatar>
                <AvatarFallback>
                  {user?.full_name
                    ?.split(" ")
                    .map((name) => name[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase() ?? "U"}
                </AvatarFallback>
              </Avatar>
            </button>
          </DropdownMenuTrigger>

          <DropdownMenuContent
            align="end"
            className="border-white/10 bg-[#111111] text-white"
          >
            <DropdownMenuLabel>
              <div>
                <p className="font-medium">{user?.full_name}</p>
                <p className="text-xs text-zinc-400">{user?.email}</p>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator className="bg-white/10" />
            <DropdownMenuItem onClick={() => router.push("/settings")}>
              Profile &amp; Settings
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleLogout}>Logout</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
