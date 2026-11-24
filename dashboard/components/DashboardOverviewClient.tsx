"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  DollarSign,
  Layers,
  GitPullRequest,
  ShieldCheck,
  ArrowRight,
  TrendingUp,
  Cpu,
  Server,
  Zap,
  Cloud,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import StatCard from "@/components/StatCard";
import GlassCard from "@/components/GlassCard";
import SavingsChart from "@/components/SavingsChart";
import SavingsByTypeChart from "@/components/SavingsByTypeChart";
import SavingsByTeamChart from "@/components/SavingsByTeamChart";
import DiffViewer from "@/components/DiffViewer";
import OverviewFindingsTable from "@/components/OverviewFindingsTable";
import GuestLandingGate from "@/components/GuestLandingGate";
import EmptyStateOnboarding from "@/components/EmptyStateOnboarding";
import { useAuth } from "./AuthContext";
import {
  DashboardStats,
  Finding,
  PRSummary,
  SavingsByTeam,
  SavingsByType,
  SavingsTrend,
} from "@/lib/types";
import { formatCurrency } from "@/lib/utils";

interface DashboardOverviewClientProps {
  initialStats: DashboardStats;
  initialFindings: Finding[];
  initialPRs: PRSummary[];
  initialSavingsByType: SavingsByType[];
  initialSavingsByTeam: SavingsByTeam[];
  initialSavingsTrend: SavingsTrend[];
}

export default function DashboardOverviewClient({
  initialStats,
  initialFindings,
  initialPRs,
  initialSavingsByType,
  initialSavingsByTeam,
  initialSavingsTrend,
}: DashboardOverviewClientProps) {
  const { user, awsConnection, isSandboxMode, disconnectAws } = useAuth();
  const featuredPR = initialPRs[0];

  // 1. If user is not authenticated: show Guest Landing Gate
  if (!user) {
    return <GuestLandingGate />;
  }

  // 2. If user is authenticated but has not plugged in AWS: show Onboarding State
  if (!awsConnection) {
    return <EmptyStateOnboarding />;
  }

  // 3. User is authenticated AND has plugged in AWS: render the full active dashboard!
  return (
    <div className="space-y-6 animate-fade-in text-zinc-200">
      {/* Active Account Banner */}
      <div className="glass p-5 sm:p-6 border border-zinc-800 bg-zinc-950/70 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Live AWS Connection Active
            </span>
            {isSandboxMode && (
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono bg-zinc-800 text-zinc-300 border border-zinc-700">
                Sandbox Mode
              </span>
            )}
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-zinc-100 tracking-tight flex items-center gap-2">
            <span>{awsConnection.accountName || "Production AWS Hub"}</span>
            <span className="font-mono text-sm text-zinc-400 font-normal">
              (#{awsConnection.accountId})
            </span>
          </h2>
          <p className="text-xs text-zinc-400 font-mono">
            Region: <strong className="text-zinc-200">{awsConnection.region}</strong> • AI Engine:{" "}
            <strong className="text-zinc-200 uppercase font-semibold">
              {awsConnection.aiEngine === "bedrock" ? "Amazon Bedrock (Claude 3)" : "Google Gemini API"}
            </strong>{" "}
            • DB: <span className="text-zinc-400">Azure Data Studio</span>
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            href="/architecture"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-zinc-200 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors"
          >
            <Zap className="w-3.5 h-3.5 text-zinc-400" />
            <span>Well-Architected Redesign (-58.5% Spend)</span>
          </Link>

          <button
            onClick={() => disconnectAws()}
            className="px-3 py-2 rounded-lg text-xs font-mono text-zinc-400 hover:text-zinc-200 bg-zinc-900/60 hover:bg-zinc-900 border border-zinc-800 transition-colors"
            title="Disconnect current AWS account"
          >
            Disconnect
          </button>
        </div>
      </div>

      {/* KPI Metric Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard
          title="Monthly Spend Reduced"
          value={formatCurrency(initialStats.total_savings)}
          change="+$439/mo"
          trend="up"
          subtitle={`Annualized: ${formatCurrency(initialStats.annual_savings)}/yr`}
          icon={<DollarSign className="w-5 h-5 text-emerald-400" />}
        />
        <StatCard
          title="Resources Scanned"
          value={initialStats.resources_scanned}
          change="+18 new"
          trend="up"
          subtitle={`${initialStats.findings_count} waste candidates identified`}
          icon={<Layers className="w-5 h-5 text-zinc-300" />}
        />
        <StatCard
          title="Active Remediation PRs"
          value={`${initialStats.prs_open} Open / ${initialStats.prs_merged} Merged`}
          subtitle={`Avg merge velocity: ${initialStats.avg_pr_cycle_time}`}
          icon={<GitPullRequest className="w-5 h-5 text-zinc-300" />}
        />
        <StatCard
          title="Safety Verification"
          value={initialStats.guardrail_pass_rate}
          subtitle={`${initialStats.protected_count} protected workloads safeguarded`}
          icon={<ShieldCheck className="w-5 h-5 text-emerald-400" />}
        />
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Cumulative Savings Trend Area Chart (2 Cols) */}
        <div className="lg:col-span-2">
          <GlassCard
            title="Realized & Projected Cost Optimization ($/mo)"
            subtitle="Verified monthly FinOps savings for connected account"
            icon={<TrendingUp className="w-4 h-4 text-zinc-400" />}
          >
            <SavingsChart data={initialSavingsTrend} />
          </GlassCard>
        </div>

        {/* Waste Distribution by Resource Type (1 Col) */}
        <div className="lg:col-span-1">
          <GlassCard
            title="Waste by Resource Family"
            subtitle="Identified optimization by category"
            icon={<Cpu className="w-4 h-4 text-zinc-400" />}
          >
            <SavingsByTypeChart data={initialSavingsByType} />
          </GlassCard>
        </div>
      </div>

      {/* Second Row: Featured PR & Team Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Featured Live Remediation PR */}
        <div className="lg:col-span-2">
          <GlassCard
            title="Live Remediation in Progress"
            subtitle={`Deterministic Terraform PR opened by ${awsConnection.aiEngine === "bedrock" ? "Bedrock" : "Gemini"} agent`}
            icon={<GitPullRequest className="w-4 h-4 text-zinc-400" />}
          >
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-zinc-900/60 border border-zinc-800 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-zinc-200 font-bold bg-zinc-800 px-2 py-0.5 rounded border border-zinc-700">
                      PR #{featuredPR.pr_number}
                    </span>
                    <span className="text-zinc-500">•</span>
                    <span className="text-zinc-300 font-medium">
                      {featuredPR.branch_name}
                    </span>
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono bg-zinc-800 text-zinc-300 border border-zinc-700">
                      Open for Review
                    </span>
                  </div>
                  <h4 className="text-xs font-semibold text-zinc-100 mt-1">
                    {featuredPR.title}
                  </h4>
                </div>

                <div className="text-right">
                  <span className="text-[11px] text-zinc-400 block">Est. Impact</span>
                  <span className="font-mono text-emerald-400 font-bold text-sm">
                    +{formatCurrency(featuredPR.estimated_savings)}/mo
                  </span>
                </div>
              </div>

              <DiffViewer
                diff={featuredPR.diff_hcl}
                planOutput={featuredPR.terraform_plan}
                title="terraform/main.tf"
              />
            </div>
          </GlassCard>
        </div>

        {/* Waste Breakdown by Engineering Team */}
        <div>
          <GlassCard
            title="Waste by Engineering Team"
            subtitle="Cost optimization opportunities per department"
            icon={<Server className="w-4 h-4 text-zinc-400" />}
          >
            <SavingsByTeamChart data={initialSavingsByTeam} />
          </GlassCard>
        </div>
      </div>

      {/* Interactive Discoveries Table */}
      <GlassCard
        title="Discovered Cloud Waste Candidates"
        subtitle={`Runtime resources in account #${awsConnection.accountId} correlated with Terraform addresses`}
        icon={<ShieldCheck className="w-4 h-4 text-zinc-400" />}
      >
        <OverviewFindingsTable findings={initialFindings} />
      </GlassCard>
    </div>
  );
}
