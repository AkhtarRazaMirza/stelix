import { Skeleton } from "@/components/ui/skeleton";

interface LoadingStateProps {
  variant?: "dashboard" | "cards" | "list" | "split" | "form";
  label?: string;
}

export function LoadingState({
  variant = "dashboard",
  label = "Loading workspace...",
}: LoadingStateProps) {
  if (variant === "list") {
    return (
      <div className="space-y-3" role="status" aria-label={label}>
        <Skeleton className="h-10 w-full rounded-xl" />
        <div className="space-y-2 rounded-xl border border-border bg-card p-4">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center justify-between gap-4 py-2">
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-4 w-2/5" />
                <Skeleton className="h-3 w-4/5" />
              </div>
              <Skeleton className="h-6 w-16 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === "cards") {
    return (
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" role="status" aria-label={label}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="space-y-3 rounded-xl border border-border bg-card p-5">
            <Skeleton className="h-5 w-3/5" />
            <Skeleton className="h-3 w-4/5" />
            <Skeleton className="h-10 w-full" />
            <div className="flex gap-2 pt-2">
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="h-5 w-14 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (variant === "split") {
    return (
      <div className="grid gap-6 lg:grid-cols-12" role="status" aria-label={label}>
        <div className="space-y-3 rounded-xl border border-border bg-card p-5 lg:col-span-5">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-44 w-full" />
        </div>
        <div className="space-y-3 rounded-xl border border-border bg-card p-5 lg:col-span-7">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-44 w-full" />
        </div>
      </div>
    );
  }

  if (variant === "form") {
    return (
      <div className="space-y-6" role="status" aria-label={label}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-4 rounded-xl border border-border bg-card p-6">
            <Skeleton className="h-5 w-44" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6" role="status" aria-label={label}>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="space-y-2.5 rounded-xl border border-border bg-card p-5">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-3 w-32" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 rounded-xl border border-border bg-card p-5 lg:col-span-7">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-56 w-full" />
        </div>
        <div className="space-y-3 rounded-xl border border-border bg-card p-5 lg:col-span-5">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      </div>
    </div>
  );
}
