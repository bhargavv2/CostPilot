"use client";

import React, { useState } from "react";
import { X, Cloud, CheckCircle2, Loader2, ChevronDown, ChevronRight } from "lucide-react";
import { useAuth } from "./AuthContext";
import { AwsAccountConnection } from "@/lib/types";

interface ConnectAwsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ConnectAwsModal({ isOpen, onClose }: ConnectAwsModalProps) {
  const { awsConnection, saveAwsConnection } = useAuth();

  const [accountId, setAccountId] = useState(awsConnection?.accountId || "");
  const [accountName, setAccountName] = useState(awsConnection?.accountName || "");
  const [authMethod, setAuthMethod] = useState<"role" | "keys">("role");
  const [roleArn, setRoleArn] = useState(awsConnection?.roleArn || "");
  const [accessKeyId, setAccessKeyId] = useState(awsConnection?.accessKeyId || "");
  const [secretAccessKey, setSecretAccessKey] = useState("");
  const [region, setRegion] = useState(awsConnection?.region || "us-east-1");
  const [aiEngine, setAiEngine] = useState<"bedrock" | "gemini">(awsConnection?.aiEngine || "bedrock");
  const [azureDbUrl, setAzureDbUrl] = useState(awsConnection?.azureDbUrl || "");
  const [showAdvancedDb, setShowAdvancedDb] = useState(false);

  const [isTestingDb, setIsTestingDb] = useState(false);
  const [dbStatus, setDbStatus] = useState<"idle" | "success">("idle");
  const [isSaving, setIsSaving] = useState(false);

  if (!isOpen) return null;

  const handleTestAzureConnection = () => {
    setIsTestingDb(true);
    setDbStatus("idle");
    setTimeout(() => {
      setIsTestingDb(false);
      setDbStatus("success");
    }, 600);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);

    setTimeout(() => {
      const conn: AwsAccountConnection = {
        accountId: accountId.trim() || "128949014901",
        accountName: accountName.trim() || "AWS Production",
        roleArn: authMethod === "role" ? roleArn.trim() || undefined : undefined,
        accessKeyId: authMethod === "keys" ? accessKeyId.trim() || undefined : undefined,
        region,
        aiEngine,
        azureDbUrl: azureDbUrl.trim() || undefined,
        connectedAt: new Date().toISOString(),
        lastScanAt: new Date().toISOString(),
        status: "connected",
      };
      saveAwsConnection(conn);
      setIsSaving(false);
      onClose();
    }, 800);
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
                <option value="us-west-2">us-west-2 (Oregon)</option>
                <option value="eu-west-1">eu-west-1 (Ireland)</option>
                <option value="ap-south-1">ap-south-1 (Mumbai)</option>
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
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-zinc-400">Connection String</span>
                  {dbStatus === "success" && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                      <CheckCircle2 className="w-3 h-3" /> Verified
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
              <span>{isSaving ? "Connecting..." : "Connect & Scan"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
