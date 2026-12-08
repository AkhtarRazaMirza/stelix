import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  title: string;
  description: string;
  icon?: LucideIcon;
  compact?: boolean;
  className?: string;
  children?: ReactNode;
}

export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  compact = false,
  className,
  children,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/60 text-center",
        compact ? "px-5 py-7" : "px-6 py-12",
        className
      )}
    >
      <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-muted/60 text-muted-foreground">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>

      <h3 className="text-base font-semibold text-foreground">{title}</h3>

      <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
        {description}
      </p>

      {children && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {children}
        </div>
      )}
    </div>
  );
}
