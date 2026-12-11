"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Code2,
  ChevronDown,
  ChevronRight,
  GitPullRequest,
  Loader2,
  ShieldCheck,
  AlertCircle,
  Download,
  ExternalLink,
} from "lucide-react";
import { GlassCard, StatCard } from "@/components/Cards";
import DiffViewer from "@/components/DiffViewer";
import { GuestLandingGate, EmptyStateOnboarding } from "@/components/Onboarding";
import { ArchitectureProposalResponse, useAuth } from "@/components/AuthContext";
import {
  DEMO_ARCHITECTURE_COMPARISON,
  DEMO_TRUSTED_ADVISOR_CHECKS,
} from "@/lib/demo-data";
import { formatCurrency } from "@/lib/utils";

export default function ArchitecturePage() {
  const { user, awsConnection, liveScan, isSandboxMode, proposeArchitectureChange } = useAuth();
  const [activePillar, setActivePillar] = useState<string>("ALL");
  const [showTerraformCode, setShowTerraformCode] = useState(false);
  const [showGitHubConfig, setShowGitHubConfig] = useState(false);
  const [githubRepo, setGithubRepo] = useState("");
  const [githubToken, setGithubToken] = useState("");
  const [githubBaseBranch, setGithubBaseBranch] = useState("main");
  const [submittingKey, setSubmittingKey] = useState<string | null>(null);
  const [proposalError, setProposalError] = useState<string | null>(null);
  const [lastProposal, setLastProposal] = useState<ArchitectureProposalResponse | null>(null);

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
        subtitle="Approve any upgrade below to generate a security-verified Terraform PR before applying to AWS"
        action={
          <button
            type="button"
            onClick={() => setShowGitHubConfig(!showGitHubConfig)}
            className="text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            {showGitHubConfig ? "Hide GitHub PR Settings" : "GitHub PR Settings"}
          </button>
        }
      >
        <div className="space-y-4">
          {showGitHubConfig && (
            <div className="p-4 rounded-xl bg-zinc-900/50 border border-zinc-800 space-y-3 text-xs">
              <p className="text-zinc-300 font-medium">
                Optional: Push Approved Terraform Changes Directly to Your GitHub Repo
              </p>
              <p className="text-zinc-500 text-[11px]">
                When set, CostPilot commits the verified <code>.tf</code> file to a branch and opens a real Pull Request so GitHub Actions runs <code>terraform plan</code> and applies on merge.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={githubRepo}
                  onChange={(e) => setGithubRepo(e.target.value)}
                  placeholder="owner/repo"
                  className="glass-input font-mono text-xs"
                />
                <input
                  type="password"
                  value={githubToken}
                  onChange={(e) => setGithubToken(e.target.value)}
                  placeholder="GitHub PAT (contents + PR write)"
                  className="glass-input font-mono text-xs"
                />
                <input
                  type="text"
                  value={githubBaseBranch}
                  onChange={(e) => setGithubBaseBranch(e.target.value)}
                  placeholder="Base branch (main)"
                  className="glass-input font-mono text-xs"
                />
              </div>
            </div>
          )}

          {proposalError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{proposalError}</span>
            </div>
          )}

          {lastProposal && (
            <div className="p-4 rounded-xl bg-zinc-900/60 border border-emerald-500/25 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-emerald-400 font-medium">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {lastProposal.githubCreated
                      ? `Opened GitHub PR #${lastProposal.pr.pr_number}`
                      : `Prepared Verified Terraform PR #${lastProposal.pr.pr_number}`}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const blob = new Blob([lastProposal.hclContent], { type: "text/plain" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = lastProposal.filePath.split("/").pop() || "well_architected.tf";
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700"
                  >
                    <Download className="w-3 h-3" />
                    <span>Download .tf</span>
                  </button>

                  {lastProposal.githubCreated ? (
                    <a
                      href={lastProposal.pr.pr_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-white text-zinc-900 font-medium"
                    >
                      <span>Open on GitHub</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <Link
                      href="/pull-requests"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-white text-zinc-900 font-medium"
                    >
                      <span>Review in Pull Requests</span>
                    </Link>
                  )}
                </div>
              </div>
              <p className="text-zinc-400 text-[11px]">
                File: <code className="text-zinc-200">{lastProposal.filePath}</code> · Security Checks:{" "}
                <span className="text-emerald-400">
                  {lastProposal.securityChecks.filter((s) => s.passed).length}/{lastProposal.securityChecks.length} passed
                </span>{" "}
                · Recorded in Audit Log
              </p>
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-zinc-800/80">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-zinc-900/50 border-b border-zinc-800/80 text-zinc-400">
                  <th className="py-3 px-4 font-medium">Layer</th>
                  <th className="py-3 px-4 font-medium">Current Setup</th>
                  <th className="py-3 px-4 font-medium">Recommended Setup</th>
                  <th className="py-3 px-4 font-medium text-right">Monthly Savings</th>
                  <th className="py-3 px-4 font-medium text-right">Terraform</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {comparison.components.map((c, idx) => {
                  const rowKey = `${c.layer}-${idx}`;
                  const isBusy = submittingKey === rowKey;
                  return (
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

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={submittingKey !== null}
                          onClick={async () => {
                            setProposalError(null);
                            setSubmittingKey(rowKey);
                            try {
                              const res = await proposeArchitectureChange({
                                layer: c.layer,
                                legacyService: c.legacyService,
                                recommendedService: c.recommendedService,
                                legacyCost: c.legacyCost,
                                recommendedCost: c.recommendedCost,
                                improvementSummary: c.improvementSummary,
                                githubRepo: githubRepo.trim() || undefined,
                                githubToken: githubToken.trim() || undefined,
                                githubBaseBranch: githubBaseBranch.trim() || "main",
                              });
                              setLastProposal(res);
                            } catch (err: unknown) {
                              setProposalError(
                                err instanceof Error ? err.message : "Failed to prepare Terraform PR."
                              );
                            } finally {
                              setSubmittingKey(null);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-medium text-zinc-200 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <GitPullRequest className="w-3 h-3" />
                          )}
                          <span>{isBusy ? "Validating..." : "Approve via Terraform"}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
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
          <div className="p-5 pt-0 border-t border-zinc-800/80 space-y-4">
            <div className="pt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-zinc-400">
                Validated against CostPilot Terraform security rules before PR generation.
              </span>
              <button
                type="button"
                disabled={submittingKey !== null}
                onClick={async () => {
                  setProposalError(null);
                  setSubmittingKey("full-plan");
                  try {
                    const res = await proposeArchitectureChange({
                      layer: "Full Redesign",
                      legacyService: `${comparison.components.length} legacy components`,
                      recommendedService: comparison.title,
                      legacyCost: comparison.existingBudgetMonthly,
                      recommendedCost: comparison.recommendedBudgetMonthly,
                      improvementSummary: comparison.efficiencyGain,
                      targetHcl: comparison.migrationTerraformHcl,
                      githubRepo: githubRepo.trim() || undefined,
                      githubToken: githubToken.trim() || undefined,
                      githubBaseBranch: githubBaseBranch.trim() || "main",
                    });
                    setLastProposal(res);
                  } catch (err: unknown) {
                    setProposalError(
                      err instanceof Error ? err.message : "Failed to prepare Terraform PR."
                    );
                  } finally {
                    setSubmittingKey(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-colors disabled:opacity-50"
              >
                {submittingKey === "full-plan" ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-600" />
                ) : (
                  <GitPullRequest className="w-3.5 h-3.5" />
                )}
                <span>
                  {submittingKey === "full-plan" ? "Validating..." : "Create Full Redesign PR"}
                </span>
              </button>
            </div>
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
