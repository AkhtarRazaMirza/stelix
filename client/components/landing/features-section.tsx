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
    <section className="py-20">
      <div className="mx-auto max-w-7xl px-6">
        <div className="mb-14 text-center">
          <h2 className="text-3xl font-bold text-foreground sm:text-4xl">
            Everything in One Place
          </h2>
        </div>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => {
            const Icon = feature.icon;

            return (
              <div
                key={feature.title}
                className="rounded-2xl border border-border bg-card p-8 transition hover:border-emerald-500/30"
              >
                <Icon className="mb-4 h-7 w-7 text-emerald-400" />

                <h3 className="mb-2 text-xl font-semibold text-foreground">
                  {feature.title}
                </h3>

                <p className="text-muted-foreground">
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