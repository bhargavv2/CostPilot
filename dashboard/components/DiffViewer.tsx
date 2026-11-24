"use client";

import React, { useState } from "react";
import { Copy, Check, Code2, Terminal } from "lucide-react";

interface DiffViewerProps {
  diff: string;
  planOutput?: string;
  title?: string;
}

export default function DiffViewer({ diff, planOutput, title }: DiffViewerProps) {
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<"diff" | "plan">("diff");

  const handleCopy = () => {
    navigator.clipboard.writeText(activeTab === "diff" ? diff : planOutput || "");
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const lines = diff.split("\n");

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-950 overflow-hidden shadow-sm">
      {/* Top Header Bar */}
      <div className="flex items-center justify-between px-3.5 py-2 bg-zinc-900 border-b border-zinc-800 text-xs">
        <div className="flex items-center gap-2">
          {planOutput && (
            <div className="flex items-center bg-zinc-950 p-0.5 rounded-lg border border-zinc-800">
              <button
                onClick={() => setActiveTab("diff")}
                className={`px-2.5 py-1 rounded-md font-mono text-[11px] font-medium transition-all flex items-center gap-1.5 ${
                  activeTab === "diff"
                    ? "bg-zinc-800 text-zinc-100 shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Code2 className="w-3.5 h-3.5 text-zinc-400" />
                Terraform Diff
              </button>
              <button
                onClick={() => setActiveTab("plan")}
                className={`px-2.5 py-1 rounded-md font-mono text-[11px] font-medium transition-all flex items-center gap-1.5 ${
                  activeTab === "plan"
                    ? "bg-zinc-800 text-zinc-100 shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Terminal className="w-3.5 h-3.5 text-zinc-400" />
                Plan Stdout
              </button>
            </div>
          )}
          {title && <span className="text-zinc-400 font-mono text-[11px] ml-1">{title}</span>}
        </div>

        <button
          onClick={handleCopy}
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] text-zinc-400 hover:text-zinc-200 bg-zinc-800 hover:bg-zinc-700 transition-colors border border-zinc-700/60"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>

      {/* Code Area */}
      <div className="p-4 font-mono text-xs overflow-x-auto max-h-72 scrollbar-thin bg-black/60">
        {activeTab === "diff" ? (
          <div className="space-y-0.5">
            {lines.map((line, idx) => {
              const isAddition = line.startsWith("+");
              const isDeletion = line.startsWith("-");
              const isHeader = line.startsWith("@") || line.startsWith("#");

              return (
                <div
                  key={idx}
                  className={`flex px-2 py-0.5 rounded ${
                    isAddition
                      ? "bg-emerald-500/10 text-emerald-300 font-medium"
                      : isDeletion
                      ? "bg-rose-500/10 text-rose-300 line-through opacity-80"
                      : isHeader
                      ? "text-zinc-400 font-medium"
                      : "text-zinc-300"
                  }`}
                >
                  <span className="w-8 select-none text-zinc-600 text-[10px] text-right pr-3">
                    {idx + 1}
                  </span>
                  <span className="whitespace-pre">{line}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <pre className="text-zinc-300 whitespace-pre font-mono text-xs">
            {planOutput}
          </pre>
        )}
      </div>
    </div>
  );
}
