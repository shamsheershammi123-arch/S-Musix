"use client";

import React, { useState } from "react";
import { AudioLines, CheckCircle2, Loader2, Mail, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

interface AuthFormProps {
  reason?: string | null;
  onSuccess?: () => void;
  showGuestButton?: boolean;
  onGuest?: () => void;
  nextPath?: string;
}

export function AuthForm({
  reason,
  onSuccess,
  showGuestButton = true,
  onGuest,
  nextPath = "/",
}: AuthFormProps) {
  const { signInWithEmail, signUpWithEmail, signInWithGoogle } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationMsg, setConfirmationMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConfirmationMsg(null);
    setSubmitting(true);

    try {
      if (mode === "signin") {
        const res = await signInWithEmail(email.trim(), password);
        if (res.error) {
          setError(res.error);
        } else {
          onSuccess?.();
        }
      } else {
        const res = await signUpWithEmail(email.trim(), password);
        if (res.error) {
          setError(res.error);
        } else if (res.needsConfirmation) {
          setConfirmationMsg(
            "Account created! Check your email inbox to confirm your address before signing in."
          );
        } else {
          onSuccess?.();
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setGoogleLoading(true);
    const res = await signInWithGoogle(nextPath);
    if (res.error) {
      setError(res.error);
      setGoogleLoading(false);
    }
  };

  return (
    <div className="w-full">
      <div className="flex items-center gap-2.5 mb-3">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 via-cyan-400 to-indigo-500 flex items-center justify-center">
          <AudioLines className="w-5 h-5 text-zinc-950" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-white leading-tight">
            {mode === "signin" ? "Welcome back" : "Create your S-Musix account"}
          </h2>
          <p className="text-xs text-zinc-400">
            {reason || "Sync likes, playlists, history, and cloud uploads."}
          </p>
        </div>
      </div>

      {/* Mode toggle */}
      <div className="grid grid-cols-2 p-1 rounded-xl bg-white/[0.05] mb-4 mt-4">
        <button
          type="button"
          onClick={() => {
            setMode("signin");
            setError(null);
            setConfirmationMsg(null);
          }}
          className={`py-1.5 rounded-lg text-sm font-medium transition cursor-pointer ${
            mode === "signin" ? "bg-white/15 text-white" : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("signup");
            setError(null);
            setConfirmationMsg(null);
          }}
          className={`py-1.5 rounded-lg text-sm font-medium transition cursor-pointer ${
            mode === "signup" ? "bg-white/15 text-white" : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Sign Up
        </button>
      </div>

      {/* Google OAuth */}
      <button
        type="button"
        onClick={handleGoogle}
        disabled={googleLoading || submitting}
        className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl bg-white text-zinc-950 text-sm font-semibold hover:bg-zinc-200 transition disabled:opacity-60 cursor-pointer"
      >
        {googleLoading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
        )}
        Continue with Google
      </button>

      <div className="flex items-center gap-3 my-4">
        <div className="h-px flex-1 bg-white/10" />
        <span className="text-[11px] uppercase tracking-wider text-zinc-500">or email</span>
        <div className="h-px flex-1 bg-white/10" />
      </div>

      {error && (
        <div className="mb-3 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
          {error}
        </div>
      )}

      {confirmationMsg && (
        <div className="mb-3 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{confirmationMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="block text-xs text-zinc-400 mb-1">Email</label>
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400/60 transition"
          />
        </div>
        <div>
          <label className="block text-xs text-zinc-400 mb-1">Password</label>
          <input
            type="password"
            required
            minLength={6}
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 6 characters"
            className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400/60 transition"
          />
        </div>

        <button
          type="submit"
          disabled={submitting || googleLoading}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-semibold transition disabled:opacity-60 cursor-pointer"
        >
          {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
          {mode === "signin" ? "Sign In with Email" : "Create Account"}
        </button>
      </form>

      {showGuestButton && (
        <button
          type="button"
          onClick={onGuest}
          className="w-full mt-3 py-2 text-xs text-zinc-400 hover:text-zinc-200 transition cursor-pointer"
        >
          Continue browsing as Guest
        </button>
      )}
    </div>
  );
}

export function AuthModal() {
  const { authModalOpen, authModalReason, closeAuthModal } = useAuth();

  if (!authModalOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
      onClick={closeAuthModal}
    >
      <div
        className="relative w-full max-w-md glass-panel rounded-3xl p-6 shadow-2xl border border-white/15"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={closeAuthModal}
          aria-label="Close sign in dialog"
          className="absolute top-4 right-4 p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <AuthForm
          reason={authModalReason}
          onSuccess={closeAuthModal}
          onGuest={closeAuthModal}
        />
      </div>
    </div>
  );
}
