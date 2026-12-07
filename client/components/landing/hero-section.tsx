import Link from "next/link";
import { ArrowRight } from "lucide-react";

export function HeroSection() {
  return (
    <section className="relative overflow-hidden border-b border-border/60">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_60%_at_50%_-15%,rgba(45,106,79,0.18),transparent)]" />
      <div className="relative mx-auto max-w-7xl px-4 py-20 text-center sm:px-6 sm:py-28">
        <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-4 py-1.5 text-xs font-medium text-emerald-300 sm:text-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
          Autonomous Work &amp; Productivity OS
        </div>

        <h1 className="mx-auto max-w-4xl text-4xl font-semibold tracking-tight text-foreground sm:text-5xl md:text-6xl">
          Your Calm, Intelligent
          <br />
          Work OS
        </h1>

        <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
          Unify Gmail, Google Calendar, tasks, Pomodoro focus, personal finance, habits, notes, and an autonomous AI assistant in one grounded workspace.
        </p>

        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <Link
            href="/signup"
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-emerald-400/20 bg-primary px-6 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-[#2a7353] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>Get Started</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>

          <Link
            href="/login"
            className="inline-flex h-11 items-center rounded-xl border border-border bg-card px-6 text-sm font-medium text-foreground transition hover:border-emerald-500/30 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Login
          </Link>
        </div>
      </div>
    </section>
  );
}
