import {
  Bot,
  Inbox,
  Calendar,
  CheckSquare,
  Timer,
  Wallet,
} from "lucide-react";

const features = [
  {
    icon: Bot,
    title: "AI Work Agent",
    description:
      "Manage emails, schedule events, and run workflows using natural language.",
  },
  {
    icon: Inbox,
    title: "Smart Mail & Inbox",
    description:
      "Read, search, summarize, and reply to Gmail threads cleanly.",
  },
  {
    icon: Calendar,
    title: "Unified Planner",
    description:
      "Combine Google Calendar meetings, personal time blocks, and task deadlines.",
  },
  {
    icon: CheckSquare,
    title: "Tasks & Habits",
    description:
      "Kanban boards, recurring tasks, and daily habit streaks built for momentum.",
  },
  {
    icon: Timer,
    title: "Deep Focus Timer",
    description:
      "Timestamp-synced Pomodoro blocks linked directly to active tasks.",
  },
  {
    icon: Wallet,
    title: "Finance & Notes",
    description:
      "Track budgets, monthly cashflow, quick capture notes, and daily reviews.",
  },
];

export function FeaturesSection() {
  return (
    <section className="py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="mb-12 text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
            Unified Workspace
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Everything in One Place
          </h2>
        </div>

        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => {
            const Icon = feature.icon;

            return (
              <div
                key={feature.title}
                className="rounded-2xl border border-border bg-card p-6 transition hover:border-emerald-500/30"
              >
                <span className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-300">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>

                <h3 className="mb-1.5 text-lg font-semibold text-foreground">
                  {feature.title}
                </h3>

                <p className="text-sm leading-relaxed text-muted-foreground">
                  {feature.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
