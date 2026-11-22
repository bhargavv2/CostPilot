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
    <div className="space-y-8 animate-fade-in">
      {/* Hero Banner */}
      <div className="glass p-8 sm:p-10 relative overflow-hidden border border-white/10 bg-gradient-to-br from-indigo-950/40 via-slate-900/60 to-cyan-950/30">
        <div className="max-w-4xl space-y-4 relative z-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-medium bg-gradient-to-r from-purple-500/20 to-cyan-500/20 text-cyan-300 border border-cyan-500/30">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            Autonomous FinOps • Bedrock GenAI Diagnosis • GitOps Apply
          </div>

          <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight leading-tight">
            Stop Cloud Waste Without Breaking Production.
          </h1>

          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl font-normal">
            CostPilot continuously scans your AWS infrastructure for idle EC2 instances,
            orphan EBS gp3/io2 volumes, and unused Elastic IPs. Amazon Bedrock evaluates safety
            while deterministic code opens verified Terraform pull requests.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/findings"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-purple-600 via-indigo-600 to-cyan-500 hover:from-purple-500 hover:to-cyan-400 transition-all shadow-xl shadow-purple-600/30"
            >
              Inspect {findings.length} Flagged Resources
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/pull-requests"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-200 bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 transition-all"
            >
              Review {prs.filter((p) => p.pr_status === "open").length} Open PRs
            </Link>
          </div>
        </div>

        {/* Ambient Top Light Accents */}
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-purple-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-cyan-500/15 rounded-full blur-3xl pointer-events-none" />
      </div>

      {/* KPI Metric Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        <StatCard
          title="Monthly Spend Reduced"
          value={formatCurrency(stats.total_savings)}
          change="+$439/mo"
          trend="up"
          subtitle={`Annualized: ${formatCurrency(stats.annual_savings)}/yr`}
          icon={<DollarSign className="w-6 h-6 text-emerald-400" />}
        />
        <StatCard
          title="Resources Scanned"
          value={stats.resources_scanned}
          change="+18 new"
          trend="up"
          subtitle={`${stats.findings_count} waste candidates identified`}
          icon={<Layers className="w-6 h-6 text-cyan-400" />}
        />
        <StatCard
          title="Active Remediation PRs"
          value={`${stats.prs_open} Open / ${stats.prs_merged} Merged`}
          subtitle={`Avg merge velocity: ${stats.avg_pr_cycle_time}`}
          icon={<GitPullRequest className="w-6 h-6 text-purple-400" />}
        />
        <StatCard
          title="Safety Verification"
          value={stats.guardrail_pass_rate}
          subtitle={`${stats.protected_count} protected workloads safeguarded`}
          icon={<ShieldCheck className="w-6 h-6 text-emerald-400" />}
        />
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Cumulative Savings Trend Area Chart (2 Cols) */}
        <div className="lg:col-span-2">
          <GlassCard
            title="Realized & Projected Cost Optimization ($/mo)"
            subtitle="Verified monthly FinOps savings over the past 30 days"
            icon={<TrendingUp className="w-4 h-4" />}
          >
            <SavingsChart data={savingsTrend} />
          </GlassCard>
        </div>

        {/* Waste Distribution by Resource Type (1 Col) */}
        <div className="lg:col-span-1">
          <GlassCard
            title="Waste by Resource Family"
            subtitle="Identified optimization by category"
            icon={<Cpu className="w-4 h-4" />}
          >
            <SavingsByTypeChart data={savingsByType} />
          </GlassCard>
        </div>
      </div>

      {/* Second Row: Featured PR & Team Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Featured Live Remediation PR */}
        <div className="lg:col-span-2">
          <GlassCard
            title="Live Remediation in Progress"
            subtitle="Deterministic Terraform PR opened by Bedrock agent"
            icon={<GitPullRequest className="w-4 h-4" />}
          >
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-4 rounded-2xl bg-white/[0.03] border border-white/08">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-purple-400 font-bold">
                      PR #{featuredPR.pr_number}
                    </span>
                    <span className="text-xs text-slate-400">•</span>
                    <span className="text-xs text-slate-200 font-medium">
                      {featuredPR.branch_name}
                    </span>
                    <span className="glass-pill text-[10px] text-cyan-300 border-cyan-500/30">
                      Open
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-white mt-1">
                    {featuredPR.title}
                  </h4>
                </div>

                <div className="text-right">
                  <span className="text-xs text-slate-400 block">Est. Impact</span>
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
            icon={<Server className="w-4 h-4" />}
          >
            <SavingsByTeamChart data={savingsByTeam} />
          </GlassCard>
        </div>
      </div>

      {/* Interactive Discoveries Table with Finding Modal */}
      <GlassCard
        title="Recent Cloud Waste Discoveries"
        subtitle="Runtime resources correlated with exact Terraform code addresses • Click any row to inspect"
        icon={<ShieldCheck className="w-4 h-4" />}
      >
        <OverviewFindingsTable findings={findings} />
      </GlassCard>
    </div>
  );
}
