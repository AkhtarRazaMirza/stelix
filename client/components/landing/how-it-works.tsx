const steps = [
  "Connect Gmail",
  "Connect Google Calendar",
  "Ask Stelix",
  "Get Work Done",
];

export function HowItWorksSection() {
  return (
    <section className="py-20">
      <div className="mx-auto max-w-5xl px-6">
        <h2 className="mb-14 text-center text-3xl font-bold text-foreground sm:text-4xl">
          How It Works
        </h2>

        <div className="grid gap-6 sm:grid-cols-2 md:grid-cols-4">
          {steps.map((step, index) => (
            <div
              key={step}
              className="rounded-2xl border border-border bg-card p-6 text-center"
            >
              <div className="mb-3 text-3xl font-bold text-emerald-400/80">
                {index + 1}
              </div>

              <p className="font-medium text-foreground">{step}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}