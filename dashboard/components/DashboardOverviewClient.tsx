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
  const { user, awsConnection, liveScan, isSandboxMode, disconnectAws } = useAuth();

  if (!user) {
    return <GuestLandingGate />;
  }

  // Require real live scan data unless explicitly in Sample Demo mode
  if (!awsConnection || (!isSandboxMode && !liveScan)) {
    return <EmptyStateOnboarding />;
  }

  const stats = isSandboxMode ? initialStats : liveScan!.stats;
  const findings = isSandboxMode ? initialFindings : liveScan!.findings;
  const prs = isSandboxMode ? initialPRs : liveScan!.prs;
  const savingsByType = isSandboxMode ? initialSavingsByType : liveScan!.savingsByType;
  const savingsTrend = isSandboxMode ? initialSavingsTrend : liveScan!.savingsTrend;
  const openPRs = prs.filter((p) => p.pr_status === "open");

  const billingAvailable = !isSandboxMode && liveScan?.billing.costExplorerAvailable;

  return (
    <div className="space-y-6 animate-fade-in text-zinc-200">
      {/* Clean Account Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-800/80">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>{awsConnection.accountName || `AWS #${awsConnection.accountId}`}</span>
            <span>·</span>
            <span className="font-mono">#{awsConnection.accountId}</span>
            <span>·</span>
            <span>
              {!isSandboxMode && liveScan
                ? `${liveScan.regionsScanned.length} region${liveScan.regionsScanned.length === 1 ? "" : "s"} scanned`
                : awsConnection.region}
            </span>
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
            <span>
              Architecture Redesign
              {!isSandboxMode && liveScan && liveScan.architectureComparison.savingsPercentage > 0
                ? ` (-${liveScan.architectureComparison.savingsPercentage}%)`
                : isSandboxMode
                ? " (-58.5%)"
                : ""}
            </span>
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
        {!isSandboxMode && liveScan ? (
          <StatCard
            title={billingAvailable ? "30-Day AWS Spend" : "Est. Active Monthly Spend"}
            value={formatCurrency(
              billingAvailable
                ? liveScan.billing.last30DaysSpend
                : liveScan.architectureComparison.existingBudgetMonthly
            )}
            subtitle={
              billingAvailable
                ? `MTD: ${formatCurrency(liveScan.billing.monthToDateSpend)} · Proj: ${formatCurrency(liveScan.billing.projectedMonthlySpend)}`
                : "From active EC2/EBS/EIP/RDS inventory"
            }
          />
        ) : (
          <StatCard
            title="Monthly Savings"
            value={formatCurrency(stats.total_savings)}
            change="+$439"
            trend="up"
            subtitle={`${formatCurrency(stats.annual_savings)}/yr annualized`}
          />
        )}

        <StatCard
          title={!isSandboxMode ? "Potential Monthly Savings" : "Flagged Resources"}
          value={
            !isSandboxMode
              ? formatCurrency(stats.total_savings)
              : stats.findings_count
          }
          subtitle={
            !isSandboxMode
              ? `${formatCurrency(stats.annual_savings)}/yr annualized`
              : `Out of ${stats.resources_scanned} scanned`
          }
        />

        <StatCard
          title={!isSandboxMode ? "Resources Scanned" : "Remediation PRs"}
          value={
            !isSandboxMode
              ? liveScan!.inventorySummary.totalResources
              : `${openPRs.length} Open`
          }
          subtitle={
            !isSandboxMode
              ? `${liveScan!.inventorySummary.ec2Running} EC2 run · ${liveScan!.inventorySummary.ebsTotal} EBS · ${liveScan!.inventorySummary.eipTotal} EIP`
              : `${stats.prs_merged} already merged`
          }
        />

        <StatCard
          title={!isSandboxMode ? "Optimization Findings" : "Safety Guardrails"}
          value={!isSandboxMode ? stats.findings_count : stats.guardrail_pass_rate}
          subtitle={
            !isSandboxMode
              ? `${openPRs.length} remediation PR${openPRs.length === 1 ? "" : "s"} ready`
              : `${stats.protected_count} protected resources skipped`
          }
        />
      </div>

      {/* Live AI & Cost Explorer Note */}
      {!isSandboxMode && liveScan && (
        <div className="p-4 rounded-xl border border-zinc-800/90 bg-[#111114] space-y-3 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-zinc-400">Account Summary: </span>
              <span className="text-zinc-200">{liveScan.aiSummary.note}</span>
            </div>
            {!liveScan.billing.costExplorerAvailable && liveScan.billing.costExplorerMessage && (
              <span className="text-[11px] text-amber-400/90 shrink-0">
                {liveScan.billing.costExplorerMessage}
              </span>
            )}
          </div>

          {liveScan.billing.topServices.length > 0 && (
            <div className="pt-2 border-t border-zinc-800/80 flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-zinc-500 mr-1">MTD Spend by Service:</span>
              {liveScan.billing.topServices.map((svc) => (
                <span
                  key={svc.service}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-900 border border-zinc-800 text-[11px]"
                >
                  <span className="text-zinc-300">{svc.service}</span>
                  <span className="font-mono text-zinc-100">{formatCurrency(svc.amount)}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2 Clean Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <GlassCard
            title={
              !isSandboxMode && billingAvailable
                ? "Cumulative 30-Day AWS Spend"
                : "Monthly Savings Trend"
            }
            subtitle={
              !isSandboxMode && billingAvailable
                ? "Measured directly from AWS Cost Explorer"
                : "Verified spend reduction estimate"
            }
          >
            <SavingsChart
              data={savingsTrend}
              metricLabel={!isSandboxMode && billingAvailable ? "Cumulative Spend" : "Cumulative Savings"}
            />
          </GlassCard>
        </div>

        <div>
          <GlassCard
            title="Waste by Type"
            subtitle="Where your biggest savings come from"
          >
            {savingsByType.length > 0 ? (
              <SavingsByTypeChart data={savingsByType} />
            ) : (
              <div className="h-64 sm:h-72 flex items-center justify-center text-xs text-zinc-500 text-center px-4">
                No idle compute, orphan EBS, or unassociated IP waste found in scanned regions.
              </div>
            )}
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
        subtitle={
          findings.length > 0
            ? "Click any resource row to see utilization details and Terraform fix"
            : "Your scanned AWS resources currently look efficient"
        }
        action={
          findings.length > 0 ? (
            <Link
              href="/findings"
              className="text-xs text-zinc-400 hover:text-zinc-200 transition-colors inline-flex items-center gap-1"
            >
              View all ({findings.length})
              <ArrowRight className="w-3 h-3" />
            </Link>
          ) : undefined
        }
      >
        <OverviewFindingsTable findings={findings} />
      </GlassCard>

      {/* Live Discovered AWS Inventory (Real Accounts) */}
      {!isSandboxMode && liveScan && (
        <GlassCard
          title={`AWS Resource Inventory (${liveScan.inventory.length})`}
          subtitle={`Live resources discovered across ${liveScan.regionsScanned.join(", ")}`}
        >
          {liveScan.inventory.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border border-zinc-800/80">
              <table className="w-full text-left text-xs text-zinc-300">
                <thead className="bg-zinc-900/50 text-[11px] font-medium text-zinc-400 border-b border-zinc-800/80">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Resource</th>
                    <th className="py-2.5 px-4 font-medium">Type</th>
                    <th className="py-2.5 px-4 font-medium">Region</th>
                    <th className="py-2.5 px-4 font-medium">Details</th>
                    <th className="py-2.5 px-4 font-medium">State</th>
                    <th className="py-2.5 px-4 font-medium text-right">Est. Monthly</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {liveScan.inventory.map((item) => (
                    <tr key={`${item.resourceType}-${item.id}`} className="hover:bg-zinc-900/30">
                      <td className="py-2.5 px-4">
                        <span className="font-medium text-zinc-100 block">{item.name}</span>
                        <span className="font-mono text-[11px] text-zinc-500">{item.id}</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-zinc-300">{item.resourceType}</td>
                      <td className="py-2.5 px-4 font-mono text-zinc-400">{item.region}</td>
                      <td className="py-2.5 px-4 text-zinc-400">
                        {item.spec}
                        {item.avgCpu !== undefined ? ` · Avg CPU ${item.avgCpu}%` : ""}
                      </td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded capitalize ${
                            item.state === "running" || item.state === "in-use" || item.state === "associated"
                              ? "bg-emerald-500/10 text-emerald-400"
                              : "bg-zinc-800 text-zinc-300"
                          }`}
                        >
                          {item.state}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-zinc-200">
                        {formatCurrency(item.estMonthlyCost)}/mo
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-zinc-500 py-6 text-center">
              No EC2 instances, EBS volumes, Elastic IPs, NAT Gateways, or RDS databases were found across {liveScan.regionsScanned.length} scanned regions.
            </p>
          )}
        </GlassCard>
      )}
    </div>
  );
}
