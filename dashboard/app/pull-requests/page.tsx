"use client";

import React, { useState } from "react";
import {
  GitPullRequest,
  GitMerge,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Terminal,
  Search,
  Check,
  Loader2,
} from "lucide-react";
import GlassCard from "@/components/GlassCard";
import RiskBadge from "@/components/RiskBadge";
import ActionBadge from "@/components/ActionBadge";
import DiffViewer from "@/components/DiffViewer";
import GuestLandingGate from "@/components/GuestLandingGate";
import EmptyStateOnboarding from "@/components/EmptyStateOnboarding";
import { useAuth } from "@/components/AuthContext";
import { DEMO_PRS } from "@/lib/demo-data";
import { PRSummary } from "@/lib/types";
import { formatCurrency, formatDate, maskResourceId } from "@/lib/utils";

export default function PullRequestsPage() {
  const { user, awsConnection } = useAuth();
  const [prs, setPrs] = useState<PRSummary[]>(DEMO_PRS);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [expandedPR, setExpandedPR] = useState<number | null>(101);
  const [mergingPR, setMergingPR] = useState<number | null>(null);

  if (!user) {
    return <GuestLandingGate />;
  }

  if (!awsConnection) {
    return <EmptyStateOnboarding />;
  }

  const filteredPRs = prs.filter((pr) => {
    const matchesStatus =
      statusFilter === "ALL" || pr.pr_status === statusFilter;
    const matchesSearch =
      searchQuery === "" ||
      pr.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      pr.resource_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      pr.service_team.toLowerCase().includes(searchQuery.toLowerCase()) ||
      String(pr.pr_number).includes(searchQuery);
    return matchesStatus && matchesSearch;
  });

  const mergedSavings = prs
    .filter((p) => p.pr_status === "merged")
    .reduce((acc, curr) => acc + curr.estimated_savings, 0);

  const openSavings = prs
    .filter((p) => p.pr_status === "open")
    .reduce((acc, curr) => acc + curr.estimated_savings, 0);

  const handleSimulateMerge = (prNumber: number) => {
    setMergingPR(prNumber);
    setTimeout(() => {
      setPrs((prev) =>
        prev.map((p) =>
          p.pr_number === prNumber
            ? {
                ...p,
                pr_status: "merged",
                merged_at: new Date().toISOString(),
              }
            : p
        )
      );
      setMergingPR(null);
    }, 1200);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header and Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-100 tracking-tight">
            Terraform PR Remediation Pipeline
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Automated code generation with plan verification — human approval required before apply
          </p>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search PR #, title, resource..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 pr-4 py-2 rounded-xl text-xs bg-zinc-900 border border-zinc-800 text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600 w-full sm:w-64"
          />
        </div>
      </div>

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass p-5 border border-zinc-800 bg-zinc-900/40 rounded-xl">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-zinc-800 text-zinc-300 border border-zinc-700/60">
              <GitMerge className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <p className="text-xs font-mono text-zinc-400 uppercase tracking-wider font-medium">
                Merged & Applied
              </p>
              <h3 className="text-xl font-bold text-zinc-100 mt-0.5">
                {prs.filter((p) => p.pr_status === "merged").length} PRs Merged
              </h3>
              <p className="text-xs text-emerald-400 mt-0.5 font-mono font-medium">
                Saving {formatCurrency(mergedSavings)}/mo
              </p>
            </div>
          </div>
        </div>

        <div className="glass p-5 border border-zinc-800 bg-zinc-900/40 rounded-xl">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-zinc-800 text-zinc-300 border border-zinc-700/60">
              <GitPullRequest className="w-5 h-5 text-zinc-300" />
            </div>
            <div>
              <p className="text-xs font-mono text-zinc-400 uppercase tracking-wider font-medium">
                Pending Peer Review
              </p>
              <h3 className="text-xl font-bold text-zinc-100 mt-0.5">
                {prs.filter((p) => p.pr_status === "open").length} PRs Awaiting Review
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5 font-mono">
                Potential +{formatCurrency(openSavings)}/mo
              </p>
            </div>
          </div>
        </div>

        <div className="glass p-5 border border-zinc-800 bg-zinc-900/40 rounded-xl">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-zinc-800 text-zinc-300 border border-zinc-700/60">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <p className="text-xs font-mono text-zinc-400 uppercase tracking-wider font-medium">
                CI/CD Plan Verification
              </p>
              <h3 className="text-xl font-bold text-zinc-100 mt-0.5">100% Passed</h3>
              <p className="text-xs text-zinc-500 mt-0.5 font-mono">
                Zero destructive conflicts
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Tabs Bar */}
      <div className="flex items-center justify-between p-2.5 rounded-xl glass border border-zinc-800">
        <div className="flex items-center gap-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800 text-xs">
          {["ALL", "open", "merged"].map((status) => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1 rounded-md font-medium capitalize transition-all ${
                statusFilter === status
                  ? "bg-zinc-800 text-zinc-100 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {status} ({status === "ALL" ? prs.length : prs.filter((p) => p.pr_status === status).length})
            </button>
          ))}
        </div>

        <span className="text-xs font-mono text-zinc-500 hidden sm:block">
          Click &ldquo;Simulate Merge&rdquo; to test GitHub Actions GitOps apply
        </span>
      </div>

      {/* PR Cards List */}
      <div className="space-y-3.5">
        {filteredPRs.map((pr) => {
          const isExpanded = expandedPR === pr.pr_number;
          const isMerging = mergingPR === pr.pr_number;

          return (
            <div
              key={pr.id}
              className="glass p-5 border border-zinc-800 hover:border-zinc-700 transition-all rounded-xl space-y-4 bg-zinc-950/70"
            >
              {/* Main Summary Header */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-zinc-200 font-medium text-xs bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800">
                      PR #{pr.pr_number}
                    </span>
                    <ActionBadge action={pr.action} />
                    <RiskBadge level={pr.risk_level} />
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded border uppercase font-medium flex items-center gap-1 ${
                        pr.pr_status === "merged"
                          ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                          : "bg-zinc-800 text-zinc-300 border-zinc-700"
                      }`}
                    >
                      {pr.pr_status === "merged" ? (
                        <>
                          <CheckCircle2 className="w-3 h-3" />
                          Merged & Applied
                        </>
                      ) : (
                        "Open for Review"
                      )}
                    </span>
                  </div>

                  <h3 className="text-sm sm:text-base font-bold text-zinc-100 tracking-tight">
                    {pr.title}
                  </h3>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 font-mono">
                    <span>Target: {maskResourceId(pr.resource_id)}</span>
                    <span className="text-zinc-600">•</span>
                    <span>Team: {pr.service_team}</span>
                    <span className="text-zinc-600">•</span>
                    <span>Branch: {pr.branch_name}</span>
                    <span className="text-zinc-600">•</span>
                    <span>Commit: {pr.commit_sha}</span>
                  </div>
                </div>

                {/* Right Savings & Action Buttons */}
                <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2.5 shrink-0 border-t sm:border-t-0 pt-3 sm:pt-0 border-zinc-800">
                  <div className="text-right">
                    <span className="text-[11px] font-mono text-zinc-500 block">
                      Net Monthly Impact
                    </span>
                    <span className="font-mono text-lg font-bold text-emerald-400">
                      +{formatCurrency(pr.estimated_savings)}/mo
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {pr.pr_status === "open" && (
                      <button
                        onClick={() => handleSimulateMerge(pr.pr_number)}
                        disabled={isMerging}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-all shadow-sm active:scale-95 disabled:opacity-50"
                      >
                        {isMerging ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-600" />
                            <span>Applying...</span>
                          </>
                        ) : (
                          <>
                            <GitMerge className="w-3.5 h-3.5" />
                            <span>Simulate Merge</span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      onClick={() =>
                        setExpandedPR(isExpanded ? null : pr.pr_number)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-300 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors"
                    >
                      <Code2 className="w-3.5 h-3.5 text-zinc-400" />
                      <span>{isExpanded ? "Hide Details" : "View Details"}</span>
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <a
                      href={pr.pr_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 bg-zinc-900 border border-zinc-800 transition-colors"
                      title="Open in GitHub"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              </div>

              {/* Collapsible Diff & Plan Viewer */}
              {isExpanded && (
                <div className="mt-4 pt-4 border-t border-zinc-800 space-y-3 animate-fade-in">
                  <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-zinc-900/60 border border-zinc-800 text-xs font-mono">
                    <div className="flex items-center gap-3">
                      <span className="flex items-center gap-1 text-emerald-400 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" /> validate: passed
                      </span>
                      <span className="flex items-center gap-1 text-emerald-400 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" /> plan: clean
                      </span>
                      <span className="flex items-center gap-1 text-emerald-400 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" /> infracost: verified
                      </span>
                    </div>

                    <span className="text-zinc-400">
                      Author: <code className="text-zinc-200">{pr.author}</code>
                    </span>
                  </div>

                  <DiffViewer
                    diff={pr.diff_hcl}
                    planOutput={pr.terraform_plan}
                    title="terraform/main.tf"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
