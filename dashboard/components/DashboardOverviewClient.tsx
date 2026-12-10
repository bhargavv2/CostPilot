"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { StatCard, GlassCard } from "@/components/Cards";
import { SavingsChart, SavingsByTypeChart } from "@/components/Charts";
import { OverviewFindingsTable } from "@/components/Tables";
import { GuestLandingGate, EmptyStateOnboarding } from "@/components/Onboarding";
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
  initialSavingsTrend,
}: DashboardOverviewClientProps) {
  const { user, awsConnection, disconnectAws } = useAuth();
  const openPRs = initialPRs.filter((p) => p.pr_status === "open");

  if (!user) {
    return <GuestLandingGate />;
  }

  if (!awsConnection) {
    return <EmptyStateOnboarding />;
  }

  return (
    <div className="space-y-6 animate-fade-in text-zinc-200">
      {/* Clean Account Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-800/80">
        <div>
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>{awsConnection.accountName || "Connected AWS Account"}</span>
            <span>·</span>
            <span className="font-mono">#{awsConnection.accountId}</span>
            <span>·</span>
            <span>{awsConnection.region}</span>
            <span>·</span>
            <span>{awsConnection.aiEngine === "bedrock" ? "Bedrock" : "Gemini"}</span>
          </div>
          <h1 className="text-2xl font-semibold text-zinc-100 tracking-tight mt-1">
            Cost Overview
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/architecture"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-zinc-200 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors"
          >
            <span>Architecture Redesign (-58.5%)</span>
            <ArrowRight className="w-3.5 h-3.5 text-zinc-400" />
          </Link>

          <button
            onClick={() => disconnectAws()}
            className="px-3 py-2 rounded-lg text-xs text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 transition-colors"
          >
            Disconnect
          </button>
        </div>
      </div>

      {/* 4 Clean KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard
          title="Monthly Savings"
          value={formatCurrency(initialStats.total_savings)}
          change="+$439"
          trend="up"
          subtitle={`${formatCurrency(initialStats.annual_savings)}/yr annualized`}
        />
        <StatCard
          title="Flagged Resources"
          value={initialStats.findings_count}
          subtitle={`Out of ${initialStats.resources_scanned} scanned`}
        />
        <StatCard
          title="Remediation PRs"
          value={`${openPRs.length} Open`}
          subtitle={`${initialStats.prs_merged} already merged`}
        />
        <StatCard
          title="Safety Guardrails"
          value={initialStats.guardrail_pass_rate}
          subtitle={`${initialStats.protected_count} protected resources skipped`}
        />
      </div>

      {/* 2 Clean Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <GlassCard
            title="Monthly Savings Trend"
            subtitle="Verified spend reduction over the last 30 days"
          >
            <SavingsChart data={initialSavingsTrend} />
          </GlassCard>
        </div>

        <div>
          <GlassCard
            title="Waste by Type"
            subtitle="Where your biggest savings come from"
          >
            <SavingsByTypeChart data={initialSavingsByType} />
          </GlassCard>
        </div>
      </div>

      {/* Pending Action Highlight Bar */}
      {openPRs.length > 0 && (
        <div className="p-4 rounded-xl border border-zinc-800/90 bg-[#111114] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-zinc-100">
              {openPRs.length} Terraform pull request{openPRs.length > 1 ? "s" : ""} ready for your review
            </p>
            <p className="text-xs text-zinc-400 mt-0.5">
              Next up: {openPRs[0].title}
            </p>
          </div>
          <Link
            href="/pull-requests"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-colors shrink-0 self-start sm:self-auto"
          >
            <span>Review Pull Requests</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      )}

      {/* Clean Waste Discoveries Table */}
      <GlassCard
        title="Waste Findings"
        subtitle="Click any resource row to see utilization details and Terraform fix"
        action={
          <Link
            href="/findings"
            className="text-xs text-zinc-400 hover:text-zinc-200 transition-colors inline-flex items-center gap-1"
          >
            View all ({initialFindings.length})
            <ArrowRight className="w-3 h-3" />
          </Link>
        }
      >
        <OverviewFindingsTable findings={initialFindings} />
      </GlassCard>
    </div>
  );
}
