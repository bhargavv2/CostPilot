import React from "react";
import { ShieldCheck, AlertTriangle, AlertOctagon } from "lucide-react";
import { cn } from "@/lib/utils";

interface RiskBadgeProps {
  level: "low" | "medium" | "high";
  className?: string;
}

export default function RiskBadge({ level, className }: RiskBadgeProps) {
  const configs = {
    low: {
      label: "Low Risk",
      icon: ShieldCheck,
      classes: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    },
    medium: {
      label: "Medium Risk",
      icon: AlertTriangle,
      classes: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    },
    high: {
      label: "High Risk",
      icon: AlertOctagon,
      classes: "bg-rose-500/15 text-rose-400 border-rose-500/30",
    },
  };

  const config = configs[level] || configs.low;
  const Icon = config.icon;

  return (
    <span
      className={cn(
        "glass-pill inline-flex items-center gap-1.5 border text-[11px] font-semibold tracking-wide",
        config.classes,
        className
      )}
    >
      <Icon className="w-3.5 h-3.5" />
      {config.label}
    </span>
  );
}
