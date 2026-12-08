"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Command, Eye, EyeOff, Loader2, Lock, Mail, User } from "lucide-react";

import { loginWithGoogle, registerWithEmailPassword, ApiError } from "@/lib/api/auth";
import { GoogleLogin } from "@react-oauth/google";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBanner } from "@/components/ui/status-banner";

export default function SignupPage() {
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState("");

  const hasMinLength = password.length >= 8;
  const hasLetterAndNumber = /[a-zA-Z]/.test(password) && /[0-9]/.test(password);
  const passwordsMatch = password.length > 0 && password === confirmPassword;

  function validateClientSide(): string | null {
    if (!fullName.trim()) {
      return "Please enter your full name.";
    }
    if (!email.trim() || !email.includes("@")) {
      return "Please enter a valid email address.";
    }
    if (!hasMinLength) {
      return "Password must be at least 8 characters long.";
    }
    if (!hasLetterAndNumber) {
      return "Password must contain at least one letter and one number.";
    }
    if (!passwordsMatch) {
      return "Passwords do not match.";
    }
    return null;
  }

  async function handleEmailSignup(e: React.FormEvent) {
    e.preventDefault();

    const clientValidationError = validateClientSide();
    if (clientValidationError) {
      setServerError(clientValidationError);
      return;
    }

    try {
      setServerError("");
      setSubmitting(true);
      await registerWithEmailPassword({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
      });
      router.push("/command-center");
      router.refresh();
    } catch (error) {
      setServerError(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Registration failed. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleLogin(credentialResponse: { credential?: string }) {
    try {
      setServerError("");

      if (!credentialResponse.credential) {
        throw new Error("Google credential missing");
      }

      await loginWithGoogle(credentialResponse.credential);
      router.push("/command-center");
      router.refresh();
    } catch (error) {
      setServerError(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Google sign up failed. Please try again."
      );
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-8 text-foreground">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(45,106,79,0.16),transparent)]" />

      <div className="relative w-full max-w-[440px] rounded-2xl border border-border bg-card/95 p-6 shadow-2xl shadow-black/60 sm:p-8">
        <div className="pointer-events-none absolute inset-x-0 -top-px mx-auto h-px w-3/4 bg-gradient-to-r from-transparent via-emerald-400/35 to-transparent" />

        <div className="mb-6 flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/25 bg-primary text-primary-foreground shadow-xs">
            <Command className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="text-lg font-semibold tracking-tight text-foreground">Stelix</span>
        </div>

        <div className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Create an account
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Start automating your Gmail, Google Calendar, and daily workflows.
          </p>
        </div>

        {serverError && (
          <StatusBanner tone="error" className="mb-5">
            {serverError}
          </StatusBanner>
        )}

        <form onSubmit={handleEmailSignup} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="fullName">Full name</Label>
            <div className="group relative">
              <User
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-emerald-300"
                aria-hidden="true"
              />
              <Input
                id="fullName"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Jane Doe"
                required
                autoComplete="name"
                className="h-11 rounded-xl pl-10 pr-3.5"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="email">Email address</Label>
            <div className="group relative">
              <Mail
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-emerald-300"
                aria-hidden="true"
              />
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                required
                autoComplete="email"
                autoCapitalize="none"
                className="h-11 rounded-xl pl-10 pr-3.5"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <div className="group relative">
              <Lock
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-emerald-300"
                aria-hidden="true"
              />
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                autoComplete="new-password"
                className="h-11 rounded-xl pl-10 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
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
                placeholder="••••••••"
                required
                autoComplete="new-password"
                className="h-11 rounded-xl pl-10 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
              >
                {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {password.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-border bg-surface-recessed p-3 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-full transition-colors ${
                    hasMinLength
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  <Check className="h-2.5 w-2.5" />
                </span>
                <span className={hasMinLength ? "text-foreground" : "text-muted-foreground"}>
                  At least 8 characters
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-full transition-colors ${
                    hasLetterAndNumber
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  <Check className="h-2.5 w-2.5" />
                </span>
                <span className={hasLetterAndNumber ? "text-foreground" : "text-muted-foreground"}>
                  Contains at least one letter and one number
                </span>
              </div>
              {confirmPassword.length > 0 && (
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full transition-colors ${
                      passwordsMatch
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    <Check className="h-2.5 w-2.5" />
                  </span>
                  <span className={passwordsMatch ? "text-foreground" : "text-muted-foreground"}>
                    Passwords match
                  </span>
                </div>
              )}
            </div>
          )}

          <Button
            type="submit"
            size="lg"
            disabled={submitting}
            className="mt-2 h-11 w-full rounded-xl font-semibold"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Creating account...</span>
              </>
            ) : (
              <span>Create Account</span>
            )}
          </Button>
        </form>

        {process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ? (
          <>
            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-[11px] uppercase tracking-wider">
                <span className="bg-card px-3 font-medium text-muted-foreground">
                  or continue with
                </span>
              </div>
            </div>

            <div className="flex min-h-[44px] justify-center">
              <GoogleLogin
                onSuccess={handleGoogleLogin}
                onError={() => {
                  setServerError("Google sign up was unsuccessful");
                }}
                theme="outline"
                shape="rectangular"
                size="large"
                text="signup_with"
              />
            </div>
          </>
        ) : null}

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-medium text-emerald-300 underline-offset-4 transition hover:text-emerald-200 hover:underline"
          >
            Sign In
          </Link>
        </p>
      </div>
    </main>
  );
}
