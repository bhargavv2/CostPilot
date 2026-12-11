"use client";

import React, { useState } from "react";
import { ChevronRight, Search, Shield, CheckCircle, Clock, Cpu, Terminal } from "lucide-react";
import { GuestLandingGate, EmptyStateOnboarding } from "@/components/Onboarding";
import { useAuth } from "@/components/AuthContext";
import { DEMO_AUDIT_LOGS } from "@/lib/demo-data";
import { formatDateTime, maskResourceId } from "@/lib/utils";

export default function AuditLogPage() {
  const { user, awsConnection, liveScan, isSandboxMode, sandboxAuditLogs } = useAuth();
  const [selectedLog, setSelectedLog] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedSeverity, setSelectedSeverity] = useState<string>("ALL");

  if (!user) return <GuestLandingGate />;
  if (!awsConnection || (!isSandboxMode && !liveScan)) return <EmptyStateOnboarding />;

  const sourceLogs = isSandboxMode
    ? [...sandboxAuditLogs, ...DEMO_AUDIT_LOGS]
    : liveScan!.auditLogs;

  const filteredLogs = sourceLogs.filter((log) => {
    const matchesSeverity = selectedSeverity === "ALL" || log.severity === selectedSeverity;
    const matchesSearch =
      searchQuery === "" ||
      log.summary.toLowerCase().includes(searchQuery.toLowerCase()) ||
      log.actor.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (log.resource_id && log.resource_id.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesSeverity && matchesSearch;
  });

  const getEventStyle = (type: string) => {
    switch (type) {
      case "terraform_apply_completed":
      case "guardrail_check_passed":
        return { label: type.replace(/_/g, " "), icon: CheckCircle, tone: "text-emerald-400" };
      case "guardrail_blocked":
        return { label: "Guardrail blocked", icon: Shield, tone: "text-rose-400" };
      case "bedrock_verdict_received":
        return { label: "AI verdict", icon: Cpu, tone: "text-zinc-300" };
      case "github_pr_opened":
      case "github_pr_merged":
        return { label: type.replace(/_/g, " "), icon: Clock, tone: "text-zinc-300" };
      default:
        return { label: type.replace(/_/g, " "), icon: Terminal, tone: "text-zinc-400" };
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-800/80">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-100 tracking-tight">Audit Log</h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            History of scans, AI evaluations, guardrail checks, and applied fixes
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search events..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-4 py-2 rounded-xl text-xs bg-[#111114] border border-zinc-800 text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600 w-full sm:w-56"
            />
          </div>

          <div className="inline-flex bg-zinc-900 p-1 rounded-lg border border-zinc-800 text-xs">
            {["ALL", "success", "info", "warning"].map((sev) => (
              <button
                key={sev}
                onClick={() => setSelectedSeverity(sev)}
                className={`px-2.5 py-1 rounded-md font-medium capitalize transition-colors ${
                  selectedSeverity === sev ? "bg-zinc-800 text-zinc-100" : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {sev === "ALL" ? "All" : sev}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="border border-zinc-800/90 bg-[#111114] rounded-xl divide-y divide-zinc-800/60">
        {filteredLogs.length === 0 ? (
          <p className="p-8 text-center text-xs text-zinc-500">No audit events found.</p>
        ) : (
          filteredLogs.map((log) => {
          const meta = getEventStyle(log.event_type);
          const Icon = meta.icon;
          const isExpanded = selectedLog === log.id;

          return (
            <div
              key={log.id}
              onClick={() => setSelectedLog(isExpanded ? null : log.id)}
              className="p-4 hover:bg-zinc-900/30 transition-colors cursor-pointer"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${meta.tone}`} />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-zinc-100 capitalize">
                        {meta.label}
                      </span>
                      <span className="text-[11px] text-zinc-500">by {log.actor}</span>
                      {log.resource_id && (
                        <span className="text-[11px] font-mono text-zinc-400">
                          · {maskResourceId(log.resource_id)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 mt-0.5">{log.summary}</p>
                    <p className="text-[11px] text-zinc-500 mt-1">{formatDateTime(log.created_at)}</p>
                  </div>
                </div>

                <ChevronRight
                  className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform ${
                    isExpanded ? "rotate-90 text-zinc-200" : ""
                  }`}
                />
              </div>

              {isExpanded && (
                <pre className="mt-3 p-3.5 rounded-lg bg-[#09090b] text-[11px] font-mono text-zinc-300 overflow-x-auto border border-zinc-800">
                  {JSON.stringify(log.details, null, 2)}
                </pre>
              )}
            </div>
          );
        })
        )}
      </div>
    </div>
  );
}
