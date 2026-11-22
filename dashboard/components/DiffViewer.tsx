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
    <div className="rounded-2xl border border-white/10 bg-black/50 overflow-hidden shadow-2xl">
      {/* Top Header Bar */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-white/[0.04] border-b border-white/10 text-xs">
        <div className="flex items-center gap-2">
          {planOutput && (
            <div className="flex items-center bg-white/[0.06] p-0.5 rounded-lg border border-white/10">
              <button
                onClick={() => setActiveTab("diff")}
                className={`px-3 py-1 rounded-md font-mono text-[11px] font-medium transition-all flex items-center gap-1.5 ${
                  activeTab === "diff"
                    ? "bg-purple-600/40 text-white border border-purple-400/30"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Code2 className="w-3.5 h-3.5 text-cyan-400" />
                Terraform Diff
              </button>
              <button
                onClick={() => setActiveTab("plan")}
                className={`px-3 py-1 rounded-md font-mono text-[11px] font-medium transition-all flex items-center gap-1.5 ${
                  activeTab === "plan"
                    ? "bg-purple-600/40 text-white border border-purple-400/30"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Terminal className="w-3.5 h-3.5 text-purple-400" />
                Plan Stdout
              </button>
            </div>
          )}
          {title && <span className="text-slate-400 font-mono text-[11px] ml-2">{title}</span>}
        </div>

        <button
          onClick={handleCopy}
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] text-slate-300 hover:text-white bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 transition-colors"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? "Copied!" : "Copy"}</span>
        </button>
      </div>

      {/* Code Area */}
      <div className="p-4 font-mono text-xs overflow-x-auto max-h-72 scrollbar-thin">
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
                      ? "bg-emerald-500/15 text-emerald-300 font-semibold"
                      : isDeletion
                      ? "bg-rose-500/15 text-rose-300 line-through opacity-80"
                      : isHeader
                      ? "text-purple-300 font-semibold"
                      : "text-slate-300"
                  }`}
                >
                  <span className="w-8 select-none text-slate-600 text-[10px] text-right pr-3">
                    {idx + 1}
                  </span>
                  <span className="whitespace-pre">{line}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <pre className="text-slate-300 whitespace-pre font-mono text-xs">
            {planOutput}
          </pre>
        )}
      </div>
    </div>
  );
}
