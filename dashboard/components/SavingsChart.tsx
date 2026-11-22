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
      <div className="glass px-4 py-3 border border-cyan-500/40 text-xs shadow-2xl backdrop-blur-2xl">
        <p className="font-mono text-cyan-300 font-semibold tracking-wider text-[11px] uppercase">
          {label}
        </p>
        <div className="mt-2 space-y-1">
          <p className="text-white text-xs">
            Cumulative Savings:{" "}
            <span className="font-mono font-bold text-emerald-400 text-sm">
              ${cumulative.toFixed(2)}
            </span>
            <span className="text-slate-400 text-[10px]"> /mo</span>
          </p>
          <p className="text-slate-400 text-[11px] font-mono">
            Annualized Impact: ${(cumulative * 12).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/yr
          </p>
        </div>
      </div>
    );
  }
  return null;
};

export default function SavingsChart({ data }: SavingsChartProps) {
  return (
    <div className="w-full h-72 sm:h-80">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 15, right: 15, left: -10, bottom: 0 }}
        >
          <defs>
            <linearGradient id="savingsGlowGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#7c5cff" stopOpacity={0.7} />
              <stop offset="45%" stopColor="#00d4ff" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#00d4ff" stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="4 4"
            stroke="rgba(255, 255, 255, 0.08)"
            vertical={false}
          />
          <XAxis
            dataKey="date"
            stroke="rgba(255, 255, 255, 0.5)"
            fontSize={11}
            tickLine={false}
            axisLine={{ stroke: "rgba(255, 255, 255, 0.12)" }}
          />
          <YAxis
            stroke="rgba(255, 255, 255, 0.5)"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            tickFormatter={(val) => `$${val}`}
          />
          <Tooltip content={<CustomTooltip />} />
          <Area
            type="monotone"
            dataKey="cumulative"
            stroke="#00d4ff"
            strokeWidth={3}
            fillOpacity={1}
            fill="url(#savingsGlowGradient)"
            dot={{ r: 3, fill: "#00d4ff", strokeWidth: 1, stroke: "#ffffff" }}
            activeDot={{ r: 6, fill: "#7c5cff", stroke: "#00d4ff", strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
