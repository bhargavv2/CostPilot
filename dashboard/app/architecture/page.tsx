"use client";

import React, { useState } from "react";
import { CheckCircle2, Code2, ChevronDown, ChevronRight } from "lucide-react";
import { GlassCard, StatCard } from "@/components/Cards";
import DiffViewer from "@/components/DiffViewer";
import { GuestLandingGate, EmptyStateOnboarding } from "@/components/Onboarding";
import { useAuth } from "@/components/AuthContext";
import {
  DEMO_ARCHITECTURE_COMPARISON,
  DEMO_TRUSTED_ADVISOR_CHECKS,
} from "@/lib/demo-data";
import { formatCurrency } from "@/lib/utils";

export default function ArchitecturePage() {
  const { user, awsConnection, liveScan, isSandboxMode } = useAuth();
  const [activePillar, setActivePillar] = useState<string>("ALL");
  const [showTerraformCode, setShowTerraformCode] = useState(false);

  if (!user) {
    return <GuestLandingGate />;
  }

  if (!awsConnection || (!isSandboxMode && !liveScan)) {
    return <EmptyStateOnboarding />;
  }

  const comparison = isSandboxMode
    ? DEMO_ARCHITECTURE_COMPARISON
    : liveScan!.architectureComparison;
  const checks = isSandboxMode
    ? DEMO_TRUSTED_ADVISOR_CHECKS
    : liveScan!.trustedAdvisorChecks;

  const filteredChecks = checks.filter((c) =>
    activePillar === "ALL" ? true : c.category === activePillar
  );

  return (
    <div className="space-y-6 animate-fade-in text-zinc-200">
      {/* Simple Page Header */}
      <div className="pb-4 border-b border-zinc-800/80">
        <p className="text-xs text-zinc-400">AWS Well-Architected &amp; Trusted Advisor</p>
        <h1 className="text-2xl font-semibold text-zinc-100 tracking-tight mt-1">
          Infrastructure Redesign Plan
        </h1>
        <p className="text-xs sm:text-sm text-zinc-400 mt-1 max-w-2xl">
          Replace oversized or idle services in AWS #{awsConnection.accountId} to lower monthly spend by {comparison.savingsPercentage}%.
        </p>
      </div>

      {/* 3 Clear KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <StatCard
          title="Current Spend"
          value={`${formatCurrency(comparison.existingBudgetMonthly)}/mo`}
          subtitle={isSandboxMode ? "Sample legacy setup" : `Account #${awsConnection.accountId}`}
        />
        <StatCard
          title="Recommended Spend"
          value={`${formatCurrency(comparison.recommendedBudgetMonthly)}/mo`}
          change={`-${comparison.savingsPercentage}%`}
          trend="up"
          subtitle={`Save ${formatCurrency(comparison.annualSavings)}/yr`}
        />
        <StatCard
          title="Well-Architected Score"
          value={`${comparison.wellArchitectedScoreAfter} / 100`}
          change={`+${comparison.wellArchitectedScoreAfter - comparison.wellArchitectedScoreBefore} pts`}
          trend="up"
          subtitle={comparison.efficiencyGain}
        />
      </div>

      {/* Side-by-Side Comparison */}
      <GlassCard
        title="Recommended Service Upgrades"
        subtitle="Clear view of what to replace and how much each change saves"
      >
        <div className="overflow-x-auto rounded-lg border border-zinc-800/80">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-zinc-900/50 border-b border-zinc-800/80 text-zinc-400">
                <th className="py-3 px-4 font-medium">Layer</th>
                <th className="py-3 px-4 font-medium">Current Setup</th>
                <th className="py-3 px-4 font-medium">Recommended Setup</th>
                <th className="py-3 px-4 font-medium text-right">Monthly Savings</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {comparison.components.map((c, idx) => (
                <tr key={idx} className="hover:bg-zinc-900/30 transition-colors">
                  <td className="py-3.5 px-4 font-medium text-zinc-200 whitespace-nowrap">
                    {c.layer}
                  </td>

                  <td className="py-3.5 px-4">
                    <span className="text-zinc-300 block">{c.legacyService}</span>
                    <span className="text-[11px] text-zinc-500">{c.legacyEfficiency}</span>
                  </td>

                  <td className="py-3.5 px-4">
                    <span className="font-medium text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      {c.recommendedService}
                    </span>
                    <span className="text-[11px] text-zinc-400 block mt-0.5">
                      {c.improvementSummary}
                    </span>
                  </td>

                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <span className="font-mono font-medium text-emerald-400 block">
                      Save {formatCurrency(c.legacyCost - c.recommendedCost)}/mo
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500">
                      {formatCurrency(c.legacyCost)} → {formatCurrency(c.recommendedCost)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>

      {/* Trusted Advisor Checks */}
      <GlassCard
        title="Trusted Advisor Checks"
        subtitle="Key reliability, security, and cost findings across your account"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "ALL", label: "All" },
              { id: "cost", label: "Cost" },
              { id: "performance", label: "Performance" },
              { id: "fault_tolerance", label: "Reliability" },
              { id: "security", label: "Security" },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => setActivePillar(p.id)}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                  activePillar === p.id
                    ? "bg-zinc-100 text-zinc-900"
                    : "text-zinc-400 hover:text-zinc-200 bg-zinc-900 border border-zinc-800"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredChecks.map((check) => {
              const isAction = check.status === "action_recommended";
              const isInvestigate = check.status === "investigation_recommended";

              return (
                <div
                  key={check.id}
                  className="p-4 rounded-xl border border-zinc-800/80 bg-zinc-900/30 text-xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className={`inline-block text-[10px] font-medium px-2 py-0.5 rounded ${
                          isAction
                            ? "bg-rose-500/10 text-rose-400"
                            : isInvestigate
                            ? "bg-amber-500/10 text-amber-400"
                            : "bg-emerald-500/10 text-emerald-400"
                        }`}
                      >
                        {isAction ? "Action needed" : isInvestigate ? "Review" : "Healthy"}
                      </span>
                      <h4 className="text-xs font-semibold text-zinc-100 mt-1.5">
                        {check.name}
                      </h4>
                    </div>

                    {check.potentialSavings && (
                      <span className="font-mono text-emerald-400 font-medium text-xs shrink-0">
                        +{formatCurrency(check.potentialSavings)}/mo
                      </span>
                    )}
                  </div>

                  <p className="text-zinc-400 leading-relaxed">{check.description}</p>

                  <p className="text-zinc-300 pt-2 border-t border-zinc-800/60">
                    <span className="text-zinc-500">Recommendation: </span>
                    {check.recommendation}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </GlassCard>

      {/* Collapsible Terraform Target Blueprint */}
      <div className="border border-zinc-800/90 bg-[#111114] rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowTerraformCode(!showTerraformCode)}
          className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-zinc-900/40 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <Code2 className="w-4 h-4 text-zinc-400" />
            <div>
              <p className="text-sm font-medium text-zinc-100">Target Terraform Configuration</p>
              <p className="text-xs text-zinc-500">
                Ready-to-apply HCL blueprint (`terraform/well_architected_target.tf`)
              </p>
            </div>
          </div>
          {showTerraformCode ? (
            <ChevronDown className="w-4 h-4 text-zinc-400" />
          ) : (
            <ChevronRight className="w-4 h-4 text-zinc-400" />
          )}
        </button>

        {showTerraformCode && (
          <div className="p-5 pt-0 border-t border-zinc-800/80">
            <DiffViewer
              diff={comparison.migrationTerraformHcl}
              title="terraform/well_architected_target.tf"
            />
          </div>
        )}
      </div>
    </div>
  );
}
