const steps = [
  { title: "Connect Gmail", detail: "Sync your inbox and sent threads securely." },
  { title: "Connect Calendar", detail: "Merge meetings with personal blocks and deadlines." },
  { title: "Ask Stelix", detail: "Triage work or schedule events in plain language." },
  { title: "Get Work Done", detail: "Stay focused with tasks, Pomodoro, and reviews." },
];

export function HowItWorksSection() {
  return (
    <section className="border-t border-border/60 py-16 sm:py-20">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <div className="mb-12 text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
            Workflow
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            How It Works
          </h2>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 md:grid-cols-4">
          {steps.map((step, index) => (
            <div
              key={step.title}
              className="rounded-2xl border border-border bg-card p-5 text-left"
            >
              <div className="mb-3 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/25 bg-emerald-500/10 font-mono text-sm font-semibold text-emerald-300">
                {index + 1}
              </div>

              <h3 className="font-semibold text-foreground">{step.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {step.detail}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
