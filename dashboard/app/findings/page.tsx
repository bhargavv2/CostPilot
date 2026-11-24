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
import GuestLandingGate from "@/components/GuestLandingGate";
import EmptyStateOnboarding from "@/components/EmptyStateOnboarding";
import { useAuth } from "@/components/AuthContext";
import { DEMO_FINDINGS } from "@/lib/demo-data";
import { Finding, Column } from "@/lib/types";
import { formatCurrency, formatDate, maskResourceId } from "@/lib/utils";

export default function FindingsPage() {
  const { user, awsConnection } = useAuth();
  const [filterType, setFilterType] = useState<string>("ALL");
  const [filterTeam, setFilterTeam] = useState<string>("ALL");
  const [filterStatus, setFilterStatus] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedFinding, setSelectedFinding] = useState<Finding | null>(null);

  if (!user) {
    return <GuestLandingGate />;
  }

  if (!awsConnection) {
    return <EmptyStateOnboarding />;
  }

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
          <span className="font-mono text-zinc-200 font-semibold text-xs group-hover:text-white">
            {maskResourceId(item.resource_id)}
          </span>
          <span className="block text-[11px] text-zinc-400 font-medium mt-0.5">
            {item.resource_name}
          </span>
          <span className="text-[10px] font-mono text-zinc-500">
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
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-mono font-medium bg-zinc-900 border border-zinc-800 text-zinc-300">
            <Icon className="w-3.5 h-3.5 text-zinc-400" />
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
        <span className="font-mono text-[11px] text-zinc-300 bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800">
          {item.service_team}
        </span>
      ),
    },
    {
      key: "issue",
      header: "Diagnostic Analysis",
      className: "max-w-xs",
      render: (item) => (
        <span className="text-zinc-400 text-xs line-clamp-2 leading-relaxed">
          {item.issue}
        </span>
      ),
    },
    {
      key: "tf_address",
      header: "Terraform Target",
      sortable: true,
      render: (item) => (
        <span className="font-mono text-zinc-300 bg-zinc-900 px-1.5 py-0.5 rounded border border-zinc-800 text-[11px]">
          {item.tf_address}
        </span>
      ),
    },
    {
      key: "estimated_monthly_cost",
      header: "Monthly Waste",
      sortable: true,
      render: (item) => (
        <span className="font-mono font-semibold text-emerald-400 text-xs">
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
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-rose-500/10 text-rose-400 border border-rose-500/20 w-fit">
              <ShieldAlert className="w-3 h-3" />
              Protected
            </span>
          );
        }
        if (item.status === "resolved") {
          return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 w-fit">
              <CheckCircle2 className="w-3 h-3" />
              Resolved
            </span>
          );
        }
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-zinc-800 text-zinc-300 border border-zinc-700 w-fit capitalize">
            {item.status}
          </span>
        );
      },
    },
    {
      key: "actions",
      header: "Details",
      render: (item) => (
        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-zinc-300 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 transition-colors">
          <Eye className="w-3 h-3 text-zinc-400" />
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
          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-100 tracking-tight">
            Waste Findings Inventory
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Correlation between runtime AWS infrastructure and Terraform code definitions
          </p>
        </div>

        {/* Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search resources, tags, issues..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 pr-4 py-2 rounded-xl text-xs bg-zinc-900 border border-zinc-800 text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600 w-full sm:w-72"
          />
        </div>
      </div>

      {/* Mini KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl glass border border-zinc-800 bg-zinc-900/40">
          <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
            Total Flagged Waste
          </span>
          <p className="text-base sm:text-lg font-mono font-bold text-zinc-100 mt-1">
            {formatCurrency(totalIdentified)}
            <span className="text-[10px] text-zinc-500 font-normal"> /mo</span>
          </p>
        </div>

        <div className="p-4 rounded-xl glass border border-zinc-800 bg-zinc-900/40">
          <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400">
            Remediated (Merged PRs)
          </span>
          <p className="text-base sm:text-lg font-mono font-bold text-emerald-400 mt-1">
            {formatCurrency(totalRemediated)}
            <span className="text-[10px] text-zinc-500 font-normal"> /mo</span>
          </p>
        </div>

        <div className="p-4 rounded-xl glass border border-zinc-800 bg-zinc-900/40">
          <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
            Pending Remediation
          </span>
          <p className="text-base sm:text-lg font-mono font-bold text-zinc-200 mt-1">
            {formatCurrency(totalOpen)}
            <span className="text-[10px] text-zinc-500 font-normal"> /mo</span>
          </p>
        </div>

        <div className="p-4 rounded-xl glass border border-zinc-800 bg-zinc-900/40">
          <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
            Protected Workloads
          </span>
          <p className="text-base sm:text-lg font-mono font-bold text-zinc-300 mt-1">
            {formatCurrency(totalProtected)}
            <span className="text-[10px] text-zinc-500 font-normal"> (Saved)</span>
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-xl glass border border-zinc-800">
        <div className="flex items-center gap-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800 text-xs">
          {["ALL", "EC2", "EBS", "EIP"].map((type) => (
            <button
              key={type}
              onClick={() => setFilterType(type)}
              className={`px-3 py-1 rounded-md font-medium transition-all ${
                filterType === type
                  ? "bg-zinc-800 text-zinc-100 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {type}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-zinc-500 font-mono text-[11px]">Status:</span>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-200 font-mono text-xs focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="open">Open Action</option>
              <option value="resolved">Resolved</option>
              <option value="protected">Protected Guardrail</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-zinc-500 font-mono text-[11px]">Team:</span>
            <select
              value={filterTeam}
              onChange={(e) => setFilterTeam(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-200 font-mono text-xs focus:outline-none"
            >
              {teams.map((t) => (
                <option key={t} value={t}>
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
      <div className="glass p-4 border border-zinc-800 bg-zinc-900/40 rounded-xl flex items-start gap-3">
        <Info className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
        <div className="text-xs text-zinc-400 space-y-1">
          <strong className="text-zinc-200 block font-medium">
            Deterministic Mapping via the tf_address Tag Contract
          </strong>
          <p className="leading-relaxed">
            Every resource carries a{" "}
            <code className="text-zinc-200 bg-zinc-900 px-1 py-0.5 rounded border border-zinc-800 font-mono">
              tf_address = &quot;aws_instance.worker&quot;
            </code>{" "}
            tag. The Boto3 scanner captures this tag from AWS API responses, stores it in PostgreSQL / Azure Data Studio,
            and passes it to the fixer which deterministically edits the exact HCL block, eliminating
            hallucinated edits.
          </p>
        </div>
      </div>

      {/* Finding Inspector Modal */}
      <FindingModal
        finding={selectedFinding}
        onClose={() => setSelectedFinding(null)}
      />
    </div>
  );
}
