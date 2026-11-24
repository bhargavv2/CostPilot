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
          <div className="flex items-center gap-1 bg-zinc-900 p-1 rounded-xl border border-zinc-800 text-xs">
            {["ALL", "EC2", "EBS", "EIP"].map((type) => (
              <button
                key={type}
                onClick={() => setActiveFilter(type)}
                className={`px-3 py-1 rounded-lg font-medium transition-all ${
                  activeFilter === type
                    ? "bg-zinc-800 text-zinc-100 shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {type}
              </button>
            ))}
          </div>

          <span className="text-xs font-mono text-zinc-500 hidden sm:block">
            Click row to inspect AI reasoning & guardrails
          </span>
        </div>

        {/* Table */}
        <div className="overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-zinc-900/60 border-b border-zinc-800 text-zinc-400 font-mono text-[11px] uppercase">
                <th className="py-3 px-4 font-medium">Resource</th>
                <th className="py-3 px-4 font-medium">Type</th>
                <th className="py-3 px-4 font-medium">Team</th>
                <th className="py-3 px-4 font-medium">Diagnostic Issue</th>
                <th className="py-3 px-4 font-medium">Terraform Address</th>
                <th className="py-3 px-4 font-medium">Est. Waste</th>
                <th className="py-3 px-4 font-medium">Guardrail</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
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
                    className="hover:bg-zinc-900/40 cursor-pointer transition-colors group"
                  >
                    <td className="py-3 px-4">
                      <span className="font-mono text-zinc-200 font-semibold group-hover:text-white">
                        {maskResourceId(finding.resource_id)}
                      </span>
                      <span className="block text-[11px] text-zinc-400">
                        {finding.resource_name}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-500">
                        {finding.region}
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-mono font-medium bg-zinc-900 border border-zinc-800 text-zinc-300">
                        <Icon className="w-3.5 h-3.5 text-zinc-400" />
                        {finding.resource_type}
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <span className="font-mono text-[11px] text-zinc-300 bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800">
                        {finding.service_team}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-zinc-400 max-w-xs line-clamp-2 mt-2">
                      {finding.issue}
                    </td>

                    <td className="py-3 px-4 font-mono text-zinc-300 text-[11px]">
                      <code className="bg-zinc-900 px-1.5 py-0.5 rounded border border-zinc-800">
                        {finding.tf_address}
                      </code>
                    </td>

                    <td className="py-3 px-4 font-mono text-emerald-400 font-semibold text-xs">
                      {formatCurrency(finding.estimated_monthly_cost)}
                      <span className="text-zinc-500 font-normal text-[10px]"> /mo</span>
                    </td>

                    <td className="py-3 px-4">
                      {finding.is_protected ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-rose-500/10 text-rose-400 border border-rose-500/20">
                          <ShieldAlert className="w-3 h-3" />
                          Protected
                        </span>
                      ) : finding.status === "resolved" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          <CheckCircle2 className="w-3 h-3" />
                          Remediated
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-zinc-800 text-zinc-300 border border-zinc-700">
                          Open Action
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-300 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors">
                        <Eye className="w-3 h-3 text-zinc-400" />
                        <span>Inspect</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="pt-2 flex items-center justify-between text-xs text-zinc-500">
          <span>
            Showing top {Math.min(filteredFindings.length, 8)} of {findings.length} flagged assets
          </span>
          <Link
            href="/findings"
            className="inline-flex items-center gap-1.5 text-xs text-zinc-300 hover:text-white font-medium transition-colors"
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
