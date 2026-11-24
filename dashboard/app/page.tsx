import Link from "next/link";
import {
  DollarSign,
  Layers,
  GitPullRequest,
  ShieldAlert,
  ArrowRight,
  ExternalLink,
  Sparkles,
  CheckCircle2,
  TrendingUp,
  Cpu,
  Clock,
  ShieldCheck,
  Server,
  Zap,
} from "lucide-react";
import StatCard from "@/components/StatCard";
import GlassCard from "@/components/GlassCard";
import SavingsChart from "@/components/SavingsChart";
import SavingsByTypeChart from "@/components/SavingsByTypeChart";
import SavingsByTeamChart from "@/components/SavingsByTeamChart";
import DiffViewer from "@/components/DiffViewer";
import RiskBadge from "@/components/RiskBadge";
import ActionBadge from "@/components/ActionBadge";
import OverviewFindingsTable from "@/components/OverviewFindingsTable";
import {
  getDashboardStats,
  getFindings,
  getPullRequests,
  getSavingsByType,
  getSavingsByTeam,
  getSavingsTrend,
} from "@/lib/db";
import { formatCurrency, formatDate, maskResourceId } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const [stats, findings, prs, savingsByType, savingsByTeam, savingsTrend] =
    await Promise.all([
      getDashboardStats(),
      getFindings(),
      getPullRequests(),
      getSavingsByType(),
      getSavingsByTeam(),
      getSavingsTrend(),
    ]);

  const featuredPR = prs[0];

  return (
    <div className="space-y-6 animate-fade-in text-zinc-200">
      {/* Clean, Simple Hero Section */}
      <div className="glass p-6 sm:p-8 border border-white/[0.08] bg-zinc-900/40">
        <div className="max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono text-zinc-400 bg-zinc-800 border border-zinc-700">
            <Sparkles className="w-3 h-3 text-zinc-300" />
            Autonomous FinOps • Bedrock & Gemini • Well-Architected Framework
          </div>

          <h1 className="text-2xl sm:text-4xl font-bold text-zinc-100 tracking-tight leading-snug">
            Autonomous AWS Cost Optimization & Infrastructure Redesign
          </h1>

          <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed font-normal">
            CostPilot scans your AWS infrastructure for idle EC2 instances, unattached EBS volumes, and unassociated Elastic IPs. AI diagnoses safe remediations while deterministic code opens verified Terraform pull requests.
          </p>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Link
              href="/findings"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-zinc-900 bg-zinc-100 hover:bg-white transition-colors"
            >
              <span>Inspect {findings.length} Flagged Resources</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>

            <Link
              href="/architecture"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-zinc-200 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 transition-colors"
            >
              <Zap className="w-3.5 h-3.5 text-zinc-300" />
              <span>Well-Architected Redesign (-58.5% Budget)</span>
            </Link>

            <Link
              href="/pull-requests"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              Review {prs.filter((p) => p.pr_status === "open").length} Open PRs
            </Link>
          </div>
        </div>
      </div>

      {/* KPI Metric Cards Grid - Simple & High Contrast */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard
          title="Monthly Spend Reduced"
          value={formatCurrency(stats.total_savings)}
          change="+$439/mo"
          trend="up"
          subtitle={`Annualized: ${formatCurrency(stats.annual_savings)}/yr`}
          icon={<DollarSign className="w-5 h-5 text-emerald-400" />}
        />
        <StatCard
          title="Resources Scanned"
          value={stats.resources_scanned}
          change="+18 new"
          trend="up"
          subtitle={`${stats.findings_count} waste candidates identified`}
          icon={<Layers className="w-5 h-5 text-zinc-300" />}
        />
        <StatCard
          title="Active Remediation PRs"
          value={`${stats.prs_open} Open / ${stats.prs_merged} Merged`}
          subtitle={`Avg merge velocity: ${stats.avg_pr_cycle_time}`}
          icon={<GitPullRequest className="w-5 h-5 text-zinc-300" />}
        />
        <StatCard
          title="Safety Verification"
          value={stats.guardrail_pass_rate}
          subtitle={`${stats.protected_count} protected workloads safeguarded`}
          icon={<ShieldCheck className="w-5 h-5 text-emerald-400" />}
        />
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Cumulative Savings Trend Area Chart (2 Cols) */}
        <div className="lg:col-span-2">
          <GlassCard
            title="Realized & Projected Cost Optimization ($/mo)"
            subtitle="Verified monthly FinOps savings over the past 30 days"
            icon={<TrendingUp className="w-4 h-4 text-zinc-400" />}
          >
            <SavingsChart data={savingsTrend} />
          </GlassCard>
        </div>

        {/* Waste Distribution by Resource Type (1 Col) */}
        <div className="lg:col-span-1">
          <GlassCard
            title="Waste by Resource Family"
            subtitle="Identified optimization by category"
            icon={<Cpu className="w-4 h-4 text-zinc-400" />}
          >
            <SavingsByTypeChart data={savingsByType} />
          </GlassCard>
        </div>
      </div>

      {/* Second Row: Featured PR & Team Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Featured Live Remediation PR */}
        <div className="lg:col-span-2">
          <GlassCard
            title="Live Remediation in Progress"
            subtitle="Deterministic Terraform PR opened by Bedrock / Gemini agent"
            icon={<GitPullRequest className="w-4 h-4 text-zinc-400" />}
          >
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-zinc-900/60 border border-zinc-800 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-zinc-200 font-bold bg-zinc-800 px-2 py-0.5 rounded border border-zinc-700">
                      PR #{featuredPR.pr_number}
                    </span>
                    <span className="text-zinc-500">•</span>
                    <span className="text-zinc-300 font-medium">
                      {featuredPR.branch_name}
                    </span>
                    <span className="glass-pill text-[10px] text-zinc-300 border-zinc-700">
                      Open
                    </span>
                  </div>
                  <h4 className="text-xs font-semibold text-zinc-100 mt-1">
                    {featuredPR.title}
                  </h4>
                </div>

                <div className="text-right">
                  <span className="text-[11px] text-zinc-400 block">Est. Impact</span>
                  <span className="font-mono text-emerald-400 font-bold text-sm">
                    +{formatCurrency(featuredPR.estimated_savings)}/mo
                  </span>
                </div>
              </div>

              <DiffViewer
                diff={featuredPR.diff_hcl}
                planOutput={featuredPR.terraform_plan}
                title="terraform/main.tf"
              />
            </div>
          </GlassCard>
        </div>

        {/* Waste Breakdown by Engineering Team */}
        <div>
          <GlassCard
            title="Waste by Engineering Team"
            subtitle="Cost optimization opportunities per department"
            icon={<Server className="w-4 h-4 text-zinc-400" />}
          >
            <SavingsByTeamChart data={savingsByTeam} />
          </GlassCard>
        </div>
      </div>

      {/* Interactive Discoveries Table with Finding Modal */}
      <GlassCard
        title="Recent Cloud Waste Discoveries"
        subtitle="Runtime resources correlated with exact Terraform code addresses • Click any row to inspect"
        icon={<ShieldCheck className="w-4 h-4 text-zinc-400" />}
      >
        <OverviewFindingsTable findings={findings} />
      </GlassCard>
    </div>
  );
}
