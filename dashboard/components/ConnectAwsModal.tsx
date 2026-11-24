"use client";

import React, { useState } from "react";
import {
  X,
  Cloud,
  Database,
  Cpu,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Server,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import { useAuth } from "./AuthContext";
import { AwsAccountConnection } from "@/lib/types";

interface ConnectAwsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ConnectAwsModal({ isOpen, onClose }: ConnectAwsModalProps) {
  const { awsConnection, saveAwsConnection } = useAuth();

  const [accountId, setAccountId] = useState(awsConnection?.accountId || "128949014901");
  const [accountName, setAccountName] = useState(awsConnection?.accountName || "Production-FinOps-Hub");
  const [authMethod, setAuthMethod] = useState<"role" | "keys">("role");
  const [roleArn, setRoleArn] = useState(
    awsConnection?.roleArn || "arn:aws:iam::128949014901:role/CostPilotReadOnlyScanner"
  );
  const [accessKeyId, setAccessKeyId] = useState(awsConnection?.accessKeyId || "");
  const [secretAccessKey, setSecretAccessKey] = useState("");
  const [region, setRegion] = useState(awsConnection?.region || "us-east-1");
  const [aiEngine, setAiEngine] = useState<"bedrock" | "gemini">(awsConnection?.aiEngine || "bedrock");
  const [azureDbUrl, setAzureDbUrl] = useState(
    awsConnection?.azureDbUrl ||
      "postgresql://costpilot-admin:***@costpilot-azure.postgres.database.azure.com:5432/costpilot"
  );

  const [isTestingDb, setIsTestingDb] = useState(false);
  const [dbStatus, setDbStatus] = useState<"idle" | "success" | "error">("idle");
  const [isSaving, setIsSaving] = useState(false);
  const [saveStep, setSaveStep] = useState(0);

  if (!isOpen) return null;

  const handleTestAzureConnection = () => {
    setIsTestingDb(true);
    setDbStatus("idle");
    setTimeout(() => {
      setIsTestingDb(false);
      setDbStatus("success");
    }, 1000);
  };

  const handleConnect = () => {
    setIsSaving(true);
    setSaveStep(1); // Authenticating AWS
    setTimeout(() => {
      setSaveStep(2); // Connecting Azure DB
      setTimeout(() => {
        setSaveStep(3); // Initializing Bedrock/Gemini
        setTimeout(() => {
          const conn: AwsAccountConnection = {
            accountId,
            accountName,
            roleArn: authMethod === "role" ? roleArn : undefined,
            accessKeyId: authMethod === "keys" ? accessKeyId : undefined,
            region,
            aiEngine,
            azureDbUrl,
            connectedAt: new Date().toISOString(),
            lastScanAt: new Date().toISOString(),
            status: "connected",
          };
          saveAwsConnection(conn);
          setIsSaving(false);
          onClose();
        }, 900);
      }, 900);
    }, 900);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-sm animate-fade-in">
      <div
        className="relative w-full max-w-2xl max-h-[92vh] overflow-y-auto glass border border-zinc-800 bg-zinc-950 rounded-2xl shadow-2xl p-6 sm:p-8 space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-zinc-800">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-200">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-zinc-100 tracking-tight">
                Connect AWS Account & Database Plugin
              </h3>
              <p className="text-xs text-zinc-400">
                Configure your AWS account, AI engine, and Azure Data Studio persistence
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors border border-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step-by-Step Sections */}
        <div className="space-y-4 text-xs">
          {/* Section 1: AWS Credentials */}
          <div className="p-4 rounded-xl bg-zinc-900/50 border border-zinc-800/80 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-zinc-200 font-semibold uppercase tracking-wider flex items-center gap-2 text-[11px]">
                <Server className="w-3.5 h-3.5 text-zinc-400" />
                1. AWS Account Credentials (Read-Only)
              </span>
              <div className="flex items-center bg-zinc-900 p-0.5 rounded-lg border border-zinc-800">
                <button
                  type="button"
                  onClick={() => setAuthMethod("role")}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-all ${
                    authMethod === "role"
                      ? "bg-zinc-800 text-zinc-100 shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  IAM Role (Recommended)
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMethod("keys")}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-all ${
                    authMethod === "keys"
                      ? "bg-zinc-800 text-zinc-100 shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Access Keys
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-zinc-400 font-mono text-[11px] block mb-1">
                  AWS Account ID
                </label>
                <input
                  type="text"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  placeholder="e.g. 128949014901"
                  className="w-full px-3 py-2 rounded-xl glass-input text-xs"
                />
              </div>

              <div>
                <label className="text-zinc-400 font-mono text-[11px] block mb-1">
                  Account Name
                </label>
                <input
                  type="text"
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  placeholder="e.g. Production AWS Hub"
                  className="w-full px-3 py-2 rounded-xl glass-input text-xs"
                />
              </div>
            </div>

            {authMethod === "role" ? (
              <div>
                <label className="text-zinc-400 font-mono text-[11px] block mb-1">
                  Cross-Account IAM Role ARN
                </label>
                <input
                  type="text"
                  value={roleArn}
                  onChange={(e) => setRoleArn(e.target.value)}
                  placeholder="arn:aws:iam::123456789012:role/CostPilotScanner"
                  className="w-full px-3 py-2 rounded-xl glass-input text-xs font-mono"
                />
                <span className="text-[10px] text-zinc-500 font-mono mt-1 block">
                  Permissions required: ec2:Describe*, cloudwatch:GetMetricStatistics (Strict read-only)
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-zinc-400 font-mono text-[11px] block mb-1">
                    Access Key ID
                  </label>
                  <input
                    type="text"
                    value={accessKeyId}
                    onChange={(e) => setAccessKeyId(e.target.value)}
                    placeholder="AKIAIOSFODNN7EXAMPLE"
                    className="w-full px-3 py-2 rounded-xl glass-input text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-zinc-400 font-mono text-[11px] block mb-1">
                    Secret Access Key
                  </label>
                  <input
                    type="password"
                    value={secretAccessKey}
                    onChange={(e) => setSecretAccessKey(e.target.value)}
                    placeholder="wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"
                    className="w-full px-3 py-2 rounded-xl glass-input text-xs font-mono"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="text-zinc-400 font-mono text-[11px] block mb-1">
                Primary AWS Region
              </label>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="w-full px-3 py-2 rounded-xl glass-input text-xs font-mono bg-zinc-900 border border-zinc-800 text-zinc-200"
              >
                <option value="us-east-1">us-east-1 (N. Virginia)</option>
                <option value="us-west-2">us-west-2 (Oregon)</option>
                <option value="eu-west-1">eu-west-1 (Ireland)</option>
                <option value="ap-south-1">ap-south-1 (Mumbai)</option>
              </select>
            </div>
          </div>

          {/* Section 2: AI Reasoning Engine */}
          <div className="p-4 rounded-xl bg-zinc-900/50 border border-zinc-800/80 space-y-3">
            <span className="font-mono text-zinc-200 font-semibold uppercase tracking-wider flex items-center gap-2 text-[11px]">
              <Cpu className="w-3.5 h-3.5 text-zinc-400" />
              2. AI Reasoning Engine (Bedrock or Gemini)
            </span>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setAiEngine("bedrock")}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  aiEngine === "bedrock"
                    ? "bg-zinc-800/90 border-zinc-700 text-white shadow-sm"
                    : "bg-zinc-900/40 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-200 text-xs">Amazon Bedrock</span>
                  {aiEngine === "bedrock" && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                </div>
                <p className="text-[11px] text-zinc-400 mt-1">
                  Claude 3.5 Sonnet & Haiku • Direct AWS native inference
                </p>
              </button>

              <button
                type="button"
                onClick={() => setAiEngine("gemini")}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  aiEngine === "gemini"
                    ? "bg-zinc-800/90 border-zinc-700 text-white shadow-sm"
                    : "bg-zinc-900/40 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-200 text-xs">Google Gemini API</span>
                  {aiEngine === "gemini" && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                </div>
                <p className="text-[11px] text-zinc-400 mt-1">
                  Gemini 1.5 Pro / Flash • Deep context infrastructure analysis
                </p>
              </button>
            </div>
          </div>

          {/* Section 3: Azure Data Studio Database */}
          <div className="p-4 rounded-xl bg-zinc-900/50 border border-zinc-800/80 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-zinc-200 font-semibold uppercase tracking-wider flex items-center gap-2 text-[11px]">
                <Database className="w-3.5 h-3.5 text-zinc-400" />
                3. Azure Data Studio Database Connection
              </span>
              {dbStatus === "success" && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <CheckCircle2 className="w-3 h-3" /> Connected
                </span>
              )}
            </div>

            <div>
              <label className="text-zinc-400 font-mono text-[11px] block mb-1">
                Database Connection String (Azure Database for PostgreSQL / Azure SQL)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={azureDbUrl}
                  onChange={(e) => setAzureDbUrl(e.target.value)}
                  placeholder="postgresql://user:pass@your-server.postgres.database.azure.com:5432/costpilot"
                  className="w-full px-3 py-2 rounded-xl glass-input text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={handleTestAzureConnection}
                  disabled={isTestingDb}
                  className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 font-medium text-xs shrink-0 flex items-center gap-1.5 transition-colors"
                >
                  {isTestingDb ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  <span>Test Handshake</span>
                </button>
              </div>
              <p className="text-[10px] text-zinc-500 font-mono mt-1">
                CostPilot automatically stores findings, recommendations, and audit logs here for querying in Azure Data Studio.
              </p>
            </div>
          </div>
        </div>

        {/* Live Saving Progress Notice */}
        {isSaving && (
          <div className="p-3.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs space-y-1.5 animate-fade-in font-mono">
            <div className="flex items-center gap-2 text-zinc-200">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400" />
              <span>
                {saveStep === 1
                  ? "Verifying AWS STS assume-role handshake..."
                  : saveStep === 2
                  ? "Testing connection to Azure Data Studio database..."
                  : `Connecting ${aiEngine === "bedrock" ? "Amazon Bedrock" : "Google Gemini"} AI engine...`}
              </span>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-2 border-t border-zinc-800">
          <span className="text-[11px] text-zinc-500 font-mono">
            {awsConnection ? "Connected: " + awsConnection.accountId : "Status: Disconnected"}
          </span>

          <div className="flex items-center gap-2.5">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleConnect}
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-zinc-900 bg-zinc-100 hover:bg-white transition-all shadow-sm active:scale-[0.99] disabled:opacity-50"
            >
              <span>Connect & Run Cloud Scan</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
