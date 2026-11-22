"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Server, HardDrive, Globe, Eye, ShieldAlert, CheckCircle2 } from "lucide-react";
import { Finding } from "@/lib/types";
import { formatCurrency, maskResourceId } from "@/lib/utils";
import FindingModal from "./FindingModal";

interface OverviewFindingsTableProps {
  findings: Finding[];
}

export default function OverviewFindingsTable({
  findings,
}: OverviewFindingsTableProps) {
  const [selectedFinding, setSelectedFinding] = useState<Finding | null>(null);
  const [activeFilter, setActiveFilter] = useState<string>("ALL");

  const filteredFindings = findings.filter((f) => {
    if (activeFilter === "ALL") return true;
    return f.resource_type === activeFilter;
  });

  return (
    <>
      <div className="space-y-4">
        {/* Table Type Filters */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 bg-white/[0.04] p-1 rounded-xl border border-white/10 text-xs">
            {["ALL", "EC2", "EBS", "EIP"].map((type) => (
              <button
                key={type}
                onClick={() => setActiveFilter(type)}
                className={`px-3 py-1 rounded-lg font-medium transition-all ${
                  activeFilter === type
                    ? "bg-purple-600/40 text-white border border-purple-400/30 shadow-md"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {type}
              </button>
            ))}
          </div>

          <span className="text-xs font-mono text-slate-400">
            Click any row to inspect Bedrock reasoning & guardrails
          </span>
        </div>

        {/* Table */}
        <div className="overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-white/[0.03] border-b border-white/[0.08] text-slate-400 font-mono text-[11px] uppercase">
                <th className="py-3.5 px-4 font-semibold">Resource</th>
                <th className="py-3.5 px-4 font-semibold">Type</th>
                <th className="py-3.5 px-4 font-semibold">Team / Service</th>
                <th className="py-3.5 px-4 font-semibold">Diagnostic Issue</th>
                <th className="py-3.5 px-4 font-semibold">Terraform Address</th>
                <th className="py-3.5 px-4 font-semibold">Est. Monthly Waste</th>
                <th className="py-3.5 px-4 font-semibold">Guardrail Status</th>
                <th className="py-3.5 px-4 font-semibold text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {filteredFindings.slice(0, 8).map((finding) => {
                const Icon =
                  finding.resource_type === "EC2"
                    ? Server
                    : finding.resource_type === "EBS"
                    ? HardDrive
                    : Globe;

                return (
                  <tr
                    key={finding.id}
                    onClick={() => setSelectedFinding(finding)}
                    className="hover:bg-white/[0.06] cursor-pointer transition-colors group"
                  >
                    <td className="py-3 px-4">
                      <span className="font-mono text-cyan-300 font-bold group-hover:text-cyan-200">
                        {maskResourceId(finding.resource_id)}
                      </span>
                      <span className="block text-[11px] text-slate-300 font-medium">
                        {finding.resource_name}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">
                        {finding.region}
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-mono font-semibold bg-white/[0.05] border border-white/10 text-white">
                        <Icon className="w-3.5 h-3.5 text-purple-400" />
                        {finding.resource_type}
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <span className="font-mono text-[11px] text-purple-300 bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/20">
                        {finding.service_team}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-slate-300 max-w-xs line-clamp-2 mt-2">
                      {finding.issue}
                    </td>

                    <td className="py-3 px-4 font-mono text-cyan-400 text-[11px]">
                      <code className="bg-cyan-950/40 px-2 py-0.5 rounded border border-cyan-800/50">
                        {finding.tf_address}
                      </code>
                    </td>

                    <td className="py-3 px-4 font-mono text-emerald-400 font-bold text-sm">
                      {formatCurrency(finding.estimated_monthly_cost)}
                      <span className="text-slate-400 font-normal text-[10px]"> /mo</span>
                    </td>

                    <td className="py-3 px-4">
                      {finding.is_protected ? (
                        <span className="glass-pill text-[10px] bg-rose-500/20 text-rose-300 border-rose-500/30 flex items-center gap-1 w-fit">
                          <ShieldAlert className="w-3 h-3" />
                          Protected (Vetoed)
                        </span>
                      ) : finding.status === "resolved" ? (
                        <span className="glass-pill text-[10px] bg-emerald-500/20 text-emerald-300 border-emerald-500/30 flex items-center gap-1 w-fit">
                          <CheckCircle2 className="w-3 h-3" />
                          Remediated
                        </span>
                      ) : (
                        <span className="glass-pill text-[10px] bg-amber-500/20 text-amber-300 border-amber-500/30 w-fit">
                          Open Action
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-cyan-300 bg-cyan-500/10 border border-cyan-500/20 group-hover:bg-cyan-500/20 transition-colors">
                        <Eye className="w-3.5 h-3.5" />
                        <span>Inspect</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="pt-2 flex items-center justify-between text-xs text-slate-400">
          <span>
            Showing top {Math.min(filteredFindings.length, 8)} of {findings.length} flagged assets
          </span>
          <Link
            href="/findings"
            className="inline-flex items-center gap-1.5 text-xs text-cyan-400 hover:text-cyan-300 font-semibold transition-colors"
          >
            Open full inventory explorer ({findings.length} assets)
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      <FindingModal
        finding={selectedFinding}
        onClose={() => setSelectedFinding(null)}
      />
    </>
  );
}
