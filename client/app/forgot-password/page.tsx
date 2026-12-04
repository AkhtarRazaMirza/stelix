"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, CheckCircle2, Command, Loader2, Mail } from "lucide-react";

import { forgotPassword, ApiError } from "@/lib/api/auth";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !email.includes("@")) {
      setServerError("Please enter a valid email address.");
      return;
    }

    try {
      setServerError("");
      setSubmitting(true);
      await forgotPassword(email.trim());
      setSubmitted(true);
    } catch (error) {
      setServerError(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Failed to send reset link. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-[#0A0A0A] px-4 py-8 text-white overflow-hidden">
      {/* Background ambient lighting */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(120,119,198,0.1),rgba(255,255,255,0))]" />

      <div className="relative w-full max-w-[420px] rounded-2xl border border-white/10 bg-[#111111]/90 p-7 sm:p-8 backdrop-blur-xl shadow-2xl shadow-black/80 ring-1 ring-white/5">
        {/* Subtle top card glow highlight */}
        <div className="pointer-events-none absolute inset-x-0 -top-px mx-auto h-px w-3/4 bg-gradient-to-r from-transparent via-white/20 to-transparent" />

        {/* Brand header */}
        <div className="flex items-center gap-2.5 mb-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-black shadow-sm ring-1 ring-white/20">
            <Command className="h-5 w-5" />
          </div>
          <span className="text-lg font-semibold tracking-tight text-white">Stelix</span>
        </div>

        {submitted ? (
          <div className="space-y-5 animate-in fade-in duration-200">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-white">Check your email</h1>
              <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                If an account exists for <span className="font-medium text-zinc-200">{email}</span>, you will receive a secure password reset link shortly.
              </p>
            </div>
            <Link
              href="/login"
              className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-white text-sm font-semibold text-black transition hover:bg-zinc-200"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Sign In</span>
            </Link>
          </div>
        ) : (
          <>
            <div className="mb-6">
              <h1 className="text-2xl font-semibold tracking-tight text-white">Reset password</h1>
              <p className="mt-1.5 text-sm text-zinc-400">
                Enter your email address and we will send you a password reset link.
              </p>
            </div>

            {serverError && (
              <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs font-medium text-red-400 animate-in fade-in duration-200">
                <span className="mt-0.5 inline-block h-1.5 w-1.5 rounded-full bg-red-400 flex-shrink-0" />
                <span>{serverError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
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

              <button
                type="submit"
                disabled={submitting}
                className="mt-1.5 h-11 w-full rounded-xl bg-white text-black text-sm font-semibold tracking-tight transition-all duration-150 hover:bg-zinc-200 active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none shadow-md shadow-white/5 flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-black" />
                    <span>Sending link...</span>
                  </>
                ) : (
                  <span>Send Reset Link</span>
                )}
              </button>
            </form>

            <div className="mt-7 text-center">
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white transition"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Sign In</span>
              </Link>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
