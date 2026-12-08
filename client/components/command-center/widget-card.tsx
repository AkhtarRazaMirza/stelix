import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface WidgetCardProps {
  title: string;
  icon?: LucideIcon;
  badge?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}

export function WidgetCard({
  title,
  icon: Icon,
  badge,
  action,
  children,
  className = "",
  contentClassName = "",
}: WidgetCardProps) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.35)]",
        className
      )}
    >
      <header className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          {Icon && (
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-recessed text-muted-foreground">
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          )}

          <h2 className="truncate text-sm font-semibold text-foreground">
            {title}
          </h2>

          {badge}
        </div>

        {action && <div className="shrink-0">{action}</div>}
      </header>

      <div className={cn("min-w-0 flex-1", contentClassName)}>{children}</div>
    </section>
  );
}
