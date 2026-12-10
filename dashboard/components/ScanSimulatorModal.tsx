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
  Server,
  AlertCircle,
} from "lucide-react";
import { useAuth } from "./AuthContext";
import { formatCurrency } from "@/lib/utils";
import { LiveScanResult } from "@/lib/types";

interface ScanSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenConnect?: () => void;
}

export default function ScanSimulatorModal({
  isOpen,
  onClose,
  onOpenConnect,
}: ScanSimulatorModalProps) {
  const { awsConnection, liveScan, isSandboxMode, hasSessionCredentials, runLiveScan } = useAuth();
  const [currentStep, setCurrentStep] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [latestResult, setLatestResult] = useState<LiveScanResult | null>(null);

  const steps = [
    {
      label: "Authenticating with AWS STS",
      detail: awsConnection
        ? `Verifying credentials for AWS Account #${awsConnection.accountId}`
        : "Verifying read-only AWS identity",
      icon: Server,
    },
    {
      label: "Scanning EC2, EBS, Elastic IPs & RDS",
      detail: "Discovering active resources and 14-day CloudWatch CPU metrics across regions",
      icon: Terminal,
    },
    {
      label: "Fetching AWS Cost Explorer & AI Assessment",
      detail: `Evaluating utilization with ${awsConnection?.aiEngine === "gemini" ? "Gemini" : "Amazon Bedrock"} & FinOps rules`,
      icon: Cpu,
    },
    {
      label: "Applying Safety Guardrails",
      detail: "Respecting protected tags and preventing destructive changes",
      icon: ShieldCheck,
    },
    {
      label: "Generating Terraform Change Previews",
      detail: "Matching exact tf_address blocks and generating safe pull request diffs",
      icon: GitPullRequest,
    },
  ];

  useEffect(() => {
    if (!isOpen) {
      setErrorMsg(null);
      setCompleted(false);
      setCurrentStep(0);
    }
  }, [isOpen]);

  // Sandbox mode simulated stepper
  useEffect(() => {
    if (!isRunning || !isSandboxMode) return;
    if (currentStep < steps.length) {
      const timer = setTimeout(() => setCurrentStep((prev) => prev + 1), 650);
      return () => clearTimeout(timer);
    } else {
      setIsRunning(false);
      setCompleted(true);
    }
  }, [isRunning, isSandboxMode, currentStep, steps.length]);

  const startScan = async () => {
    setErrorMsg(null);
    setCompleted(false);

    if (isSandboxMode) {
      setCurrentStep(0);
      setIsRunning(true);
      return;
    }

    if (!hasSessionCredentials) {
      setErrorMsg("Your AWS secret key isn’t kept after a page reload. Re-enter credentials in AWS Settings to run a fresh scan.");
      return;
    }

    setIsRunning(true);
    setCurrentStep(1);
    const ticker = setInterval(() => {
      setCurrentStep((prev) => (prev < steps.length - 1 ? prev + 1 : prev));
    }, 600);

    try {
      const result = await runLiveScan();
      setLatestResult(result);
      setCurrentStep(steps.length);
      setCompleted(true);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Live AWS scan failed.");
    } finally {
      clearInterval(ticker);
      setIsRunning(false);
    }
  };

  if (!isOpen) return null;

  const summaryScan = latestResult || liveScan;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/75 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl border border-zinc-800 bg-[#111114] rounded-2xl shadow-2xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-zinc-800/80">
          <div>
            <h3 className="text-base font-semibold text-zinc-100">
              {isSandboxMode ? "Sample Cost Scan Simulation" : "Run Live AWS Cost Scan"}
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Checks active AWS regions, CloudWatch CPU, billing spend, and Terraform fixes
            </p>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 transition-colors"
            aria-label="Close scanner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Progress List */}
        <div className="space-y-2">
          {steps.map((step, idx) => {
            const Icon = step.icon;
            const isPast = completed || idx < currentStep;
            const isCurrent = idx === currentStep && isRunning;

            return (
              <div
                key={idx}
                className={`p-3 rounded-xl border transition-all duration-200 flex items-start gap-3 ${
                  isCurrent
                    ? "bg-zinc-900/90 border-zinc-700"
                    : isPast
                    ? "bg-zinc-900/40 border-zinc-800/80"
                    : "bg-transparent border-zinc-900 opacity-55"
                }`}
              >
                <div
                  className={`p-1.5 rounded-lg border mt-0.5 shrink-0 ${
                    isPast
                      ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                      : isCurrent
                      ? "bg-zinc-800 text-zinc-100 border-zinc-700"
                      : "bg-zinc-900 text-zinc-500 border-zinc-800"
                  }`}
                >
                  {isCurrent ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-200" />
                  ) : isPast ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Icon className="w-3.5 h-3.5" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p
                      className={`text-xs font-medium ${
                        isPast || isCurrent ? "text-zinc-100" : "text-zinc-400"
                      }`}
                    >
                      {step.label}
                    </p>
                    <span className="text-[11px] text-zinc-500 shrink-0">
                      Step {idx + 1}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500 mt-0.5 leading-relaxed">
                    {step.detail}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Error Alert */}
        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            {onOpenConnect && (
              <button
                type="button"
                onClick={onOpenConnect}
                className="px-2.5 py-1.5 rounded-lg bg-zinc-100 text-zinc-900 font-medium text-[11px] shrink-0 hover:bg-white"
              >
                Enter Keys
              </button>
            )}
          </div>
        )}

        {/* Completion Notice */}
        {completed && (
          <div className="p-3.5 rounded-xl bg-zinc-900/70 border border-zinc-800 flex items-center justify-between animate-fade-in">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <div>
                <p className="text-xs font-medium text-zinc-100">
                  {isSandboxMode ? "Demo Simulation Complete" : "Live Scan Complete"}
                </p>
                <p className="text-[11px] text-zinc-400">
                  {isSandboxMode
                    ? "Sample mode: 14 resources · $1,428.50/mo sample waste"
                    : summaryScan
                    ? `${summaryScan.inventorySummary.totalResources} resources checked across ${summaryScan.regionsScanned.length} regions · ${formatCurrency(summaryScan.stats.total_savings)}/mo savings found`
                    : "Scan finished."}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-colors"
            >
              Done
            </button>
          </div>
        )}

        {/* Control Footer */}
        <div className="flex items-center justify-between pt-2 border-t border-zinc-800/80">
          <span className="text-xs text-zinc-500">
            {isRunning
              ? `Running step ${currentStep + 1} of ${steps.length}...`
              : completed
              ? "Ready for review"
              : isSandboxMode
              ? "Sample preview mode"
              : "Read-only AWS scan"}
          </span>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              Close
            </button>

            {!isRunning && (
              <button
                onClick={startScan}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-all"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{completed ? "Run Again" : "Start Scan"}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
