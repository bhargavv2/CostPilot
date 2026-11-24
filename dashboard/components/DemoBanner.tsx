"use client";

import { useState } from "react";
import { Info, X } from "lucide-react";

export default function DemoBanner() {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <div className="w-full px-4 sm:px-8 pt-2">
      <div className="mx-auto max-w-7xl">
        <div className="glass px-3.5 py-2 flex items-center justify-between text-xs text-zinc-300 border border-zinc-800 bg-zinc-900/60 rounded-lg">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-zinc-400 shrink-0" />
            <span>
              <strong className="text-zinc-100 font-medium">Demo & Audit Mode Active:</strong> Scanned patterns and verified savings. Connect your AWS account via the &ldquo;Plugin AWS&rdquo; button above for live scans.
            </span>
          </div>
          <button
            onClick={() => setDismissed(true)}
            className="p-1 text-zinc-500 hover:text-zinc-300 transition-colors"
            aria-label="Dismiss banner"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
