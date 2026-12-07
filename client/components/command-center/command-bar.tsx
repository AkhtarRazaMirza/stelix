"use client";

import { memo } from "react";
import { Search, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface CommandBarProps {
  greeting: string;
  subtitle: string;
  onOpenPalette: () => void;
  onRefresh: () => void;
  refreshing: boolean;
}

function CommandBarComponent({
  greeting,
  subtitle,
  onOpenPalette,
  onRefresh,
  refreshing,
}: CommandBarProps) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          {greeting}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenPalette}
          aria-keyshortcuts="Meta+K Control+K"
          className="group flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-sm text-muted-foreground transition hover:border-emerald-500/35 hover:bg-accent hover:text-foreground sm:flex-initial sm:min-w-[260px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 truncate text-left">Search or jump to...</span>
          <kbd
            aria-hidden="true"
            className="hidden items-center gap-0.5 rounded border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground sm:flex"
          >
            ⌘K
          </kbd>
        </button>

        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={onRefresh}
          disabled={refreshing}
          aria-label="Refresh workspace"
          className="h-10 w-10 rounded-xl"
        >
          <RefreshCw
            className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
        </Button>
      </div>
    </header>
  );
}

export const CommandBar = memo(CommandBarComponent);
