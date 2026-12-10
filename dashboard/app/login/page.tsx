"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Compass,
  Lock,
  Mail,
  User as UserIcon,
  ArrowRight,
  CheckCircle2,
  Loader2,
  X,
  Send,
  ExternalLink,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";

export default function LoginPage() {
  const router = useRouter();
  const { login, signup, loginWithSocial, requestPasswordReset, oauthEnabled } = useAuth();

  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [socialLoading, setSocialLoading] = useState<"google" | "github" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [showGoogleChooser, setShowGoogleChooser] = useState(false);
  const [customGoogleEmail, setCustomGoogleEmail] = useState("");

  const [forgotEmail, setForgotEmail] = useState("");
  const [resetDispatched, setResetDispatched] = useState(false);
  const [generatedResetLink, setGeneratedResetLink] = useState<string | null>(null);
  const [deliveredViaGmail, setDeliveredViaGmail] = useState(false);
  const [deliveryInfo, setDeliveryInfo] = useState<string | null>(null);
  const [gmailInboxUrl, setGmailInboxUrl] = useState<string>("https://mail.google.com");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setMessage("Please enter your email and password.");
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      if (mode === "signin") {
        await login(email, password);
      } else {
        await signup(email, password, name);
      }
      router.push("/");
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : "Sign in failed. Please check your credentials.");
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotEmail) {
      setMessage("Please enter your email address.");
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      const res = await requestPasswordReset(forgotEmail);
      setGeneratedResetLink(res.resetLink);
      setDeliveredViaGmail(!!res.delivered);
      setDeliveryInfo(res.error || res.note || null);
      if (res.gmailInboxUrl) setGmailInboxUrl(res.gmailInboxUrl);
      setResetDispatched(true);
    } catch {
      setMessage("Could not send password reset email.");
    } finally {
      setLoading(false);
    }
  };

  const handleSocialLogin = async (
    provider: "google" | "github",
    profile?: { name: string; email: string }
  ) => {
    setSocialLoading(provider);
    setMessage(null);

    const outcome = await loginWithSocial(provider, profile);
    if (outcome === "redirected") {
      return;
    }

    setSocialLoading(null);
    setShowGoogleChooser(false);
    router.push("/");
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center py-10 px-4 animate-fade-in">
      <div className="w-full max-w-sm border border-zinc-800 bg-[#111114] rounded-2xl p-7 space-y-5">
        {/* Header */}
        <div className="text-center space-y-1.5">
          <div className="inline-flex w-9 h-9 rounded-xl bg-zinc-900 border border-zinc-800 items-center justify-center mb-1">
            <Compass className="w-4 h-4 text-zinc-200" />
          </div>

          <h1 className="text-xl font-semibold text-zinc-100 tracking-tight">
            {mode === "signin"
              ? "Sign in to CostPilot"
              : mode === "signup"
              ? "Create your account"
              : "Reset your password"}
          </h1>
          <p className="text-xs text-zinc-400">
            {mode === "forgot"
              ? "We’ll email you a link to set a new password"
              : "Manage AWS spend safely with Terraform"}
          </p>
        </div>

        {/* Social Sign-In */}
        {mode !== "forgot" && (
          <>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() =>
                  oauthEnabled.google ? handleSocialLogin("google") : setShowGoogleChooser(true)
                }
                disabled={socialLoading !== null}
                className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl text-xs font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-colors disabled:opacity-50"
              >
                {socialLoading === "google" ? (
                  <Loader2 className="w-4 h-4 animate-spin text-zinc-600" />
                ) : (
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                )}
                <span>{mode === "signin" ? "Continue with Google" : "Sign up with Google"}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSocialLogin("github")}
                disabled={socialLoading !== null}
                className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl text-xs font-medium text-zinc-200 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors disabled:opacity-50"
              >
                {socialLoading === "github" ? (
                  <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
                ) : (
                  <svg className="w-4 h-4 fill-zinc-200" viewBox="0 0 24 24">
                    <path
                      fillRule="evenodd"
                      clipRule="evenodd"
                      d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                    />
                  </svg>
                )}
                <span>Continue with GitHub</span>
              </button>
            </div>

            <div className="relative my-2">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-zinc-800/80" />
              </div>
              <div className="relative flex justify-center text-[11px]">
                <span className="bg-[#111114] px-2.5 text-zinc-500">or with email</span>
              </div>
            </div>
          </>
        )}

        {message && (
          <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>{message}</span>
          </div>
        )}

        {/* Email Auth Form */}
        {mode !== "forgot" ? (
          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            {mode === "signup" && (
              <div className="space-y-1">
                <label className="text-zinc-300 font-medium block">Name</label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="w-full pl-9 pr-4 py-2 rounded-xl glass-input"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-zinc-300 font-medium block">Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full pl-9 pr-4 py-2 rounded-xl glass-input"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-zinc-300 font-medium block">Password</label>
                {mode === "signin" && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode("forgot");
                      setForgotEmail(email);
                      setMessage(null);
                      setResetDispatched(false);
                    }}
                    className="text-[11px] text-zinc-400 hover:text-zinc-200 transition-colors"
                  >
                    Forgot?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-4 py-2 rounded-xl glass-input"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl font-medium text-zinc-200 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors text-xs disabled:opacity-50"
            >
              <span>{loading ? "Signing in..." : mode === "signin" ? "Sign In" : "Create Account"}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <p className="text-center text-xs text-zinc-500 pt-1">
              {mode === "signin" ? "Don't have an account? " : "Already have an account? "}
              <button
                type="button"
                onClick={() => {
                  setMode(mode === "signin" ? "signup" : "signin");
                  setMessage(null);
                }}
                className="text-zinc-300 hover:text-white font-medium underline underline-offset-2"
              >
                {mode === "signin" ? "Sign up" : "Sign in"}
              </button>
            </p>
          </form>
        ) : (
          /* Forgot Password Form */
          <div className="space-y-4 text-xs">
            {resetDispatched ? (
              <div className="space-y-3">
                <div className="p-4 rounded-xl bg-zinc-900 border border-zinc-800 space-y-2.5">
                  <div
                    className={`flex items-center gap-2 font-medium ${
                      deliveredViaGmail ? "text-emerald-400" : "text-amber-400"
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{deliveredViaGmail ? "Email sent" : "Email not sent (SMTP not set)"}</span>
                  </div>
                  <p className="text-zinc-400 text-[11px] leading-relaxed">
                    {deliveredViaGmail ? (
                      <>
                        Check <strong className="text-zinc-200">{forgotEmail}</strong> (including Spam) to open your password reset link.
                      </>
                    ) : (
                      deliveryInfo ||
                      "Add GMAIL_USER and GMAIL_APP_PASSWORD in Vercel Environment Variables to send emails. You can open the direct reset page below meanwhile."
                    )}
                  </p>

                  <div className="space-y-2 pt-1">
                    <a
                      href={gmailInboxUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-between w-full p-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-100 transition-colors text-xs font-medium"
                    >
                      <span>Open Gmail Inbox</span>
                      <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
                    </a>

                    {generatedResetLink && (
                      <Link
                        href={generatedResetLink}
                        className="inline-flex items-center justify-between w-full p-2.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 transition-colors text-xs"
                      >
                        <span>Open Reset Page Directly</span>
                        <ArrowRight className="w-3.5 h-3.5 text-zinc-500" />
                      </Link>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setMode("signin");
                    setResetDispatched(false);
                  }}
                  className="w-full py-2 rounded-xl text-xs text-zinc-400 hover:text-zinc-200"
                >
                  ← Back to Sign In
                </button>
              </div>
            ) : (
              <form onSubmit={handleForgotPasswordSubmit} className="space-y-3.5">
                <div className="space-y-1">
                  <label className="text-zinc-300 font-medium block">Email</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                    <input
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="w-full pl-9 pr-4 py-2 rounded-xl glass-input"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-colors text-xs disabled:opacity-50"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-zinc-600" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>{loading ? "Sending..." : "Send Reset Link"}</span>
                </button>

                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setMode("signin")}
                    className="text-xs text-zinc-400 hover:text-zinc-200"
                  >
                    ← Back to Sign In
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Fallback Google Picker (Only if GOOGLE_CLIENT_ID env var isn't configured yet) */}
      {showGoogleChooser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in">
          <div
            className="w-full max-w-sm border border-zinc-800 bg-[#111114] rounded-2xl shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <span className="font-semibold text-zinc-100 text-sm">Choose Google Account</span>
              <button
                onClick={() => setShowGoogleChooser(false)}
                className="p-1 rounded-lg text-zinc-500 hover:text-zinc-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-400">
              Demo picker (set <code className="text-zinc-300">GOOGLE_CLIENT_ID</code> for live Google sign-in):
            </p>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() =>
                  handleSocialLogin("google", {
                    name: "Bhargav Sai",
                    email: "bhargav.sai.cloud@gmail.com",
                  })
                }
                className="w-full flex items-center gap-3 p-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-left transition-colors"
              >
                <div className="w-8 h-8 rounded-full bg-zinc-800 border border-zinc-700 text-zinc-100 font-semibold text-xs flex items-center justify-center shrink-0">
                  B
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-zinc-100 truncate">Bhargav Sai</p>
                  <p className="text-[11px] text-zinc-400 truncate">bhargav.sai.cloud@gmail.com</p>
                </div>
              </button>
            </div>

            <div className="pt-2 border-t border-zinc-800 flex gap-2">
              <input
                type="email"
                value={customGoogleEmail}
                onChange={(e) => setCustomGoogleEmail(e.target.value)}
                placeholder="yourname@gmail.com"
                className="w-full px-3 py-1.5 rounded-lg glass-input text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (customGoogleEmail) {
                    handleSocialLogin("google", {
                      name: customGoogleEmail.split("@")[0],
                      email: customGoogleEmail,
                    });
                  }
                }}
                disabled={!customGoogleEmail}
                className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-900 font-medium text-xs shrink-0 disabled:opacity-40"
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
