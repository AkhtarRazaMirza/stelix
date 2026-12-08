import Link from "next/link";
import { ArrowLeft, Command, Compass } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-12 text-foreground">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-2xl sm:p-8">
        <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-300">
          <Compass className="h-6 w-6" aria-hidden="true" />
        </span>

        <p className="font-mono text-xs uppercase tracking-widest text-emerald-300">
          404 • Route Not Found
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
          Page not found
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The workspace page you requested does not exist or has been moved.
        </p>

        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <Button asChild>
            <Link href="/command-center">
              <Command className="h-4 w-4" aria-hidden="true" />
              Command Center
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Home
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
