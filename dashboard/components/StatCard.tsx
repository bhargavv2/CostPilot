import React from "react";
import { TrendingUp, TrendingDown } from "lucide-react";
import { cn } from "@/lib/utils";

interface StatCardProps {
  title: string;
  value: string | number;
  change?: string;
  trend?: "up" | "down" | "neutral";
  icon: React.ReactNode;
  subtitle?: string;
  className?: string;
}

export default function StatCard({
  title,
  value,
  change,
  trend = "up",
  icon,
  subtitle,
  className,
}: StatCardProps) {
  return (
    <div
      className={cn(
        "glass p-5 relative overflow-hidden group hover:translate-y-[-1px] transition-all duration-200 border border-zinc-800 bg-zinc-950/60 rounded-xl",
        className
      )}
    >
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs uppercase font-mono tracking-wider text-zinc-400 font-medium">
            {title}
          </p>
          <h2 className="text-2xl font-bold text-zinc-100 mt-1.5 tracking-tight">
            {value}
          </h2>
          {subtitle && (
            <p className="text-xs text-zinc-500 mt-0.5">{subtitle}</p>
          )}
        </div>
        <div className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 transition-colors">
          {icon}
        </div>
      </div>

      {change && (
        <div className="mt-3 flex items-center gap-1.5 text-xs font-medium">
          {trend === "up" ? (
            <span className="flex items-center text-emerald-400">
              <TrendingUp className="w-3.5 h-3.5 mr-0.5" />
              {change}
            </span>
          ) : trend === "down" ? (
            <span className="flex items-center text-rose-400">
              <TrendingDown className="w-3.5 h-3.5 mr-0.5" />
              {change}
            </span>
          ) : (
            <span className="text-zinc-400">{change}</span>
          )}
          <span className="text-zinc-500">vs last scan</span>
        </div>
      )}
    </div>
  );
}
