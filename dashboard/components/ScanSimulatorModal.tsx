"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  Play,
  CheckCircle2,
  Cpu,
  ShieldCheck,
  GitPullRequest,
  Terminal,
  Loader2,
  Sparkles,
  Server,
  Database,
  ArrowRight,
} from "lucide-react";

interface ScanSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ScanSimulatorModal({
  isOpen,
  onClose,
}: ScanSimulatorModalProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [completed, setCompleted] = useState(false);

  const steps = [
    {
      label: "Authenticating with AWS STS",
      detail: "Assuming read-only IAM role arn:aws:iam::12894901:role/CostPilotReadOnlyScanner",
      icon: Server,
    },
    {
      label: "Querying CloudWatch & EC2 Telemetry",
      detail: "Gathering 14-day P95 CPU, network egress, and EBS attachment state across 142 resources",
      icon: Terminal,
    },
    {
      label: "Invoking Amazon Bedrock Claude 3 Haiku",
      detail: "Evaluating 14 flagged candidates with strict JSON schema and zero PII sanitization",
      icon: Cpu,
    },
    {
      label: "Enforcing Deterministic Guardrails",
      detail: "Hard code validation in Python: checking protected tags, minimum runtimes, and blast radius",
      icon: ShieldCheck,
    },
    {
      label: "Generating Deterministic Terraform Diff",
      detail: "AST code modification on terraform/main.tf matching exact tf_address tags",
      icon: GitPullRequest,
    },
    {
      label: "Synthesizing GitHub Pull Request & CI Verification",
      detail: "Executing terraform plan: 0 to add, 0 to change, 1 to destroy (-$248.20/mo)",
      icon: Sparkles,
    },
  ];

  const startScan = () => {
    setIsRunning(true);
    setCompleted(false);
    setCurrentStep(0);
  };

  useEffect(() => {
    if (!isRunning) return;

    if (currentStep < steps.length) {
      const timer = setTimeout(() => {
        setCurrentStep((prev) => prev + 1);
      }, 900);
      return () => clearTimeout(timer);
    } else {
      setIsRunning(false);
      setCompleted(true);
    }
  }, [isRunning, currentStep, steps.length]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-md animate-fade-in">
      <div
        className="relative w-full max-w-2xl glass border border-white/20 bg-slate-950/95 rounded-3xl shadow-2xl p-6 sm:p-8 space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
              <Sparkles className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white tracking-tight">
                Live Cloud Waste Scanner Simulation
              </h3>
              <p className="text-xs text-slate-400">
                Witness the full 6-step FinOps automation pipeline execute in real time
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Progress List */}
        <div className="space-y-3">
          {steps.map((step, idx) => {
            const Icon = step.icon;
            const isPast = idx < currentStep;
            const isCurrent = idx === currentStep && isRunning;
            const isPending = idx > currentStep && !completed;

            return (
              <div
                key={idx}
                className={`p-3.5 rounded-2xl border transition-all duration-300 flex items-start gap-3.5 ${
                  isCurrent
                    ? "bg-purple-950/30 border-purple-500/40 shadow-lg shadow-purple-500/10"
                    : isPast
                    ? "bg-emerald-950/20 border-emerald-500/30"
                    : "bg-white/[0.02] border-white/05 opacity-60"
                }`}
              >
                <div
                  className={`p-2 rounded-xl border mt-0.5 shrink-0 ${
                    isPast
                      ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30"
                      : isCurrent
                      ? "bg-purple-500/20 text-purple-300 border-purple-500/30 animate-pulse"
                      : "bg-white/[0.05] text-slate-500 border-white/10"
                  }`}
                >
                  {isCurrent ? (
                    <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                  ) : isPast ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Icon className="w-4 h-4" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <p
                      className={`text-xs font-semibold tracking-wide ${
                        isPast
                          ? "text-emerald-300"
                          : isCurrent
                          ? "text-white"
                          : "text-slate-400"
                      }`}
                    >
                      {step.label}
                    </p>
                    <span className="text-[10px] font-mono text-slate-500 uppercase">
                      Step 0{idx + 1}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed font-mono">
                    {step.detail}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Completion Notice */}
        {completed && (
          <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-500/30 flex items-center justify-between animate-fade-in">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <div>
                <p className="text-xs font-bold text-white">
                  Autonomous Scan & PR Generation Complete!
                </p>
                <p className="text-[11px] text-emerald-300/80 font-mono">
                  14 resources evaluated • $1,428.50/mo total waste verified • 0 guardrail violations
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-xl text-xs font-bold text-emerald-950 bg-emerald-400 hover:bg-emerald-300 transition-colors"
            >
              Done
            </button>
          </div>
        )}

        {/* Control Footer */}
        <div className="flex items-center justify-between pt-2 border-t border-white/10">
          <span className="text-xs text-slate-400 font-mono">
            {isRunning
              ? `Executing Step ${currentStep + 1} of ${steps.length}...`
              : completed
              ? "All operations verified in Postgres & GitHub"
              : "Ready to initiate scan"}
          </span>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs text-slate-400 hover:text-white transition-colors"
            >
              Cancel
            </button>

            {!isRunning && (
              <button
                onClick={startScan}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-purple-600 via-indigo-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 shadow-xl shadow-purple-600/30 transition-all"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{completed ? "Re-Run Scan" : "Start Live Scan"}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
