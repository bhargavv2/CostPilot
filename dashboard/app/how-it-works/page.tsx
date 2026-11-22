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
import GlassCard from "@/components/GlassCard";

export default function HowItWorksPage() {
  const steps = [
    {
      num: "01",
      title: "Tagged Demo Provisioning",
      tech: "Terraform CLI",
      desc: "Deliberately wasteful resources (idle EC2s, orphan EBS gp3/io2 volumes, unassociated EIPs) are provisioned. Each carries an immutable tf_address tag.",
      icon: Cloud,
      color: "from-blue-500 to-indigo-600",
    },
    {
      num: "02",
      title: "Read-Only Cloud Scans",
      tech: "Kubernetes CronJob + Boto3",
      desc: "Isolated scanner container runs every 6 hours with read-only AWS IAM credentials. Gathers CloudWatch CPU statistics and EBS attachment states.",
      icon: Server,
      color: "from-indigo-500 to-purple-600",
    },
    {
      num: "03",
      title: "State & Metric Storage",
      tech: "Hosted PostgreSQL (Neon)",
      desc: "Scans, findings, and JSONB metrics are stored in relational tables. The public dashboard accesses data via a restricted read-only user.",
      icon: Database,
      color: "from-purple-500 to-pink-600",
    },
    {
      num: "04",
      title: "AI Analysis & Risk Verdict",
      tech: "Amazon Bedrock (Claude 3 Haiku)",
      desc: "Sensitive AWS ARNs & accounts are sanitized. Bedrock acts purely as an advisor returning strict JSON with action, risk level, and reasoning.",
      icon: Cpu,
      color: "from-pink-500 to-rose-600",
    },
    {
      num: "05",
      title: "Deterministic Code Fixer",
      tech: "Python + Regex / AST",
      desc: "The LLM never generates code. Deterministic Python matches tf_address, comments out the block or adjusts instance_type, and verifies terraform validate.",
      icon: Terminal,
      color: "from-amber-500 to-orange-600",
    },
    {
      num: "06",
      title: "Automated Pull Request",
      tech: "GitHub API (PyGithub)",
      desc: "Creates an isolated branch and opens a PR with reasoning, risk level, plan diff, and rollback instructions. Skips if an open PR exists.",
      icon: GitPullRequest,
      color: "from-emerald-500 to-teal-600",
    },
    {
      num: "07",
      title: "CI/CD Plan & Apply",
      tech: "GitHub Actions + OIDC",
      desc: "PR comment shows automated terraform plan. Upon human approval and merge, a privileged role executes terraform apply and marks DB as merged.",
      icon: CheckCircle2,
      color: "from-teal-500 to-cyan-600",
    },
    {
      num: "08",
      title: "Liquid Glass Dashboard",
      tech: "Next.js 14 App Router + Vercel",
      desc: "Liquid glass UI queries read-only PostgreSQL. Demonstrates audited savings and features demo data fallback even after AWS infrastructure teardown.",
      icon: Sparkles,
      color: "from-cyan-500 to-blue-600",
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
      costpilot: "Scanner/Agent hold read-only IAM; only CI/CD can write",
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
      a: "After completing the demo and capturing the scan findings in PostgreSQL, all AWS resources are destroyed via terraform destroy. The dashboard gracefully switches to cached database records and demo data fallback, allowing recruiters to review the live dashboard at zero AWS cost.",
    },
  ];

  return (
    <div className="space-y-10 animate-fade-in">
      {/* Title */}
      <div className="max-w-4xl space-y-3">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-medium bg-purple-500/20 text-purple-300 border border-purple-500/30">
          <Layers className="w-3.5 h-3.5" />
          Technical Architecture & Senior Engineering Defense
        </div>
        <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight">
          How CostPilot Works
        </h1>
        <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
          CostPilot was architected around a fundamental engineering rule:{" "}
          <strong className="text-cyan-300">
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
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.num}
                className="p-5 rounded-2xl bg-white/[0.03] border border-white/10 hover:border-white/20 transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-mono text-xs font-bold text-slate-400">
                      STEP {step.num}
                    </span>
                    <div
                      className={`p-2.5 rounded-xl bg-gradient-to-br ${step.color} text-white shadow-lg`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>
                  <h4 className="text-sm font-bold text-white mb-1">{step.title}</h4>
                  <span className="inline-block text-[10px] font-mono text-cyan-400 bg-cyan-950/40 px-2 py-0.5 rounded border border-cyan-800/50 mb-2">
                    {step.tech}
                  </span>
                  <p className="text-xs text-slate-300 leading-relaxed">{step.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </GlassCard>

      {/* Comparison: CostPilot vs Traditional FinOps Scripts */}
      <GlassCard
        title="Why CostPilot: Architectural Comparison"
        subtitle="How CostPilot eliminates the operational hazards of traditional FinOps tooling"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-slate-400 font-mono text-[11px] uppercase">
                <th className="py-3 px-4">Evaluation Dimension</th>
                <th className="py-3 px-4 text-rose-300">Traditional FinOps Scripts</th>
                <th className="py-3 px-4 text-cyan-300">CostPilot Platform</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {comparison.map((item, idx) => (
                <tr key={idx} className="hover:bg-white/[0.02] transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-white">
                    {item.feature}
                  </td>
                  <td className="py-3.5 px-4 text-rose-200/80 font-mono text-[11px] flex items-start gap-2">
                    <X className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{item.traditional}</span>
                  </td>
                  <td className="py-3.5 px-4 text-emerald-200 font-mono text-[11px]">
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

      {/* Recruiter & Senior Interview Talking Points */}
      <div className="space-y-4">
        <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
          <Lock className="w-5 h-5 text-cyan-400" />
          Senior Technical Interview Reference & Recruiter Defense
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {interviewTalkingPoints.map((item, i) => (
            <div key={i} className="glass p-5 border border-white/10 space-y-2.5 rounded-2xl">
              <h3 className="text-xs sm:text-sm font-bold text-cyan-300 flex items-start gap-2">
                <span className="font-mono text-purple-400">Q{i + 1}:</span>
                <span>{item.q}</span>
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed pl-6 border-l border-white/10">
                {item.a}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
