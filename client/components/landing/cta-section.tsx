import Link from "next/link";

export function CTASection() {
  return (
    <section className="py-28">
      <div className="mx-auto max-w-4xl px-6 text-center">
        <h2 className="text-4xl font-bold text-foreground sm:text-5xl">
          Ready to Take Control?
        </h2>

        <p className="mt-6 text-muted-foreground">
          Bring your inbox, calendar, tasks, focus, and AI assistant together.
        </p>

        <Link
          href="/signup"
          className="mt-10 inline-block rounded-lg bg-primary px-8 py-4 font-medium text-primary-foreground transition hover:bg-primary/90"
        >
          Launch Stelix
        </Link>
      </div>
    </section>
  );
}