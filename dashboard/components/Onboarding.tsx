"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Compass,
  ArrowRight,
  Cpu,
  GitPullRequest,
  Lock,
  Cloud,
  Server,
  Database,
  Sparkles,
  Info,
  X,
} from "lucide-react";
import { useAuth } from "./AuthContext";
import ConnectAwsModal from "./ConnectAwsModal";

export function GuestLandingGate() {
  const { loginWithSocial, loadSandboxData } = useAuth();

  return (
    <div className="space-y-10 py-6 animate-fade-in text-zinc-200">
      {/* Hero */}
      <div className="glass p-8 sm:p-12 border border-zinc-800 bg-zinc-950/80 rounded-2xl text-center max-w-4xl mx-auto space-y-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-medium bg-zinc-900 border border-zinc-800 text-zinc-300">
          <Compass className="w-3.5 h-3.5 text-zinc-400" />
          Production-Ready Cloud FinOps & Infrastructure Optimization
        </div>

        <h1 className="text-3xl sm:text-5xl font-extrabold text-zinc-100 tracking-tight leading-tight">
          Autonomous AWS Cost Optimization & Well-Architected Cloud Redesign
        </h1>

        <p className="text-xs sm:text-base text-zinc-400 max-w-2xl mx-auto leading-relaxed">
          CostPilot connects to your AWS account with read-only IAM credentials, leverages Amazon Bedrock or Google Gemini to diagnose waste, and opens deterministic Terraform pull requests with 100% CI plan verification.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link
            href="/login"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-xs sm:text-sm font-semibold text-zinc-900 bg-zinc-100 hover:bg-white shadow-sm transition-all"
          >
            <span>Sign In or Create Account</span>
            <ArrowRight className="w-4 h-4" />
          </Link>

          <button
            type="button"
            onClick={() => loadSandboxData()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-xs sm:text-sm font-medium text-zinc-300 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors"
          >
            <span>Explore Sandbox Demo Account</span>
          </button>
        </div>

        <div className="pt-4 flex items-center justify-center gap-3 text-xs text-zinc-400 border-t border-zinc-800/80">
          <span>Quick Sign In:</span>
          <button
            onClick={() => loginWithSocial("google")}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 transition-colors"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
            </svg>
            <span>Google</span>
          </button>
          <button
            onClick={() => loginWithSocial("github")}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 transition-colors"
          >
            <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
              />
            </svg>
            <span>GitHub</span>
          </button>
        </div>
      </div>

      {/* 3 Pillars of CostPilot */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-5xl mx-auto">
        <div className="glass p-5 border border-zinc-800 bg-zinc-950/60 rounded-xl space-y-2">
          <div className="p-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 w-fit">
            <Lock className="w-4 h-4 text-emerald-400" />
          </div>
          <h3 className="text-sm font-semibold text-zinc-100">1. Safe Read-Only Scanning</h3>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Plug in your AWS account using a cross-account IAM Role with strict read-only permissions. The agent physically cannot destroy live cloud resources.
          </p>
        </div>

        <div className="glass p-5 border border-zinc-800 bg-zinc-950/60 rounded-xl space-y-2">
          <div className="p-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 w-fit">
            <Cpu className="w-4 h-4 text-zinc-300" />
          </div>
          <h3 className="text-sm font-semibold text-zinc-100">2. Bedrock & Gemini Diagnosis</h3>
          <p className="text-xs text-zinc-400 leading-relaxed">
            CloudWatch telemetry is analyzed by Amazon Bedrock (Claude 3) or Google Gemini API to explain waste and evaluate risk with 4 deterministic guardrails.
          </p>
        </div>

        <div className="glass p-5 border border-zinc-800 bg-zinc-950/60 rounded-xl space-y-2">
          <div className="p-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 w-fit">
            <GitPullRequest className="w-4 h-4 text-zinc-300" />
          </div>
          <h3 className="text-sm font-semibold text-zinc-100">3. GitOps Terraform PRs</h3>
          <p className="text-xs text-zinc-400 leading-relaxed">
            The LLM never generates code. Deterministic Python edits exact HCL blocks matching the immutable <code className="text-zinc-200">tf_address</code> tag and opens human-reviewed PRs.
          </p>
        </div>
      </div>
    </div>
  );
}

export function EmptyStateOnboarding() {
  const { user, loadSandboxData } = useAuth();
  const [connectModalOpen, setConnectModalOpen] = useState(false);

  return (
    <>
      <div className="space-y-6 animate-fade-in text-zinc-200 py-4 max-w-4xl mx-auto">
        <div className="glass p-8 sm:p-10 border border-zinc-800 bg-zinc-950/80 rounded-2xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-800">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono text-zinc-400 bg-zinc-900 border border-zinc-800">
                <Cloud className="w-3.5 h-3.5 text-zinc-300" />
                Workspace Configured • Awaiting AWS Cloud Connection
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-zinc-100 tracking-tight">
                Welcome, {user?.name || "FinOps Engineer"}!
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400">
                Connect your AWS account and Azure Data Studio database to initiate automated waste scans.
              </p>
            </div>

            <button
              onClick={() => setConnectModalOpen(true)}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-zinc-900 bg-zinc-100 hover:bg-white shadow-sm transition-all shrink-0 active:scale-[0.99]"
            >
              <Cloud className="w-4 h-4" />
              <span>Plugin AWS Account</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] text-zinc-500 font-semibold uppercase">Step 1</span>
                <Server className="w-4 h-4 text-zinc-400" />
              </div>
              <h4 className="text-xs font-semibold text-zinc-200">Attach Read-Only IAM Role</h4>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Provide an IAM Role ARN or Access Keys with read-only permissions (<code className="text-zinc-300">ec2:Describe*</code>, <code className="text-zinc-300">cloudwatch:GetMetricStatistics</code>).
              </p>
            </div>

            <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] text-zinc-500 font-semibold uppercase">Step 2</span>
                <Cpu className="w-4 h-4 text-zinc-400" />
              </div>
              <h4 className="text-xs font-semibold text-zinc-200">Select AI Engine</h4>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Choose between Amazon Bedrock (Claude 3.5) or Google Gemini API to analyze CloudWatch telemetry and recommend safe remediations.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] text-zinc-500 font-semibold uppercase">Step 3</span>
                <Database className="w-4 h-4 text-zinc-400" />
              </div>
              <h4 className="text-xs font-semibold text-zinc-200">Connect Azure Database</h4>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Store discovered waste findings and immutable audit logs in your Azure Data Studio PostgreSQL database for analytical querying.
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <span className="text-zinc-500">Don&apos;t have AWS IAM credentials ready right now?</span>
            <button
              onClick={() => loadSandboxData()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 text-xs transition-colors self-start sm:self-auto"
            >
              <Sparkles className="w-3.5 h-3.5 text-zinc-400" />
              <span>Explore with Sandbox Demo Data</span>
            </button>
          </div>
        </div>
      </div>

      <ConnectAwsModal isOpen={connectModalOpen} onClose={() => setConnectModalOpen(false)} />
    </>
  );
}

export function DemoBanner() {
  const { isSandboxMode, awsConnection, disconnectAws } = useAuth();
  const [dismissed, setDismissed] = useState(false);

  if (!isSandboxMode || dismissed || !awsConnection) return null;

  return (
    <div className="w-full px-4 sm:px-8 pt-2">
      <div className="mx-auto max-w-7xl">
        <div className="glass px-3.5 py-2 flex items-center justify-between text-xs text-zinc-300 border border-zinc-800 bg-zinc-900/80 rounded-lg">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-zinc-400 shrink-0" />
            <span>
              <strong className="text-zinc-100 font-medium">Sandbox Exploration Mode:</strong> Viewing verified sample AWS waste findings. Ready for production?{" "}
              <button onClick={() => disconnectAws()} className="underline hover:text-white font-medium ml-1">
                Disconnect & plugin your real AWS account
              </button>
            </span>
          </div>
          <button
            onClick={() => setDismissed(true)}
            className="p-1 text-zinc-500 hover:text-zinc-300 transition-colors"
            aria-label="Dismiss banner"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
