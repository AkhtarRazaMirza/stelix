"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface CommandCenterErrorStateProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}

export function CommandCenterErrorState({
  title = "Something went wrong",
  description = "We couldn't load this section. Please try again.",
  onRetry,
  actionLabel,
  onAction,
  compact = false,
}: CommandCenterErrorStateProps) {
  return (
    <div
      role="alert"
      className={`flex flex-col items-center justify-center rounded-xl border border-red-500/25 bg-red-500/[0.07] text-center ${
        compact ? "p-6" : "p-10"
      }`}
    >
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-red-500/25 bg-red-500/15">
        <AlertTriangle className="h-5 w-5 text-red-300" aria-hidden="true" />
      </div>

      <h3 className="text-sm font-semibold text-red-200">{title}</h3>

      <p className="mt-1 max-w-xs text-sm text-muted-foreground">{description}</p>

      {onAction && actionLabel ? (
        <Button
          type="button"
          size="sm"
          onClick={onAction}
          className="mt-4"
        >
          {actionLabel}
        </Button>
      ) : (
        onRetry && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onRetry}
            className="mt-4"
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Try again
          </Button>
        )
      )}
    </div>
  );
}
