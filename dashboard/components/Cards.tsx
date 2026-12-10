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
  action?: React.ReactNode;
}

export function GlassCard({
  title,
  subtitle,
  icon,
  children,
  className,
  action,
}: GlassCardProps) {
  return (
    <div
      className={cn(
        "p-5 sm:p-6 overflow-hidden relative border border-zinc-800/90 bg-[#111114] rounded-xl",
        className
      )}
    >
      {(title || icon || action) && (
        <div className="flex items-start justify-between gap-4 pb-4 mb-4 border-b border-zinc-800/80">
          <div className="flex items-center gap-2.5">
            {icon && <div className="text-zinc-400">{icon}</div>}
            <div>
              {title && <h3 className="text-sm font-semibold text-zinc-100">{title}</h3>}
              {subtitle && <p className="text-xs text-zinc-500 mt-0.5">{subtitle}</p>}
            </div>
          </div>
          {action && <div className="shrink-0">{action}</div>}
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
  icon?: React.ReactNode;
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
        "p-5 border border-zinc-800/90 bg-[#111114] rounded-xl",
        className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs text-zinc-400 font-medium">{title}</p>
          <h2 className="text-2xl font-semibold text-zinc-100 mt-1.5 tracking-tight">
            {value}
          </h2>
        </div>
        {icon && <div className="text-zinc-500 mt-0.5">{icon}</div>}
      </div>

      {(subtitle || change) && (
        <div className="mt-2.5 flex items-center gap-2 text-xs">
          {change && (
            <span
              className={cn(
                "inline-flex items-center font-medium",
                trend === "up"
                  ? "text-emerald-400"
                  : trend === "down"
                  ? "text-rose-400"
                  : "text-zinc-400"
              )}
            >
              {trend === "up" && <TrendingUp className="w-3 h-3 mr-1" />}
              {trend === "down" && <TrendingDown className="w-3 h-3 mr-1" />}
              {change}
            </span>
          )}
          {subtitle && <span className="text-zinc-500">{subtitle}</span>}
        </div>
      )}
    </div>
  );
}
