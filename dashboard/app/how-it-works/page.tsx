import React from "react";
import {
  ShieldAlert,
  Terminal,
  Cpu,
  GitPullRequest,
  CheckCircle2,
  Lock,
  Layers,
  Sparkles,
  ArrowRight,
  Server,
  Database,
  Cloud,
  Check,
  X,
  Code2,
} from "lucide-react";
import { GlassCard } from "@/components/Cards";

export default function HowItWorksPage() {
  const steps = [
    {
      num: "01",
      title: "Tagged Resource Provisioning",
      tech: "Terraform CLI",
      desc: "Wasteful resources (idle EC2s, orphan EBS volumes, unassociated EIPs) are provisioned. Each carries an immutable tf_address tag.",
      icon: Cloud,
    },
    {
      num: "02",
      title: "Read-Only Cloud Scans",
      tech: "Boto3 Daemon",
      desc: "Scanner executes with read-only AWS IAM credentials. Gathers CloudWatch CPU statistics and EBS attachment states across all regions.",
      icon: Server,
    },
    {
      num: "03",
      title: "State & Metric Storage",
      tech: "PostgreSQL / Azure Data Studio",
      desc: "Scans, findings, and JSON metrics are stored in relational tables for analysis and querying in Azure Data Studio.",
      icon: Database,
    },
    {
      num: "04",
      title: "AI Analysis & Risk Verdict",
      tech: "Amazon Bedrock / Gemini API",
      desc: "Sensitive AWS ARNs are sanitized. The AI acts as an advisor returning structured JSON with action, risk level, and reasoning.",
      icon: Cpu,
    },
    {
      num: "05",
      title: "Deterministic Code Fixer",
      tech: "Deterministic Python AST",
      desc: "The LLM never generates code. Deterministic Python matches tf_address, comments out the block, and runs terraform validate.",
      icon: Terminal,
    },
    {
      num: "06",
      title: "Automated Pull Request",
      tech: "GitHub API",
      desc: "Creates an isolated branch and opens a PR with reasoning, risk level, plan diff, and rollback instructions.",
      icon: GitPullRequest,
    },
    {
      num: "07",
      title: "CI/CD Plan & Apply",
      tech: "GitHub Actions",
      desc: "PR comment shows automated terraform plan. Upon human approval and merge, terraform apply runs and updates the database.",
      icon: CheckCircle2,
    },
    {
      num: "08",
      title: "Clean FinOps Dashboard",
      tech: "Next.js 14 App Router",
      desc: "Minimalist dashboard queries PostgreSQL / Azure DB. Demonstrates audited savings and features zero-cost demo fallback.",
      icon: Sparkles,
    },
  ];

  const comparison = [
    {
      feature: "Remediation Mechanism",
      traditional: "Destructive CLI commands (aws ec2 terminate-instances)",
      costpilot: "Deterministic Terraform Pull Requests with human merge gate",
    },
    {
      feature: "State Management",
      traditional: "Creates immediate cloud drift against Terraform state",
      costpilot: "GitOps native — Terraform remains single source of truth",
    },
    {
      feature: "AI Role",
      traditional: "LLM prompted to generate shell scripts or raw HCL",
      costpilot: "LLM evaluates risk; deterministic code performs file edits",
    },
    {
      feature: "Rollback Mechanism",
      traditional: "Manual disaster recovery / complex restores",
      costpilot: "Single git revert triggers automatic reprovisioning",
    },
    {
      feature: "Security Permissions",
      traditional: "Scanner daemon holds full AWS admin write access",
      costpilot: "Scanner holds read-only IAM; only CI/CD can write",
    },
  ];

  const interviewTalkingPoints = [
    {
      q: "Why not let the LLM directly execute AWS CLI commands to terminate instances?",
      a: "Direct execution by LLMs creates hallucination hazards, lack of auditability, and bypasses GitOps. By routing changes through Terraform PRs, every deletion is version-controlled, plan-verified, and requires human peer review before terraform apply executes.",
    },
    {
      q: "How does the system map a runtime AWS resource back to its Terraform code block?",
      a: "Every resource carries a tf_address tag (e.g. aws_instance.idle_1). The scanner captures this tag from AWS API responses, stores it in PostgreSQL, and passes it to the fixer which deterministically edits the exact HCL block without guesswork.",
    },
    {
      q: "What prevents the AI from deleting production databases or IAM roles?",
      a: "Guardrails are implemented in deterministic Python code, never trusted to LLM system prompts. Our code enforces a strict allow-list (only EC2, EBS, and EIP), forbids any IAM/Secrets/State resources, respects protected=true tags, and blocks resources with CPU activity >10%.",
    },
    {
      q: "How does CostPilot maintain zero ongoing AWS cost for portfolio demonstration?",
      a: "After completing the demo and capturing the scan findings in PostgreSQL, all AWS resources are destroyed via terraform destroy. The dashboard gracefully switches to cached database records and demo data fallback, allowing reviewers to explore the live dashboard at zero AWS cost.",
    },
  ];

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Title */}
      <div className="max-w-4xl space-y-2">
        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md text-xs font-mono font-medium bg-zinc-900 text-zinc-300 border border-zinc-800">
          <Layers className="w-3.5 h-3.5 text-zinc-400" />
          Technical Architecture & Senior Engineering Defense
        </div>
        <h1 className="text-2xl sm:text-4xl font-bold text-zinc-100 tracking-tight">
          How CostPilot Works
        </h1>
        <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
          CostPilot is architected around a strict principle:{" "}
          <strong className="text-zinc-200">
            The LLM decides and explains; deterministic code makes the edits.
          </strong>{" "}
          This separates probabilistic reasoning from deterministic infrastructure operations.
        </p>
      </div>

      {/* 8-Step System Pipeline */}
      <GlassCard
        title="Autonomous 8-Step Remediation Lifecycle"
        subtitle="Data flow across cloud providers, container runtimes, and CI/CD pipelines"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.num}
                className="p-4 rounded-xl bg-zinc-900/50 border border-zinc-800 hover:border-zinc-700 transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-mono text-[11px] font-semibold text-zinc-500">
                      STEP {step.num}
                    </span>
                    <div className="p-2 rounded-lg bg-zinc-800 text-zinc-300 border border-zinc-700">
                      <Icon className="w-4 h-4 text-zinc-300" />
                    </div>
                  </div>
                  <h4 className="text-xs sm:text-sm font-semibold text-zinc-100 mb-1">{step.title}</h4>
                  <span className="inline-block text-[10px] font-mono text-zinc-400 bg-zinc-900 px-1.5 py-0.5 rounded border border-zinc-800 mb-2">
                    {step.tech}
                  </span>
                  <p className="text-xs text-zinc-400 leading-relaxed">{step.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </GlassCard>

      {/* Comparison: CostPilot vs Traditional FinOps Scripts */}
      <GlassCard
        title="Architectural Comparison: CostPilot vs Traditional Scripts"
        subtitle="How CostPilot eliminates the operational hazards of traditional FinOps tooling"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-500 font-mono text-[11px] uppercase">
                <th className="py-3 px-4 font-medium">Evaluation Dimension</th>
                <th className="py-3 px-4 text-zinc-400 font-medium">Traditional Scripts</th>
                <th className="py-3 px-4 text-emerald-400 font-medium">CostPilot Platform</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {comparison.map((item, idx) => (
                <tr key={idx} className="hover:bg-zinc-900/30 transition-colors">
                  <td className="py-3.5 px-4 font-medium text-zinc-200">
                    {item.feature}
                  </td>
                  <td className="py-3.5 px-4 text-zinc-400 font-mono text-[11px]">
                    <div className="flex items-start gap-2">
                      <X className="w-4 h-4 text-zinc-500 shrink-0 mt-0.5" />
                      <span>{item.traditional}</span>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-zinc-200 font-mono text-[11px]">
                    <div className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{item.costpilot}</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>

      {/* Senior Interview Talking Points */}
      <div className="space-y-3">
        <h2 className="text-lg font-bold text-zinc-100 tracking-tight flex items-center gap-2">
          <Lock className="w-4 h-4 text-zinc-400" />
          Senior Technical Architecture & Recruiter Defense
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {interviewTalkingPoints.map((item, i) => (
            <div key={i} className="glass p-4 border border-zinc-800 space-y-2 rounded-xl bg-zinc-900/40">
              <h3 className="text-xs sm:text-sm font-semibold text-zinc-200 flex items-start gap-2">
                <span className="font-mono text-zinc-500">Q{i + 1}:</span>
                <span>{item.q}</span>
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed pl-5 border-l border-zinc-800">
                {item.a}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
