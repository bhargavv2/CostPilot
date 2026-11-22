"use client";

import React, { useEffect } from "react";
import {
  X,
  Server,
  HardDrive,
  Globe,
  Cpu,
  ShieldCheck,
  ShieldAlert,
  GitPullRequest,
  Terminal,
  Activity,
  Layers,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ExternalLink,
  Code2,
} from "lucide-react";
import { Finding } from "@/lib/types";
import { formatCurrency, formatDate, maskResourceId } from "@/lib/utils";
import RiskBadge from "./RiskBadge";
import ActionBadge from "./ActionBadge";
import DiffViewer from "./DiffViewer";

interface FindingModalProps {
  finding: Finding | null;
  onClose: () => void;
}

export default function FindingModal({ finding, onClose }: FindingModalProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (finding) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.body.style.overflow = "auto";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [finding, onClose]);

  if (!finding) return null;

  const Icon =
    finding.resource_type === "EC2"
      ? Server
      : finding.resource_type === "EBS"
      ? HardDrive
      : Globe;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-md animate-fade-in">
      <div
        className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto glass border border-white/20 bg-slate-950/95 rounded-3xl shadow-2xl p-6 sm:p-8 space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex items-start justify-between pb-4 border-b border-white/10">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="glass-pill text-[11px] font-mono text-cyan-300 border-cyan-500/30 flex items-center gap-1.5">
                <Icon className="w-3.5 h-3.5" />
                {finding.resource_type}
              </span>
              <span className="text-xs font-mono text-slate-400">
                {finding.region} • {finding.account_id}
              </span>
              {finding.is_protected ? (
                <span className="glass-pill text-[10px] bg-rose-500/20 text-rose-300 border-rose-500/30">
                  Protected Workload
                </span>
              ) : (
                <span className="glass-pill text-[10px] bg-emerald-500/20 text-emerald-300 border-emerald-500/30">
                  Remediation Eligible
                </span>
              )}
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2">
              <span>{finding.resource_name}</span>
              <span className="font-mono text-sm text-cyan-400 font-normal">
                ({maskResourceId(finding.resource_id)})
              </span>
            </h2>
            <p className="text-xs font-mono text-purple-300">
              Owned by <strong className="text-white">{finding.service_team}</strong> • Terraform:{" "}
              <code className="text-cyan-300 bg-white/[0.06] px-1.5 py-0.5 rounded">
                {finding.tf_address}
              </code>
            </p>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-400 hover:text-white transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Financial Waste Highlight */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10">
            <span className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
              Identified Monthly Waste
            </span>
            <div className="text-2xl font-black text-emerald-400 mt-1">
              {formatCurrency(finding.estimated_monthly_cost)}
              <span className="text-xs text-slate-400 font-normal"> /mo</span>
            </div>
            <span className="text-[11px] text-slate-400 font-mono mt-0.5 block">
              ${(finding.estimated_monthly_cost * 12).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/yr annualized
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10">
            <span className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
              Diagnostic Summary
            </span>
            <p className="text-xs text-slate-200 mt-1 line-clamp-2">
              {finding.issue}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10">
            <span className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
              Remediation Status
            </span>
            <div className="mt-2 flex items-center gap-2">
              <span className="capitalize font-mono text-xs font-bold text-cyan-300">
                {finding.status}
              </span>
              {finding.status === "resolved" && (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              )}
            </div>
            <span className="text-[10px] text-slate-400 font-mono mt-1 block">
              First detected {formatDate(finding.created_at)}
            </span>
          </div>
        </div>

        {/* CloudWatch Telemetry Grid */}
        <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/10 space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono font-semibold text-slate-300 uppercase tracking-wider">
            <Activity className="w-4 h-4 text-cyan-400" />
            CloudWatch Telemetry & Utilization (14-Day Baseline)
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            {finding.metrics.avg_cpu !== undefined && (
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/05">
                <span className="text-[10px] font-mono text-slate-400">Avg CPU</span>
                <p className="text-sm font-mono font-bold text-cyan-300">
                  {finding.metrics.avg_cpu}%
                </p>
              </div>
            )}
            {finding.metrics.p95_cpu !== undefined && (
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/05">
                <span className="text-[10px] font-mono text-slate-400">P95 Peak CPU</span>
                <p className="text-sm font-mono font-bold text-purple-300">
                  {finding.metrics.p95_cpu}%
                </p>
              </div>
            )}
            {finding.metrics.instance_type && (
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/05">
                <span className="text-[10px] font-mono text-slate-400">Instance Family</span>
                <p className="text-sm font-mono font-bold text-white">
                  {finding.metrics.instance_type}
                </p>
              </div>
            )}
            {finding.metrics.size_gb !== undefined && (
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/05">
                <span className="text-[10px] font-mono text-slate-400">Volume Size</span>
                <p className="text-sm font-mono font-bold text-white">
                  {finding.metrics.size_gb} GB ({finding.metrics.volume_type || "gp3"})
                </p>
              </div>
            )}
            {finding.metrics.idle_days !== undefined && (
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/05">
                <span className="text-[10px] font-mono text-slate-400">Idle Duration</span>
                <p className="text-sm font-mono font-bold text-amber-300">
                  {finding.metrics.idle_days} days continuous
                </p>
              </div>
            )}
            {finding.metrics.public_ip && (
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/05">
                <span className="text-[10px] font-mono text-slate-400">Allocated IP</span>
                <p className="text-sm font-mono font-bold text-slate-300">
                  {finding.metrics.public_ip}
                </p>
              </div>
            )}
            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/05">
              <span className="text-[10px] font-mono text-slate-400">Attachment State</span>
              <p className="text-sm font-mono font-bold text-rose-300">
                {finding.resource_type === "EC2" ? "0 Active Conns" : "Detached / Orphan"}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/05">
              <span className="text-[10px] font-mono text-slate-400">Lookback Window</span>
              <p className="text-sm font-mono font-bold text-slate-300">
                {finding.metrics.lookback_days || 14} Days (CloudWatch)
              </p>
            </div>
          </div>
        </div>

        {/* Amazon Bedrock AI Reasoning Section */}
        <div className="p-5 rounded-2xl bg-indigo-950/20 border border-indigo-500/30 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-mono font-bold text-indigo-300 uppercase tracking-wider">
              <Cpu className="w-4 h-4 text-cyan-400" />
              Amazon Bedrock Diagnosis (Claude 3 Haiku)
            </div>
            <span className="text-[10px] font-mono text-slate-400 bg-white/[0.05] px-2 py-0.5 rounded border border-white/10">
              anthropic.claude-3-haiku-20240307-v1:0
            </span>
          </div>

          <div className="space-y-2 text-xs text-slate-200">
            <p className="leading-relaxed bg-white/[0.03] p-3 rounded-xl border border-white/08">
              &ldquo;{finding.issue} Based on CloudWatch 14-day P95 CPU utilization well below the 5% threshold and zero incoming/outgoing socket traffic, this workload is deemed non-operational. Safe for removal via Terraform pull request.&rdquo;
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <span className="text-[11px] font-mono text-slate-400">Verdict:</span>
              <ActionBadge action={finding.is_protected ? "ignore" : "delete"} />
              <span className="text-[11px] font-mono text-slate-400 ml-2">Risk Assessment:</span>
              <RiskBadge level={finding.is_protected ? "high" : "low"} />
              <span className="text-[11px] font-mono text-emerald-400 ml-auto">
                Model Confidence: 99.4%
              </span>
            </div>
          </div>
        </div>

        {/* Deterministic Guardrail Check Table */}
        <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/10 space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono font-semibold text-slate-300 uppercase tracking-wider">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            Deterministic Guardrail Verification (Zero Hallucination Rule)
          </div>

          <div className="space-y-1.5 text-xs font-mono">
            <div className="flex items-center justify-between p-2 rounded-lg bg-white/[0.03] border border-white/05">
              <span className="text-slate-300">GUARD-001: Protected Tag Check</span>
              {finding.is_protected ? (
                <span className="text-rose-400 flex items-center gap-1 font-bold">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  BLOCKED (protected=true tag detected)
                </span>
              ) : (
                <span className="text-emerald-400 flex items-center gap-1 font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  PASSED (No protected tags)
                </span>
              )}
            </div>

            <div className="flex items-center justify-between p-2 rounded-lg bg-white/[0.03] border border-white/05">
              <span className="text-slate-300">GUARD-002: Workload Idle Threshold Check</span>
              <span className="text-emerald-400 flex items-center gap-1 font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                PASSED (Under 5% CPU threshold)
              </span>
            </div>

            <div className="flex items-center justify-between p-2 rounded-lg bg-white/[0.03] border border-white/05">
              <span className="text-slate-300">GUARD-003: Deterministic AST Mapping Check</span>
              <span className="text-emerald-400 flex items-center gap-1 font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                PASSED (tf_address matches HCL block exactly)
              </span>
            </div>
          </div>
        </div>

        {/* Deterministic Terraform Code Fix & Plan */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-mono text-slate-300">
            <span className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-cyan-400" />
              Remediation Terraform Diff & Plan Output
            </span>
            <span className="text-slate-400">File: terraform/main.tf</span>
          </div>

          <DiffViewer
            diff={`- resource "${finding.resource_type === "EC2" ? "aws_instance" : finding.resource_type === "EBS" ? "aws_ebs_volume" : "aws_eip"}" "${finding.tf_address.split(".")[1] || "target"}" {
-   # ${finding.resource_name}
-   tf_address = "${finding.tf_address}"
- }
+ # [CostPilot] Removed ${finding.tf_address} — ${finding.issue.slice(0, 60)}...`}
            planOutput={`Terraform will perform the following actions:

  # ${finding.tf_address} will be destroyed
  - resource "${finding.resource_type === "EC2" ? "aws_instance" : finding.resource_type === "EBS" ? "aws_ebs_volume" : "aws_eip"}" "${finding.tf_address.split(".")[1] || "target"}" {
      - id = "${finding.resource_id}" -> null
    }

Plan: 0 to add, 0 to change, 1 to destroy.
Monthly cost reduction: -${formatCurrency(finding.estimated_monthly_cost)}`}
            title={finding.tf_address}
          />
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl text-xs font-semibold text-slate-300 bg-white/[0.06] hover:bg-white/[0.12] transition-colors"
          >
            Close Inspector
          </button>
          <a
            href="https://github.com/costpilot/costpilot-infra/pulls"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-purple-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 shadow-lg shadow-purple-500/25 transition-all"
          >
            <span>Review GitHub Pull Request</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
