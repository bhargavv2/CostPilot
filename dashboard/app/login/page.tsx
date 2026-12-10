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
  ShieldCheck,
  CheckCircle2,
  Key,
  Loader2,
  X,
  Send,
  ExternalLink,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";

export default function LoginPage() {
  const router = useRouter();
  const { login, signup, loginWithSocial, requestPasswordReset, oauthEnabled, user } = useAuth();

  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [socialLoading, setSocialLoading] = useState<"google" | "github" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [showGoogleChooser, setShowGoogleChooser] = useState(false);
  const [customGoogleEmail, setCustomGoogleEmail] = useState("");

  // Forgot Password State
  const [forgotEmail, setForgotEmail] = useState("");
  const [resetDispatched, setResetDispatched] = useState(false);
  const [generatedResetLink, setGeneratedResetLink] = useState<string | null>(null);
  const [deliveredViaGmail, setDeliveredViaGmail] = useState(false);
  const [gmailInboxUrl, setGmailInboxUrl] = useState<string>("https://mail.google.com");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setMessage("Please enter email and password");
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
    } catch (err) {
      setMessage("Authentication failed. Please check credentials.");
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotEmail) {
      setMessage("Please enter your email address");
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      const res = await requestPasswordReset(forgotEmail);
      setGeneratedResetLink(res.resetLink);
      setDeliveredViaGmail(!!res.delivered);
      if (res.gmailInboxUrl) {
        setGmailInboxUrl(res.gmailInboxUrl);
      }
      setResetDispatched(true);
    } catch (err) {
      setMessage("Failed to generate password reset request.");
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

    // Real NextAuth OAuth redirect if configured and no explicit demo profile was selected
    if (!profile && oauthEnabled[provider]) {
      await loginWithSocial(provider);
      return;
    }

    await loginWithSocial(provider, profile);
    setSocialLoading(null);
    setShowGoogleChooser(false);
    router.push("/");
  };

  const handleDemoFill = () => {
    setEmail("bhargav@costpilot.io");
    setPassword("EnterpriseFinOps2024!");
    setName("Bhargav Sai");
    setMessage("Demo credentials populated. Click Sign In to enter.");
  };

  return (
    <div className="min-h-[82vh] flex items-center justify-center py-10 px-4 animate-fade-in">
      <div className="w-full max-w-md">
        <div className="glass p-7 sm:p-9 border border-zinc-800 bg-zinc-950/90 rounded-2xl shadow-xl space-y-5">
          {/* Brand Logo & Header */}
          <div className="text-center space-y-1.5">
            <div className="inline-flex w-10 h-10 rounded-xl bg-zinc-900 border border-zinc-800 items-center justify-center mb-1">
              <Compass className="w-5 h-5 text-zinc-200" />
            </div>

            <h1 className="text-2xl font-bold text-zinc-100 tracking-tight">
              {mode === "signin"
                ? "Sign in to CostPilot"
                : mode === "signup"
                ? "Create FinOps Account"
                : "Reset Your Password"}
            </h1>
            <p className="text-xs text-zinc-400">
              {mode === "forgot"
                ? "Enter your email to receive a password reset link in your inbox"
                : "Autonomous AWS FinOps • Bedrock & Gemini • Well-Architected Framework"}
            </p>
          </div>

          {/* Social Sign-in Buttons (Only in signin or signup mode) */}
          {mode !== "forgot" && (
            <>
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    oauthEnabled.google ? handleSocialLogin("google") : setShowGoogleChooser(true)
                  }
                  disabled={socialLoading !== null}
                  className="w-full flex items-center justify-center gap-3 py-2.5 px-4 rounded-xl text-xs font-medium text-zinc-200 bg-zinc-900 hover:bg-zinc-800/90 border border-zinc-700/80 transition-all active:scale-[0.99] disabled:opacity-50"
                >
                  {socialLoading === "google" ? (
                    <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
                  ) : (
                    <svg className="w-4 h-4" viewBox="0 0 24 24">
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
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                  )}
                  <span>{mode === "signin" ? "Continue with Google" : "Sign up with Google"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSocialLogin("github")}
                  disabled={socialLoading !== null}
                  className="w-full flex items-center justify-center gap-3 py-2.5 px-4 rounded-xl text-xs font-medium text-zinc-200 bg-zinc-900 hover:bg-zinc-800/90 border border-zinc-700/80 transition-all active:scale-[0.99] disabled:opacity-50"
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

              {/* Divider */}
              <div className="relative my-3">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-zinc-800" />
                </div>
                <div className="relative flex justify-center text-[10px] uppercase font-mono">
                  <span className="bg-zinc-950 px-2 text-zinc-500">
                    Or continue with work email
                  </span>
                </div>
              </div>

              {/* Toggle Tabs */}
              <div className="flex items-center bg-zinc-900 p-1 rounded-xl border border-zinc-800 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setMode("signin");
                    setMessage(null);
                  }}
                  className={`w-1/2 py-1.5 rounded-lg font-medium transition-all ${
                    mode === "signin"
                      ? "bg-zinc-800 text-zinc-100 shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("signup");
                    setMessage(null);
                  }}
                  className={`w-1/2 py-1.5 rounded-lg font-medium transition-all ${
                    mode === "signup"
                      ? "bg-zinc-800 text-zinc-100 shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Sign Up
                </button>
              </div>
            </>
          )}

          {/* Notification Message */}
          {message && (
            <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{message}</span>
            </div>
          )}

          {/* Form: Sign In / Sign Up */}
          {mode !== "forgot" ? (
            <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
              {mode === "signup" && (
                <div className="space-y-1">
                  <label className="text-zinc-300 font-medium block">
                    Full Name
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Bhargav Sai"
                      className="w-full pl-9 pr-4 py-2 rounded-xl glass-input text-xs"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-zinc-300 font-medium block">
                  Work Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="bhargav@company.com"
                    className="w-full pl-9 pr-4 py-2 rounded-xl glass-input text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-zinc-300 font-medium block">
                    Password
                  </label>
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
                      Forgot password?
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
                    placeholder="••••••••••••"
                    className="w-full pl-9 pr-4 py-2 rounded-xl glass-input text-xs"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-all text-xs active:scale-[0.99] disabled:opacity-50 mt-1 shadow-sm"
              >
                <span>{loading ? "Authenticating..." : mode === "signin" ? "Sign In to Dashboard" : "Create Account & Continue"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            /* Form: Forgot Password Flow */
            <div className="space-y-4 text-xs">
              {resetDispatched ? (
                <div className="space-y-4 pt-1">
                  <div className="p-4 rounded-xl bg-zinc-900 border border-zinc-800 space-y-3">
                    <div className="flex items-center gap-2 text-emerald-400 font-semibold text-xs">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        {deliveredViaGmail
                          ? "Dispatched via Google Mail Server"
                          : "Password Reset Link Generated"}
                      </span>
                    </div>
                    <p className="text-zinc-300 text-[11px] leading-relaxed">
                      {deliveredViaGmail ? (
                        <>
                          A secure reset link has been emailed via Google Mail to{" "}
                          <strong className="text-zinc-100 font-mono">{forgotEmail}</strong>. Check your Gmail inbox or spam folder.
                        </>
                      ) : (
                        <>
                          We have prepared a password reset link for{" "}
                          <strong className="text-zinc-100 font-mono">{forgotEmail}</strong>. You can open Gmail directly or use the link below.
                        </>
                      )}
                    </p>

                    {/* Open Gmail Button */}
                    <div className="space-y-2 pt-1">
                      <a
                        href={gmailInboxUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-between w-full p-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-750 border border-zinc-700 text-zinc-100 transition-colors text-xs font-medium"
                      >
                        <span className="flex items-center gap-2">
                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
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
                              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                            />
                            <path
                              fill="#EA4335"
                              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                            />
                          </svg>
                          <span>Open Gmail Inbox to Check Email</span>
                        </span>
                        <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
                      </a>

                      {/* Direct Clickable Reset Link Fallback */}
                      {generatedResetLink && (
                        <Link
                          href={generatedResetLink}
                          className="inline-flex items-center justify-between w-full p-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 transition-colors text-xs font-medium"
                        >
                          <span className="flex items-center gap-2">
                            <Mail className="w-3.5 h-3.5 text-zinc-400" />
                            <span>Simulate Clicking Email Link Directly</span>
                          </span>
                          <ExternalLink className="w-3.5 h-3.5 text-zinc-500" />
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
                    className="w-full py-2 rounded-xl text-xs font-medium text-zinc-300 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors"
                  >
                    ← Back to Sign In
                  </button>
                </div>
              ) : (
                <form onSubmit={handleForgotPasswordSubmit} className="space-y-3.5">
                  <div className="space-y-1">
                    <label className="text-zinc-300 font-medium block">
                      Registered Work Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                      <input
                        type="email"
                        required
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        placeholder="yourname@company.com"
                        className="w-full pl-9 pr-4 py-2 rounded-xl glass-input text-xs"
                      />
                    </div>
                    <span className="text-[10px] text-zinc-500 font-mono mt-0.5 block">
                      A secure link will be sent to this email to reset your password.
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-all text-xs active:scale-[0.99] disabled:opacity-50 shadow-sm"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-zinc-600" />
                        <span>Sending Link...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>Send Password Reset Email</span>
                      </>
                    )}
                  </button>

                  <div className="text-center pt-2">
                    <button
                      type="button"
                      onClick={() => setMode("signin")}
                      className="text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
                    >
                      ← Back to Sign In
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Quick Demo Access Button (Only in signin/signup) */}
          {mode !== "forgot" && (
            <div className="pt-2 border-t border-zinc-800 text-center space-y-2.5">
              <button
                type="button"
                onClick={handleDemoFill}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 text-xs transition-colors"
              >
                <Key className="w-3.5 h-3.5 text-zinc-400" />
                <span>Fill One-Click Demo Credentials</span>
              </button>

              <p className="text-[11px] text-zinc-500 font-mono">
                Role: FinOps Lead • AWS Account: #128949014901
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Google OAuth Account Chooser Modal */}
      {showGoogleChooser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div
            className="w-full max-w-sm glass border border-zinc-800 bg-zinc-950 rounded-2xl shadow-2xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div className="flex items-center gap-2.5">
                <svg className="w-5 h-5" viewBox="0 0 24 24">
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
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                <span className="font-semibold text-zinc-100 text-sm">
                  Sign in with Google
                </span>
              </div>
              <button
                onClick={() => setShowGoogleChooser(false)}
                className="p-1 rounded-lg text-zinc-500 hover:text-zinc-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-400">
              Choose an existing account to test CostPilot FinOps, or add free{" "}
              <code className="text-zinc-300 font-mono">GOOGLE_CLIENT_ID</code> &amp;{" "}
              <code className="text-zinc-300 font-mono">GOOGLE_CLIENT_SECRET</code> in Vercel for live Google OAuth:
            </p>

            {/* Existing Accounts List */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() =>
                  handleSocialLogin("google", {
                    name: "Bhargav Sai",
                    email: "bhargav.sai.cloud@gmail.com",
                  })
                }
                className="w-full flex items-center gap-3 p-3 rounded-xl bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-800 text-left transition-colors"
              >
                <div className="w-8 h-8 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                  B
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-zinc-100 truncate">
                    Bhargav Sai
                  </p>
                  <p className="text-[11px] font-mono text-zinc-400 truncate">
                    bhargav.sai.cloud@gmail.com
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  handleSocialLogin("google", {
                    name: "Bhargav DevOps",
                    email: "bhargav.finops@gmail.com",
                  })
                }
                className="w-full flex items-center gap-3 p-3 rounded-xl bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-800 text-left transition-colors"
              >
                <div className="w-8 h-8 rounded-full bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                  B
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-zinc-100 truncate">
                    Bhargav (Cloud Architecture)
                  </p>
                  <p className="text-[11px] font-mono text-zinc-400 truncate">
                    bhargav.finops@gmail.com
                  </p>
                </div>
              </button>
            </div>

            {/* Custom Google Account Entry */}
            <div className="pt-2 border-t border-zinc-800 space-y-2">
              <span className="text-[11px] text-zinc-400 font-medium block">
                Use another Google account:
              </span>
              <div className="flex gap-2">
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
                  className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-900 font-semibold text-xs shrink-0 disabled:opacity-40"
                >
                  Continue
                </button>
              </div>
            </div>

            <p className="text-[10px] text-zinc-500 text-center">
              Google OAuth 2.0 • Zero external trackers
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
