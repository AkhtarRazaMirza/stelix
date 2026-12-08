import type { ReactNode } from "react";
import { Calendar } from "lucide-react";

interface CalendarEmptyStateProps {
  title: string;
  description: string;
  children?: ReactNode;
}

export function CalendarEmptyState({
  title,
  description,
  children,
}: CalendarEmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 px-6 py-12 text-center">
      <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-muted/60 text-muted-foreground">
        <Calendar className="h-5 w-5" aria-hidden="true" />
      </span>
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">{description}</p>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}
