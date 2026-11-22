"use client";

import { useState } from "react";
import { Info, X } from "lucide-react";

export default function DemoBanner() {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <div className="w-full px-4 sm:px-8 pt-1">
      <div className="mx-auto max-w-7xl">
        <div className="glass px-4 py-2 flex items-center justify-between text-xs text-slate-300 border border-indigo-500/20 bg-indigo-950/30">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>
              <strong className="text-white font-semibold">Demo & Simulation Mode Active:</strong> Showing real-world scanned patterns and verified savings. AWS teardown has preserved this live audit trail for recruiters.
            </span>
          </div>
          <button
            onClick={() => setDismissed(true)}
            className="p-1 hover:text-white transition-colors"
            aria-label="Dismiss banner"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
