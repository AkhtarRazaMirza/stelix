import type { LucideIcon } from "lucide-react";
import { Card } from "./card";
import { cn } from "@/lib/utils";

type StatTone = "default" | "emerald" | "sky" | "amber" | "rose";

const TONE_VALUE: Record<StatTone, string> = {
  default: "text-foreground",
  emerald: "text-emerald-400",
  sky: "text-sky-400",
  amber: "text-amber-300",
  rose: "text-rose-400",
};

interface StatCardProps {
  title: string;
  value: string | number;
  description?: string;
  icon?: LucideIcon;
  tone?: StatTone;
  className?: string;
}

export function StatCard({
  title,
  value,
  description,
  icon: Icon,
  tone = "default",
  className,
}: StatCardProps) {
  return (
    <Card className={cn("min-w-0 p-4 sm:p-5", className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="truncate text-xs font-medium text-muted-foreground">
          {title}
        </p>
        {Icon && (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-muted-foreground">
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        )}
      </div>

      <p
        className={cn(
          "mt-2 truncate text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl",
          TONE_VALUE[tone]
        )}
      >
        {value}
      </p>

      {description && (
        <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">
          {description}
        </p>
      )}
    </Card>
  );
}
