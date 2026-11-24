"use client";

import React, { useState } from "react";
import {
  ShieldCheck,
  TrendingUp,
  TrendingDown,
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
  FileCode,
  Check,
  X,
  Code2,
} from "lucide-react";
import GlassCard from "@/components/GlassCard";
import DiffViewer from "@/components/DiffViewer";
import {
  DEMO_ARCHITECTURE_COMPARISON,
  DEMO_TRUSTED_ADVISOR_CHECKS,
} from "@/lib/demo-data";
import { formatCurrency } from "@/lib/utils";

export default function ArchitecturePage() {
  const [activePillar, setActivePillar] = useState<string>("ALL");
  const comparison = DEMO_ARCHITECTURE_COMPARISON;
  const checks = DEMO_TRUSTED_ADVISOR_CHECKS;

  const filteredChecks = checks.filter((c) => {
    if (activePillar === "ALL") return true;
    return c.category === activePillar;
  });

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Hero Banner */}
      <div className="glass p-8 sm:p-10 relative overflow-hidden border border-white/10 bg-gradient-to-br from-indigo-950/40 via-purple-950/30 to-cyan-950/30">
        <div className="max-w-4xl space-y-3 relative z-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-medium bg-gradient-to-r from-purple-500/20 to-cyan-500/20 text-cyan-300 border border-cyan-500/30">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            AWS Well-Architected Framework • Trusted Advisor Diagnostics • Cloud Redesign Studio
          </div>

          <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight leading-tight">
            Next-Gen Cloud Architecture: 58.5% Lower Budget, Higher Efficiency.
          </h1>

          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-3xl">
            CostPilot analyzed your AWS infrastructure telemetry using Amazon Bedrock and Google Gemini to detect &ldquo;bad services&rdquo; (oversized single-AZ EC2s, unmanaged databases, and orphan io2 volumes). Here is your verified, well-architected target blueprint that slashes monthly spend while dramatically improving availability and performance.
          </p>
        </div>

        {/* Ambient Top Light Accents */}
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-purple-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-cyan-500/15 rounded-full blur-3xl pointer-events-none" />
      </div>

      {/* KPI Comparison Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Current Monthly Budget */}
        <div className="glass p-5 border border-rose-500/20 bg-rose-950/10">
          <span className="text-[11px] font-mono text-rose-400 uppercase tracking-wider font-semibold">
            Current Legacy Spend
          </span>
          <h2 className="text-2xl sm:text-3xl font-black text-white mt-1">
            {formatCurrency(comparison.existingBudgetMonthly)}
            <span className="text-xs text-slate-400 font-normal"> /mo</span>
          </h2>
          <p className="text-xs text-rose-300/80 mt-1 font-mono">
            Unmanaged EC2, gp2, & orphan io2 waste
          </p>
        </div>

        {/* Recommended Target Budget */}
        <div className="glass p-5 border border-emerald-500/30 bg-emerald-950/20">
          <span className="text-[11px] font-mono text-emerald-400 uppercase tracking-wider font-semibold">
            Recommended Target Spend
          </span>
          <h2 className="text-2xl sm:text-3xl font-black text-emerald-400 mt-1">
            {formatCurrency(comparison.recommendedBudgetMonthly)}
            <span className="text-xs text-slate-400 font-normal"> /mo</span>
          </h2>
          <p className="text-xs text-emerald-300 mt-1 font-mono font-bold">
            -{comparison.savingsPercentage}% Budget Reduction (-{formatCurrency(comparison.monthlySavings)}/mo)
          </p>
        </div>

        {/* Efficiency Gain */}
        <div className="glass p-5 border border-cyan-500/20 bg-cyan-950/10">
          <span className="text-[11px] font-mono text-cyan-400 uppercase tracking-wider font-semibold">
            Performance Gain
          </span>
          <h2 className="text-2xl sm:text-3xl font-black text-cyan-300 mt-1">
            +240%
          </h2>
          <p className="text-xs text-slate-300 mt-1 font-mono">
            Graviton3 + CloudFront Edge Caching
          </p>
        </div>

        {/* Well-Architected Score */}
        <div className="glass p-5 border border-purple-500/20 bg-purple-950/10">
          <span className="text-[11px] font-mono text-purple-400 uppercase tracking-wider font-semibold">
            Well-Architected Rating
          </span>
          <h2 className="text-2xl sm:text-3xl font-black text-white mt-1 flex items-center gap-2">
            <span className="text-purple-400">96</span>
            <span className="text-xs text-slate-400 font-normal">/ 100 (up from 42)</span>
          </h2>
          <p className="text-xs text-slate-300 mt-1 font-mono">
            Aligned with all 5 AWS Pillars
          </p>
        </div>
      </div>

      {/* Section 1: AWS Trusted Advisor & 5 Pillars Health Check */}
      <GlassCard
        title="AWS Trusted Advisor & 5-Pillar Diagnostics"
        subtitle="Identified service health defects and automated remediation advice"
        icon={<ShieldCheck className="w-5 h-5 text-emerald-400" />}
      >
        <div className="space-y-4">
          {/* Pillar Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: "ALL", label: "All Checks" },
              { id: "cost", label: "Cost Optimization" },
              { id: "performance", label: "Performance Efficiency" },
              { id: "fault_tolerance", label: "Reliability & Fault Tolerance" },
              { id: "security", label: "Security" },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => setActivePillar(p.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                  activePillar === p.id
                    ? "bg-purple-600/40 text-white border border-purple-400/30 shadow-md"
                    : "text-slate-400 hover:text-white bg-white/[0.03]"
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
                  className={`p-4 rounded-2xl border transition-all ${
                    isAction
                      ? "bg-rose-950/15 border-rose-500/30"
                      : isInvestigate
                      ? "bg-amber-950/15 border-amber-500/30"
                      : "bg-emerald-950/15 border-emerald-500/30"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`glass-pill text-[10px] uppercase font-mono font-bold ${
                            isAction
                              ? "bg-rose-500/20 text-rose-300 border-rose-500/30"
                              : isInvestigate
                              ? "bg-amber-500/20 text-amber-300 border-amber-500/30"
                              : "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                          }`}
                        >
                          {isAction
                            ? "Action Needed"
                            : isInvestigate
                            ? "Investigation"
                            : "Healthy"}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400 uppercase">
                          {check.category.replace("_", " ")}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-white mt-1">
                        {check.name}
                      </h4>
                    </div>

                    {check.potentialSavings && (
                      <span className="font-mono text-emerald-400 font-bold text-xs shrink-0">
                        +{formatCurrency(check.potentialSavings)}/mo
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                    {check.description}
                  </p>

                  <div className="mt-3 pt-2.5 border-t border-white/10 flex items-start gap-1.5 text-xs text-cyan-300 font-medium">
                    <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5 text-cyan-400" />
                    <span><strong>Fix:</strong> {check.recommendation}</span>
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
        icon={<Layers className="w-5 h-5 text-cyan-400" />}
      >
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-white/[0.04] border-b border-white/10 text-slate-400 font-mono text-[11px] uppercase">
                  <th className="py-3.5 px-4 font-semibold">Cloud Layer</th>
                  <th className="py-3.5 px-4 font-semibold text-rose-300">
                    Existing Architecture (Defective & Costly)
                  </th>
                  <th className="py-3.5 px-4 font-semibold text-emerald-300">
                    Recommended Architecture (Well-Architected & Cheap)
                  </th>
                  <th className="py-3.5 px-4 font-semibold text-right">Budget Delta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {comparison.components.map((c, idx) => (
                  <tr key={idx} className="hover:bg-white/[0.03] transition-colors">
                    {/* Layer */}
                    <td className="py-4 px-4 font-mono font-bold text-white whitespace-nowrap">
                      {c.layer}
                    </td>

                    {/* Legacy Service */}
                    <td className="py-4 px-4 space-y-1">
                      <span className="font-semibold text-rose-300 block">
                        {c.legacyService}
                      </span>
                      <p className="text-[11px] text-slate-400">
                        {c.legacyEfficiency}
                      </p>
                      <span className="text-[11px] font-mono text-slate-400 block">
                        Cost: {formatCurrency(c.legacyCost)}/mo
                      </span>
                    </td>

                    {/* Target Service */}
                    <td className="py-4 px-4 space-y-1">
                      <span className="font-semibold text-emerald-300 block flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {c.recommendedService}
                      </span>
                      <p className="text-[11px] text-slate-300">
                        {c.improvementSummary}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {c.pillarAlignments.map((pill, pi) => (
                          <span
                            key={pi}
                            className="glass-pill text-[9px] bg-purple-500/10 text-purple-300 border-purple-500/20"
                          >
                            {pill}
                          </span>
                        ))}
                      </div>
                    </td>

                    {/* Budget Delta */}
                    <td className="py-4 px-4 text-right whitespace-nowrap">
                      <span className="font-mono text-xs line-through text-slate-500 block">
                        {formatCurrency(c.legacyCost)}/mo
                      </span>
                      <span className="font-mono text-sm font-bold text-emerald-400 block">
                        {formatCurrency(c.recommendedCost)}/mo
                      </span>
                      <span className="text-[10px] font-mono text-emerald-300">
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
        icon={<Code2 className="w-5 h-5 text-purple-400" />}
      >
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-2xl bg-white/[0.03] border border-white/08 text-xs font-mono">
            <span className="text-slate-300">
              Target Blueprint: <code className="text-cyan-300">terraform/well_architected_target.tf</code>
            </span>
            <span className="text-emerald-400 font-bold">
              Annual Projected Spend Reduction: {formatCurrency(comparison.annualSavings)}/yr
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
