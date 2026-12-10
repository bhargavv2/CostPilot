"use client";

import React, { useState } from "react";
import { ChevronUp, ChevronDown, ArrowRight } from "lucide-react";
import { Column, Finding } from "@/lib/types";
import { formatCurrency, maskResourceId } from "@/lib/utils";
import FindingModal from "./FindingModal";

interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  emptyMessage?: string;
  pageSize?: number;
  onRowClick?: (item: T) => void;
}

export function DataTable<T extends { id?: string | number }>({
  columns,
  data,
  emptyMessage = "No records found.",
  pageSize = 10,
  onRowClick,
}: DataTableProps<T>) {
  const [currentPage, setCurrentPage] = useState(1);
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortKey(key);
      setSortDirection("asc");
    }
  };

  const sortedData = [...data].sort((a, b) => {
    if (!sortKey) return 0;
    const aVal = (a as Record<string, unknown>)[sortKey];
    const bVal = (b as Record<string, unknown>)[sortKey];

    if (aVal === bVal) return 0;
    if (aVal === null || aVal === undefined) return 1;
    if (bVal === null || bVal === undefined) return -1;

    if (typeof aVal === "number" && typeof bVal === "number") {
      return sortDirection === "asc" ? aVal - bVal : bVal - aVal;
    }
    return sortDirection === "asc"
      ? String(aVal).localeCompare(String(bVal))
      : String(bVal).localeCompare(String(aVal));
  });

  const totalPages = Math.ceil(sortedData.length / pageSize);
  const paginatedData = sortedData.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="w-full">
      <div className="overflow-x-auto rounded-lg border border-zinc-800/80">
        <table className="w-full text-left text-xs text-zinc-300">
          <thead className="bg-zinc-900/50 text-[11px] font-medium text-zinc-400 border-b border-zinc-800/80">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-4 py-3 font-medium ${
                    col.sortable ? "cursor-pointer select-none hover:text-zinc-100" : ""
                  } ${col.className || ""}`}
                  onClick={() => col.sortable && handleSort(col.key)}
                >
                  <div className="flex items-center gap-1.5">
                    <span>{col.header}</span>
                    {col.sortable && (
                      <span className="text-zinc-500">
                        {sortKey === col.key ? (
                          sortDirection === "asc" ? (
                            <ChevronUp className="w-3.5 h-3.5 text-zinc-200" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-zinc-200" />
                          )
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 opacity-30" />
                        )}
                      </span>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {paginatedData.length > 0 ? (
              paginatedData.map((item, rowIdx) => (
                <tr
                  key={item.id || rowIdx}
                  onClick={() => onRowClick && onRowClick(item)}
                  className={`hover:bg-zinc-900/40 transition-colors ${
                    onRowClick ? "cursor-pointer group" : ""
                  }`}
                >
                  {columns.map((col) => (
                    <td key={col.key} className={`px-4 py-3.5 whitespace-nowrap ${col.className || ""}`}>
                      {col.render
                        ? col.render(item)
                        : String((item as Record<string, unknown>)[col.key] ?? "—")}
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={columns.length} className="px-4 py-8 text-center text-zinc-500">
                  {emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-4 px-1 text-xs text-zinc-400">
          <span>
            Showing {(currentPage - 1) * pageSize + 1} to {Math.min(currentPage * pageSize, data.length)} of{" "}
            {data.length}
          </span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Previous
            </button>
            <span className="px-3 py-1 text-zinc-300 font-mono">
              {currentPage} / {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function OverviewFindingsTable({ findings }: { findings: Finding[] }) {
  const [selectedFinding, setSelectedFinding] = useState<Finding | null>(null);
  const [activeFilter, setActiveFilter] = useState<string>("ALL");

  const filteredFindings = findings.filter((f) =>
    activeFilter === "ALL" ? true : f.resource_type === activeFilter
  );

  return (
    <>
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800 text-xs">
            {["ALL", "EC2", "EBS", "EIP"].map((type) => (
              <button
                key={type}
                onClick={() => setActiveFilter(type)}
                className={`px-3 py-1 rounded-md font-medium transition-colors ${
                  activeFilter === type
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {type === "ALL" ? "All" : type}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-zinc-800/80">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-zinc-900/50 border-b border-zinc-800/80 text-zinc-400 font-medium">
                <th className="py-3 px-4 font-medium">Resource</th>
                <th className="py-3 px-4 font-medium">Type</th>
                <th className="py-3 px-4 font-medium">Reason Flagged</th>
                <th className="py-3 px-4 font-medium">Monthly Cost</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {filteredFindings.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-zinc-500">
                    No waste findings detected.
                  </td>
                </tr>
              ) : (
                filteredFindings.slice(0, 6).map((finding) => (
                <tr
                  key={finding.id}
                  onClick={() => setSelectedFinding(finding)}
                  className="hover:bg-zinc-900/40 cursor-pointer transition-colors group"
                >
                  <td className="py-3 px-4">
                    <span className="font-medium text-zinc-100 block">{finding.resource_name}</span>
                    <span className="text-[11px] font-mono text-zinc-500">
                      {maskResourceId(finding.resource_id)} · {finding.region}
                    </span>
                  </td>

                  <td className="py-3 px-4 text-zinc-300 font-mono text-[11px]">
                    {finding.resource_type}
                  </td>

                  <td className="py-3 px-4 text-zinc-400 max-w-sm">
                    <p className="line-clamp-1">{finding.issue}</p>
                  </td>

                  <td className="py-3 px-4 font-mono text-emerald-400 font-medium">
                    {formatCurrency(finding.estimated_monthly_cost)}/mo
                  </td>

                  <td className="py-3 px-4">
                    {finding.is_protected ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] bg-rose-500/10 text-rose-400">
                        Protected
                      </span>
                    ) : finding.status === "resolved" ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] bg-emerald-500/10 text-emerald-400">
                        Fixed
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] bg-zinc-800 text-zinc-300">
                        Needs Review
                      </span>
                    )}
                  </td>

                  <td className="py-3 px-4 text-right text-zinc-500 group-hover:text-zinc-200 transition-colors">
                    <ArrowRight className="w-3.5 h-3.5 inline" />
                  </td>
                </tr>
              ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <FindingModal finding={selectedFinding} onClose={() => setSelectedFinding(null)} />
    </>
  );
}
