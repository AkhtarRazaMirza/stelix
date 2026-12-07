import { CalendarEvent } from "@/types/calendar";
import { Badge } from "@/components/ui/badge";

interface EventItemProps {
  event: CalendarEvent;
}

export function EventItem({ event }: EventItemProps) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 transition-colors hover:border-emerald-500/30 hover:bg-muted/35">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-semibold text-foreground">
            {event.title}
          </h3>

          <p className="mt-2 text-sm text-muted-foreground">
            {new Date(event.start).toLocaleString()}
          </p>

          <p className="text-sm text-subtle-foreground">
            Ends: {new Date(event.end).toLocaleString()}
          </p>
        </div>

        <Badge variant="success" className="shrink-0">
          {event.status}
        </Badge>
      </div>

      {event.htmlLink && (
        <a
          href={event.htmlLink}
          target="_blank"
          rel="noreferrer"
          className="mt-4 inline-block text-sm font-medium text-emerald-300 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
        >
          Open in Google Calendar →
        </a>
      )}
    </div>
  );
}
