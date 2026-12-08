"use client";

import Link from "next/link";
import { AlertCircle, Command, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-12 text-foreground">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-2xl sm:p-8">
        <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-red-500/30 bg-red-500/15 text-red-300">
          <AlertCircle className="h-6 w-6" aria-hidden="true" />
        </span>

        <h1 className="text-xl font-semibold text-foreground">
          Something interrupted this view
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          An unexpected client error occurred. Your workspace data is safe—try
          reloading this view or returning to Command Center.
        </p>

        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <Button onClick={reset}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try Again
          </Button>
          <Button asChild variant="outline">
            <Link href="/command-center">
              <Command className="h-4 w-4" aria-hidden="true" />
              Command Center
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
