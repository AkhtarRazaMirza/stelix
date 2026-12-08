"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { AppSidebar } from "./app-sidebar";
import { AppHeader } from "./app-header";

interface ShellContextValue {
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
  collapsed: boolean;
  toggleCollapsed: () => void;
}

const ShellContext = createContext<ShellContextValue>({
  mobileOpen: false,
  setMobileOpen: () => {},
  collapsed: false,
  toggleCollapsed: () => {},
});

export function useAppShell() {
  return useContext(ShellContext);
}

const SIDEBAR_STORAGE_KEY = "stelix_sidebar_collapsed_v1";

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === "1") {
        // Sync persisted sidebar rail preference after hydration without mismatch
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setCollapsed(true);
      }
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  return (
    <ShellContext.Provider
      value={{ mobileOpen, setMobileOpen, collapsed, toggleCollapsed }}
    >
      <div className="flex min-h-screen bg-background text-foreground">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-lg focus:border focus:border-emerald-400/40 focus:bg-popover focus:px-3.5 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus:shadow-lg"
        >
          Skip to main content
        </a>

        <AppSidebar />

        <div className="flex min-w-0 flex-1 flex-col">
          <AppHeader />

          <main
            id="main-content"
            tabIndex={-1}
            className="min-w-0 flex-1 p-3.5 sm:p-6 lg:px-8 focus:outline-none"
          >
            {children}
          </main>
        </div>
      </div>
    </ShellContext.Provider>
  );
}
