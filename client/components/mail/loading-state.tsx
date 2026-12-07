import { Skeleton } from "@/components/ui/skeleton";

export function MailLoadingState() {
  return (
    <div className="space-y-3 p-4" role="status" aria-label="Loading emails">
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={index}
          className="rounded-xl border border-border/70 bg-surface-recessed p-4"
        >
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-3 h-4 w-3/4" />
          <Skeleton className="mt-2 h-3 w-full" />
        </div>
      ))}
    </div>
  );
}
