import Link from "next/link";
import { Command } from "lucide-react";

export function Navbar() {
  return (
    <header className="sticky top-0 z-50 border-b border-border bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-400/25 bg-primary text-primary-foreground shadow-xs">
            <Command className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="text-lg font-semibold tracking-tight text-foreground">
            Stelix
          </span>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-2 sm:gap-3">
          <Link
            href="/login"
            className="rounded-lg px-3.5 py-2 text-sm font-medium text-muted-foreground transition hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Login
          </Link>

          <Link
            href="/signup"
            className="rounded-lg border border-emerald-400/20 bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-[#2a7353] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Sign Up
          </Link>
        </nav>
      </div>
    </header>
  );
}
