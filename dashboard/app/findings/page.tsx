"use client";

import React, { useState } from "react";
import { Search, ArrowRight, ShieldAlert, CheckCircle2 } from "lucide-react";
import { GlassCard, StatCard } from "@/components/Cards";
import { DataTable } from "@/components/Tables";
import FindingModal from "@/components/FindingModal";
import { GuestLandingGate, EmptyStateOnboarding } from "@/components/Onboarding";
import { useAuth } from "@/components/AuthContext";
import { DEMO_FINDINGS } from "@/lib/demo-data";
import { Finding, Column } from "@/lib/types";
import { formatCurrency, maskResourceId } from "@/lib/utils";

export default function FindingsPage() {
  const { user, awsConnection, liveScan, isSandboxMode } = useAuth();
  const [filterType, setFilterType] = useState<string>("ALL");
  const [filterTeam, setFilterTeam] = useState<string>("ALL");
  const [filterStatus, setFilterStatus] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedFinding, setSelectedFinding] = useState<Finding | null>(null);

  if (!user) return <GuestLandingGate />;
  if (!awsConnection || (!isSandboxMode && !liveScan)) return <EmptyStateOnboarding />;

  const sourceFindings = isSandboxMode ? DEMO_FINDINGS : liveScan!.findings;

  const teams = [
    "ALL",
    ...Array.from(new Set(sourceFindings.map((f) => f.service_team).filter(Boolean))),
  ];

  const filteredData = sourceFindings.filter((f) => {
    const matchesType = filterType === "ALL" || f.resource_type === filterType;
    const matchesTeam = filterTeam === "ALL" || f.service_team === filterTeam;
    const matchesStatus =
      filterStatus === "ALL" ||
      (filterStatus === "protected" ? f.is_protected : f.status === filterStatus);
    const matchesSearch =
      searchQuery === "" ||
      f.resource_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      f.resource_id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      f.issue.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesType && matchesTeam && matchesStatus && matchesSearch;
  });

  const totalIdentified = sourceFindings.reduce((acc, c) => acc + c.estimated_monthly_cost, 0);
  const totalRemediated = sourceFindings.filter((f) => f.status === "resolved").reduce(
    (acc, c) => acc + c.estimated_monthly_cost,
    0
  );
  const totalOpen = sourceFindings.filter((f) => f.status === "open").reduce(
    (acc, c) => acc + c.estimated_monthly_cost,
    0
  );

  const columns: Column<Finding>[] = [
    {
      key: "resource_id",
      header: "Resource",
      sortable: true,
      render: (item) => (
        <div>
          <span className="font-medium text-zinc-100 block">{item.resource_name}</span>
          <span className="text-[11px] font-mono text-zinc-500">
            {maskResourceId(item.resource_id)} · {item.region}
          </span>
        </div>
      ),
    },
    {
      key: "resource_type",
      header: "Type",
      sortable: true,
      render: (item) => <span className="font-mono text-zinc-300 text-xs">{item.resource_type}</span>,
    },
    {
      key: "service_team",
      header: "Team",
      sortable: true,
      render: (item) => <span className="text-xs text-zinc-400">{item.service_team}</span>,
    },
    {
      key: "issue",
      header: "Why Flagged",
      className: "max-w-xs",
      render: (item) => (
        <span className="text-zinc-400 text-xs line-clamp-1">{item.issue}</span>
      ),
    },
    {
      key: "estimated_monthly_cost",
      header: "Monthly Cost",
      sortable: true,
      render: (item) => (
        <span className="font-mono font-medium text-emerald-400 text-xs">
          {formatCurrency(item.estimated_monthly_cost)}/mo
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      render: (item) => {
        if (item.is_protected) {
          return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-rose-500/10 text-rose-400">
              <ShieldAlert className="w-3 h-3" />
              Protected
            </span>
          );
        }
        if (item.status === "resolved") {
          return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-emerald-500/10 text-emerald-400">
              <CheckCircle2 className="w-3 h-3" />
              Fixed
            </span>
          );
        }
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] bg-zinc-800 text-zinc-300">
            Needs Review
          </span>
        );
      },
    },
    {
      key: "actions",
      header: "",
      render: () => <ArrowRight className="w-3.5 h-3.5 text-zinc-500 group-hover:text-zinc-200" />,
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-800/80">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-100 tracking-tight">
            Waste Findings
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Idle servers, unattached storage, and unused IPs found in your AWS account
          </p>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search resources..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 pr-4 py-2 rounded-xl text-xs bg-[#111114] border border-zinc-800 text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600 w-full sm:w-64"
          />
        </div>
      </div>

      {/* 3 Simple Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <StatCard title="Total Flagged Waste" value={`${formatCurrency(totalIdentified)}/mo`} />
        <StatCard
          title="Already Fixed"
          value={`${formatCurrency(totalRemediated)}/mo`}
          change="Applied"
          trend="up"
        />
        <StatCard title="Ready to Save" value={`${formatCurrency(totalOpen)}/mo`} />
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800 text-xs">
          {["ALL", "EC2", "EBS", "EIP"].map((type) => (
            <button
              key={type}
              onClick={() => setFilterType(type)}
              className={`px-3 py-1 rounded-md font-medium transition-colors ${
                filterType === type ? "bg-zinc-800 text-zinc-100" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {type === "ALL" ? "All" : type}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[#111114] border border-zinc-800 text-zinc-300 text-xs focus:outline-none"
          >
            <option value="ALL">All Statuses</option>
            <option value="open">Needs Review</option>
            <option value="resolved">Fixed</option>
            <option value="protected">Protected</option>
          </select>

          <select
            value={filterTeam}
            onChange={(e) => setFilterTeam(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[#111114] border border-zinc-800 text-zinc-300 text-xs focus:outline-none"
          >
            {teams.map((t) => (
              <option key={t} value={t}>
                {t === "ALL" ? "All Teams" : t}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Findings Table */}
      <GlassCard>
        <DataTable
          columns={columns}
          data={filteredData}
          emptyMessage="No findings match your filters."
          pageSize={10}
          onRowClick={(item) => setSelectedFinding(item)}
        />
      </GlassCard>

      <FindingModal finding={selectedFinding} onClose={() => setSelectedFinding(null)} />
    </div>
  );
}
