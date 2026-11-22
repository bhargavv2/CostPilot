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
        "glass p-6 relative overflow-hidden group hover:translate-y-[-2px] transition-all duration-200",
        className
      )}
    >
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs uppercase font-mono tracking-wider text-slate-400 font-medium">
            {title}
          </p>
          <h2 className="text-3xl font-extrabold text-white mt-2 tracking-tight">
            {value}
          </h2>
          {subtitle && (
            <p className="text-xs text-slate-400 mt-1">{subtitle}</p>
          )}
        </div>
        <div className="p-3 rounded-2xl bg-white/[0.06] border border-white/10 text-cyan-400 group-hover:scale-110 transition-transform">
          {icon}
        </div>
      </div>

      {change && (
        <div className="mt-4 flex items-center gap-1.5 text-xs font-medium">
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
            <span className="text-slate-400">{change}</span>
          )}
          <span className="text-slate-500">vs last scan</span>
        </div>
      )}
    </div>
  );
}
