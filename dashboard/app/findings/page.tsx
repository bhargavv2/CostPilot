"use client";

import React, { useState } from "react";
import {
  ShieldCheck,
  Search,
  Server,
  HardDrive,
  Globe,
  Info,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Cpu,
  Layers,
  Eye,
  ShieldAlert,
  CheckCircle2,
  DollarSign,
} from "lucide-react";
import GlassCard from "@/components/GlassCard";
import DataTable from "@/components/DataTable";
import RiskBadge from "@/components/RiskBadge";
import FindingModal from "@/components/FindingModal";
import { DEMO_FINDINGS } from "@/lib/demo-data";
import { Finding, Column } from "@/lib/types";
import { formatCurrency, formatDate, maskResourceId } from "@/lib/utils";

export default function FindingsPage() {
  const [filterType, setFilterType] = useState<string>("ALL");
  const [filterTeam, setFilterTeam] = useState<string>("ALL");
  const [filterStatus, setFilterStatus] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedFinding, setSelectedFinding] = useState<Finding | null>(null);

  const teams = [
    "ALL",
    "data-platform",
    "core-platform",
    "search-infra",
    "payments-service",
    "growth-api",
  ];

  const filteredData = DEMO_FINDINGS.filter((f) => {
    const matchesType = filterType === "ALL" || f.resource_type === filterType;
    const matchesTeam = filterTeam === "ALL" || f.service_team === filterTeam;
    const matchesStatus =
      filterStatus === "ALL" ||
      (filterStatus === "protected" ? f.is_protected : f.status === filterStatus);
    const matchesSearch =
      searchQuery === "" ||
      f.resource_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      f.resource_id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      f.issue.toLowerCase().includes(searchQuery.toLowerCase()) ||
      f.tf_address.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesType && matchesTeam && matchesStatus && matchesSearch;
  });

  const totalIdentified = DEMO_FINDINGS.reduce(
    (acc, curr) => acc + curr.estimated_monthly_cost,
    0
  );
  const totalRemediated = DEMO_FINDINGS.filter((f) => f.status === "resolved").reduce(
    (acc, curr) => acc + curr.estimated_monthly_cost,
    0
  );
  const totalOpen = DEMO_FINDINGS.filter((f) => f.status === "open").reduce(
    (acc, curr) => acc + curr.estimated_monthly_cost,
    0
  );
  const totalProtected = DEMO_FINDINGS.filter((f) => f.is_protected).reduce(
    (acc, curr) => acc + curr.estimated_monthly_cost,
    0
  );

  const columns: Column<Finding>[] = [
    {
      key: "resource_id",
      header: "Resource Identifier",
      sortable: true,
      render: (item) => (
        <div>
          <span className="font-mono text-cyan-300 font-bold text-xs group-hover:text-cyan-200">
            {maskResourceId(item.resource_id)}
          </span>
          <span className="block text-[11px] text-slate-200 font-semibold mt-0.5">
            {item.resource_name}
          </span>
          <span className="text-[10px] font-mono text-slate-400">
            {item.account_id} • {item.region}
          </span>
        </div>
      ),
    },
    {
      key: "resource_type",
      header: "Type",
      sortable: true,
      render: (item) => {
        const Icon =
          item.resource_type === "EC2"
            ? Server
            : item.resource_type === "EBS"
            ? HardDrive
            : Globe;
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-mono font-semibold bg-white/[0.05] border border-white/10 text-white">
            <Icon className="w-3.5 h-3.5 text-purple-400" />
            {item.resource_type}
          </span>
        );
      },
    },
    {
      key: "service_team",
      header: "Team Owner",
      sortable: true,
      render: (item) => (
        <span className="font-mono text-[11px] text-purple-300 bg-purple-500/10 px-2.5 py-0.5 rounded border border-purple-500/20">
          {item.service_team}
        </span>
      ),
    },
    {
      key: "issue",
      header: "Diagnostic Analysis",
      className: "max-w-xs",
      render: (item) => (
        <span className="text-slate-300 text-xs line-clamp-2 leading-relaxed">
          {item.issue}
        </span>
      ),
    },
    {
      key: "tf_address",
      header: "Terraform Target",
      sortable: true,
      render: (item) => (
        <span className="font-mono text-cyan-400 bg-cyan-950/40 px-2 py-0.5 rounded border border-cyan-800/50 text-[11px]">
          {item.tf_address}
        </span>
      ),
    },
    {
      key: "estimated_monthly_cost",
      header: "Monthly Waste",
      sortable: true,
      render: (item) => (
        <span className="font-mono font-bold text-emerald-400 text-xs">
          {formatCurrency(item.estimated_monthly_cost)}/mo
        </span>
      ),
    },
    {
      key: "status",
      header: "Remediation State",
      sortable: true,
      render: (item) => {
        if (item.is_protected) {
          return (
            <span className="glass-pill text-[10px] bg-rose-500/20 text-rose-300 border-rose-500/30 flex items-center gap-1 w-fit">
              <ShieldAlert className="w-3 h-3" />
              Protected Guardrail
            </span>
          );
        }
        const colors = {
          resolved: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
          open: "bg-amber-500/15 text-amber-300 border-amber-500/30",
          processing: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
          ignored: "bg-slate-500/15 text-slate-400 border-slate-500/30",
        };
        return (
          <span
            className={`glass-pill text-[10px] capitalize flex items-center gap-1 w-fit ${
              colors[item.status]
            }`}
          >
            {item.status === "resolved" && <CheckCircle2 className="w-3 h-3" />}
            {item.status}
          </span>
        );
      },
    },
    {
      key: "actions",
      header: "Details",
      render: (item) => (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-cyan-300 bg-cyan-500/10 border border-cyan-500/20 group-hover:bg-cyan-500/25 transition-colors">
          <Eye className="w-3 h-3" />
          <span>Inspect</span>
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">
            Waste Findings Inventory
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Real-time correlation between runtime AWS infrastructure and Terraform code definitions
          </p>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search resources, tags, issues..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 pr-4 py-2 rounded-xl text-xs bg-white/[0.06] border border-white/10 text-white placeholder-slate-400 focus:outline-none focus:border-cyan-400/50 w-full sm:w-72"
          />
        </div>
      </div>

      {/* Mini KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl glass border border-white/10">
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
            Total Flagged Waste
          </span>
          <p className="text-lg font-mono font-bold text-white mt-1">
            {formatCurrency(totalIdentified)}
            <span className="text-[10px] text-slate-400 font-normal"> /mo</span>
          </p>
        </div>

        <div className="p-4 rounded-2xl glass border border-emerald-500/20 bg-emerald-950/10">
          <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400">
            Remediated (Merged PRs)
          </span>
          <p className="text-lg font-mono font-bold text-emerald-400 mt-1">
            {formatCurrency(totalRemediated)}
            <span className="text-[10px] text-slate-400 font-normal"> /mo</span>
          </p>
        </div>

        <div className="p-4 rounded-2xl glass border border-cyan-500/20 bg-cyan-950/10">
          <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-400">
            Pending Remediation
          </span>
          <p className="text-lg font-mono font-bold text-cyan-400 mt-1">
            {formatCurrency(totalOpen)}
            <span className="text-[10px] text-slate-400 font-normal"> /mo</span>
          </p>
        </div>

        <div className="p-4 rounded-2xl glass border border-rose-500/20 bg-rose-950/10">
          <span className="text-[10px] font-mono uppercase tracking-wider text-rose-400">
            Protected Workloads
          </span>
          <p className="text-lg font-mono font-bold text-rose-300 mt-1">
            {formatCurrency(totalProtected)}
            <span className="text-[10px] text-slate-400 font-normal"> (Saved)</span>
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl glass border border-white/10">
        <div className="flex items-center gap-1 bg-white/[0.04] p-1 rounded-xl border border-white/10 text-xs">
          {["ALL", "EC2", "EBS", "EIP"].map((type) => (
            <button
              key={type}
              onClick={() => setFilterType(type)}
              className={`px-3 py-1 rounded-lg font-medium transition-all ${
                filterType === type
                  ? "bg-purple-600/40 text-white border border-purple-400/30 shadow-lg"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {type}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-400 font-mono text-[11px]">Status:</span>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 text-white font-mono text-xs focus:outline-none"
            >
              <option value="ALL" className="bg-slate-900 text-white">All Statuses</option>
              <option value="open" className="bg-slate-900 text-white">Open Action</option>
              <option value="resolved" className="bg-slate-900 text-white">Resolved</option>
              <option value="protected" className="bg-slate-900 text-white">Protected Guardrail</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-400 font-mono text-[11px]">Team:</span>
            <select
              value={filterTeam}
              onChange={(e) => setFilterTeam(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 text-white font-mono text-xs focus:outline-none"
            >
              {teams.map((t) => (
                <option key={t} value={t} className="bg-slate-900 text-white">
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Table Card */}
      <GlassCard>
        <DataTable
          columns={columns}
          data={filteredData}
          emptyMessage="No findings match the selected filters."
          pageSize={10}
          onRowClick={(item) => setSelectedFinding(item)}
        />
      </GlassCard>

      {/* Architectural Guarantee Card */}
      <div className="glass p-5 border border-indigo-500/30 bg-indigo-950/20 rounded-2xl flex items-start gap-3">
        <Info className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-300 space-y-1.5">
          <strong className="text-white block font-semibold text-sm">
            Deterministic Mapping via the tf_address Tag
          </strong>
          <p className="leading-relaxed">
            Unlike heuristic tools that attempt to guess which Terraform file owns an AWS resource,
            CostPilot enforces a deterministic tag contract: every resource provisioned carries a{" "}
            <code className="text-cyan-300 bg-white/[0.08] px-1.5 py-0.5 rounded font-mono">
              tf_address = &quot;aws_instance.worker&quot;
            </code>{" "}
            tag. The Boto3 scanner captures this tag from AWS API responses, stores it in PostgreSQL,
            and passes it to the fixer which deterministically edits the exact HCL block, eliminating
            hallucinated edits.
          </p>
        </div>
      </div>

      {/* Finding Inspector Slide-over Modal */}
      <FindingModal
        finding={selectedFinding}
        onClose={() => setSelectedFinding(null)}
      />
    </div>
  );
}
