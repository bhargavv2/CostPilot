"use client";

import React from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { SavingsByType } from "@/lib/types";

interface SavingsByTypeChartProps {
  data: SavingsByType[];
}

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ value: number; payload: SavingsByType }>;
}

const CustomTooltip = ({ active, payload }: TooltipProps) => {
  if (active && payload && payload.length) {
    const item = payload[0].payload;
    return (
      <div className="glass px-3 py-2 border border-purple-500/30 text-xs shadow-xl backdrop-blur-xl">
        <p className="font-semibold text-white">{item.type}</p>
        <p className="text-slate-300 mt-1">
          Monthly Savings:{" "}
          <span className="font-mono font-bold text-cyan-400">
            ${item.savings.toFixed(2)}
          </span>
        </p>
        <p className="text-slate-400 text-[11px]">Flagged resources: {item.count}</p>
      </div>
    );
  }
  return null;
};

export default function SavingsByTypeChart({ data }: SavingsByTypeChartProps) {
  return (
    <div className="w-full h-64 sm:h-72">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 10, right: 20, left: 20, bottom: 0 }}
        >
          <XAxis
            type="number"
            stroke="rgba(255, 255, 255, 0.4)"
            fontSize={11}
            tickLine={false}
            axisLine={{ stroke: "rgba(255, 255, 255, 0.1)" }}
            tickFormatter={(val) => `$${val}`}
          />
          <YAxis
            type="category"
            dataKey="type"
            stroke="rgba(255, 255, 255, 0.6)"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            width={110}
          />
          <Tooltip content={<CustomTooltip />} />
          <Bar dataKey="savings" radius={[0, 8, 8, 0]}>
            {data.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color || "#7c5cff"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
