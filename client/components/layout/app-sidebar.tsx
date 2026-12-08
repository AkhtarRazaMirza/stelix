"use client";

import { useEffect, useState } from "react";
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
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sparkles,
  Timer,
  Wallet,
  X,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useAppShell } from "./app-shell";

export const NAV_GROUPS = [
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
] as const;

export function AppSidebar() {
  const pathname = usePathname();
  const { mobileOpen, setMobileOpen, collapsed, toggleCollapsed } = useAppShell();
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});

  useEffect(() => {
    if (!mobileOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMobileOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen, setMobileOpen]);

  function toggleGroup(id: string) {
    setCollapsedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <>
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-black/65 backdrop-blur-xs md:hidden"
        />
      )}

      <aside
        aria-label="Sidebar"
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-all duration-200 md:sticky md:top-0 md:z-auto md:h-screen md:translate-x-0",
          mobileOpen ? "translate-x-0 w-64" : "-translate-x-full w-64",
          collapsed ? "md:w-[68px]" : "md:w-64"
        )}
      >
        <div
          className={cn(
            "flex shrink-0 items-center border-b border-sidebar-border",
            collapsed
              ? "flex-col justify-center gap-2 px-2 py-3"
              : "h-16 justify-between px-4"
          )}
        >
          <Link
            href="/command-center"
            onClick={() => setMobileOpen(false)}
            className={cn(
              "flex items-center gap-2.5 rounded-lg p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              collapsed && "md:justify-center"
            )}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-400/25 bg-primary text-primary-foreground shadow-xs">
              <Command className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className={cn("min-w-0", collapsed && "md:hidden")}>
              <span className="block truncate text-sm font-semibold tracking-tight text-foreground">
                Stelix
              </span>
              <span className="block truncate text-[11px] text-muted-foreground">
                Autonomous Work OS
              </span>
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-sidebar-accent hover:text-foreground md:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" />
          </button>

          {!collapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={toggleCollapsed}
                  aria-label="Collapse sidebar"
                  className="hidden h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-sidebar-accent hover:text-foreground md:inline-flex focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">Collapse sidebar</TooltipContent>
            </Tooltip>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={toggleCollapsed}
                  aria-label="Expand sidebar"
                  className="hidden h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-sidebar-accent hover:text-foreground md:inline-flex focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <PanelLeftOpen className="h-4 w-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">Expand sidebar</TooltipContent>
            </Tooltip>
          )}
        </div>

        <nav
          aria-label="Main navigation"
          className={cn(
            "flex-1 overflow-y-auto py-4 space-y-4",
            collapsed ? "px-2" : "px-3"
          )}
        >
          {NAV_GROUPS.map((group) => {
            const isGroupCollapsed = Boolean(collapsedGroups[group.id]);
            return (
              <div key={group.id}>
                {!collapsed ? (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    aria-expanded={!isGroupCollapsed}
                    className="mb-1.5 flex w-full items-center justify-between rounded-md px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>{group.label}</span>
                    {isGroupCollapsed ? (
                      <ChevronRight className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                ) : (
                  <div className="my-2 hidden h-px bg-sidebar-border md:block" />
                )}

                {(!isGroupCollapsed || collapsed) && (
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active =
                        pathname === item.href ||
                        pathname.startsWith(`${item.href}/`);

                      const linkNode = (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setMobileOpen(false)}
                          aria-current={active ? "page" : undefined}
                          aria-label={collapsed ? item.label : undefined}
                          className={cn(
                            "group relative flex items-center rounded-lg text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            collapsed
                              ? "justify-center px-2 py-2.5 md:px-0"
                              : "gap-3 px-3 py-2",
                            active
                              ? "border border-emerald-500/25 bg-emerald-500/12 font-medium text-emerald-200"
                              : "border border-transparent text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
                          )}
                        >
                          <Icon
                            className={cn(
                              "h-4 w-4 shrink-0 transition-colors",
                              active
                                ? "text-emerald-300"
                                : "text-muted-foreground group-hover:text-foreground"
                            )}
                            aria-hidden="true"
                          />
                          <span
                            className={cn(
                              "truncate",
                              collapsed && "md:hidden"
                            )}
                          >
                            {item.label}
                          </span>
                        </Link>
                      );

                      if (collapsed) {
                        return (
                          <Tooltip key={item.href}>
                            <TooltipTrigger asChild>{linkNode}</TooltipTrigger>
                            <TooltipContent side="right" className="hidden md:block">
                              {item.label}
                            </TooltipContent>
                          </Tooltip>
                        );
                      }

                      return linkNode;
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
