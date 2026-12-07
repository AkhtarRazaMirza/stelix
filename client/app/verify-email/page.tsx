"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Command,
  Loader2,
} from "lucide-react";

import { ApiError, verifyEmail } from "@/lib/api/auth";
import { Button } from "@/components/ui/button";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";

  const [status, setStatus] = useState<"loading" | "success" | "error">(
    token ? "loading" : "error"
  );
  const [message, setMessage] = useState(
    token
      ? "Verifying your email address..."
      : "Verification token is missing or invalid."
  );

  useEffect(() => {
    if (!token) {
      return;
    }

    let cancelled = false;

    verifyEmail(token)
      .then((res) => {
        if (cancelled) return;
        setStatus("success");
        setMessage(res.message || "Email verified successfully.");
      })
      .catch((error) => {
        if (cancelled) return;
        setStatus("error");
        setMessage(
          error instanceof ApiError
            ? error.message
            : error instanceof Error
              ? error.message
              : "Verification failed. The link may have expired."
        );
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div className="relative w-full max-w-[420px] rounded-2xl border border-border bg-card/95 p-6 shadow-2xl shadow-black/60 sm:p-8">
      <div className="pointer-events-none absolute inset-x-0 -top-px mx-auto h-px w-3/4 bg-gradient-to-r from-transparent via-emerald-400/35 to-transparent" />

      <div className="mb-6 flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/25 bg-primary text-primary-foreground shadow-xs">
          <Command className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="text-lg font-semibold tracking-tight text-foreground">
          Stelix
        </span>
      </div>

      {status === "loading" ? (
        <div className="space-y-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/12 text-emerald-300">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Verifying email
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {message}
          </p>
        </div>
      ) : status === "success" ? (
        <div className="space-y-5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/12 text-emerald-300">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Email verified
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {message} Your Stelix workspace is ready to use.
            </p>
          </div>
          <Button
            asChild
            size="lg"
            className="h-11 w-full rounded-xl font-semibold"
          >
            <Link href="/command-center">
              <span>Open Command Center</span>
            </Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/25 bg-rose-500/12 text-rose-300">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Verification unavailable
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {message}
            </p>
          </div>
          <Button
            asChild
            size="lg"
            className="h-11 w-full rounded-xl font-semibold"
          >
            <Link href="/login">
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Sign In</span>
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-8 text-foreground">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(45,106,79,0.16),transparent)]" />

      <Suspense
        fallback={
          <div className="h-[340px] w-full max-w-[420px] animate-pulse rounded-2xl border border-border bg-card" />
        }
      >
        <VerifyEmailContent />
      </Suspense>
    </main>
  );
}
