"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, Command, Eye, EyeOff, Loader2, Lock, Mail, User } from "lucide-react";

import { loginWithGoogle, registerWithEmailPassword, ApiError } from "@/lib/api/auth";
import { GoogleLogin } from "@react-oauth/google";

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
    <main className="relative flex min-h-screen items-center justify-center bg-[#0A0A0A] px-4 py-8 text-white overflow-hidden">
      {/* Background ambient lighting */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(120,119,198,0.1),rgba(255,255,255,0))]" />

      <div className="relative w-full max-w-[440px] rounded-2xl border border-white/10 bg-[#111111]/90 p-7 sm:p-8 backdrop-blur-xl shadow-2xl shadow-black/80 ring-1 ring-white/5">
        {/* Subtle top card glow highlight */}
        <div className="pointer-events-none absolute inset-x-0 -top-px mx-auto h-px w-3/4 bg-gradient-to-r from-transparent via-white/20 to-transparent" />

        {/* Brand header */}
        <div className="flex items-center gap-2.5 mb-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-black shadow-sm ring-1 ring-white/20">
            <Command className="h-5 w-5" />
          </div>
          <span className="text-lg font-semibold tracking-tight text-white">Stelix</span>
        </div>

        <div className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-white">Create an account</h1>
          <p className="mt-1.5 text-sm text-zinc-400">
            Start automating your Gmail and Google Calendar with AI.
          </p>
        </div>

        {serverError && (
          <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs font-medium text-red-400 animate-in fade-in duration-200">
            <span className="mt-0.5 inline-block h-1.5 w-1.5 rounded-full bg-red-400 flex-shrink-0" />
            <span>{serverError}</span>
          </div>
        )}

        <form onSubmit={handleEmailSignup} className="space-y-4">
          <div>
            <label htmlFor="fullName" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Full name
            </label>
            <div className="group relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500 transition-colors group-focus-within:text-zinc-200" />
              <input
                id="fullName"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Jane Doe"
                required
                autoComplete="name"
                className="w-full h-11 rounded-xl border border-white/10 bg-black/60 pl-10 pr-3.5 text-sm text-zinc-100 placeholder:text-zinc-600 transition duration-150 hover:border-white/20 focus:border-white/30 focus:bg-black/90 focus:outline-none focus:ring-1 focus:ring-white/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="email" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Email address
            </label>
            <div className="group relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500 transition-colors group-focus-within:text-zinc-200" />
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                required
                autoComplete="email"
                autoCapitalize="none"
                className="w-full h-11 rounded-xl border border-white/10 bg-black/60 pl-10 pr-3.5 text-sm text-zinc-100 placeholder:text-zinc-600 transition duration-150 hover:border-white/20 focus:border-white/30 focus:bg-black/90 focus:outline-none focus:ring-1 focus:ring-white/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Password
            </label>
            <div className="group relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500 transition-colors group-focus-within:text-zinc-200" />
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                autoComplete="new-password"
                className="w-full h-11 rounded-xl border border-white/10 bg-black/60 pl-10 pr-10 text-sm text-zinc-100 placeholder:text-zinc-600 transition duration-150 hover:border-white/20 focus:border-white/30 focus:bg-black/90 focus:outline-none focus:ring-1 focus:ring-white/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-zinc-500 hover:text-zinc-200 hover:bg-white/5 transition"
                tabIndex={-1}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="confirmPassword" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Confirm password
            </label>
            <div className="group relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500 transition-colors group-focus-within:text-zinc-200" />
              <input
                id="confirmPassword"
                type={showConfirmPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                required
                autoComplete="new-password"
                className="w-full h-11 rounded-xl border border-white/10 bg-black/60 pl-10 pr-10 text-sm text-zinc-100 placeholder:text-zinc-600 transition duration-150 hover:border-white/20 focus:border-white/30 focus:bg-black/90 focus:outline-none focus:ring-1 focus:ring-white/20"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-zinc-500 hover:text-zinc-200 hover:bg-white/5 transition"
                tabIndex={-1}
                aria-label={showConfirmPassword ? "Hide password" : "Show password"}
              >
                {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Interactive Password Requirements Checklist */}
          {password.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-white/5 bg-black/40 p-3 text-[11px] text-zinc-400 animate-in fade-in duration-150">
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-3.5 w-3.5 items-center justify-center rounded-full transition-colors ${
                    hasMinLength ? "bg-emerald-500/20 text-emerald-400" : "bg-zinc-800 text-zinc-600"
                  }`}
                >
                  <Check className="h-2.5 w-2.5" />
                </div>
                <span className={hasMinLength ? "text-zinc-300" : "text-zinc-500"}>
                  At least 8 characters
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div
                  className={`flex h-3.5 w-3.5 items-center justify-center rounded-full transition-colors ${
                    hasLetterAndNumber ? "bg-emerald-500/20 text-emerald-400" : "bg-zinc-800 text-zinc-600"
                  }`}
                >
                  <Check className="h-2.5 w-2.5" />
                </div>
                <span className={hasLetterAndNumber ? "text-zinc-300" : "text-zinc-500"}>
                  Contains at least one letter and one number
                </span>
              </div>
              {confirmPassword.length > 0 && (
                <div className="flex items-center gap-2">
                  <div
                    className={`flex h-3.5 w-3.5 items-center justify-center rounded-full transition-colors ${
                      passwordsMatch ? "bg-emerald-500/20 text-emerald-400" : "bg-zinc-800 text-zinc-600"
                    }`}
                  >
                    <Check className="h-2.5 w-2.5" />
                  </div>
                  <span className={passwordsMatch ? "text-zinc-300" : "text-zinc-500"}>
                    Passwords match
                  </span>
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 h-11 w-full rounded-xl bg-white text-black text-sm font-semibold tracking-tight transition-all duration-150 hover:bg-zinc-200 active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none shadow-md shadow-white/5 flex items-center justify-center gap-2 cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-black" />
                <span>Creating account...</span>
              </>
            ) : (
              <span>Create Account</span>
            )}
          </button>
        </form>

        {/* Modern subtle divider */}
        <div className="relative my-6">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-white/[0.08]" />
          </div>
          <div className="relative flex justify-center text-[11px] uppercase tracking-wider">
            <span className="bg-[#111111] px-3 font-medium text-zinc-500">or continue with</span>
          </div>
        </div>

        {/* Google Login wrapper */}
        <div className="flex justify-center min-h-[44px]">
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

        <p className="mt-7 text-center text-xs text-zinc-400">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-white hover:underline underline-offset-4 transition">
            Sign In
          </Link>
        </p>
      </div>
    </main>
  );
}
