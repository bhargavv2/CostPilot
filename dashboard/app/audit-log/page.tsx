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
import GuestLandingGate from "@/components/GuestLandingGate";
import EmptyStateOnboarding from "@/components/EmptyStateOnboarding";
import { useAuth } from "@/components/AuthContext";
import { DEMO_AUDIT_LOGS } from "@/lib/demo-data";
import { formatDateTime, maskResourceId } from "@/lib/utils";

export default function AuditLogPage() {
  const { user, awsConnection } = useAuth();
  const [selectedLog, setSelectedLog] = useState<string | null>("aud-025");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedSeverity, setSelectedSeverity] = useState<string>("ALL");

  if (!user) {
    return <GuestLandingGate />;
  }

  if (!awsConnection) {
    return <EmptyStateOnboarding />;
  }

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
          color: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
          icon: CheckCircle,
        };
      case "github_pr_merged":
        return {
          label: "PR Approved & Merged",
          color: "bg-zinc-800 text-zinc-200 border-zinc-700",
          icon: GitCommit,
        };
      case "github_pr_opened":
        return {
          label: "Automated PR Opened",
          color: "bg-zinc-800 text-zinc-300 border-zinc-700",
          icon: Clock,
        };
      case "guardrail_blocked":
        return {
          label: "Guardrail Intervention",
          color: "bg-rose-500/10 text-rose-400 border-rose-500/20",
          icon: Shield,
        };
      case "guardrail_check_passed":
        return {
          label: "Safety Guardrails Passed",
          color: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
          icon: Lock,
        };
      case "bedrock_verdict_received":
        return {
          label: "AI Reasoning Verdict",
          color: "bg-zinc-800 text-zinc-200 border-zinc-700",
          icon: Cpu,
        };
      case "bedrock_prompt_sanitized":
        return {
          label: "Data Redaction Layer",
          color: "bg-amber-500/10 text-amber-400 border-amber-500/20",
          icon: Shield,
        };
      default:
        return {
          label: type.replace(/_/g, " "),
          color: "bg-zinc-800 text-zinc-300 border-zinc-700",
          icon: Terminal,
        };
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Title Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-100 tracking-tight">
            Immutable Audit Trail
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Structured ledger of every scan event, AI prompt, guardrail evaluation, and Terraform execution
          </p>
        </div>

        {/* Search & Filter */}
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Filter audit events..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-4 py-2 rounded-xl text-xs bg-zinc-900 border border-zinc-800 text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600 w-full sm:w-60"
            />
          </div>

          <div className="flex items-center bg-zinc-900 p-1 rounded-xl border border-zinc-800 text-xs">
            {["ALL", "success", "info", "warning"].map((sev) => (
              <button
                key={sev}
                onClick={() => setSelectedSeverity(sev)}
                className={`px-3 py-1 rounded-lg font-medium capitalize transition-all ${
                  selectedSeverity === sev
                    ? "bg-zinc-800 text-zinc-100 shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {sev}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Log Feed */}
      <div className="space-y-2.5">
        {filteredLogs.map((log) => {
          const badge = getEventBadge(log.event_type, log.severity);
          const Icon = badge.icon;
          const isExpanded = selectedLog === log.id;

          return (
            <div
              key={log.id}
              className={`glass p-4 border transition-all rounded-xl cursor-pointer ${
                isExpanded
                  ? "border-zinc-700 bg-zinc-900/70 shadow-md"
                  : "border-zinc-800 hover:border-zinc-700 hover:bg-zinc-900/40"
              }`}
              onClick={() => setSelectedLog(isExpanded ? null : log.id)}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3">
                  <div className={`p-2 rounded-lg border shrink-0 ${badge.color}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-zinc-100 text-xs sm:text-sm">
                        {badge.label}
                      </span>
                      <span className="text-[11px] font-mono text-zinc-300 bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800">
                        {log.actor}
                      </span>
                      {log.resource_id && (
                        <span className="font-mono text-[11px] text-zinc-300 bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800 font-medium">
                          {maskResourceId(log.resource_id)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 mt-1">{log.summary}</p>
                    <p className="text-[11px] text-zinc-500 mt-0.5 font-mono">
                      {formatDateTime(log.created_at)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs text-zinc-500 shrink-0">
                  <span className="text-[11px] font-mono">
                    {isExpanded ? "Hide JSON details" : "Inspect payload"}
                  </span>
                  <ChevronRight
                    className={`w-4 h-4 transition-transform text-zinc-400 ${
                      isExpanded ? "rotate-90 text-zinc-200" : ""
                    }`}
                  />
                </div>
              </div>

              {/* Expandable JSON Payload Inspector */}
              {isExpanded && (
                <div className="mt-3.5 pt-3.5 border-t border-zinc-800 animate-fade-in space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono text-zinc-400 font-medium">
                      Structured Payload & Metadata:
                    </span>
                    <span className="text-[10px] font-mono text-zinc-500">
                      ID: {log.id}
                    </span>
                  </div>
                  <pre className="p-4 rounded-xl bg-black/80 text-[11px] font-mono text-zinc-300 overflow-x-auto border border-zinc-800 leading-relaxed">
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
