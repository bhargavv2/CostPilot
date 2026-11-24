"use client";

import React, { useState } from "react";
import {
  ShieldCheck,
  TrendingUp,
  Sparkles,
  Layers,
  ArrowRight,
  Server,
  Database,
  Cloud,
  CheckCircle2,
  AlertTriangle,
  Zap,
  Lock,
  Cpu,
  DollarSign,
  Activity,
  Code2,
} from "lucide-react";
import GlassCard from "@/components/GlassCard";
import DiffViewer from "@/components/DiffViewer";
import GuestLandingGate from "@/components/GuestLandingGate";
import EmptyStateOnboarding from "@/components/EmptyStateOnboarding";
import { useAuth } from "@/components/AuthContext";
import {
  DEMO_ARCHITECTURE_COMPARISON,
  DEMO_TRUSTED_ADVISOR_CHECKS,
} from "@/lib/demo-data";
import { formatCurrency } from "@/lib/utils";

export default function ArchitecturePage() {
  const { user, awsConnection } = useAuth();
  const [activePillar, setActivePillar] = useState<string>("ALL");
  const comparison = DEMO_ARCHITECTURE_COMPARISON;
  const checks = DEMO_TRUSTED_ADVISOR_CHECKS;

  if (!user) {
    return <GuestLandingGate />;
  }

  if (!awsConnection) {
    return <EmptyStateOnboarding />;
  }

  const filteredChecks = checks.filter((c) => {
    if (activePillar === "ALL") return true;
    return c.category === activePillar;
  });

  return (
    <div className="space-y-6 animate-fade-in text-zinc-200">
      {/* Clean, Simple Hero Section */}
      <div className="glass p-6 sm:p-8 border border-white/[0.08] bg-zinc-900/40">
        <div className="max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono text-zinc-400 bg-zinc-800 border border-zinc-700">
            <Sparkles className="w-3 h-3 text-zinc-300" />
            AWS Well-Architected Framework • Trusted Advisor Diagnostics • Target Blueprint
          </div>

          <h1 className="text-2xl sm:text-4xl font-bold text-zinc-100 tracking-tight leading-snug">
            Cloud Architecture Redesign: -58.5% Budget Reduction
          </h1>

          <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed font-normal">
            CostPilot analyzed your AWS infrastructure telemetry using Amazon Bedrock and Google Gemini to detect inefficient and defective services (oversized single-AZ EC2s, unmanaged databases, and orphan io2 storage). Below is the recommended target architecture with higher efficiency and significantly lower monthly cost.
          </p>
        </div>
      </div>

      {/* KPI Comparison Grid - High Contrast & Clean */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Current Monthly Budget */}
        <div className="glass p-5 border border-zinc-800 bg-zinc-900/40">
          <span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider font-medium">
            Current Legacy Spend
          </span>
          <h2 className="text-2xl font-bold text-zinc-100 mt-1">
            {formatCurrency(comparison.existingBudgetMonthly)}
            <span className="text-xs text-zinc-500 font-normal"> /mo</span>
          </h2>
          <p className="text-[11px] text-zinc-400 mt-1 font-mono">
            Unmanaged EC2, gp2, & orphan io2 waste
          </p>
        </div>

        {/* Recommended Target Budget */}
        <div className="glass p-5 border border-emerald-800/40 bg-zinc-900/40">
          <span className="text-[11px] font-mono text-emerald-400 uppercase tracking-wider font-medium">
            Recommended Target Spend
          </span>
          <h2 className="text-2xl font-bold text-emerald-400 mt-1">
            {formatCurrency(comparison.recommendedBudgetMonthly)}
            <span className="text-xs text-zinc-400 font-normal"> /mo</span>
          </h2>
          <p className="text-[11px] text-emerald-300 mt-1 font-mono">
            -{comparison.savingsPercentage}% Budget Reduction (-{formatCurrency(comparison.monthlySavings)}/mo)
          </p>
        </div>

        {/* Efficiency Gain */}
        <div className="glass p-5 border border-zinc-800 bg-zinc-900/40">
          <span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider font-medium">
            Performance Gain
          </span>
          <h2 className="text-2xl font-bold text-zinc-100 mt-1">
            +240%
          </h2>
          <p className="text-[11px] text-zinc-400 mt-1 font-mono">
            Graviton3 + CloudFront Edge Caching
          </p>
        </div>

        {/* Well-Architected Score */}
        <div className="glass p-5 border border-zinc-800 bg-zinc-900/40">
          <span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider font-medium">
            Well-Architected Rating
          </span>
          <h2 className="text-2xl font-bold text-zinc-100 mt-1 flex items-center gap-1.5">
            <span>96</span>
            <span className="text-xs text-zinc-500 font-normal">/ 100 (up from 42)</span>
          </h2>
          <p className="text-[11px] text-zinc-400 mt-1 font-mono">
            Aligned with all 5 AWS Pillars
          </p>
        </div>
      </div>

      {/* Section 1: AWS Trusted Advisor & 5 Pillars Health Check */}
      <GlassCard
        title="AWS Trusted Advisor & 5-Pillar Diagnostics"
        subtitle="Identified service health defects and automated remediation advice"
        icon={<ShieldCheck className="w-4 h-4 text-zinc-400" />}
      >
        <div className="space-y-4">
          {/* Pillar Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "ALL", label: "All Checks" },
              { id: "cost", label: "Cost Optimization" },
              { id: "performance", label: "Performance Efficiency" },
              { id: "fault_tolerance", label: "Reliability" },
              { id: "security", label: "Security" },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => setActivePillar(p.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  activePillar === p.id
                    ? "bg-zinc-100 text-zinc-900 font-semibold"
                    : "text-zinc-400 hover:text-zinc-200 bg-zinc-900 border border-zinc-800"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Trusted Advisor Items Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredChecks.map((check) => {
              const isAction = check.status === "action_recommended";
              const isInvestigate = check.status === "investigation_recommended";

              return (
                <div
                  key={check.id}
                  className="p-4 rounded-xl border border-zinc-800 bg-zinc-900/30 text-xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`glass-pill text-[10px] uppercase font-mono font-medium ${
                            isAction
                              ? "bg-rose-950/30 text-rose-300 border-rose-800/40"
                              : isInvestigate
                              ? "bg-amber-950/30 text-amber-300 border-amber-800/40"
                              : "bg-emerald-950/30 text-emerald-300 border-emerald-800/40"
                          }`}
                        >
                          {isAction
                            ? "Action Needed"
                            : isInvestigate
                            ? "Investigation"
                            : "Healthy"}
                        </span>
                        <span className="text-[10px] font-mono text-zinc-500 uppercase">
                          {check.category.replace("_", " ")}
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-zinc-100 mt-1">
                        {check.name}
                      </h4>
                    </div>

                    {check.potentialSavings && (
                      <span className="font-mono text-emerald-400 font-bold text-xs shrink-0">
                        +{formatCurrency(check.potentialSavings)}/mo
                      </span>
                    )}
                  </div>

                  <p className="text-zinc-400 text-xs leading-relaxed">
                    {check.description}
                  </p>

                  <div className="pt-2 border-t border-zinc-800/80 text-xs text-zinc-300">
                    <span className="text-zinc-500">Fix: </span>
                    <span>{check.recommendation}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </GlassCard>

      {/* Section 2: Before vs. After Architecture Comparison */}
      <GlassCard
        title="Side-by-Side Infrastructure Transformation"
        subtitle="Replacing fragile, expensive legacy services with modern, high-efficiency cloud primitives"
        icon={<Layers className="w-4 h-4 text-zinc-400" />}
      >
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-xl border border-zinc-800">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-zinc-900/80 border-b border-zinc-800 text-zinc-400 font-mono text-[11px] uppercase">
                  <th className="py-3 px-4 font-semibold">Cloud Layer</th>
                  <th className="py-3 px-4 font-semibold text-zinc-300">
                    Existing Architecture (Defective & Costly)
                  </th>
                  <th className="py-3 px-4 font-semibold text-zinc-300">
                    Recommended Architecture (Well-Architected & Cheap)
                  </th>
                  <th className="py-3 px-4 font-semibold text-right">Budget Delta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {comparison.components.map((c, idx) => (
                  <tr key={idx} className="hover:bg-zinc-900/30 transition-colors">
                    {/* Layer */}
                    <td className="py-3.5 px-4 font-mono font-semibold text-zinc-200 whitespace-nowrap">
                      {c.layer}
                    </td>

                    {/* Legacy Service */}
                    <td className="py-3.5 px-4 space-y-1">
                      <span className="font-medium text-zinc-300 block">
                        {c.legacyService}
                      </span>
                      <p className="text-[11px] text-zinc-400">
                        {c.legacyEfficiency}
                      </p>
                      <span className="text-[10px] font-mono text-zinc-500 block">
                        Cost: {formatCurrency(c.legacyCost)}/mo
                      </span>
                    </td>

                    {/* Target Service */}
                    <td className="py-3.5 px-4 space-y-1">
                      <span className="font-semibold text-emerald-400 block flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {c.recommendedService}
                      </span>
                      <p className="text-[11px] text-zinc-300">
                        {c.improvementSummary}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {c.pillarAlignments.map((pill, pi) => (
                          <span
                            key={pi}
                            className="glass-pill text-[9px] bg-zinc-800 text-zinc-400 border-zinc-700"
                          >
                            {pill}
                          </span>
                        ))}
                      </div>
                    </td>

                    {/* Budget Delta */}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <span className="font-mono text-xs line-through text-zinc-500 block">
                        {formatCurrency(c.legacyCost)}/mo
                      </span>
                      <span className="font-mono text-sm font-bold text-emerald-400 block">
                        {formatCurrency(c.recommendedCost)}/mo
                      </span>
                      <span className="text-[10px] font-mono text-emerald-400">
                        Save -{formatCurrency(c.legacyCost - c.recommendedCost)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </GlassCard>

      {/* Section 3: Generated Terraform Migration Blueprint */}
      <GlassCard
        title="Ready-to-Apply Well-Architected Terraform Blueprint"
        subtitle="Deterministic HCL code that deploys the recommended architecture"
        icon={<Code2 className="w-4 h-4 text-zinc-400" />}
      >
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-zinc-900/60 border border-zinc-800 text-xs font-mono">
            <span className="text-zinc-300">
              Target Blueprint: <code className="text-zinc-200">terraform/well_architected_target.tf</code>
            </span>
            <span className="text-emerald-400 font-bold">
              Annual Spend Reduction: {formatCurrency(comparison.annualSavings)}/yr
            </span>
          </div>

          <DiffViewer
            diff={comparison.migrationTerraformHcl}
            title="terraform/well_architected_target.tf"
          />
        </div>
      </GlassCard>
    </div>
  );
}
