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
  Sparkles,
  Cpu,
  Check,
  Loader2,
} from "lucide-react";
import GlassCard from "@/components/GlassCard";
import RiskBadge from "@/components/RiskBadge";
import ActionBadge from "@/components/ActionBadge";
import DiffViewer from "@/components/DiffViewer";
import { DEMO_PRS } from "@/lib/demo-data";
import { PRSummary } from "@/lib/types";
import { formatCurrency, formatDate, maskResourceId } from "@/lib/utils";

export default function PullRequestsPage() {
  const [prs, setPrs] = useState<PRSummary[]>(DEMO_PRS);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [expandedPR, setExpandedPR] = useState<number | null>(101);
  const [mergingPR, setMergingPR] = useState<number | null>(null);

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
          <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">
            Terraform PR Remediation Pipeline
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Automated code generation with plan verification — human approval required before apply
          </p>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search PR #, title, resource..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 pr-4 py-2 rounded-xl text-xs bg-white/[0.06] border border-white/10 text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400/50 w-full sm:w-64"
          />
        </div>
      </div>

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass p-5 border border-emerald-500/30 bg-emerald-950/20">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
              <GitMerge className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-mono text-emerald-400 uppercase tracking-wider font-semibold">
                Merged & Applied
              </p>
              <h3 className="text-2xl font-black text-white mt-1">
                {prs.filter((p) => p.pr_status === "merged").length} PRs Merged
              </h3>
              <p className="text-xs text-slate-300 mt-0.5 font-mono">
                Saving {formatCurrency(mergedSavings)}/mo
              </p>
            </div>
          </div>
        </div>

        <div className="glass p-5 border border-cyan-500/30 bg-cyan-950/20">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-2xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/30">
              <GitPullRequest className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-mono text-cyan-400 uppercase tracking-wider font-semibold">
                Pending Peer Review
              </p>
              <h3 className="text-2xl font-black text-white mt-1">
                {prs.filter((p) => p.pr_status === "open").length} PRs Awaiting Review
              </h3>
              <p className="text-xs text-slate-300 mt-0.5 font-mono">
                Potential +{formatCurrency(openSavings)}/mo
              </p>
            </div>
          </div>
        </div>

        <div className="glass p-5 border border-purple-500/30 bg-purple-950/20">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-2xl bg-purple-500/20 text-purple-400 border border-purple-500/30">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <p className="text-xs font-mono text-purple-400 uppercase tracking-wider font-semibold">
                CI/CD Plan Verification
              </p>
              <h3 className="text-2xl font-black text-white mt-1">100% Passed</h3>
              <p className="text-xs text-slate-300 mt-0.5 font-mono">
                Zero destructive conflicts
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Tabs Bar */}
      <div className="flex items-center justify-between p-3 rounded-2xl glass border border-white/10">
        <div className="flex items-center gap-1 bg-white/[0.04] p-1 rounded-xl border border-white/10 text-xs">
          {["ALL", "open", "merged"].map((status) => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1 rounded-lg font-medium capitalize transition-all ${
                statusFilter === status
                  ? "bg-purple-600/40 text-white border border-purple-400/30 shadow-lg"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {status} ({status === "ALL" ? prs.length : prs.filter((p) => p.pr_status === status).length})
            </button>
          ))}
        </div>

        <span className="text-xs font-mono text-slate-400 hidden sm:block">
          Click &ldquo;Simulate Merge&rdquo; to test GitHub Actions GitOps apply
        </span>
      </div>

      {/* PR Cards List */}
      <div className="space-y-4">
        {filteredPRs.map((pr) => {
          const isExpanded = expandedPR === pr.pr_number;
          const isMerging = mergingPR === pr.pr_number;

          return (
            <div
              key={pr.id}
              className="glass p-6 border border-white/10 hover:border-white/20 transition-all rounded-3xl space-y-4"
            >
              {/* Main Summary Header */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-purple-300 font-bold text-sm bg-purple-500/10 px-2.5 py-0.5 rounded-lg border border-purple-500/20">
                      PR #{pr.pr_number}
                    </span>
                    <ActionBadge action={pr.action} />
                    <RiskBadge level={pr.risk_level} />
                    <span
                      className={`text-[10px] font-mono px-2.5 py-0.5 rounded-full border uppercase font-bold tracking-wider flex items-center gap-1 ${
                        pr.pr_status === "merged"
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          : "bg-cyan-500/15 text-cyan-300 border-cyan-500/30"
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

                  <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
                    {pr.title}
                  </h3>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 font-mono">
                    <span>Target: {maskResourceId(pr.resource_id)}</span>
                    <span>•</span>
                    <span>Team: {pr.service_team}</span>
                    <span>•</span>
                    <span>Branch: {pr.branch_name}</span>
                    <span>•</span>
                    <span>Commit: {pr.commit_sha}</span>
                  </div>
                </div>

                {/* Right Savings & Action Buttons */}
                <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2.5 shrink-0 border-t sm:border-t-0 pt-3 sm:pt-0 border-white/10">
                  <div className="text-right">
                    <span className="text-[11px] font-mono text-slate-400 block">
                      Net Monthly Impact
                    </span>
                    <span className="font-mono text-xl font-black text-emerald-400">
                      +{formatCurrency(pr.estimated_savings)}/mo
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {pr.pr_status === "open" && (
                      <button
                        onClick={() => handleSimulateMerge(pr.pr_number)}
                        disabled={isMerging}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-emerald-950 bg-emerald-400 hover:bg-emerald-300 transition-all shadow-md active:scale-95 disabled:opacity-50"
                      >
                        {isMerging ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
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
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-200 bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 transition-colors"
                    >
                      <Code2 className="w-3.5 h-3.5 text-cyan-400" />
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
                      className="p-1.5 rounded-xl text-slate-400 hover:text-white bg-white/[0.04] border border-white/10 transition-colors"
                      title="Open in GitHub"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              </div>

              {/* Collapsible Diff & Plan Viewer */}
              {isExpanded && (
                <div className="mt-4 pt-4 border-t border-white/10 space-y-4 animate-fade-in">
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-white/[0.03] border border-white/06 text-xs font-mono">
                    <div className="flex items-center gap-4">
                      <span className="flex items-center gap-1 text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> validate: passed
                      </span>
                      <span className="flex items-center gap-1 text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> terraform plan: clean
                      </span>
                      <span className="flex items-center gap-1 text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> infracost: verified
                      </span>
                    </div>

                    <span className="text-slate-400">
                      Author: <code className="text-purple-300">{pr.author}</code>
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
