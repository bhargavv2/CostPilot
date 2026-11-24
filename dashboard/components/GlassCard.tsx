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
