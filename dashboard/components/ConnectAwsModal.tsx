"use client";

import React, { useState, useEffect } from "react";
import { X, Cloud, CheckCircle2, Loader2, ChevronDown, ChevronRight, AlertCircle } from "lucide-react";
import { useAuth } from "./AuthContext";

interface ConnectAwsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ConnectAwsModal({ isOpen, onClose }: ConnectAwsModalProps) {
  const { awsConnection, connectAndScanAws } = useAuth();

  const [accountId, setAccountId] = useState("");
  const [accountName, setAccountName] = useState("");
  const [authMethod, setAuthMethod] = useState<"role" | "keys">("keys");
  const [roleArn, setRoleArn] = useState("");
  const [accessKeyId, setAccessKeyId] = useState("");
  const [secretAccessKey, setSecretAccessKey] = useState("");
  const [region, setRegion] = useState("us-east-1");
  const [aiEngine, setAiEngine] = useState<"bedrock" | "gemini">("bedrock");
  const [azureDbUrl, setAzureDbUrl] = useState("");
  const [showAdvancedDb, setShowAdvancedDb] = useState(false);

  const [isTestingDb, setIsTestingDb] = useState(false);
  const [dbStatus, setDbStatus] = useState<"idle" | "success" | "error">("idle");
  const [dbMessage, setDbMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setAccountId(
      awsConnection?.accountId && awsConnection.accountId !== "128949014901"
        ? awsConnection.accountId
        : ""
    );
    setAccountName(awsConnection?.accountName || "");
    setAuthMethod(awsConnection?.roleArn ? "role" : "keys");
    setRoleArn(awsConnection?.roleArn || "");
    setAccessKeyId("");
    setSecretAccessKey("");
    setRegion(awsConnection?.region || "us-east-1");
    setAiEngine(awsConnection?.aiEngine || "bedrock");
    setAzureDbUrl(awsConnection?.azureDbUrl || "");
    setScanError(null);
  }, [isOpen, awsConnection]);

  if (!isOpen) return null;

  const handleTestAzureConnection = async () => {
    setIsTestingDb(true);
    setDbStatus("idle");
    setDbMessage(null);
    try {
      const res = await fetch("/api/db/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connectionString: azureDbUrl }),
      });
      const data = (await res.json()) as { ok?: boolean; latencyMs?: number; error?: string };
      if (res.ok && data.ok) {
        setDbStatus("success");
        setDbMessage(`Verified (${data.latencyMs}ms)`);
      } else {
        setDbStatus("error");
        setDbMessage(data.error || "Connection failed");
      }
    } catch {
      setDbStatus("error");
      setDbMessage("Could not reach connection tester.");
    } finally {
      setIsTestingDb(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setScanError(null);

    if (authMethod === "keys" && (!accessKeyId.trim() || !secretAccessKey.trim())) {
      setScanError("Enter both your AWS Access Key ID and Secret Access Key.");
      return;
    }
    if (authMethod === "role" && !roleArn.trim()) {
      setScanError("Enter your IAM Role ARN or switch to Access Keys.");
      return;
    }

    setIsSaving(true);
    try {
      await connectAndScanAws({
        authMethod,
        accessKeyId: authMethod === "keys" ? accessKeyId.trim() : undefined,
        secretAccessKey: authMethod === "keys" ? secretAccessKey.trim() : undefined,
        roleArn: authMethod === "role" ? roleArn.trim() : undefined,
        region,
        aiEngine,
        accountName: accountName.trim() || undefined,
        azureDbUrl: azureDbUrl.trim() || undefined,
      });
      setSecretAccessKey("");
      onClose();
    } catch (err: unknown) {
      setScanError(err instanceof Error ? err.message : "Failed to connect to AWS.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in">
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto border border-zinc-800 bg-[#111114] rounded-2xl shadow-2xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-zinc-800/80">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-200">
              <Cloud className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-zinc-100">Connect AWS Account</h3>
              <p className="text-xs text-zinc-400">Read-only access to scan for unused resources</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Account Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-zinc-300 font-medium block">Account Name</label>
              <input
                type="text"
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                placeholder="e.g. Production AWS"
                className="w-full glass-input"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-zinc-300 font-medium block">AWS Account ID</label>
              <input
                type="text"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                placeholder="12-digit ID (optional)"
                className="w-full glass-input font-mono"
              />
            </div>
          </div>

          {/* Auth Method Toggle */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-zinc-300 font-medium">Read-Only Credentials</label>
              <div className="inline-flex bg-zinc-900 p-0.5 rounded-lg border border-zinc-800">
                <button
                  type="button"
                  onClick={() => setAuthMethod("role")}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    authMethod === "role" ? "bg-zinc-800 text-zinc-100" : "text-zinc-400"
                  }`}
                >
                  IAM Role
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMethod("keys")}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    authMethod === "keys" ? "bg-zinc-800 text-zinc-100" : "text-zinc-400"
                  }`}
                >
                  Access Keys
                </button>
              </div>
            </div>

            {authMethod === "role" ? (
              <input
                type="text"
                value={roleArn}
                onChange={(e) => setRoleArn(e.target.value)}
                placeholder="arn:aws:iam::123456789012:role/CostPilotReadOnly"
                className="w-full glass-input font-mono"
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={accessKeyId}
                  onChange={(e) => setAccessKeyId(e.target.value)}
                  placeholder="Access Key ID"
                  className="w-full glass-input font-mono"
                />
                <input
                  type="password"
                  value={secretAccessKey}
                  onChange={(e) => setSecretAccessKey(e.target.value)}
                  placeholder="Secret Access Key"
                  className="w-full glass-input font-mono"
                />
              </div>
            )}
          </div>

          {/* Region + AI Engine */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-zinc-300 font-medium block">Primary Region</label>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="w-full glass-input bg-[#09090b]"
              >
                <option value="us-east-1">us-east-1 (N. Virginia)</option>
                <option value="us-east-2">us-east-2 (Ohio)</option>
                <option value="us-west-2">us-west-2 (Oregon)</option>
                <option value="ap-south-1">ap-south-1 (Mumbai)</option>
                <option value="ap-southeast-1">ap-southeast-1 (Singapore)</option>
                <option value="eu-west-1">eu-west-1 (Ireland)</option>
                <option value="eu-central-1">eu-central-1 (Frankfurt)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-zinc-300 font-medium block">AI Analyzer</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAiEngine("bedrock")}
                  className={`py-2 px-3 rounded-lg border text-xs font-medium transition-colors ${
                    aiEngine === "bedrock"
                      ? "bg-zinc-800 border-zinc-600 text-zinc-100"
                      : "bg-zinc-900/50 border-zinc-800 text-zinc-400"
                  }`}
                >
                  Bedrock
                </button>
                <button
                  type="button"
                  onClick={() => setAiEngine("gemini")}
                  className={`py-2 px-3 rounded-lg border text-xs font-medium transition-colors ${
                    aiEngine === "gemini"
                      ? "bg-zinc-800 border-zinc-600 text-zinc-100"
                      : "bg-zinc-900/50 border-zinc-800 text-zinc-400"
                  }`}
                >
                  Gemini
                </button>
              </div>
            </div>
          </div>

          {/* Collapsible External DB */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowAdvancedDb(!showAdvancedDb)}
              className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              {showAdvancedDb ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
              <span>Optional: Connect PostgreSQL / Azure Data Studio</span>
            </button>

            {showAdvancedDb && (
              <div className="mt-3 p-3.5 rounded-xl bg-zinc-900/50 border border-zinc-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-zinc-400">Connection String</span>
                  {dbStatus === "success" && dbMessage && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                      <CheckCircle2 className="w-3 h-3" /> {dbMessage}
                    </span>
                  )}
                  {dbStatus === "error" && dbMessage && (
                    <span className="text-[11px] text-rose-400 truncate max-w-[220px]">
                      {dbMessage}
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={azureDbUrl}
                    onChange={(e) => setAzureDbUrl(e.target.value)}
                    placeholder="postgresql://user:pass@server.postgres.database.azure.com:5432/costpilot"
                    className="w-full glass-input font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={handleTestAzureConnection}
                    disabled={isTestingDb}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium shrink-0"
                  >
                    {isTestingDb ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Test"}
                  </button>
                </div>
              </div>
            )}
          </div>

          {scanError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{scanError}</span>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800/80">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs text-zinc-400 hover:text-zinc-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium text-zinc-900 bg-zinc-100 hover:bg-white transition-colors disabled:opacity-50"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-600" />}
              <span>{isSaving ? "Scanning AWS..." : "Connect & Scan"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
