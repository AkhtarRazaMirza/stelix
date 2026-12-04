"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Command, Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";

import { loginWithGoogle, loginWithEmailPassword, ApiError } from "@/lib/api/auth";
import { GoogleLogin } from "@react-oauth/google";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectUrl = searchParams.get("redirect") || "/command-center";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState("");

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setServerError("Please enter both your email and password.");
      return;
    }

    try {
      setServerError("");
      setSubmitting(true);
      await loginWithEmailPassword({ email: email.trim(), password });
      router.push(redirectUrl);
    } catch (error) {
      setServerError(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Sign in failed. Please try again."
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
      router.push(redirectUrl);
    } catch (error) {
      setServerError(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Google sign in failed. Please try again."
      );
    }
  }

  return (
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

      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-white">Welcome back</h1>
        <p className="mt-1.5 text-sm text-zinc-400">
          Sign in to your command center to manage email and calendar.
        </p>
      </div>

      {serverError && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs font-medium text-red-400 animate-in fade-in duration-200">
          <span className="mt-0.5 inline-block h-1.5 w-1.5 rounded-full bg-red-400 flex-shrink-0" />
          <span>{serverError}</span>
        </div>
      )}

      <form onSubmit={handleEmailLogin} className="space-y-4">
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
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="password" className="block text-xs font-medium text-zinc-300">
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-xs text-zinc-400 hover:text-white transition duration-150"
            >
              Forgot password?
            </Link>
          </div>
          <div className="group relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500 transition-colors group-focus-within:text-zinc-200" />
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              autoComplete="current-password"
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

        <button
          type="submit"
          disabled={submitting}
          className="mt-1.5 h-11 w-full rounded-xl bg-white text-black text-sm font-semibold tracking-tight transition-all duration-150 hover:bg-zinc-200 active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none shadow-md shadow-white/5 flex items-center justify-center gap-2 cursor-pointer"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin text-black" />
              <span>Signing in...</span>
            </>
          ) : (
            <span>Sign In</span>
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
            setServerError("Google sign in was unsuccessful");
          }}
          theme="outline"
          shape="rectangular"
          size="large"
          text="continue_with"
        />
      </div>

      <p className="mt-7 text-center text-xs text-zinc-400">
        New to Stelix?{" "}
        <Link href="/signup" className="font-medium text-white hover:underline underline-offset-4 transition">
          Create an account
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center bg-[#0A0A0A] px-4 py-8 text-white overflow-hidden">
      {/* Background ambient lighting */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_80%_at_50%_-20%,rgba(120,119,198,0.1),rgba(255,255,255,0))]" />

      <Suspense
        fallback={
          <div className="w-full max-w-[420px] h-[520px] rounded-2xl border border-white/10 bg-[#111111] animate-pulse" />
        }
      >
        <LoginForm />
      </Suspense>
    </main>
  );
}
