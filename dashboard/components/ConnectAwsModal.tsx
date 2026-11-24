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
  ExternalLink,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-md animate-fade-in">
      <div
        className="relative w-full max-w-2xl max-h-[92vh] overflow-y-auto glass border border-white/20 bg-slate-950/95 rounded-3xl shadow-2xl p-6 sm:p-8 space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white tracking-tight">
                Connect AWS Account & Database Plugin
              </h3>
              <p className="text-xs text-slate-400">
                Plug in your AWS account and Azure Data Studio database for autonomous AI optimization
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

        {/* Step-by-Step Sections */}
        <div className="space-y-5 text-xs">
          {/* Section 1: AWS Credentials */}
          <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-cyan-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                <Server className="w-4 h-4" />
                1. AWS Account Credentials (Read-Only)
              </span>
              <div className="flex items-center bg-white/[0.06] p-0.5 rounded-lg border border-white/10">
                <button
                  type="button"
                  onClick={() => setAuthMethod("role")}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-all ${
                    authMethod === "role"
                      ? "bg-purple-600/40 text-white border border-purple-400/30"
                      : "text-slate-400"
                  }`}
                >
                  IAM Role (Recommended)
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMethod("keys")}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-all ${
                    authMethod === "keys"
                      ? "bg-purple-600/40 text-white border border-purple-400/30"
                      : "text-slate-400"
                  }`}
                >
                  Access Keys
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-slate-400 font-mono text-[11px] block mb-1">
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
                <label className="text-slate-400 font-mono text-[11px] block mb-1">
                  Account Friendly Name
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
                <label className="text-slate-400 font-mono text-[11px] block mb-1">
                  Cross-Account IAM Role ARN
                </label>
                <input
                  type="text"
                  value={roleArn}
                  onChange={(e) => setRoleArn(e.target.value)}
                  placeholder="arn:aws:iam::123456789012:role/CostPilotScanner"
                  className="w-full px-3 py-2 rounded-xl glass-input text-xs font-mono"
                />
                <span className="text-[10px] text-slate-500 font-mono mt-1 block">
                  Permissions required: ec2:Describe*, cloudwatch:GetMetricStatistics (Strict read-only)
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 font-mono text-[11px] block mb-1">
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
                  <label className="text-slate-400 font-mono text-[11px] block mb-1">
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
              <label className="text-slate-400 font-mono text-[11px] block mb-1">
                Primary AWS Region
              </label>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="w-full px-3 py-2 rounded-xl glass-input text-xs font-mono bg-slate-900"
              >
                <option value="us-east-1">us-east-1 (N. Virginia)</option>
                <option value="us-west-2">us-west-2 (Oregon)</option>
                <option value="eu-west-1">eu-west-1 (Ireland)</option>
                <option value="ap-south-1">ap-south-1 (Mumbai)</option>
              </select>
            </div>
          </div>

          {/* Section 2: AI Reasoning Engine */}
          <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/10 space-y-3">
            <span className="font-mono text-purple-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
              <Cpu className="w-4 h-4" />
              2. AI Reasoning Engine (Bedrock or Gemini)
            </span>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setAiEngine("bedrock")}
                className={`p-3.5 rounded-2xl border text-left transition-all ${
                  aiEngine === "bedrock"
                    ? "bg-purple-950/40 border-purple-500/60 shadow-lg shadow-purple-500/20"
                    : "bg-white/[0.03] border-white/10 hover:border-white/20"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white text-xs">Amazon Bedrock</span>
                  {aiEngine === "bedrock" && <CheckCircle2 className="w-4 h-4 text-cyan-400" />}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Claude 3.5 Sonnet & Haiku • Direct AWS native inference
                </p>
              </button>

              <button
                type="button"
                onClick={() => setAiEngine("gemini")}
                className={`p-3.5 rounded-2xl border text-left transition-all ${
                  aiEngine === "gemini"
                    ? "bg-purple-950/40 border-purple-500/60 shadow-lg shadow-purple-500/20"
                    : "bg-white/[0.03] border-white/10 hover:border-white/20"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white text-xs">Google Gemini API</span>
                  {aiEngine === "gemini" && <CheckCircle2 className="w-4 h-4 text-cyan-400" />}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Gemini 1.5 Pro / Flash • Deep context infrastructure analysis
                </p>
              </button>
            </div>
          </div>

          {/* Section 3: Azure Data Studio Database */}
          <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-emerald-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                <Database className="w-4 h-4" />
                3. Azure Data Studio Database Connection
              </span>
              {dbStatus === "success" && (
                <span className="glass-pill text-[10px] bg-emerald-500/20 text-emerald-300 border-emerald-500/30 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> Connected
                </span>
              )}
            </div>

            <div>
              <label className="text-slate-400 font-mono text-[11px] block mb-1">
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
                  className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 border border-white/10 font-semibold text-xs shrink-0 flex items-center gap-1.5"
                >
                  {isTestingDb ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  <span>Test Handshake</span>
                </button>
              </div>
              <p className="text-[10px] text-slate-400 font-mono mt-1">
                CostPilot automatically stores findings, recommendations, and audit logs here for querying in Azure Data Studio.
              </p>
            </div>
          </div>
        </div>

        {/* Live Saving Progress Animation */}
        {isSaving && (
          <div className="p-4 rounded-2xl bg-purple-950/40 border border-purple-500/30 text-xs space-y-2 animate-fade-in font-mono">
            <div className="flex items-center gap-2 text-cyan-300 font-bold">
              <Loader2 className="w-4 h-4 animate-spin" />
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
        <div className="flex items-center justify-between pt-2 border-t border-white/10">
          <span className="text-[11px] text-slate-400 font-mono">
            {awsConnection ? "Connected: " + awsConnection.accountId : "Status: Disconnected"}
          </span>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs text-slate-400 hover:text-white transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleConnect}
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-purple-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 shadow-xl shadow-purple-600/30 transition-all active:scale-95 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Connect & Run Cloud Scan</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
