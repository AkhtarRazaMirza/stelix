"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Command,
  Eye,
  EyeOff,
  Loader2,
  Lock,
} from "lucide-react";

import { ApiError, resetPassword } from "@/lib/api/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBanner } from "@/components/ui/status-banner";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [serverError, setServerError] = useState("");

  const hasMinLength = newPassword.length >= 8;
  const hasLetterAndNumber =
    /[a-zA-Z]/.test(newPassword) && /[0-9]/.test(newPassword);
  const passwordsMatch =
    newPassword.length > 0 && newPassword === confirmPassword;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!token) {
      setServerError(
        "Missing or invalid password reset token. Please request a new reset link."
      );
      return;
    }

    if (!hasMinLength) {
      setServerError("Password must be at least 8 characters long.");
      return;
    }
    if (!hasLetterAndNumber) {
      setServerError(
        "Password must contain at least one letter and one number."
      );
      return;
    }
    if (!passwordsMatch) {
      setServerError("Passwords do not match.");
      return;
    }

    try {
      setServerError("");
      setSubmitting(true);
      await resetPassword({ token, newPassword });
      setCompleted(true);
    } catch (error) {
      setServerError(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Unable to reset password. Please request a new reset link."
      );
    } finally {
      setSubmitting(false);
    }
  }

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

      {completed ? (
        <div className="space-y-5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/12 text-emerald-300">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Password updated
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Your password has been reset securely. You can now sign in with
              your new password.
            </p>
          </div>
          <Button
            asChild
            size="lg"
            className="h-11 w-full rounded-xl font-semibold"
          >
            <Link href="/login">
              <span>Continue to Sign In</span>
            </Link>
          </Button>
        </div>
      ) : !token ? (
        <div className="space-y-5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/25 bg-rose-500/12 text-rose-300">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Invalid reset link
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              This password reset link is missing a valid token or has expired.
              Request a fresh link to reset your password.
            </p>
          </div>
          <Button
            asChild
            size="lg"
            className="h-11 w-full rounded-xl font-semibold"
          >
            <Link href="/forgot-password">
              <span>Request New Reset Link</span>
            </Link>
          </Button>
          <div className="text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition hover:text-emerald-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Sign In</span>
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="mb-6">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Choose a new password
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Enter a strong password to secure your Stelix workspace account.
            </p>
          </div>

          {serverError && (
            <StatusBanner tone="error" className="mb-5">
              <span>{serverError} </span>
              <Link
                href="/forgot-password"
                className="font-medium underline underline-offset-4"
              >
                Request a new link
              </Link>
            </StatusBanner>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="newPassword">New password</Label>
              <div className="group relative">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-emerald-300"
                  aria-hidden="true"
                />
                <Input
                  id="newPassword"
                  type={showPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  required
                  autoComplete="new-password"
                  className="h-11 rounded-xl pl-10 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition hover:text-foreground"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="confirmPassword">Confirm password</Label>
              <div className="group relative">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-emerald-300"
                  aria-hidden="true"
                />
                <Input
                  id="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new password"
                  required
                  autoComplete="new-password"
                  className="h-11 rounded-xl pl-10 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition hover:text-foreground"
                  aria-label={
                    showConfirmPassword ? "Hide password" : "Show password"
                  }
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <ul className="space-y-1.5 pt-1 text-xs text-muted-foreground">
              <li className="flex items-center gap-2">
                <Check
                  className={`h-3.5 w-3.5 ${hasMinLength ? "text-emerald-400" : "text-muted-foreground/50"}`}
                />
                <span className={hasMinLength ? "text-foreground" : ""}>
                  At least 8 characters
                </span>
              </li>
              <li className="flex items-center gap-2">
                <Check
                  className={`h-3.5 w-3.5 ${hasLetterAndNumber ? "text-emerald-400" : "text-muted-foreground/50"}`}
                />
                <span className={hasLetterAndNumber ? "text-foreground" : ""}>
                  Contains both a letter and a number
                </span>
              </li>
              <li className="flex items-center gap-2">
                <Check
                  className={`h-3.5 w-3.5 ${passwordsMatch ? "text-emerald-400" : "text-muted-foreground/50"}`}
                />
                <span className={passwordsMatch ? "text-foreground" : ""}>
                  Passwords match
                </span>
              </li>
            </ul>

            <Button
              type="submit"
              size="lg"
              disabled={submitting}
              className="mt-1.5 h-11 w-full rounded-xl font-semibold"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Updating password...</span>
                </>
              ) : (
                <span>Update Password</span>
              )}
            </Button>
          </form>

          <div className="mt-6 text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition hover:text-emerald-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Sign In</span>
            </Link>
          </div>
        </>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-8 text-foreground">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(45,106,79,0.16),transparent)]" />

      <Suspense
        fallback={
          <div className="h-[460px] w-full max-w-[420px] animate-pulse rounded-2xl border border-border bg-card" />
        }
      >
        <ResetPasswordForm />
      </Suspense>
    </main>
  );
}
