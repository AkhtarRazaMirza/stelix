import Link from "next/link";
import type { ReactNode } from "react";
import { AlertCircle, RefreshCw, ShieldAlert, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { classifyError } from "@/lib/error-utils";

export type ErrorKind =
  | "network"
  | "auth"
  | "permission"
  | "validation"
  | "not-found"
  | "integration"
  | "server"
  | "unknown";

interface ErrorStateProps {
  title?: string;
  description?: string;
  error?: unknown;
  kind?: ErrorKind;
  onRetry?: () => void;
  retryLabel?: string;
  compact?: boolean;
  action?: ReactNode;
  className?: string;
}

const KIND_ICON = {
  network: WifiOff,
  auth: ShieldAlert,
  permission: ShieldAlert,
  validation: AlertCircle,
  "not-found": AlertCircle,
  integration: AlertCircle,
  server: AlertCircle,
  unknown: AlertCircle,
};

export function ErrorState({
  title,
  description,
  error,
  kind,
  onRetry,
  retryLabel = "Try Again",
  compact = false,
  action,
  className,
}: ErrorStateProps) {
  const classified = error !== undefined ? classifyError(error) : null;
  const resolvedKind = kind ?? classified?.kind ?? "unknown";
  const resolvedTitle = title ?? classified?.title ?? "Something went wrong";
  const resolvedDescription =
    description ??
    classified?.description ??
    "We couldn't load this view. Please try again.";
  const Icon = KIND_ICON[resolvedKind];

  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-red-500/25 bg-red-500/[0.07] text-center",
        compact ? "px-5 py-6" : "px-6 py-10",
        className
      )}
    >
      <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/15 text-red-300">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>

      <h3 className="text-base font-semibold text-red-200">{resolvedTitle}</h3>

      <p className="mt-1.5 max-w-md text-sm text-foreground/85">
        {resolvedDescription}
      </p>

      {(onRetry || action || classified?.actionHref) && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {retryLabel}
            </Button>
          )}
          {classified?.actionHref && classified?.actionLabel && !action && (
            <Button asChild size="sm">
              <Link href={classified.actionHref}>{classified.actionLabel}</Link>
            </Button>
          )}
          {action}
        </div>
      )}
    </div>
  );
}
