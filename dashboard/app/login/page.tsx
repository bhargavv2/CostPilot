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
  Sparkles,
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
    setMessage("Demo credentials populated! Click Sign In to enter.");
  };

  return (
    <div className="min-h-[82vh] flex items-center justify-center py-10 px-4 animate-fade-in">
      <div className="relative w-full max-w-md">
        {/* Glow ambient background aura */}
        <div className="absolute -top-16 -left-16 w-72 h-72 bg-purple-600/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 -right-16 w-72 h-72 bg-cyan-600/20 rounded-full blur-3xl pointer-events-none" />

        <div className="glass p-8 sm:p-10 border border-white/15 bg-slate-950/80 rounded-3xl shadow-2xl relative z-10 space-y-6">
          {/* Brand Logo & Header */}
          <div className="text-center space-y-2">
            <div className="inline-flex w-12 h-12 rounded-2xl bg-gradient-to-tr from-purple-600 via-indigo-500 to-cyan-400 p-[1px] shadow-lg shadow-indigo-500/30 mb-2">
              <div className="w-full h-full bg-[#07090e] rounded-2xl flex items-center justify-center">
                <Compass className="w-6 h-6 text-cyan-300" />
              </div>
            </div>

            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              {mode === "signin" ? "Welcome to CostPilot" : "Create FinOps Account"}
            </h1>
            <p className="text-xs text-slate-400">
              Autonomous AWS FinOps • Bedrock & Gemini • Well-Architected Framework
            </p>
          </div>

          {/* Toggle Tabs */}
          <div className="flex items-center bg-white/[0.04] p-1 rounded-2xl border border-white/10 text-xs">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setMessage(null);
              }}
              className={`w-1/2 py-2 rounded-xl font-bold transition-all ${
                mode === "signin"
                  ? "bg-purple-600/40 text-white border border-purple-400/30 shadow-md"
                  : "text-slate-400 hover:text-white"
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
              className={`w-1/2 py-2 rounded-xl font-bold transition-all ${
                mode === "signup"
                  ? "bg-purple-600/40 text-white border border-purple-400/30 shadow-md"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Sign Up
            </button>
          </div>

          {/* Notification Message */}
          {message && (
            <div className="p-3 rounded-xl bg-cyan-950/40 border border-cyan-500/30 text-xs text-cyan-300 flex items-center gap-2">
              <Sparkles className="w-4 h-4 shrink-0 text-cyan-400" />
              <span>{message}</span>
            </div>
          )}

          {/* Auth Form */}
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {mode === "signup" && (
              <div className="space-y-1">
                <label className="text-slate-300 font-mono text-[11px] block">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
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

            <div className="space-y-1">
              <label className="text-slate-300 font-mono text-[11px] block">
                Work Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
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

            <div className="space-y-1">
              <label className="text-slate-300 font-mono text-[11px] block">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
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
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-white bg-gradient-to-r from-purple-600 via-indigo-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 shadow-xl shadow-purple-600/30 transition-all text-xs active:scale-[0.98] disabled:opacity-50 mt-2"
            >
              <span>{loading ? "Authenticating..." : mode === "signin" ? "Sign In to Dashboard" : "Create Account & Connect AWS"}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Quick Demo Access Button */}
          <div className="pt-2 border-t border-white/10 text-center space-y-3">
            <button
              type="button"
              onClick={handleDemoFill}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 border border-white/10 text-[11px] transition-colors font-mono"
            >
              <Key className="w-3.5 h-3.5 text-cyan-400" />
              <span>Fill One-Click Demo Credentials</span>
            </button>

            <p className="text-[10px] text-slate-500 font-mono">
              Enterprise Role: FinOps Lead • AWS Account Hub: #128949014901
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
