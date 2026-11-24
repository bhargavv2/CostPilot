"use client";

import { useState } from "react";
import { Info, X } from "lucide-react";
import { useAuth } from "./AuthContext";

export default function DemoBanner() {
  const { isSandboxMode, awsConnection, disconnectAws } = useAuth();
  const [dismissed, setDismissed] = useState(false);

  // Only show when the user is explicitly exploring sandbox demo data
  if (!isSandboxMode || dismissed || !awsConnection) return null;

  return (
    <div className="w-full px-4 sm:px-8 pt-2">
      <div className="mx-auto max-w-7xl">
        <div className="glass px-3.5 py-2 flex items-center justify-between text-xs text-zinc-300 border border-zinc-800 bg-zinc-900/80 rounded-lg">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-zinc-400 shrink-0" />
            <span>
              <strong className="text-zinc-100 font-medium">Sandbox Exploration Mode:</strong> Viewing verified sample AWS waste findings. Ready for production?{" "}
              <button
                onClick={() => disconnectAws()}
                className="underline hover:text-white font-medium ml-1"
              >
                Disconnect & plugin your real AWS account
              </button>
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
