"use client";

import React from "react";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { SavingsTrend, SavingsByType, SavingsByTeam } from "@/lib/types";

const NEUTRAL_BAR_PALETTE = ["#71717a", "#a1a1aa", "#52525b", "#3f3f46", "#d4d4d8"];

interface SavingsTooltipProps {
  active?: boolean;
  payload?: Array<{ value: number; dataKey: string }>;
  label?: string;
  metricLabel?: string;
}

const SavingsTooltip = ({
  active,
  payload,
  label,
  metricLabel = "Cumulative Savings",
}: SavingsTooltipProps) => {
  if (!active || !payload || !payload.length) return null;
  const cumulative = payload.find((p) => p.dataKey === "cumulative")?.value || 0;
  return (
    <div className="glass px-3 py-2 border border-zinc-700 bg-zinc-950 text-xs shadow-lg">
      <p className="font-mono text-zinc-400 font-medium text-[10px] uppercase">{label}</p>
      <div className="mt-1 space-y-0.5">
        <p className="text-zinc-200 text-xs">
          {metricLabel}:{" "}
          <span className="font-mono font-bold text-emerald-400 text-xs">
            ${cumulative.toFixed(2)}
          </span>
          <span className="text-zinc-500 text-[10px]"> /mo</span>
        </p>
        <p className="text-zinc-400 text-[10px] font-mono">
          Annualized: $
          {(cumulative * 12).toLocaleString("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
          /yr
        </p>
      </div>
    </div>
  );
};

export function SavingsChart({
  data,
  metricLabel = "Cumulative Savings",
}: {
  data: SavingsTrend[];
  metricLabel?: string;
}) {
  return (
    <div className="w-full h-64 sm:h-72">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
          <defs>
            <linearGradient id="cleanSavingsGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10b981" stopOpacity={0.2} />
              <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="rgba(255, 255, 255, 0.05)"
            vertical={false}
          />
          <XAxis
            dataKey="date"
            stroke="rgba(255, 255, 255, 0.4)"
            fontSize={10}
            tickLine={false}
            axisLine={{ stroke: "rgba(255, 255, 255, 0.08)" }}
          />
          <YAxis
            stroke="rgba(255, 255, 255, 0.4)"
            fontSize={10}
            tickLine={false}
            axisLine={false}
            tickFormatter={(val) => `$${val}`}
          />
          <Tooltip content={<SavingsTooltip metricLabel={metricLabel} />} />
          <Area
            type="monotone"
            dataKey="cumulative"
            stroke="#10b981"
            strokeWidth={2}
            fillOpacity={1}
            fill="url(#cleanSavingsGradient)"
            dot={{ r: 2.5, fill: "#10b981", strokeWidth: 1, stroke: "#090a0d" }}
            activeDot={{ r: 4.5, fill: "#10b981", stroke: "#ffffff", strokeWidth: 1.5 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SavingsByTypeChart({ data }: { data: SavingsByType[] }) {
  return (
    <div className="w-full h-64 sm:h-72">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 10, right: 15, left: 10, bottom: 0 }}>
          <XAxis
            type="number"
            stroke="rgba(255, 255, 255, 0.4)"
            fontSize={10}
            tickLine={false}
            axisLine={{ stroke: "rgba(255, 255, 255, 0.08)" }}
            tickFormatter={(val) => `$${val}`}
          />
          <YAxis
            type="category"
            dataKey="type"
            stroke="rgba(255, 255, 255, 0.6)"
            fontSize={10}
            tickLine={false}
            axisLine={false}
            width={100}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload || !payload.length) return null;
              const item = payload[0].payload as SavingsByType;
              return (
                <div className="glass px-3 py-2 border border-zinc-700 bg-zinc-950 text-xs shadow-lg">
                  <p className="font-semibold text-zinc-100">{item.type}</p>
                  <p className="text-zinc-400 mt-0.5">
                    Monthly Savings:{" "}
                    <span className="font-mono font-bold text-zinc-100">
                      ${item.savings.toFixed(2)}
                    </span>
                  </p>
                  <p className="text-zinc-500 text-[10px]">Flagged resources: {item.count}</p>
                </div>
              );
            }}
          />
          <Bar dataKey="savings" radius={[0, 4, 4, 0]}>
            {data.map((_, index) => (
              <Cell key={`type-${index}`} fill={NEUTRAL_BAR_PALETTE[index % NEUTRAL_BAR_PALETTE.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SavingsByTeamChart({ data }: { data: SavingsByTeam[] }) {
  return (
    <div className="w-full h-64 sm:h-72">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 10, right: 15, left: 10, bottom: 0 }}>
          <XAxis
            type="number"
            stroke="rgba(255, 255, 255, 0.4)"
            fontSize={10}
            tickLine={false}
            axisLine={{ stroke: "rgba(255, 255, 255, 0.08)" }}
            tickFormatter={(val) => `$${val}`}
          />
          <YAxis
            type="category"
            dataKey="team"
            stroke="rgba(255, 255, 255, 0.6)"
            fontSize={10}
            tickLine={false}
            axisLine={false}
            width={95}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload || !payload.length) return null;
              const item = payload[0].payload as SavingsByTeam;
              return (
                <div className="glass px-3 py-2 border border-zinc-700 bg-zinc-950 text-xs shadow-lg">
                  <p className="font-semibold text-zinc-100">{item.team}</p>
                  <p className="text-zinc-400 mt-0.5">
                    Identified Waste:{" "}
                    <span className="font-mono font-bold text-zinc-100">
                      ${item.savings.toFixed(2)}
                    </span>
                    <span className="text-zinc-500 text-[10px]"> /mo</span>
                  </p>
                  <p className="text-zinc-500 text-[10px]">Flagged resources: {item.resources}</p>
                </div>
              );
            }}
          />
          <Bar dataKey="savings" radius={[0, 4, 4, 0]}>
            {data.map((_, index) => (
              <Cell key={`team-${index}`} fill={NEUTRAL_BAR_PALETTE[index % NEUTRAL_BAR_PALETTE.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
