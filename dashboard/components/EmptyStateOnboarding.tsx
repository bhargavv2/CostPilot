"use client";

import React, { useState } from "react";
import {
  Cloud,
  ArrowRight,
  ShieldCheck,
  Server,
  Database,
  Cpu,
  Sparkles,
  Key,
  Layers,
} from "lucide-react";
import { useAuth } from "./AuthContext";
import ConnectAwsModal from "./ConnectAwsModal";

export default function EmptyStateOnboarding() {
  const { user, loadSandboxData } = useAuth();
  const [connectModalOpen, setConnectModalOpen] = useState(false);

  return (
    <>
      <div className="space-y-6 animate-fade-in text-zinc-200 py-4 max-w-4xl mx-auto">
        {/* Onboarding Welcome Card */}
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

          {/* 3 Step Setup Overview */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] text-zinc-500 font-semibold uppercase">
                  Step 1
                </span>
                <Server className="w-4 h-4 text-zinc-400" />
              </div>
              <h4 className="text-xs font-semibold text-zinc-200">
                Attach Read-Only IAM Role
              </h4>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Provide an IAM Role ARN or Access Keys with read-only permissions (<code className="text-zinc-300">ec2:Describe*</code>, <code className="text-zinc-300">cloudwatch:GetMetricStatistics</code>).
              </p>
            </div>

            <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] text-zinc-500 font-semibold uppercase">
                  Step 2
                </span>
                <Cpu className="w-4 h-4 text-zinc-400" />
              </div>
              <h4 className="text-xs font-semibold text-zinc-200">
                Select AI Engine
              </h4>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Choose between Amazon Bedrock (Claude 3.5) or Google Gemini API to analyze CloudWatch telemetry and recommend safe remediations.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] text-zinc-500 font-semibold uppercase">
                  Step 3
                </span>
                <Database className="w-4 h-4 text-zinc-400" />
              </div>
              <h4 className="text-xs font-semibold text-zinc-200">
                Connect Azure Database
              </h4>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Store discovered waste findings and immutable audit logs in your Azure Data Studio PostgreSQL database for analytical querying.
              </p>
            </div>
          </div>

          {/* Sandbox Option Footer */}
          <div className="pt-4 border-t border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <span className="text-zinc-500">
              Don&apos;t have AWS IAM credentials ready right now?
            </span>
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

      <ConnectAwsModal
        isOpen={connectModalOpen}
        onClose={() => setConnectModalOpen(false)}
      />
    </>
  );
}
