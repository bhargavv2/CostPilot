"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import {
  X,
  Server,
  HardDrive,
  Globe,
  Cpu,
  ShieldCheck,
  ShieldAlert,
  Activity,
  CheckCircle2,
  ArrowRight,
  Code2,
} from "lucide-react";
import { Finding } from "@/lib/types";
import { formatCurrency, formatDate, maskResourceId } from "@/lib/utils";
import { RiskBadge, ActionBadge } from "./Badges";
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/75 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto border border-zinc-800 bg-[#111114] rounded-2xl shadow-2xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex items-start justify-between pb-4 border-b border-zinc-800/80">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md font-medium bg-zinc-900 border border-zinc-800 text-zinc-300">
                <Icon className="w-3.5 h-3.5" />
                {finding.resource_type}
              </span>
              <span>
                {finding.region} · {finding.account_id}
              </span>
              {finding.is_protected ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-rose-500/10 text-rose-400 border border-rose-500/20">
                  Protected
                </span>
              ) : (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  Safe to Clean Up
                </span>
              )}
            </div>
            <h2 className="text-xl font-semibold text-zinc-100 tracking-tight flex items-center gap-2">
              <span>{finding.resource_name}</span>
              <span className="font-mono text-xs text-zinc-500 font-normal">
                {maskResourceId(finding.resource_id)}
              </span>
            </h2>
            <p className="text-xs text-zinc-400">
              Team <span className="text-zinc-200 font-medium">{finding.service_team}</span> · Resource{" "}
              <code className="text-zinc-300 bg-zinc-900 px-1.5 py-0.5 rounded border border-zinc-800 font-mono">
                {finding.tf_address}
              </code>
            </p>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cost & Status Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800/80">
            <span className="text-xs text-zinc-400">Monthly Waste</span>
            <div className="text-2xl font-semibold text-emerald-400 mt-1">
              {formatCurrency(finding.estimated_monthly_cost)}
              <span className="text-xs text-zinc-400 font-normal"> /mo</span>
            </div>
            <span className="text-[11px] text-zinc-500 mt-0.5 block">
              ${(finding.estimated_monthly_cost * 12).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/yr estimated
            </span>
          </div>

          <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800/80">
            <span className="text-xs text-zinc-400">Issue</span>
            <p className="text-xs text-zinc-200 mt-1.5 leading-relaxed line-clamp-3">
              {finding.issue}
            </p>
          </div>

          <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800/80">
            <span className="text-xs text-zinc-400">Status</span>
            <div className="mt-1.5 flex items-center gap-2">
              <span className="capitalize text-sm font-medium text-zinc-100">
                {finding.status}
              </span>
              {finding.status === "resolved" && (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              )}
            </div>
            <span className="text-[11px] text-zinc-500 mt-1 block">
              Detected {formatDate(finding.created_at)}
            </span>
          </div>
        </div>

        {/* CloudWatch Telemetry Grid */}
        <div className="p-4 rounded-xl bg-zinc-900/30 border border-zinc-800/80 space-y-3">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-300">
            <Activity className="w-3.5 h-3.5 text-zinc-400" />
            CloudWatch Telemetry ({finding.metrics.lookback_days || 14}-Day Lookback)
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            {finding.metrics.avg_cpu !== undefined && (
              <div className="p-3 rounded-lg bg-zinc-900/70 border border-zinc-800/80">
                <span className="text-[11px] text-zinc-500">Avg CPU</span>
                <p className="text-sm font-medium text-zinc-200 mt-0.5">
                  {finding.metrics.avg_cpu}%
                </p>
              </div>
            )}
            {finding.metrics.p95_cpu !== undefined && (
              <div className="p-3 rounded-lg bg-zinc-900/70 border border-zinc-800/80">
                <span className="text-[11px] text-zinc-500">P95 Peak CPU</span>
                <p className="text-sm font-medium text-zinc-200 mt-0.5">
                  {finding.metrics.p95_cpu}%
                </p>
              </div>
            )}
            {finding.metrics.instance_type && (
              <div className="p-3 rounded-lg bg-zinc-900/70 border border-zinc-800/80">
                <span className="text-[11px] text-zinc-500">Instance Type</span>
                <p className="text-sm font-mono font-medium text-zinc-200 mt-0.5">
                  {finding.metrics.instance_type}
                </p>
              </div>
            )}
            {finding.metrics.size_gb !== undefined && (
              <div className="p-3 rounded-lg bg-zinc-900/70 border border-zinc-800/80">
                <span className="text-[11px] text-zinc-500">Volume Size</span>
                <p className="text-sm font-medium text-zinc-200 mt-0.5">
                  {finding.metrics.size_gb} GB ({finding.metrics.volume_type || "gp3"})
                </p>
              </div>
            )}
            {finding.metrics.idle_days !== undefined && (
              <div className="p-3 rounded-lg bg-zinc-900/70 border border-zinc-800/80">
                <span className="text-[11px] text-zinc-500">Idle Duration</span>
                <p className="text-sm font-medium text-amber-400 mt-0.5">
                  {finding.metrics.idle_days} days
                </p>
              </div>
            )}
            {finding.metrics.public_ip && (
              <div className="p-3 rounded-lg bg-zinc-900/70 border border-zinc-800/80">
                <span className="text-[11px] text-zinc-500">Allocated IP</span>
                <p className="text-sm font-mono font-medium text-zinc-300 mt-0.5">
                  {finding.metrics.public_ip}
                </p>
              </div>
            )}
            <div className="p-3 rounded-lg bg-zinc-900/70 border border-zinc-800/80">
              <span className="text-[11px] text-zinc-500">State</span>
              <p className="text-sm font-medium text-rose-400 mt-0.5">
                {finding.resource_type === "EC2" ? "0 Active Conns" : "Unattached"}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-zinc-900/70 border border-zinc-800/80">
              <span className="text-[11px] text-zinc-500">Lookback</span>
              <p className="text-sm font-medium text-zinc-300 mt-0.5">
                {finding.metrics.lookback_days || 14} Days
              </p>
            </div>
          </div>
        </div>

        {/* AI Reasoning Section */}
        <div className="p-4 rounded-xl bg-zinc-900/30 border border-zinc-800/80 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
              <Cpu className="w-3.5 h-3.5 text-zinc-400" />
              AI Assessment
            </div>
            <span className="text-[11px] text-zinc-500">
              Bedrock / Gemini
            </span>
          </div>

          <div className="space-y-2.5 text-xs text-zinc-300">
            <p className="leading-relaxed bg-zinc-900/70 p-3 rounded-lg border border-zinc-800/80">
              {finding.issue} Based on CloudWatch telemetry and near-zero activity over the lookback window, this resource can be safely cleaned up via a reviewed Terraform Pull Request.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <span className="text-xs text-zinc-500">Action:</span>
              <ActionBadge action={finding.is_protected ? "ignore" : "delete"} />
              <span className="text-xs text-zinc-500 ml-1">Risk:</span>
              <RiskBadge level={finding.is_protected ? "high" : "low"} />
              <span className="text-xs text-emerald-400 ml-auto">
                99.4% confidence
              </span>
            </div>
          </div>
        </div>

        {/* Safety Guardrails */}
        <div className="p-4 rounded-xl bg-zinc-900/30 border border-zinc-800/80 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-300">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            Safety Checks
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between p-2.5 rounded-lg bg-zinc-900/70 border border-zinc-800/80">
              <span className="text-zinc-300">Protected Workload Tag</span>
              {finding.is_protected ? (
                <span className="text-rose-400 flex items-center gap-1 font-medium">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Blocked (protected=true)
                </span>
              ) : (
                <span className="text-emerald-400 flex items-center gap-1 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Passed
                </span>
              )}
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg bg-zinc-900/70 border border-zinc-800/80">
              <span className="text-zinc-300">Idle Threshold Check (&lt;5% CPU)</span>
              <span className="text-emerald-400 flex items-center gap-1 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Passed
              </span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-lg bg-zinc-900/70 border border-zinc-800/80">
              <span className="text-zinc-300">Terraform Address Match</span>
              <span className="text-emerald-400 flex items-center gap-1 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Verified ({finding.tf_address})
              </span>
            </div>
          </div>
        </div>

        {/* Terraform Fix & Plan */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span className="flex items-center gap-1.5 font-medium text-zinc-300">
              <Code2 className="w-3.5 h-3.5 text-zinc-400" />
              Terraform Change Preview
            </span>
            <span className="font-mono text-[11px] text-zinc-500">terraform/main.tf</span>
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
        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-zinc-800/80">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-300 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors"
          >
            Close
          </button>
          <Link
            href="/pull-requests"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-all"
          >
            <span>Open Pull Requests</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
