import React from "react";
import { Trash2, Minimize2, Shield, HelpCircle } from "lucide-react";
import { cn } from "@/lib/utils";

interface ActionBadgeProps {
  action: "delete" | "resize" | "ignore" | string;
  className?: string;
}

export default function ActionBadge({ action, className }: ActionBadgeProps) {
  switch (action) {
    case "delete":
      return (
        <span
          className={cn(
            "glass-pill inline-flex items-center gap-1.5 border text-[11px] font-semibold bg-rose-500/15 text-rose-300 border-rose-500/30",
            className
          )}
        >
          <Trash2 className="w-3.5 h-3.5 text-rose-400" />
          Delete Block
        </span>
      );
    case "resize":
      return (
        <span
          className={cn(
            "glass-pill inline-flex items-center gap-1.5 border text-[11px] font-semibold bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
            className
          )}
        >
          <Minimize2 className="w-3.5 h-3.5 text-cyan-400" />
          Resize Type
        </span>
      );
    case "ignore":
      return (
        <span
          className={cn(
            "glass-pill inline-flex items-center gap-1.5 border text-[11px] font-semibold bg-slate-500/15 text-slate-300 border-slate-500/30",
            className
          )}
        >
          <Shield className="w-3.5 h-3.5 text-slate-400" />
          Guardrail Ignore
        </span>
      );
    default:
      return (
        <span
          className={cn(
            "glass-pill inline-flex items-center gap-1.5 border text-[11px] font-semibold bg-white/10 text-white border-white/20",
            className
          )}
        >
          <HelpCircle className="w-3.5 h-3.5" />
          {action}
        </span>
      );
  }
}
