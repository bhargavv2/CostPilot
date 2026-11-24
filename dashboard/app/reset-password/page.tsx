"use client";

import React, { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Compass,
  Lock,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  Eye,
  EyeOff,
  Loader2,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { resetPassword, login } = useAuth();

  const token = searchParams.get("token") || "";
  const emailParam = searchParams.get("email") || "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!token) {
      setError("Missing or invalid password reset token.");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match. Please re-enter.");
      return;
    }

    setLoading(true);

    try {
      await resetPassword(emailParam, token, password);
      setSuccess(true);
    } catch (err: any) {
      setError(err?.message || "Failed to reset password. The link may have expired.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md">
      <div className="glass p-7 sm:p-9 border border-zinc-800 bg-zinc-950/90 rounded-2xl shadow-xl space-y-5">
        {/* Header */}
        <div className="text-center space-y-1.5">
          <div className="inline-flex w-10 h-10 rounded-xl bg-zinc-900 border border-zinc-800 items-center justify-center mb-1">
            <Compass className="w-5 h-5 text-zinc-200" />
          </div>

          <h1 className="text-2xl font-bold text-zinc-100 tracking-tight">
            Set New Password
          </h1>
          <p className="text-xs text-zinc-400">
            {emailParam ? (
              <>Resetting password for <strong className="text-zinc-200 font-mono">{emailParam}</strong></>
            ) : (
              "Enter and confirm your new secure password"
            )}
          </p>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Success State */}
        {success ? (
          <div className="space-y-4 pt-2">
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Password Successfully Updated</span>
              </div>
              <p className="text-zinc-300 leading-relaxed text-[11px]">
                Your account password has been changed. You can now sign in using your new credentials.
              </p>
            </div>

            <button
              type="button"
              onClick={async () => {
                if (emailParam) {
                  await login(emailParam);
                }
                router.push("/");
              }}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-all text-xs shadow-sm"
            >
              <span>Continue to CostPilot Dashboard</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          /* Password Reset Form */
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div className="space-y-1.5">
              <label className="text-zinc-300 font-medium block">
                New Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full pl-9 pr-10 py-2 rounded-xl glass-input text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-2.5 text-zinc-500 hover:text-zinc-300"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-zinc-300 font-medium block">
                Confirm New Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full pl-9 pr-4 py-2 rounded-xl glass-input text-xs"
                />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-zinc-900/60 border border-zinc-800 text-[11px] text-zinc-400 space-y-1">
              <p className="font-medium text-zinc-300">Password requirements:</p>
              <p className={password.length >= 8 ? "text-emerald-400" : ""}>
                • Minimum 8 characters
              </p>
              <p className={password && password === confirmPassword ? "text-emerald-400" : ""}>
                • Both passwords match
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-all text-xs active:scale-[0.99] disabled:opacity-50 mt-1 shadow-sm"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-zinc-600" />
                  <span>Updating Password...</span>
                </>
              ) : (
                <>
                  <span>Save New Password</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        )}

        {/* Back to Login link */}
        <div className="pt-2 border-t border-zinc-800 text-center">
          <Link
            href="/login"
            className="text-xs text-zinc-400 hover:text-zinc-200 transition-colors font-medium"
          >
            ← Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-[82vh] flex items-center justify-center py-10 px-4 animate-fade-in">
      <Suspense
        fallback={
          <div className="glass p-8 border border-zinc-800 bg-zinc-950/90 rounded-2xl text-center text-xs text-zinc-400">
            <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-zinc-400" />
            Loading password reset...
          </div>
        }
      >
        <ResetPasswordForm />
      </Suspense>
    </div>
  );
}
