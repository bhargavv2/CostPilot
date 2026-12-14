import React from "react";

export type ResourceType = "EC2" | "EBS" | "EIP" | "NAT Gateway" | "RDS";
export type ActionType = "delete" | "resize" | "ignore";
export type RiskLevel = "low" | "medium" | "high";
export type PRStatus = "open" | "merged" | "closed" | "pending" | "failed";
export type FindingStatus = "open" | "processing" | "resolved" | "ignored";

export interface Scan {
  id: string;
  started_at: string;
  completed_at: string | null;
  scanner_type: "ec2_idle" | "ebs_unattached" | "eip_unused";
  resources_scanned: number;
  findings_count: number;
  status: "running" | "completed" | "failed";
  error_message: string | null;
  created_at: string;
}

export interface Finding {
  id: string;
  scan_id: string;
  resource_id: string;
  resource_type: ResourceType;
  resource_name: string;
  region: string;
  account_id: string;
  service_team: string;
  issue: string;
  metrics: {
    avg_cpu?: number;
    p95_cpu?: number;
    max_cpu?: number;
    network_in_mb?: number;
    network_out_mb?: number;
    instance_type?: string;
    lookback_days?: number;
    volume_type?: string;
    size_gb?: number;
    created_days_ago?: number;
    iops_used?: number;
    throughput_mb?: number;
    allocation_id?: string;
    public_ip?: string;
    domain?: string;
    idle_days?: number;
    hourly_rate?: number;
    p99_delta_pct?: number;
    cross_az_gb?: number;
    nat_s3_gb?: number;
    dependency_proof?: {
      lookback_days: number;
      active_sg_connections: number;
      iam_role_assumptions: number;
      dns_resolutions: number;
      periodic_cron_detected?: boolean;
      failover_standby_detected?: boolean;
      safe_to_delete: boolean;
      proof_sha256?: string;
    };
  };
  tf_address: string;
  estimated_monthly_cost: number;
  is_protected: boolean;
  status: FindingStatus;
  created_at: string;
  updated_at: string;
  bedrock_verdict?: {
    action: ActionType;
    risk_level: RiskLevel;
    confidence: number;
    reasoning: string;
    sanitized_prompt: string;
    model_id: string;
  };
  guardrails_audit?: Array<{
    rule_id: string;
    name: string;
    status: "passed" | "blocked" | "warning";
    message: string;
  }>;
  pr_number?: number;
  pr_url?: string;
  diff_hcl?: string;
  terraform_plan?: string;
}

export interface Recommendation {
  id: string;
  finding_id: string;
  action: ActionType;
  risk_level: RiskLevel;
  reasoning: string;
  estimated_savings: number;
  pr_url: string | null;
  pr_number: number | null;
  pr_status: PRStatus;
  model_id: string;
  diff_preview?: {
    file_path: string;
    before: string;
    after: string;
  };
  rollback_plan?: string;
  created_at: string;
}

export interface PRSummary {
  id: string;
  pr_number: number;
  title: string;
  resource_id: string;
  resource_type: ResourceType;
  resource_name: string;
  service_team: string;
  action: ActionType;
  risk_level: RiskLevel;
  estimated_savings: number;
  pr_status: "open" | "merged" | "closed";
  pr_url: string;
  branch_name: string;
  commit_sha: string;
  author: string;
  created_at: string;
  merged_at?: string;
  terraform_plan: string;
  diff_hcl: string;
  ci_checks: {
    validate: "passed" | "failed";
    plan: "passed" | "failed";
    security_scan: "passed" | "failed";
    ast_moved?: "passed" | "n/a";
    p99_gate?: "passed" | "failed" | "n/a";
    dep_graph?: "passed" | "blocked" | "n/a";
    p99_delta_pct?: number;
  };
}

export interface AuditLogEntry {
  id: string;
  event_type:
    | "scan_started"
    | "scan_completed"
    | "cloudwatch_queried"
    | "finding_flagged"
    | "bedrock_prompt_sanitized"
    | "bedrock_verdict_received"
    | "guardrail_check_passed"
    | "guardrail_blocked"
    | "terraform_ast_modified"
    | "terraform_validate_passed"
    | "terraform_plan_diff"
    | "github_pr_opened"
    | "github_pr_merged"
    | "terraform_apply_completed";
  resource_id: string | null;
  resource_type: string | null;
  severity: "info" | "warning" | "success" | "critical";
  actor: string;
  summary: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface DashboardStats {
  total_savings: number;
  annual_savings: number;
  findings_count: number;
  prs_open: number;
  prs_merged: number;
  resources_scanned: number;
  protected_count: number;
  avg_pr_cycle_time: string;
  guardrail_pass_rate: string;
}

export interface SavingsByType {
  type: string;
  savings: number;
  count: number;
  percentage: number;
  color: string;
}

export interface SavingsByTeam {
  team: string;
  savings: number;
  resources: number;
  color: string;
}

export interface SavingsTrend {
  date: string;
  cumulative: number;
  daily: number;
}

export interface Column<T> {
  key: string;
  header: string;
  sortable?: boolean;
  render?: (item: T) => React.ReactNode;
  className?: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: "admin" | "finops_lead" | "developer";
  provider?: "email" | "google" | "github";
  avatarUrl?: string;
  awsConnected: boolean;
  connectedAccountId?: string;
  azureDbConnected?: boolean;
}

export interface AwsInventoryItem {
  id: string;
  name: string;
  resourceType: "EC2" | "EBS" | "EIP" | "NAT Gateway" | "RDS";
  region: string;
  state: string;
  spec: string;
  estMonthlyCost: number;
  avgCpu?: number;
  p95Cpu?: number;
  isProtected?: boolean;
}

export interface AwsBillingBreakdown {
  monthToDateSpend: number;
  last30DaysSpend: number;
  projectedMonthlySpend: number;
  currency: string;
  costExplorerAvailable: boolean;
  costExplorerMessage?: string;
  topServices: Array<{ service: string; amount: number }>;
  dailySpend: Array<{ date: string; amount: number }>;
}

export interface LiveScanResult {
  accountId: string;
  callerArn: string;
  scannedAt: string;
  primaryRegion: string;
  regionsScanned: string[];
  billing: AwsBillingBreakdown;
  inventorySummary: {
    totalResources: number;
    ec2Running: number;
    ec2Stopped: number;
    ebsTotal: number;
    ebsUnattached: number;
    eipTotal: number;
    eipUnassociated: number;
    natTotal: number;
    rdsTotal: number;
  };
  inventory: AwsInventoryItem[];
  stats: DashboardStats;
  findings: Finding[];
  prs: PRSummary[];
  savingsByType: SavingsByType[];
  savingsTrend: SavingsTrend[];
  auditLogs: AuditLogEntry[];
  architectureComparison: ArchitectureComparison;
  trustedAdvisorChecks: TrustedAdvisorCheck[];
  aiSummary: {
    engine: "bedrock" | "gemini" | "rules";
    model: string;
    usedLlm: boolean;
    note: string;
  };
}

export interface AwsAccountConnection {
  accountId: string;
  accountName: string;
  callerArn?: string;
  roleArn?: string;
  accessKeyId?: string;
  region: string;
  aiEngine: "bedrock" | "gemini";
  geminiModel?: string;
  azureDbUrl?: string;
  connectedAt: string;
  lastScanAt?: string;
  status: "connected" | "syncing" | "error";
  liveScan?: LiveScanResult;
}

export interface TrustedAdvisorCheck {
  id: string;
  category: "cost" | "performance" | "security" | "fault_tolerance" | "service_limits";
  name: string;
  status: "action_recommended" | "investigation_recommended" | "ok";
  flaggedResources: number;
  potentialSavings?: number;
  description: string;
  recommendation: string;
}

export interface ArchitectureComponent {
  layer: "Compute" | "Storage" | "Database" | "Networking & CDN" | "Security";
  legacyService: string;
  legacyCost: number;
  legacyEfficiency: string;
  recommendedService: string;
  recommendedCost: number;
  recommendedEfficiency: string;
  improvementSummary: string;
  pillarAlignments: string[];
}

export interface ArchitectureComparison {
  title: string;
  existingBudgetMonthly: number;
  recommendedBudgetMonthly: number;
  monthlySavings: number;
  savingsPercentage: number;
  annualSavings: number;
  efficiencyGain: string;
  wellArchitectedScoreBefore: number;
  wellArchitectedScoreAfter: number;
  components: ArchitectureComponent[];
  migrationTerraformHcl: string;
}
