"use client";

import { memo } from "react";
import {
  Mail,
  CalendarClock,
  Send,
  UserPlus,
  type LucideIcon,
} from "lucide-react";

import type { CommandCenterMetrics } from "@/lib/api/command-center";
import { MetricsSkeleton } from "./loading-state";

interface ProductivitySummaryProps {
  metrics: CommandCenterMetrics;
  gmailConnected: boolean;
  calendarConnected: boolean;
  loading?: boolean;
}

interface Metric {
  id: string;
  label: string;
  value: number;
  icon: LucideIcon;
  available: boolean;
}

function MetricTile({ metric }: { metric: Metric }) {
  const Icon = metric.icon;

  return (
    <div className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-xs font-medium text-muted-foreground">
          {metric.label}
        </p>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-recessed text-muted-foreground">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>

      <p className="mt-3 text-2xl font-semibold tracking-tight tabular-nums text-foreground sm:text-3xl">
        {metric.available ? metric.value : "—"}
      </p>
    </div>
  );
}

function ProductivitySummaryComponent({
  metrics,
  gmailConnected,
  calendarConnected,
  loading,
}: ProductivitySummaryProps) {
  if (loading) {
    return <MetricsSkeleton />;
  }

  const tiles: Metric[] = [
    {
      id: "unread",
      label: "Unread Emails",
      value: metrics.unreadEmails,
      icon: Mail,
      available: gmailConnected,
    },
    {
      id: "meetings-today",
      label: "Meetings Today",
      value: metrics.meetingsToday,
      icon: CalendarClock,
      available: calendarConnected,
    },
    {
      id: "emails-sent",
      label: "Emails Sent",
      value: metrics.emailsSent,
      icon: Send,
      available: gmailConnected,
    },
    {
      id: "upcoming-invites",
      label: "Upcoming Invites",
      value: metrics.upcomingInvites,
      icon: UserPlus,
      available: calendarConnected,
    },
  ];

  return (
    <section aria-label="Productivity summary">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {tiles.map((metric) => (
          <MetricTile key={metric.id} metric={metric} />
        ))}
      </div>
    </section>
  );
}

export const ProductivitySummary = memo(ProductivitySummaryComponent);
