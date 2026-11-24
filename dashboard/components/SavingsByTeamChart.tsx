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
  }
  return null;
};

export default function SavingsByTeamChart({ data }: SavingsByTeamChartProps) {
  const neutralPalette = ["#a1a1aa", "#71717a", "#52525b", "#3f3f46", "#d4d4d8"];

  return (
    <div className="w-full h-64 sm:h-72">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 10, right: 15, left: 10, bottom: 0 }}
        >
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
          <Tooltip content={<CustomTooltip />} />
          <Bar dataKey="savings" radius={[0, 4, 4, 0]}>
            {data.map((_, index) => (
              <Cell key={`cell-${index}`} fill={neutralPalette[index % neutralPalette.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
