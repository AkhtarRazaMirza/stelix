"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  Bookmark,
  Bot,
  Calendar,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  CloudSun,
  Command,
  Flame,
  Inbox,
  LayoutDashboard,
  Mail,
  Menu,
  NotebookPen,
  Settings,
  Sparkles,
  Timer,
  Wallet,
  X,
} from "lucide-react";

const NAV_GROUPS = [
  {
    id: "workspace",
    label: "Workspace",
    items: [
      { label: "Command Center", href: "/command-center", icon: Command },
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { label: "Mail", href: "/mail", icon: Mail },
      { label: "Inbox", href: "/inbox", icon: Inbox },
      { label: "Calendar", href: "/calendar", icon: Calendar },
      { label: "Agent", href: "/agent", icon: Sparkles },
      { label: "Assistant", href: "/assistant", icon: Bot },
    ],
  },
  {
    id: "productivity",
    label: "Productivity",
    items: [
      { label: "Tasks", href: "/tasks", icon: CheckSquare },
      { label: "Focus Timer", href: "/focus", icon: Timer },
      { label: "Finance", href: "/finance", icon: Wallet },
      { label: "Bookmarks", href: "/bookmarks", icon: Bookmark },
      { label: "Habits", href: "/habits", icon: Flame },
      { label: "Notes & Review", href: "/notes", icon: NotebookPen },
      { label: "Weather", href: "/weather", icon: CloudSun },
    ],
  },
  {
    id: "system",
    label: "System",
    items: [{ label: "Settings", href: "/settings", icon: Settings }],
  },
];

export function AppSidebar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});

  function toggleGroup(id: string) {
    setCollapsedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <>
      <button
        onClick={() => setMobileOpen(true)}
        aria-label="Open navigation menu"
        className="fixed left-4 top-3.5 z-30 rounded-lg border border-border bg-sidebar p-2 text-foreground/80 md:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Menu className="h-5 w-5" />
      </button>

      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
        />
      )}

      <aside
        aria-label="Sidebar"
        className={`fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-transform duration-200 md:sticky md:top-0 md:z-auto md:h-screen md:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-start justify-between border-b border-sidebar-border px-5 py-4">
          <Link
            href="/command-center"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Command className="h-4 w-4" />
            </span>
            <div>
              <span className="block text-base font-semibold tracking-tight text-foreground">
                Stelix
              </span>
              <span className="block text-[11px] text-muted-foreground">
                Productivity OS
              </span>
            </div>
          </Link>

          <button
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="text-muted-foreground transition hover:text-foreground md:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav
          aria-label="Main navigation"
          className="flex-1 overflow-y-auto px-3 py-4 space-y-5"
        >
          {NAV_GROUPS.map((group) => {
            const isCollapsed = Boolean(collapsedGroups[group.id]);
            return (
              <div key={group.id}>
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={!isCollapsed}
                  className="mb-1.5 flex w-full items-center justify-between px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
                >
                  <span>{group.label}</span>
                  {isCollapsed ? (
                    <ChevronRight className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
                {!isCollapsed && (
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active =
                        pathname === item.href ||
                        pathname.startsWith(`${item.href}/`);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setMobileOpen(false)}
                          aria-current={active ? "page" : undefined}
                          className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            active
                              ? "border border-emerald-500/25 bg-emerald-500/10 font-medium text-emerald-200"
                              : "border border-transparent text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
                          }`}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
