import React from "react";
import { TrendingUp, TrendingDown } from "lucide-react";
import { cn } from "@/lib/utils";

interface GlassCardProps {
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  hoverable?: boolean;
}

export function GlassCard({
  title,
  subtitle,
  icon,
  children,
  className,
  hoverable = false,
}: GlassCardProps) {
  return (
    <div
      className={cn(
        "glass p-6 overflow-hidden relative border border-zinc-800 bg-zinc-950/60 rounded-xl",
        hoverable ? "hover:border-zinc-700 transition-colors duration-200" : "",
        className
      )}
    >
      {(title || icon) && (
        <div className="flex items-center justify-between pb-3.5 mb-4 border-b border-zinc-800">
          <div className="flex items-center gap-2.5">
            {icon && <div className="text-zinc-400">{icon}</div>}
            <div>
              {title && <h3 className="text-sm font-semibold text-zinc-100 tracking-tight">{title}</h3>}
              {subtitle && <p className="text-xs text-zinc-400 mt-0.5">{subtitle}</p>}
            </div>
          </div>
        </div>
      )}
      {children}
    </div>
  );
}

interface StatCardProps {
  title: string;
  value: string | number;
  change?: string;
  trend?: "up" | "down" | "neutral";
  icon: React.ReactNode;
  subtitle?: string;
  className?: string;
}

export function StatCard({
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
          {subtitle && <p className="text-xs text-zinc-500 mt-0.5">{subtitle}</p>}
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
