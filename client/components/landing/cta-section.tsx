import Link from "next/link";
import { ArrowRight } from "lucide-react";

export function CTASection() {
  return (
    <section className="border-t border-border/60 py-20 sm:py-24">
      <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
        <h2 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Ready to Take Control?
        </h2>

        <p className="mx-auto mt-4 max-w-xl text-sm text-muted-foreground sm:text-base">
          Bring your inbox, calendar, tasks, focus, and AI assistant together in one calm workspace.
        </p>

        <Link
          href="/signup"
          className="mt-8 inline-flex h-11 items-center gap-2 rounded-xl border border-emerald-400/20 bg-primary px-7 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-[#2a7353] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>Launch Stelix</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
