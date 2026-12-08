import {
  AlertTriangle,
  Check,
  X,
  Mail,
  Calendar,
  Search,
  CheckSquare,
  Timer,
  Wallet,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

import type { AgentAction, AgentActionCategory } from "@/lib/api/agent";

const CATEGORY_ICON: Record<AgentActionCategory, LucideIcon> = {
  email: Mail,
  calendar: Calendar,
  search: Search,
  tasks: CheckSquare,
  focus: Timer,
  finance: Wallet,
  planner: Sparkles,
};

interface ActionResultProps {
  action: AgentAction;
}

interface DetailRow {
  label: string;
  value: string;
}

function asString(value: unknown): string | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === "number") {
    return String(value);
  }
  return undefined;
}

function formatDate(iso: string | undefined): string | undefined {
  if (!iso) return undefined;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return undefined;
  return new Date(ms).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function formatTime(iso: string | undefined): string | undefined {
  if (!iso) return undefined;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return undefined;
  return new Date(ms).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

function buildRows(action: AgentAction): DetailRow[] {
  const detail = action.detail ?? {};
  const rows: DetailRow[] = [];

  if (action.tool === "send_email") {
    const to = asString(detail.to);
    const subject = asString(detail.subject);
    if (to) rows.push({ label: "Recipient", value: to });
    if (subject) rows.push({ label: "Subject", value: subject });
    rows.push({ label: "Status", value: "Sent" });
    return rows;
  }

  if (action.tool === "create_calendar_event") {
    const start = asString(detail.startTime);
    const date = formatDate(start);
    const time = formatTime(start);
    const attendeeCount = asString(detail.attendeeCount);
    if (date) rows.push({ label: "Date", value: date });
    if (time) rows.push({ label: "Time", value: time });
    if (attendeeCount && attendeeCount !== "0") {
      rows.push({ label: "Attendees", value: attendeeCount });
    }
    return rows;
  }

  if (action.tool === "update_calendar_event") {
    const start = asString(detail.startTime);
    const date = formatDate(start);
    const time = formatTime(start);
    if (date) rows.push({ label: "Date", value: date });
    if (time) rows.push({ label: "Time", value: time });
    return rows;
  }

  return rows;
}

function cardTitle(action: AgentAction): string {
  if (action.status === "ambiguous") {
    return "Outcome Uncertain";
  }
  switch (action.tool) {
    case "send_email":
      return action.status === "success" ? "Email Sent" : "Email Failed";
    case "create_calendar_event":
      return action.status === "success"
        ? "Meeting Created"
        : "Meeting Failed";
    case "update_calendar_event":
      return action.status === "success" ? "Event Updated" : "Update Failed";
    case "delete_calendar_event":
      return action.status === "success" ? "Event Cancelled" : "Cancel Failed";
    case "create_task":
      return action.status === "success" ? "Task Created" : "Task Failed";
    case "complete_task":
      return action.status === "success" ? "Task Completed" : "Task Update Failed";
    case "delete_task":
      return action.status === "success" ? "Task Deleted" : "Delete Failed";
    case "start_focus_session":
      return action.status === "success" ? "Focus Timer Started" : "Focus Failed";
    case "capture_quick_note":
      return action.status === "success" ? "Note Captured" : "Capture Failed";
    default:
      return action.summary;
  }
}

export function ActionResult({ action }: ActionResultProps) {
  const Icon = CATEGORY_ICON[action.category] ?? Mail;
  const success = action.status === "success";
  const ambiguous = action.status === "ambiguous";
  const rows = success ? buildRows(action) : [];
  const title = cardTitle(action);
  const showSubtitle = title !== action.summary;

  return (
    <div
      className={`rounded-xl border px-3.5 py-2.5 text-sm ${
        success
          ? "border-emerald-500/25 bg-emerald-500/[0.07]"
          : ambiguous
            ? "border-amber-500/30 bg-amber-500/[0.08]"
            : "border-red-500/25 bg-red-500/[0.07]"
      }`}
    >
      <div className="flex items-center gap-2.5">
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
            success
              ? "bg-emerald-500/18 text-emerald-300"
              : ambiguous
                ? "bg-amber-500/20 text-amber-300"
                : "bg-red-500/18 text-red-300"
          }`}
        >
          {success ? (
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          ) : ambiguous ? (
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </span>

        <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />

        <span
          className={`font-medium ${
            success
              ? "text-foreground"
              : ambiguous
                ? "text-amber-100"
                : "text-red-200"
          }`}
        >
          {title}
        </span>
      </div>

      {showSubtitle && (
        <p className="mt-1 pl-[2.25rem] text-xs text-muted-foreground">
          {action.summary}
        </p>
      )}

      {rows.length > 0 && (
        <dl className="mt-2 space-y-1 pl-[2.25rem]">
          {rows.map((row) => (
            <div key={row.label} className="flex gap-2 text-xs">
              <dt className="w-20 shrink-0 text-muted-foreground">{row.label}</dt>
              <dd className="min-w-0 flex-1 truncate text-foreground">
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
