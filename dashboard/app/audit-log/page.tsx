"use client";

import React, { useState } from "react";
import {
  Terminal,
  Shield,
  CheckCircle,
  AlertTriangle,
  Clock,
  ChevronRight,
  Search,
  Filter,
  Cpu,
  Lock,
  GitCommit,
} from "lucide-react";
import GlassCard from "@/components/GlassCard";
import { DEMO_AUDIT_LOGS } from "@/lib/demo-data";
import { formatDateTime, maskResourceId } from "@/lib/utils";

export default function AuditLogPage() {
  const [selectedLog, setSelectedLog] = useState<string | null>("aud-025");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedSeverity, setSelectedSeverity] = useState<string>("ALL");

  const filteredLogs = DEMO_AUDIT_LOGS.filter((log) => {
    const matchesSeverity =
      selectedSeverity === "ALL" || log.severity === selectedSeverity;
    const matchesSearch =
      searchQuery === "" ||
      log.summary.toLowerCase().includes(searchQuery.toLowerCase()) ||
      log.actor.toLowerCase().includes(searchQuery.toLowerCase()) ||
      log.event_type.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (log.resource_id && log.resource_id.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesSeverity && matchesSearch;
  });

  const getEventBadge = (type: string, severity: string) => {
    switch (type) {
      case "terraform_apply_completed":
        return {
          label: "Terraform Apply Succeeded",
          color: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
          icon: CheckCircle,
        };
      case "github_pr_merged":
        return {
          label: "PR Approved & Merged",
          color: "bg-purple-500/15 text-purple-300 border-purple-500/30",
          icon: GitCommit,
        };
      case "github_pr_opened":
        return {
          label: "Automated PR Opened",
          color: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
          icon: Clock,
        };
      case "guardrail_blocked":
        return {
          label: "Guardrail Intervention",
          color: "bg-rose-500/15 text-rose-300 border-rose-500/30",
          icon: Shield,
        };
      case "guardrail_check_passed":
        return {
          label: "Safety Guardrails Passed",
          color: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
          icon: Lock,
        };
      case "bedrock_verdict_received":
        return {
          label: "Bedrock AI Verdict",
          color: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
          icon: Cpu,
        };
      case "bedrock_prompt_sanitized":
        return {
          label: "Data Redaction Layer",
          color: "bg-amber-500/15 text-amber-300 border-amber-500/30",
          icon: Shield,
        };
      default:
        return {
          label: type.replace(/_/g, " "),
          color: "bg-slate-500/15 text-slate-300 border-slate-500/30",
          icon: Terminal,
        };
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Title Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">
            Immutable Audit Trail
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Cryptographically structured ledger of every scan event, Bedrock prompt, guardrail evaluation, and Terraform execution
          </p>
        </div>

        {/* Search & Filter */}
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Filter audit events..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-4 py-2 rounded-xl text-xs bg-white/[0.06] border border-white/10 text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400/50 w-full sm:w-60"
            />
          </div>

          <div className="flex items-center bg-white/[0.04] p-1 rounded-xl border border-white/10 text-xs">
            {["ALL", "success", "info", "warning"].map((sev) => (
              <button
                key={sev}
                onClick={() => setSelectedSeverity(sev)}
                className={`px-3 py-1 rounded-lg font-medium capitalize transition-all ${
                  selectedSeverity === sev
                    ? "bg-purple-600/40 text-white border border-purple-400/30 shadow-lg"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {sev}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Log Feed */}
      <div className="space-y-3">
        {filteredLogs.map((log) => {
          const badge = getEventBadge(log.event_type, log.severity);
          const Icon = badge.icon;
          const isExpanded = selectedLog === log.id;

          return (
            <div
              key={log.id}
              className={`glass p-4 border transition-all rounded-2xl cursor-pointer ${
                isExpanded
                  ? "border-cyan-500/40 bg-white/[0.09] shadow-2xl"
                  : "border-white/10 hover:border-white/20 hover:bg-white/[0.06]"
              }`}
              onClick={() => setSelectedLog(isExpanded ? null : log.id)}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3">
                  <div className={`p-2.5 rounded-xl border shrink-0 ${badge.color}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-white text-xs sm:text-sm">
                        {badge.label}
                      </span>
                      <span className="text-[11px] font-mono text-purple-300 bg-purple-500/10 px-2 py-0.5 rounded border border-purple-500/20">
                        {log.actor}
                      </span>
                      {log.resource_id && (
                        <span className="font-mono text-[11px] text-cyan-300 bg-white/[0.05] px-2 py-0.5 rounded border border-white/10 font-bold">
                          {maskResourceId(log.resource_id)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 mt-1">{log.summary}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5 font-mono">
                      {formatDateTime(log.created_at)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-400 shrink-0">
                  <span className="text-[11px] font-mono">
                    {isExpanded ? "Hide JSON details" : "Inspect payload"}
                  </span>
                  <ChevronRight
                    className={`w-4 h-4 transition-transform ${
                      isExpanded ? "rotate-90 text-cyan-400" : ""
                    }`}
                  />
                </div>
              </div>

              {/* Expandable JSON Payload Inspector */}
              {isExpanded && (
                <div className="mt-4 pt-4 border-t border-white/10 animate-fade-in space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono text-purple-300 font-semibold">
                      Structured Payload & Metadata:
                    </span>
                    <span className="text-[10px] font-mono text-slate-500">
                      ID: {log.id}
                    </span>
                  </div>
                  <pre className="p-4 rounded-xl bg-black/60 text-[11px] font-mono text-emerald-400 overflow-x-auto border border-white/10 leading-relaxed shadow-inner">
                    {JSON.stringify(log.details, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
