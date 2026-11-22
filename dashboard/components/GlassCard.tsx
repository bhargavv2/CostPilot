import React from "react";
import { cn } from "@/lib/utils";

interface GlassCardProps {
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  hoverable?: boolean;
}

export default function GlassCard({
  title,
  subtitle,
  icon,
  children,
  className,
  hoverable = true,
}: GlassCardProps) {
  return (
    <div
      className={cn(
        "glass p-6 overflow-hidden relative",
        hoverable ? "hover:translate-y-[-2px] transition-transform duration-200" : "",
        className
      )}
    >
      {(title || icon) && (
        <div className="flex items-center justify-between pb-4 mb-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            {icon && <div className="text-cyan-400">{icon}</div>}
            <div>
              {title && <h3 className="text-sm font-semibold text-white tracking-wide">{title}</h3>}
              {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
            </div>
          </div>
        </div>
      )}
      {children}
    </div>
  );
}
