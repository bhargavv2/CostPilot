"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Cloud, Info, X } from "lucide-react";
import { useAuth } from "./AuthContext";
import ConnectAwsModal from "./ConnectAwsModal";

export function GuestLandingGate() {
  const { loginWithSocial, loadSandboxData } = useAuth();

  return (
    <div className="max-w-2xl mx-auto py-14 sm:py-20 px-4 text-center space-y-8 animate-fade-in">
      <div className="space-y-4">
        <h1 className="text-3xl sm:text-5xl font-semibold text-zinc-100 tracking-tight leading-[1.15]">
          Find and fix wasted AWS spend safely.
        </h1>

        <p className="text-sm sm:text-base text-zinc-400 max-w-lg mx-auto leading-relaxed">
          Connect your AWS account in read-only mode. CostPilot spots idle servers, unused storage, and better architectures—then opens clean Terraform pull requests for you to approve.
        </p>
      </div>

      {/* Primary Actions */}
      <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => loginWithSocial("google")}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-2.5 rounded-xl text-sm font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-colors"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
          </svg>
          <span>Continue with Google</span>
        </button>

        <Link
          href="/login"
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium text-zinc-200 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors"
        >
          <span>Use Email or GitHub</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      <div>
        <button
          type="button"
          onClick={() => loadSandboxData()}
          className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors underline underline-offset-4"
        >
          Or preview with sample demo data
        </button>
      </div>

      {/* Simple 3-Step Strip */}
      <div className="pt-8 border-t border-zinc-800/80 grid grid-cols-1 sm:grid-cols-3 gap-6 text-left">
        <div className="space-y-1">
          <p className="text-xs font-medium text-zinc-200">1. Connect AWS safely</p>
          <p className="text-xs text-zinc-500 leading-relaxed">
            Uses read-only access so nothing in your cloud is ever changed automatically.
          </p>
        </div>
        <div className="space-y-1">
          <p className="text-xs font-medium text-zinc-200">2. Spot wasted resources</p>
          <p className="text-xs text-zinc-500 leading-relaxed">
            Bedrock or Gemini reviews usage metrics and flags idle compute and storage.
          </p>
        </div>
        <div className="space-y-1">
          <p className="text-xs font-medium text-zinc-200">3. Approve Terraform fixes</p>
          <p className="text-xs text-zinc-500 leading-relaxed">
            You review and merge a clean pull request before any change runs.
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
      <div className="max-w-xl mx-auto py-12 px-4 animate-fade-in">
        <div className="p-8 border border-zinc-800 bg-[#111114] rounded-2xl space-y-6 text-center">
          <div className="w-10 h-10 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mx-auto">
            <Cloud className="w-5 h-5 text-zinc-300" />
          </div>

          <div className="space-y-2">
            <h2 className="text-xl font-semibold text-zinc-100 tracking-tight">
              Welcome, {user?.name?.split(" ")[0] || "there"}
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Connect your AWS account to start scanning for idle resources and savings opportunities.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            <button
              onClick={() => setConnectModalOpen(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-colors"
            >
              <span>Connect AWS Account</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              onClick={() => loadSandboxData()}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-sm font-medium text-zinc-300 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors"
            >
              Try Sample Data
            </button>
          </div>

          <p className="text-xs text-zinc-500 pt-2 border-t border-zinc-800/80">
            Requires only read-only permissions (<code className="text-zinc-400">ec2:Describe*</code> &amp; CloudWatch).
          </p>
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
    <div className="w-full border-b border-zinc-800/80 bg-zinc-900/50">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-2 flex items-center justify-between text-xs text-zinc-400">
        <div className="flex items-center gap-2">
          <Info className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          <span>
            Viewing sample demo data.{" "}
            <button onClick={() => disconnectAws()} className="text-zinc-200 underline underline-offset-2 hover:text-white ml-1">
              Connect your real AWS account
            </button>
          </span>
        </div>
        <button
          onClick={() => setDismissed(true)}
          className="p-1 text-zinc-500 hover:text-zinc-300"
          aria-label="Dismiss banner"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
