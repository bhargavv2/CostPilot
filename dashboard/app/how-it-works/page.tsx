import React from "react";
import {
  Terminal,
  Cpu,
  GitPullRequest,
  CheckCircle2,
  Sparkles,
  Server,
  Database,
  Cloud,
  Check,
  X,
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

  const faqs = [
    {
      q: "Why does CostPilot open Pull Requests instead of terminating instances directly?",
      a: "Direct termination bypasses peer review and creates Terraform state drift. Routing cleanup through Terraform Pull Requests ensures every change is version-controlled, previewed with terraform plan, and approved by a human first.",
    },
    {
      q: "How does CostPilot map live AWS resources back to Terraform blocks?",
      a: "Resources carry a tf_address tag (such as aws_instance.idle_1). The scanner reads this tag, stores it in the database, and matches it to the exact Terraform resource block without guessing.",
    },
    {
      q: "What prevents AI from modifying production databases or critical workloads?",
      a: "Guardrails run in deterministic Python code, not prompt text. CostPilot restricts edits to approved resource types, respects protected=true tags, and blocks cleanup when CPU utilization exceeds safety thresholds.",
    },
    {
      q: "How does Demo Sandbox mode work without an active AWS connection?",
      a: "When exploring without connecting an AWS account, the dashboard uses sample findings so you can inspect the workflow safely at zero AWS cost.",
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Title */}
      <div className="max-w-3xl space-y-2">
        <h1 className="text-2xl font-semibold text-zinc-100 tracking-tight">
          How CostPilot Works
        </h1>
        <p className="text-sm text-zinc-400 leading-relaxed">
          AI evaluates utilization risk, while deterministic code generates clean Terraform changes for your team to review before anything changes in AWS.
        </p>
      </div>

      {/* 8-Step System Pipeline */}
      <GlassCard
        title="Remediation Workflow"
        subtitle="From read-only AWS scan to merged Terraform cleanup"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.num}
                className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800/80 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-mono text-xs text-zinc-500">
                      {step.num}
                    </span>
                    <div className="p-1.5 rounded-lg bg-zinc-900 text-zinc-300 border border-zinc-800">
                      <Icon className="w-3.5 h-3.5 text-zinc-300" />
                    </div>
                  </div>
                  <h4 className="text-sm font-medium text-zinc-100 mb-1">{step.title}</h4>
                  <span className="inline-block text-[11px] font-mono text-zinc-400 mb-2">
                    {step.tech}
                  </span>
                  <p className="text-xs text-zinc-400 leading-relaxed">{step.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </GlassCard>

      {/* Comparison: CostPilot vs Manual Scripts */}
      <GlassCard
        title="CostPilot vs Manual Cleanup Scripts"
        subtitle="Why GitOps pull requests are safer than direct CLI termination"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-500">
                <th className="py-3 px-4 font-medium">Area</th>
                <th className="py-3 px-4 text-zinc-400 font-medium">Manual Scripts</th>
                <th className="py-3 px-4 text-emerald-400 font-medium">CostPilot</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {comparison.map((item, idx) => (
                <tr key={idx} className="hover:bg-zinc-900/30 transition-colors">
                  <td className="py-3 px-4 font-medium text-zinc-200">
                    {item.feature}
                  </td>
                  <td className="py-3 px-4 text-zinc-400">
                    <div className="flex items-start gap-2">
                      <X className="w-4 h-4 text-zinc-500 shrink-0 mt-0.5" />
                      <span>{item.traditional}</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-zinc-200">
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

      {/* Frequently Asked Questions */}
      <GlassCard title="Frequently Asked Questions">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {faqs.map((item, i) => (
            <div key={i} className="p-4 rounded-xl bg-zinc-900/30 border border-zinc-800/80 space-y-1.5">
              <h3 className="text-sm font-medium text-zinc-100">
                {item.q}
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {item.a}
              </p>
            </div>
          ))}
        </div>
      </GlassCard>
    </div>
  );
}
