"use client";

import React from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { SavingsTrend } from "@/lib/types";

interface SavingsChartProps {
  data: SavingsTrend[];
}

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ value: number; dataKey: string }>;
  label?: string;
}

const CustomTooltip = ({ active, payload, label }: TooltipProps) => {
  if (active && payload && payload.length) {
    const cumulative = payload.find((p) => p.dataKey === "cumulative")?.value || 0;
    return (
      <div className="glass px-3 py-2 border border-zinc-700 bg-zinc-950 text-xs shadow-lg">
        <p className="font-mono text-zinc-400 font-medium text-[10px] uppercase">
          {label}
        </p>
        <div className="mt-1 space-y-0.5">
          <p className="text-zinc-200 text-xs">
            Cumulative Savings:{" "}
            <span className="font-mono font-bold text-emerald-400 text-xs">
              ${cumulative.toFixed(2)}
            </span>
            <span className="text-zinc-500 text-[10px]"> /mo</span>
          </p>
          <p className="text-zinc-400 text-[10px] font-mono">
            Annualized: ${(cumulative * 12).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/yr
          </p>
        </div>
      </div>
    );
  }
  return null;
};

export default function SavingsChart({ data }: SavingsChartProps) {
  return (
    <div className="w-full h-64 sm:h-72">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 10, right: 10, left: -15, bottom: 0 }}
        >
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
          <Tooltip content={<CustomTooltip />} />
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
