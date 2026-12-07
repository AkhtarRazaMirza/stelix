import { Skeleton } from "@/components/ui/skeleton";

export function CalendarLoadingState() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading calendar">
      <div className="flex items-center justify-between">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-9 w-56" />
      </div>
      <div className="grid grid-cols-7 gap-2">
        {Array.from({ length: 35 }).map((_, index) => (
          <Skeleton key={index} className="h-24 rounded-lg" />
        ))}
      </div>
    </div>
  );
}
