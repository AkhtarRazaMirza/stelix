import Link from "next/link";

export function HeroSection() {
    return (
        <section className="relative overflow-hidden">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_60%_at_50%_-15%,rgba(45,106,79,0.16),transparent)]" />
            <div className="relative mx-auto max-w-7xl px-6 py-28 text-center sm:py-32">
                <div className="mb-6 inline-flex rounded-full border border-emerald-500/20 bg-emerald-500/10 px-4 py-1.5 text-sm text-emerald-300">
                    Autonomous Work &amp; Productivity OS
                </div>

                <h1 className="mx-auto max-w-4xl text-4xl font-bold tracking-tight text-foreground sm:text-5xl md:text-7xl">
                    Your Calm, Intelligent
                    <br />
                    Work OS
                </h1>

                <p className="mx-auto mt-6 max-w-2xl text-base text-muted-foreground sm:text-lg">
                    Unify Gmail, Google Calendar, tasks, Pomodoro focus, personal finance, habits, notes, and an autonomous AI assistant in one grounded workspace.
                </p>

                <div className="mt-10 flex flex-wrap justify-center gap-4">
                    <Link
                        href="/signup"
                        className="rounded-lg bg-primary px-6 py-3 font-medium text-primary-foreground transition hover:bg-primary/90"
                    >
                        Get Started
                    </Link>

                    <Link
                        href="/login"
                        className="rounded-lg border border-border bg-card px-6 py-3 font-medium text-foreground transition hover:bg-accent"
                    >
                        Login
                    </Link>
                </div>
            </div>
        </section>
    );
}