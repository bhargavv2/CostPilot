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
import { SavingsByTeam } from "@/lib/types";

interface SavingsByTeamChartProps {
  data: SavingsByTeam[];
}

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ value: number; payload: SavingsByTeam }>;
}

const CustomTooltip = ({ active, payload }: TooltipProps) => {
  if (active && payload && payload.length) {
    const item = payload[0].payload;
    return (
      <div className="glass px-3.5 py-2.5 border border-cyan-500/30 text-xs shadow-2xl backdrop-blur-xl">
        <p className="font-semibold text-white">{item.team}</p>
        <p className="text-slate-300 mt-1">
          Identified Waste:{" "}
          <span className="font-mono font-bold text-cyan-400">
            ${item.savings.toFixed(2)}
          </span>
          <span className="text-slate-400 text-[10px]"> /mo</span>
        </p>
        <p className="text-slate-400 text-[11px]">Flagged resources: {item.resources}</p>
      </div>
    );
  }
  return null;
};

export default function SavingsByTeamChart({ data }: SavingsByTeamChartProps) {
  return (
    <div className="w-full h-64 sm:h-72">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 10, right: 20, left: 10, bottom: 0 }}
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
            dataKey="team"
            stroke="rgba(255, 255, 255, 0.7)"
            fontSize={11}
            tickLine={false}
            axisLine={false}
            width={100}
          />
          <Tooltip content={<CustomTooltip />} />
          <Bar dataKey="savings" radius={[0, 8, 8, 0]}>
            {data.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color || "#8b5cf6"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
