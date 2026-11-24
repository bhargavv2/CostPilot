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
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";

export default function LoginPage() {
  const router = useRouter();
  const { login, signup, user } = useAuth();

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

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

  const handleDemoFill = () => {
    setEmail("bhargav@costpilot.io");
    setPassword("EnterpriseFinOps2024!");
    setName("Bhargav Sai");
    setMessage("Demo credentials populated. Click Sign In to enter.");
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center py-10 px-4 animate-fade-in">
      <div className="w-full max-w-md">
        <div className="glass p-8 sm:p-10 border border-zinc-800 bg-zinc-950/90 rounded-2xl shadow-xl space-y-6">
          {/* Brand Logo & Header */}
          <div className="text-center space-y-2">
            <div className="inline-flex w-11 h-11 rounded-xl bg-zinc-900 border border-zinc-800 items-center justify-center mb-1">
              <Compass className="w-5 h-5 text-zinc-200" />
            </div>

            <h1 className="text-2xl font-bold text-zinc-100 tracking-tight">
              {mode === "signin" ? "Sign in to CostPilot" : "Create FinOps Account"}
            </h1>
            <p className="text-xs text-zinc-400">
              Autonomous AWS FinOps • Bedrock & Gemini • Well-Architected Framework
            </p>
          </div>

          {/* Toggle Tabs */}
          <div className="flex items-center bg-zinc-900 p-1 rounded-xl border border-zinc-800 text-xs">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setMessage(null);
              }}
              className={`w-1/2 py-2 rounded-lg font-medium transition-all ${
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
              className={`w-1/2 py-2 rounded-lg font-medium transition-all ${
                mode === "signup"
                  ? "bg-zinc-800 text-zinc-100 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Sign Up
            </button>
          </div>

          {/* Notification Message */}
          {message && (
            <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{message}</span>
            </div>
          )}

          {/* Auth Form */}
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {mode === "signup" && (
              <div className="space-y-1.5">
                <label className="text-zinc-300 font-medium block">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-zinc-500 absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Bhargav Sai"
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl glass-input text-xs"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-zinc-300 font-medium block">
                Work Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="bhargav@company.com"
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl glass-input text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-zinc-300 font-medium block">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-3" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl glass-input text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-all text-xs active:scale-[0.99] disabled:opacity-50 mt-2 shadow-sm"
            >
              <span>{loading ? "Authenticating..." : mode === "signin" ? "Sign In to Dashboard" : "Create Account & Continue"}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Quick Demo Access Button */}
          <div className="pt-2 border-t border-zinc-800 text-center space-y-3">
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
        </div>
      </div>
    </div>
  );
}
