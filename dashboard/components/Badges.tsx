import React from "react";
import {
  Trash2,
  Minimize2,
  Shield,
  HelpCircle,
  ShieldCheck,
  AlertTriangle,
  AlertOctagon,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface ActionBadgeProps {
  action: "delete" | "resize" | "ignore" | string;
  className?: string;
}

export function ActionBadge({ action, className }: ActionBadgeProps) {
  switch (action) {
    case "delete":
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium bg-rose-500/10 text-rose-400 border-rose-500/20",
            className
          )}
        >
          <Trash2 className="w-3 h-3 text-rose-400" />
          Delete Block
        </span>
      );
    case "resize":
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium bg-zinc-800 text-zinc-200 border-zinc-700",
            className
          )}
        >
          <Minimize2 className="w-3 h-3 text-zinc-400" />
          Resize Type
        </span>
      );
    case "ignore":
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium bg-zinc-900 text-zinc-400 border-zinc-800",
            className
          )}
        >
          <Shield className="w-3 h-3 text-zinc-500" />
          Guardrail Ignore
        </span>
      );
    default:
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium bg-zinc-900 text-zinc-300 border-zinc-800",
            className
          )}
        >
          <HelpCircle className="w-3 h-3" />
          {action}
        </span>
      );
  }
}

interface RiskBadgeProps {
  level: "low" | "medium" | "high";
  className?: string;
}

export function RiskBadge({ level, className }: RiskBadgeProps) {
  const configs = {
    low: {
      label: "Low Risk",
      icon: ShieldCheck,
      classes: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
    },
    medium: {
      label: "Medium Risk",
      icon: AlertTriangle,
      classes: "bg-amber-500/10 text-amber-400 border-amber-500/20",
    },
    high: {
      label: "High Risk",
      icon: AlertOctagon,
      classes: "bg-rose-500/10 text-rose-400 border-rose-500/20",
    },
  };

  const config = configs[level] || configs.low;
  const Icon = config.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium tracking-wide",
        config.classes,
        className
      )}
    >
      <Icon className="w-3 h-3" />
      {config.label}
    </span>
  );
}
