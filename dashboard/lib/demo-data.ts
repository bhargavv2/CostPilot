import {
  ArchitectureComparison,
  AuditLogEntry,
  DashboardStats,
  Finding,
  PRSummary,
  Recommendation,
  SavingsByTeam,
  SavingsByType,
  SavingsTrend,
  Scan,
  TrustedAdvisorCheck,
} from "./types";

export const DEMO_STATS: DashboardStats = {
  total_savings: 1428.50,
  annual_savings: 17142.00,
  findings_count: 14,
  prs_open: 5,
  prs_merged: 9,
  resources_scanned: 142,
  protected_count: 2,
  avg_pr_cycle_time: "2.8 hours",
  guardrail_pass_rate: "100%",
};

export const DEMO_SCANS: Scan[] = [
  {
    id: "scan-prod-us-east-1-001",
    started_at: "2024-11-20T06:00:00Z",
    completed_at: "2024-11-20T06:01:14Z",
    scanner_type: "ec2_idle",
    resources_scanned: 48,
    findings_count: 5,
    status: "completed",
    error_message: null,
    created_at: "2024-11-20T06:00:00Z",
  },
  {
    id: "scan-prod-us-east-1-002",
    started_at: "2024-11-20T06:05:00Z",
    completed_at: "2024-11-20T06:05:42Z",
    scanner_type: "ebs_unattached",
    resources_scanned: 76,
    findings_count: 6,
    status: "completed",
    error_message: null,
    created_at: "2024-11-20T06:05:00Z",
  },
  {
    id: "scan-prod-us-east-1-003",
    started_at: "2024-11-20T06:10:00Z",
    completed_at: "2024-11-20T06:10:15Z",
    scanner_type: "eip_unused",
    resources_scanned: 18,
    findings_count: 3,
    status: "completed",
    error_message: null,
    created_at: "2024-11-20T06:10:00Z",
  },
];

export const DEMO_FINDINGS: Finding[] = [
  {
    id: "fnd-ec2-001",
    scan_id: "scan-prod-us-east-1-001",
    resource_id: "i-0a91f8c213de4001",
    resource_type: "EC2",
    resource_name: "ml-training-eval-worker",
    region: "us-east-1",
    account_id: "1289****4901",
    service_team: "data-platform",
    issue: "Average CPU 0.8% over 14 days (P95: 1.4%). Zero network egress for 336 hours.",
    metrics: {
      avg_cpu: 0.8,
      p95_cpu: 1.4,
      max_cpu: 3.1,
      network_in_mb: 0.05,
      network_out_mb: 0.02,
      instance_type: "c5.2xlarge",
      hourly_rate: 0.34,
      lookback_days: 14,
    },
    tf_address: "aws_instance.ml_eval_worker",
    estimated_monthly_cost: 248.20,
    is_protected: false,
    status: "open",
    created_at: "2024-11-20T06:01:14Z",
    updated_at: "2024-11-20T06:01:14Z",
  },
  {
    id: "fnd-ebs-001",
    scan_id: "scan-prod-us-east-1-002",
    resource_id: "vol-0d63a7c345bc4003",
    resource_type: "EBS",
    resource_name: "kafka-broker-3-recovery-vol",
    region: "us-east-1",
    account_id: "1289****4901",
    service_team: "core-platform",
    issue: "Orphan io2 Provisioned IOPS volume (5000 IOPS, 250 GB) detached for 18 days.",
    metrics: {
      volume_type: "io2",
      size_gb: 250,
      iops_used: 0,
      created_days_ago: 42,
      idle_days: 18,
    },
    tf_address: "aws_ebs_volume.kafka_recovery_vol",
    estimated_monthly_cost: 195.00,
    is_protected: false,
    status: "open",
    created_at: "2024-11-20T06:05:42Z",
    updated_at: "2024-11-20T06:05:42Z",
  },
  {
    id: "fnd-ec2-002",
    scan_id: "scan-prod-us-east-1-001",
    resource_id: "i-0b82f7c124de4002",
    resource_type: "EC2",
    resource_name: "analytics-spark-master-staging",
    region: "us-east-1",
    account_id: "1289****4901",
    service_team: "data-platform",
    issue: "Instance idle: average CPU 1.1% over 14 days (P95: 2.2%). Zero active jobs.",
    metrics: {
      avg_cpu: 1.1,
      p95_cpu: 2.2,
      max_cpu: 5.4,
      instance_type: "m5.xlarge",
      hourly_rate: 0.192,
      lookback_days: 14,
    },
    tf_address: "aws_instance.spark_master_staging",
    estimated_monthly_cost: 140.16,
    is_protected: false,
    status: "resolved",
    created_at: "2024-11-15T06:01:00Z",
    updated_at: "2024-11-16T10:15:00Z",
  },
  {
    id: "fnd-ebs-002",
    scan_id: "scan-prod-us-east-1-002",
    resource_id: "vol-0e72b8b234bc4002",
    resource_type: "EBS",
    resource_name: "opensearch-cold-storage-orphan",
    region: "us-east-1",
    account_id: "1289****4901",
    service_team: "search-infra",
    issue: "1,200 GB gp3 volume in available state for 45 days. No snapshot or attach events.",
    metrics: {
      volume_type: "gp3",
      size_gb: 1200,
      iops_used: 0,
      throughput_mb: 0,
      idle_days: 45,
    },
    tf_address: "aws_ebs_volume.opensearch_cold_storage",
    estimated_monthly_cost: 96.00,
    is_protected: false,
    status: "resolved",
    created_at: "2024-11-12T06:05:00Z",
    updated_at: "2024-11-13T14:30:00Z",
  },
  {
    id: "fnd-ec2-003",
    scan_id: "scan-prod-us-east-1-001",
    resource_id: "i-0c73e6b235de4003",
    resource_type: "EC2",
    resource_name: "legacy-batch-ingest-prod",
    region: "us-east-1",
    account_id: "1289****4901",
    service_team: "core-platform",
    issue: "Low CPU average 0.4% over 14 days, but resource is tagged protected=true.",
    metrics: {
      avg_cpu: 0.4,
      p95_cpu: 1.1,
      max_cpu: 2.8,
      instance_type: "m5.large",
      lookback_days: 14,
    },
    tf_address: "aws_instance.legacy_batch_ingest",
    estimated_monthly_cost: 70.08,
    is_protected: true,
    status: "ignored",
    created_at: "2024-11-10T06:01:00Z",
    updated_at: "2024-11-10T06:01:00Z",
  },
  {
    id: "fnd-ebs-003",
    scan_id: "scan-prod-us-east-1-002",
    resource_id: "vol-0c54f6d456bc4004",
    resource_type: "EBS",
    resource_name: "model-weights-cache-staging",
    region: "us-west-2",
    account_id: "1289****4901",
    service_team: "data-platform",
    issue: "800 GB gp3 volume unattached for 30 consecutive days. Zero I/O operations.",
    metrics: {
      volume_type: "gp3",
      size_gb: 800,
      iops_used: 0,
      idle_days: 30,
    },
    tf_address: "aws_ebs_volume.model_weights_cache",
    estimated_monthly_cost: 64.00,
    is_protected: false,
    status: "resolved",
    created_at: "2024-11-14T06:05:00Z",
    updated_at: "2024-11-15T11:20:00Z",
  },
  {
    id: "fnd-ebs-004",
    scan_id: "scan-prod-us-east-1-002",
    resource_id: "vol-0f81c9a123bc4001",
    resource_type: "EBS",
    resource_name: "postgres-backup-temp-vol",
    region: "us-east-1",
    account_id: "1289****4901",
    service_team: "core-platform",
    issue: "500 GB gp3 volume in available state for 62 days. Snapshot verified present.",
    metrics: {
      volume_type: "gp3",
      size_gb: 500,
      idle_days: 62,
    },
    tf_address: "aws_ebs_volume.postgres_backup_temp",
    estimated_monthly_cost: 40.00,
    is_protected: false,
    status: "resolved",
    created_at: "2024-11-08T06:05:00Z",
    updated_at: "2024-11-09T08:45:00Z",
  },
  {
    id: "fnd-ec2-004",
    scan_id: "scan-prod-us-east-1-001",
    resource_id: "i-0d64d5a346de4004",
    resource_type: "EC2",
    resource_name: "catalog-cache-redis-replica",
    region: "us-east-1",
    account_id: "1289****4901",
    service_team: "search-infra",
    issue: "Instance oversized: CPU average 2.1% (peak 6.8%). Safe to downsize from t3.medium to t3.micro.",
    metrics: {
      avg_cpu: 2.1,
      p95_cpu: 4.8,
      max_cpu: 6.8,
      instance_type: "t3.medium",
      lookback_days: 14,
    },
    tf_address: "aws_instance.catalog_cache_replica",
    estimated_monthly_cost: 30.37,
    is_protected: false,
    status: "open",
    created_at: "2024-11-20T06:01:00Z",
    updated_at: "2024-11-20T06:01:00Z",
  },
  {
    id: "fnd-ec2-005",
    scan_id: "scan-prod-us-east-1-001",
    resource_id: "i-0e75f7a457de4005",
    resource_type: "EC2",
    resource_name: "dev-qa-environment-host-2",
    region: "us-west-2",
    account_id: "1289****4901",
    service_team: "growth-api",
    issue: "Instance idle with CPU < 1.0% for 21 days. Root volume billing actively.",
    metrics: {
      avg_cpu: 0.9,
      p95_cpu: 1.8,
      instance_type: "t3.small",
      lookback_days: 14,
    },
    tf_address: "aws_instance.qa_host_2",
    estimated_monthly_cost: 15.18,
    is_protected: false,
    status: "resolved",
    created_at: "2024-11-05T06:01:00Z",
    updated_at: "2024-11-06T15:10:00Z",
  },
  {
    id: "fnd-ebs-005",
    scan_id: "scan-prod-us-east-1-002",
    resource_id: "vol-0b45e5e567bc4005",
    resource_type: "EBS",
    resource_name: "ci-runner-build-cache-vol",
    region: "us-east-1",
    account_id: "1289****4901",
    service_team: "core-platform",
    issue: "150 GB gp3 volume orphaned after CI runner termination (90 days unattached).",
    metrics: {
      volume_type: "gp3",
      size_gb: 150,
      idle_days: 90,
    },
    tf_address: "aws_ebs_volume.ci_runner_cache",
    estimated_monthly_cost: 12.00,
    is_protected: false,
    status: "resolved",
    created_at: "2024-11-02T06:05:00Z",
    updated_at: "2024-11-03T10:00:00Z",
  },
  {
    id: "fnd-eip-001",
    scan_id: "scan-prod-us-east-1-003",
    resource_id: "eipalloc-01ab23cd45ef0001",
    resource_type: "EIP",
    resource_name: "payments-old-gateway-eip",
    region: "us-east-1",
    account_id: "1289****4901",
    service_team: "payments-service",
    issue: "Static IPv4 address allocated with zero network interfaces attached for 78 days.",
    metrics: {
      public_ip: "52.84.112.***",
      domain: "vpc",
      idle_days: 78,
    },
    tf_address: "aws_eip.payments_old_gateway",
    estimated_monthly_cost: 3.65,
    is_protected: false,
    status: "resolved",
    created_at: "2024-11-01T06:10:00Z",
    updated_at: "2024-11-02T09:20:00Z",
  },
  {
    id: "fnd-eip-002",
    scan_id: "scan-prod-us-east-1-003",
    resource_id: "eipalloc-02bc34de56fa0002",
    resource_type: "EIP",
    resource_name: "external-partner-ingress-eip",
    region: "us-west-2",
    account_id: "1289****4901",
    service_team: "payments-service",
    issue: "Unassociated Elastic IP allocated for external webhook migration that concluded.",
    metrics: {
      public_ip: "44.228.190.***",
      domain: "vpc",
      idle_days: 40,
    },
    tf_address: "aws_eip.partner_ingress",
    estimated_monthly_cost: 3.65,
    is_protected: false,
    status: "open",
    created_at: "2024-11-20T06:10:00Z",
    updated_at: "2024-11-20T06:10:00Z",
  },
  {
    id: "fnd-eip-003",
    scan_id: "scan-prod-us-east-1-003",
    resource_id: "eipalloc-03cd45ef67ab0003",
    resource_type: "EIP",
    resource_name: "legacy-vpn-failover-ip",
    region: "eu-west-1",
    account_id: "1289****4901",
    service_team: "core-platform",
    issue: "Unassociated Elastic IP in eu-west-1 from retired client VPN tunnel.",
    metrics: {
      public_ip: "54.72.18.***",
      domain: "vpc",
      idle_days: 110,
    },
    tf_address: "aws_eip.vpn_failover_ip",
    estimated_monthly_cost: 3.65,
    is_protected: false,
    status: "open",
    created_at: "2024-11-20T06:10:00Z",
    updated_at: "2024-11-20T06:10:00Z",
  },
  {
    id: "fnd-ebs-006",
    scan_id: "scan-prod-us-east-1-002",
    resource_id: "vol-0a36d4f789bc4006",
    resource_type: "EBS",
    resource_name: "compliance-archive-cold-vol",
    region: "us-east-1",
    account_id: "1289****4901",
    service_team: "core-platform",
    issue: "2,000 GB gp3 volume unattached for 180 days, but marked protected=true for SOC2 compliance.",
    metrics: {
      volume_type: "gp3",
      size_gb: 2000,
      idle_days: 180,
    },
    tf_address: "aws_ebs_volume.compliance_archive",
    estimated_monthly_cost: 160.00,
    is_protected: true,
    status: "ignored",
    created_at: "2024-11-10T06:05:00Z",
    updated_at: "2024-11-10T06:05:00Z",
  },
];

export const DEMO_PRS: PRSummary[] = [
  {
    id: "pr-101",
    pr_number: 101,
    title: "[CostPilot] delete c5.2xlarge: ml-training-eval-worker — Save ~$248.20/mo",
    resource_id: "i-0a91f8c213de4001",
    resource_type: "EC2",
    resource_name: "ml-training-eval-worker",
    service_team: "data-platform",
    action: "delete",
    risk_level: "low",
    estimated_savings: 248.20,
    pr_status: "open",
    pr_url: "https://github.com/costpilot/costpilot-infra/pull/101",
    branch_name: "costpilot/fix/ec2/4001",
    commit_sha: "7f92a18b",
    author: "costpilot-agent[bot]",
    created_at: "2024-11-20T06:15:00Z",
    terraform_plan: `Terraform will perform the following actions:

  # aws_instance.ml_eval_worker will be destroyed
  - resource "aws_instance" "ml_eval_worker" {
      - ami                          = "ami-0c7217cdde317cfec" -> null
      - arn                          = "arn:aws:ec2:us-east-1:***:instance/i-0a91f8c213de4001" -> null
      - id                           = "i-0a91f8c213de4001" -> null
      - instance_type                = "c5.2xlarge" -> null
      - tags                         = {
          - "Environment" = "staging"
          - "Name"        = "ml-training-eval-worker"
          - "tf_address"  = "aws_instance.ml_eval_worker"
        } -> null
    }

Plan: 0 to add, 0 to change, 1 to destroy.
Monthly cost reduction: -$248.20`,
    diff_hcl: `- resource "aws_instance" "ml_eval_worker" {
-   ami           = data.aws_ami.amazon_linux_2.id
-   instance_type = "c5.2xlarge"
-   tags = {
-     Name       = "ml-training-eval-worker"
-     tf_address = "aws_instance.ml_eval_worker"
-   }
- }
+ # [CostPilot] Removed aws_instance.ml_eval_worker — CPU <0.8% for 14 days (2024-11-20T06:15:00Z)`,
    ci_checks: {
      validate: "passed",
      plan: "passed",
      security_scan: "passed",
    },
  },
  {
    id: "pr-102",
    pr_number: 102,
    title: "[CostPilot] delete io2 5000 IOPS: kafka-broker-3-recovery-vol — Save ~$195.00/mo",
    resource_id: "vol-0d63a7c345bc4003",
    resource_type: "EBS",
    resource_name: "kafka-broker-3-recovery-vol",
    service_team: "core-platform",
    action: "delete",
    risk_level: "low",
    estimated_savings: 195.00,
    pr_status: "open",
    pr_url: "https://github.com/costpilot/costpilot-infra/pull/102",
    branch_name: "costpilot/fix/ebs/4003",
    commit_sha: "a38d120c",
    author: "costpilot-agent[bot]",
    created_at: "2024-11-20T06:18:00Z",
    terraform_plan: `Terraform will perform the following actions:

  # aws_ebs_volume.kafka_recovery_vol will be destroyed
  - resource "aws_ebs_volume" "kafka_recovery_vol" {
      - id               = "vol-0d63a7c345bc4003" -> null
      - iops             = 5000 -> null
      - size             = 250 -> null
      - type             = "io2" -> null
    }

Plan: 0 to add, 0 to change, 1 to destroy.
Monthly cost reduction: -$195.00`,
    diff_hcl: `- resource "aws_ebs_volume" "kafka_recovery_vol" {
-   availability_zone = "us-east-1a"
-   size              = 250
-   type              = "io2"
-   iops              = 5000
- }
+ # [CostPilot] Removed aws_ebs_volume.kafka_recovery_vol — Unattached for 18 days (2024-11-20T06:18:00Z)`,
    ci_checks: {
      validate: "passed",
      plan: "passed",
      security_scan: "passed",
    },
  },
  {
    id: "pr-103",
    pr_number: 103,
    title: "[CostPilot] resize t3.medium -> t3.micro: catalog-cache-replica — Save ~$22.78/mo",
    resource_id: "i-0d64d5a346de4004",
    resource_type: "EC2",
    resource_name: "catalog-cache-redis-replica",
    service_team: "search-infra",
    action: "resize",
    risk_level: "medium",
    estimated_savings: 22.78,
    pr_status: "open",
    pr_url: "https://github.com/costpilot/costpilot-infra/pull/103",
    branch_name: "costpilot/fix/ec2/4004",
    commit_sha: "b819f321",
    author: "costpilot-agent[bot]",
    created_at: "2024-11-20T06:20:00Z",
    terraform_plan: `Terraform will perform the following actions:

  # aws_instance.catalog_cache_replica will be updated in-place
  ~ resource "aws_instance" "catalog_cache_replica" {
      ~ instance_type = "t3.medium" -> "t3.micro"
    }

Plan: 0 to add, 1 to change, 0 to destroy.
Monthly cost reduction: -$22.78`,
    diff_hcl: `  resource "aws_instance" "catalog_cache_replica" {
    ami           = data.aws_ami.amazon_linux_2.id
-   instance_type = "t3.medium"
+   instance_type = "t3.micro"
    tags          = { tf_address = "aws_instance.catalog_cache_replica" }
  }`,
    ci_checks: {
      validate: "passed",
      plan: "passed",
      security_scan: "passed",
    },
  },
  {
    id: "pr-104",
    pr_number: 104,
    title: "[CostPilot] delete eip: external-partner-ingress-eip — Save ~$3.65/mo",
    resource_id: "eipalloc-02bc34de56fa0002",
    resource_type: "EIP",
    resource_name: "external-partner-ingress-eip",
    service_team: "payments-service",
    action: "delete",
    risk_level: "low",
    estimated_savings: 3.65,
    pr_status: "open",
    pr_url: "https://github.com/costpilot/costpilot-infra/pull/104",
    branch_name: "costpilot/fix/eip/0002",
    commit_sha: "c902a714",
    author: "costpilot-agent[bot]",
    created_at: "2024-11-20T06:22:00Z",
    terraform_plan: `Terraform will perform the following actions:

  # aws_eip.partner_ingress will be destroyed
  - resource "aws_eip" "partner_ingress" {
      - id     = "eipalloc-02bc34de56fa0002" -> null
      - domain = "vpc" -> null
    }

Plan: 0 to add, 0 to change, 1 to destroy.`,
    diff_hcl: `- resource "aws_eip" "partner_ingress" {
-   domain = "vpc"
- }
+ # [CostPilot] Removed aws_eip.partner_ingress (2024-11-20T06:22:00Z)`,
    ci_checks: {
      validate: "passed",
      plan: "passed",
      security_scan: "passed",
    },
  },
  {
    id: "pr-105",
    pr_number: 105,
    title: "[CostPilot] delete eip: legacy-vpn-failover-ip — Save ~$3.65/mo",
    resource_id: "eipalloc-03cd45ef67ab0003",
    resource_type: "EIP",
    resource_name: "legacy-vpn-failover-ip",
    service_team: "core-platform",
    action: "delete",
    risk_level: "low",
    estimated_savings: 3.65,
    pr_status: "open",
    pr_url: "https://github.com/costpilot/costpilot-infra/pull/105",
    branch_name: "costpilot/fix/eip/0003",
    commit_sha: "d124b890",
    author: "costpilot-agent[bot]",
    created_at: "2024-11-20T06:25:00Z",
    terraform_plan: `Plan: 0 to add, 0 to change, 1 to destroy.`,
    diff_hcl: `- resource "aws_eip" "vpn_failover_ip" { ... }`,
    ci_checks: {
      validate: "passed",
      plan: "passed",
      security_scan: "passed",
    },
  },
  {
    id: "pr-099",
    pr_number: 99,
    title: "[CostPilot] delete m5.xlarge: analytics-spark-master-staging — Save ~$140.16/mo",
    resource_id: "i-0b82f7c124de4002",
    resource_type: "EC2",
    resource_name: "analytics-spark-master-staging",
    service_team: "data-platform",
    action: "delete",
    risk_level: "low",
    estimated_savings: 140.16,
    pr_status: "merged",
    pr_url: "https://github.com/costpilot/costpilot-infra/pull/99",
    branch_name: "costpilot/fix/ec2/4002",
    commit_sha: "e812d45c",
    author: "costpilot-agent[bot]",
    created_at: "2024-11-15T06:15:00Z",
    merged_at: "2024-11-16T10:15:00Z",
    terraform_plan: `Plan: 0 to add, 0 to change, 1 to destroy.
Apply complete! Resources: 0 added, 0 changed, 1 destroyed.`,
    diff_hcl: `- resource "aws_instance" "spark_master_staging" { ... }`,
    ci_checks: {
      validate: "passed",
      plan: "passed",
      security_scan: "passed",
    },
  },
  {
    id: "pr-098",
    pr_number: 98,
    title: "[CostPilot] delete 1,200 GB gp3: opensearch-cold-storage — Save ~$96.00/mo",
    resource_id: "vol-0e72b8b234bc4002",
    resource_type: "EBS",
    resource_name: "opensearch-cold-storage-orphan",
    service_team: "search-infra",
    action: "delete",
    risk_level: "low",
    estimated_savings: 96.00,
    pr_status: "merged",
    pr_url: "https://github.com/costpilot/costpilot-infra/pull/98",
    branch_name: "costpilot/fix/ebs/4002",
    commit_sha: "f921e56b",
    author: "costpilot-agent[bot]",
    created_at: "2024-11-12T06:15:00Z",
    merged_at: "2024-11-13T14:30:00Z",
    terraform_plan: `Plan: 0 to add, 0 to change, 1 to destroy.
Apply complete! Resources: 0 added, 0 changed, 1 destroyed.`,
    diff_hcl: `- resource "aws_ebs_volume" "opensearch_cold_storage" { ... }`,
    ci_checks: {
      validate: "passed",
      plan: "passed",
      security_scan: "passed",
    },
  },
  {
    id: "pr-097",
    pr_number: 97,
    title: "[CostPilot] delete 800 GB gp3: model-weights-cache — Save ~$64.00/mo",
    resource_id: "vol-0c54f6d456bc4004",
    resource_type: "EBS",
    resource_name: "model-weights-cache-staging",
    service_team: "data-platform",
    action: "delete",
    risk_level: "low",
    estimated_savings: 64.00,
    pr_status: "merged",
    pr_url: "https://github.com/costpilot/costpilot-infra/pull/97",
    branch_name: "costpilot/fix/ebs/4004",
    commit_sha: "712a450e",
    author: "costpilot-agent[bot]",
    created_at: "2024-11-14T06:15:00Z",
    merged_at: "2024-11-15T11:20:00Z",
    terraform_plan: `Apply complete! Resources: 0 added, 0 changed, 1 destroyed.`,
    diff_hcl: `- resource "aws_ebs_volume" "model_weights_cache" { ... }`,
    ci_checks: {
      validate: "passed",
      plan: "passed",
      security_scan: "passed",
    },
  },
  {
    id: "pr-096",
    pr_number: 96,
    title: "[CostPilot] delete 500 GB gp3: postgres-backup-temp — Save ~$40.00/mo",
    resource_id: "vol-0f81c9a123bc4001",
    resource_type: "EBS",
    resource_name: "postgres-backup-temp-vol",
    service_team: "core-platform",
    action: "delete",
    risk_level: "low",
    estimated_savings: 40.00,
    pr_status: "merged",
    pr_url: "https://github.com/costpilot/costpilot-infra/pull/96",
    branch_name: "costpilot/fix/ebs/4001",
    commit_sha: "823b561f",
    author: "costpilot-agent[bot]",
    created_at: "2024-11-08T06:15:00Z",
    merged_at: "2024-11-09T08:45:00Z",
    terraform_plan: `Apply complete! Resources: 0 added, 0 changed, 1 destroyed.`,
    diff_hcl: `- resource "aws_ebs_volume" "postgres_backup_temp" { ... }`,
    ci_checks: {
      validate: "passed",
      plan: "passed",
      security_scan: "passed",
    },
  },
  {
    id: "pr-095",
    pr_number: 95,
    title: "[CostPilot] delete t3.small: dev-qa-host-2 — Save ~$15.18/mo",
    resource_id: "i-0e75f7a457de4005",
    resource_type: "EC2",
    resource_name: "dev-qa-environment-host-2",
    service_team: "growth-api",
    action: "delete",
    risk_level: "low",
    estimated_savings: 15.18,
    pr_status: "merged",
    pr_url: "https://github.com/costpilot/costpilot-infra/pull/95",
    branch_name: "costpilot/fix/ec2/4005",
    commit_sha: "934c672a",
    author: "costpilot-agent[bot]",
    created_at: "2024-11-05T06:15:00Z",
    merged_at: "2024-11-06T15:10:00Z",
    terraform_plan: `Apply complete! Resources: 0 added, 0 changed, 1 destroyed.`,
    diff_hcl: `- resource "aws_instance" "qa_host_2" { ... }`,
    ci_checks: {
      validate: "passed",
      plan: "passed",
      security_scan: "passed",
    },
  },
  {
    id: "pr-094",
    pr_number: 94,
    title: "[CostPilot] delete 150 GB gp3: ci-runner-build-cache — Save ~$12.00/mo",
    resource_id: "vol-0b45e5e567bc4005",
    resource_type: "EBS",
    resource_name: "ci-runner-build-cache-vol",
    service_team: "core-platform",
    action: "delete",
    risk_level: "low",
    estimated_savings: 12.00,
    pr_status: "merged",
    pr_url: "https://github.com/costpilot/costpilot-infra/pull/94",
    branch_name: "costpilot/fix/ebs/567b",
    commit_sha: "a45d783b",
    author: "costpilot-agent[bot]",
    created_at: "2024-11-02T06:15:00Z",
    merged_at: "2024-11-03T10:00:00Z",
    terraform_plan: `Apply complete! Resources: 0 added, 0 changed, 1 destroyed.`,
    diff_hcl: `- resource "aws_ebs_volume" "ci_runner_cache" { ... }`,
    ci_checks: {
      validate: "passed",
      plan: "passed",
      security_scan: "passed",
    },
  },
  {
    id: "pr-093",
    pr_number: 93,
    title: "[CostPilot] delete eip: payments-old-gateway — Save ~$3.65/mo",
    resource_id: "eipalloc-01ab23cd45ef0001",
    resource_type: "EIP",
    resource_name: "payments-old-gateway-eip",
    service_team: "payments-service",
    action: "delete",
    risk_level: "low",
    estimated_savings: 3.65,
    pr_status: "merged",
    pr_url: "https://github.com/costpilot/costpilot-infra/pull/93",
    branch_name: "costpilot/fix/eip/0001",
    commit_sha: "b56e894c",
    author: "costpilot-agent[bot]",
    created_at: "2024-11-01T06:15:00Z",
    merged_at: "2024-11-02T09:20:00Z",
    terraform_plan: `Apply complete! Resources: 0 added, 0 changed, 1 destroyed.`,
    diff_hcl: `- resource "aws_eip" "payments_old_gateway" { ... }`,
    ci_checks: {
      validate: "passed",
      plan: "passed",
      security_scan: "passed",
    },
  },
];

export const DEMO_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: "aud-025",
    event_type: "terraform_apply_completed",
    resource_id: "i-0b82f7c124de4002",
    resource_type: "EC2",
    severity: "success",
    actor: "GitHub Actions (OIDC)",
    summary: "Terraform apply completed for PR #99. Destroyed idle m5.xlarge instance.",
    details: {
      pr_number: 99,
      action: "delete",
      resource: "aws_instance.spark_master_staging",
      savings_verified: "$140.16/mo",
      terraform_version: "1.7.5",
      run_id: "gh-actions-run-9812401",
    },
    created_at: "2024-11-16T10:15:00Z",
  },
  {
    id: "aud-024",
    event_type: "github_pr_merged",
    resource_id: "i-0b82f7c124de4002",
    resource_type: "EC2",
    severity: "info",
    actor: "Platform Lead (sarah.chen)",
    summary: "PR #99 approved and merged to main. Triggered automated terraform apply workflow.",
    details: {
      pr_number: 99,
      merged_by: "sarah.chen@company.com",
      branch: "costpilot/fix/ec2/4002",
      approvals: 2,
    },
    created_at: "2024-11-16T10:12:00Z",
  },
  {
    id: "aud-023",
    event_type: "github_pr_opened",
    resource_id: "i-0a91f8c213de4001",
    resource_type: "EC2",
    severity: "info",
    actor: "CostPilot Agent Pod",
    summary: "Opened PR #101 proposing deletion of idle c5.2xlarge. Plan verified.",
    details: {
      pr_number: 101,
      pr_url: "https://github.com/costpilot/costpilot-infra/pull/101",
      estimated_savings: "$248.20/mo",
      risk_rating: "low",
    },
    created_at: "2024-11-20T06:15:00Z",
  },
  {
    id: "aud-022",
    event_type: "terraform_plan_diff",
    resource_id: "i-0a91f8c213de4001",
    resource_type: "EC2",
    severity: "success",
    actor: "Deterministic Fixer",
    summary: "Terraform plan succeeded with 0 to add, 0 to change, 1 to destroy.",
    details: {
      tf_address: "aws_instance.ml_eval_worker",
      plan_status: "clean",
      exit_code: 0,
    },
    created_at: "2024-11-20T06:14:40Z",
  },
  {
    id: "aud-021",
    event_type: "terraform_validate_passed",
    resource_id: "i-0a91f8c213de4001",
    resource_type: "EC2",
    severity: "success",
    actor: "Deterministic Fixer",
    summary: "HCL syntax formatting and schema validation passed cleanly.",
    details: {
      fmt_status: "formatted",
      validate_status: "success",
    },
    created_at: "2024-11-20T06:14:20Z",
  },
  {
    id: "aud-020",
    event_type: "terraform_ast_modified",
    resource_id: "i-0a91f8c213de4001",
    resource_type: "EC2",
    severity: "info",
    actor: "Deterministic Fixer",
    summary: "Commented out aws_instance.ml_eval_worker in terraform/main.tf with reason header.",
    details: {
      file: "terraform/main.tf",
      lines_modified: "140-155",
      action: "comment_block",
    },
    created_at: "2024-11-20T06:14:10Z",
  },
  {
    id: "aud-019",
    event_type: "guardrail_check_passed",
    resource_id: "i-0a91f8c213de4001",
    resource_type: "EC2",
    severity: "success",
    actor: "Safety Guardrail Engine",
    summary: "All 6 deterministic code guardrails passed for i-0a91f8c213de4001.",
    details: {
      is_protected_check: "passed (false)",
      activity_cpu_check: "passed (0.8% < 10.0%)",
      allowlist_check: "passed (aws_instance)",
      forbidden_prefix_check: "passed",
      duplicate_pr_check: "passed (no open PR)",
    },
    created_at: "2024-11-20T06:13:50Z",
  },
  {
    id: "aud-018",
    event_type: "bedrock_verdict_received",
    resource_id: "i-0a91f8c213de4001",
    resource_type: "EC2",
    severity: "info",
    actor: "Amazon Bedrock (Claude 3 Haiku)",
    summary: "Bedrock returned verdict: action=delete, risk=low, confidence=0.98.",
    details: {
      model_id: "anthropic.claude-3-haiku-20240307-v1:0",
      reasoning: "Instance has remained at <1.4% CPU over 14 consecutive days with zero ingress. Confirmed test-eval worker from ended Q3 benchmark.",
      tokens_input: 412,
      tokens_output: 84,
      latency_ms: 620,
    },
    created_at: "2024-11-20T06:13:40Z",
  },
  {
    id: "aud-017",
    event_type: "bedrock_prompt_sanitized",
    resource_id: "i-0a91f8c213de4001",
    resource_type: "EC2",
    severity: "info",
    actor: "Data Redaction Layer",
    summary: "Sanitized AWS account ID 128956784901 and internal ARNs prior to Bedrock API call.",
    details: {
      account_id_masked: "1289****4901",
      arns_masked_count: 2,
      ips_masked_count: 1,
    },
    created_at: "2024-11-20T06:13:30Z",
  },
  {
    id: "aud-016",
    event_type: "guardrail_blocked",
    resource_id: "i-0c73e6b235de4003",
    resource_type: "EC2",
    severity: "warning",
    actor: "Safety Guardrail Engine",
    summary: "Guardrail blocked deletion of i-0c73e6b235de4003: resource tagged protected=true.",
    details: {
      rule: "protected_resource",
      tag_detected: "protected=true",
      action_attempted: "delete",
      outcome: "downgraded_to_ignore",
    },
    created_at: "2024-11-10T06:03:00Z",
  },
  {
    id: "aud-015",
    event_type: "scan_completed",
    resource_id: null,
    resource_type: null,
    severity: "success",
    actor: "Kubernetes Scanner Pod",
    summary: "EC2 Idle Scan completed in 74s across 48 instances. 5 waste findings detected.",
    details: {
      scanner: "ec2_idle",
      instances_scanned: 48,
      flagged_count: 5,
      region: "us-east-1",
    },
    created_at: "2024-11-20T06:01:14Z",
  },
  {
    id: "aud-014",
    event_type: "cloudwatch_queried",
    resource_id: null,
    resource_type: null,
    severity: "info",
    actor: "Kubernetes Scanner Pod",
    summary: "Queried CloudWatch MetricStatistics for CPUUtilization across 14-day window.",
    details: {
      period: 86400,
      statistics: ["Average", "Maximum"],
      lookback_days: 14,
    },
    created_at: "2024-11-20T06:00:30Z",
  },
  {
    id: "aud-013",
    event_type: "scan_started",
    resource_id: null,
    resource_type: null,
    severity: "info",
    actor: "Kubernetes CronJob",
    summary: "CronJob costpilot-scanner triggered scheduled execution cycle.",
    details: {
      schedule: "0 */6 * * *",
      pod_name: "costpilot-scanner-289410-x8k2p",
      memory_requested: "128Mi",
      memory_limit: "256Mi",
    },
    created_at: "2024-11-20T06:00:00Z",
  },
];

export const DEMO_SAVINGS_BY_TYPE: SavingsByType[] = [
  { type: "EC2 Instances", savings: 633.99, count: 5, percentage: 44.4, color: "#8b5cf6" },
  { type: "EBS gp3 / io2", savings: 567.00, count: 6, percentage: 39.7, color: "#06b6d4" },
  { type: "Elastic IPs", savings: 10.95, count: 3, percentage: 0.8, color: "#f43f5e" },
  { type: "Protected Guardrail", savings: 216.56, count: 2, percentage: 15.1, color: "#10b981" },
];

export const DEMO_SAVINGS_BY_TEAM: SavingsByTeam[] = [
  { team: "Data Platform", savings: 516.36, resources: 4, color: "#8b5cf6" },
  { team: "Core Platform", savings: 485.73, resources: 5, color: "#06b6d4" },
  { team: "Search Infra", savings: 246.37, resources: 2, color: "#3b82f6" },
  { team: "Growth API", savings: 15.18, resources: 1, color: "#f59e0b" },
  { team: "Payments Service", savings: 7.30, resources: 2, color: "#10b981" },
];

export const DEMO_SAVINGS_TREND: SavingsTrend[] = [
  { date: "Oct 22", cumulative: 0, daily: 0 },
  { date: "Oct 25", cumulative: 15.18, daily: 15.18 },
  { date: "Oct 28", cumulative: 27.18, daily: 12.00 },
  { date: "Nov 02", cumulative: 30.83, daily: 3.65 },
  { date: "Nov 06", cumulative: 46.01, daily: 15.18 },
  { date: "Nov 09", cumulative: 86.01, daily: 40.00 },
  { date: "Nov 13", cumulative: 182.01, daily: 96.00 },
  { date: "Nov 15", cumulative: 246.01, daily: 64.00 },
  { date: "Nov 16", cumulative: 386.17, daily: 140.16 },
  { date: "Nov 18", cumulative: 581.17, daily: 195.00 },
  { date: "Nov 20", cumulative: 1428.50, daily: 847.33 },
];

export const DEMO_TRUSTED_ADVISOR_CHECKS: TrustedAdvisorCheck[] = [
  {
    id: "ta-cost-001",
    category: "cost",
    name: "Amazon EC2 Low Utilization Instances",
    status: "action_recommended",
    flaggedResources: 5,
    potentialSavings: 433.91,
    description: "Instances with average CPU < 5% and network I/O < 5 MB/day over a 14-day lookback window.",
    recommendation: "Terminate or downsize flagged EC2 instances via automated CostPilot Terraform PRs.",
  },
  {
    id: "ta-cost-002",
    category: "cost",
    name: "Unattached EBS gp2/gp3/io2 Volumes",
    status: "action_recommended",
    flaggedResources: 6,
    potentialSavings: 407.00,
    description: "EBS storage volumes in 'available' state for > 14 days with zero I/O operations.",
    recommendation: "Create final snapshots where required and safely delete orphan volumes via Terraform.",
  },
  {
    id: "ta-cost-003",
    category: "cost",
    name: "Unassociated Elastic IP Addresses",
    status: "action_recommended",
    flaggedResources: 3,
    potentialSavings: 10.95,
    description: "Allocated IPv4 addresses not associated with running instances or active network interfaces.",
    recommendation: "Release idle Elastic IPs to eliminate recurring AWS hourly charges.",
  },
  {
    id: "ta-perf-001",
    category: "performance",
    name: "High Utilization Graviton3 Migration Candidates",
    status: "action_recommended",
    flaggedResources: 4,
    potentialSavings: 285.40,
    description: "Compute-heavy c5/m5 workloads eligible for AWS Graviton3 (c7g/m7g) with 25% better price-performance.",
    recommendation: "Upgrade instance types to ARM-based Graviton3 processors.",
  },
  {
    id: "ta-perf-002",
    category: "performance",
    name: "EBS Provisioned IOPS (io2) Over-allocation",
    status: "investigation_recommended",
    flaggedResources: 2,
    potentialSavings: 390.00,
    description: "io2 volumes provisioned for 5,000 IOPS consuming less than 120 IOPS at peak.",
    recommendation: "Migrate to gp3 with provisioned throughput to achieve identical SLA at 70% lower cost.",
  },
  {
    id: "ta-fault-001",
    category: "fault_tolerance",
    name: "Single-AZ EC2 Workloads (Lack of Multi-AZ)",
    status: "action_recommended",
    flaggedResources: 3,
    description: "Production workloads deployed in a single Availability Zone without Auto Scaling fallback.",
    recommendation: "Migrate to multi-AZ Auto Scaling Group spanning us-east-1a and us-east-1b.",
  },
  {
    id: "ta-sec-001",
    category: "security",
    name: "Unencrypted EBS Volumes at Rest",
    status: "investigation_recommended",
    flaggedResources: 2,
    description: "Volumes created without default AWS KMS customer-managed key encryption.",
    recommendation: "Enable KMS key encryption on target volumes in Terraform baseline.",
  },
  {
    id: "ta-sec-002",
    category: "security",
    name: "Security Groups Unrestricted Ingress (Port 22/3389)",
    status: "ok",
    flaggedResources: 0,
    description: "No security groups permit global 0.0.0.0/0 ingress to management ports.",
    recommendation: "Compliant with AWS Well-Architected Security Pillar.",
  },
];

export const DEMO_ARCHITECTURE_COMPARISON: ArchitectureComparison = {
  title: "Full-Stack Enterprise Cloud Redesign",
  existingBudgetMonthly: 2840.00,
  recommendedBudgetMonthly: 1180.00,
  monthlySavings: 1660.00,
  savingsPercentage: 58.5,
  annualSavings: 19920.00,
  efficiencyGain: "+240% Throughput, -45ms P99 Latency",
  wellArchitectedScoreBefore: 42,
  wellArchitectedScoreAfter: 96,
  components: [
    {
      layer: "Compute",
      legacyService: "4x Unmanaged c5.2xlarge EC2 (Single-AZ)",
      legacyCost: 992.80,
      legacyEfficiency: "Single-point-of-failure, 12% avg CPU, no auto-scaling",
      recommendedService: "Multi-AZ AWS ECS Fargate on Graviton3 (c7g)",
      recommendedCost: 348.00,
      recommendedEfficiency: "Multi-AZ auto-scaling, zero idle waste, ARM64 efficiency (+25%)",
      improvementSummary: "Replaces idle monolithic instances with serverless container tasks that scale to zero during off-peak hours.",
      pillarAlignments: ["Cost Optimization", "Reliability", "Performance Efficiency"],
    },
    {
      layer: "Storage",
      legacyService: "Legacy gp2 & Over-provisioned io2 (5000 IOPS)",
      legacyCost: 580.00,
      legacyEfficiency: "Detached orphan volumes, unoptimized provisioned IOPS charges",
      recommendedService: "Standardized gp3 (3,000 baseline IOPS) + S3 Glacier Archive",
      recommendedCost: 165.00,
      recommendedEfficiency: "Burst throughput up to 125 MB/s, automatic cold lifecycle pruning",
      improvementSummary: "Converts legacy gp2 and idle io2 storage into cost-effective gp3 with automated snapshot lifecycle policies.",
      pillarAlignments: ["Cost Optimization", "Operational Excellence"],
    },
    {
      layer: "Database",
      legacyService: "Self-managed PostgreSQL on EC2 m5.xlarge",
      legacyCost: 480.00,
      legacyEfficiency: "Manual backups, zero failover replication, maintenance downtime",
      recommendedService: "Amazon Aurora Serverless v2 PostgreSQL (Multi-AZ)",
      recommendedCost: 220.00,
      recommendedEfficiency: "Automated point-in-time recovery, dynamic ACU scaling, 99.99% SLA",
      improvementSummary: "Transitions fragile self-hosted database to managed serverless Aurora with sub-second replication and instant scaling.",
      pillarAlignments: ["Reliability", "Security", "Cost Optimization"],
    },
    {
      layer: "Networking & CDN",
      legacyService: "Direct EC2 Origin Ingress & Unassociated EIPs",
      legacyCost: 460.00,
      legacyEfficiency: "High internet data egress fees, DDoS vulnerability, no caching",
      recommendedService: "Amazon CloudFront CDN + ElastiCache Serverless Redis",
      recommendedCost: 185.00,
      recommendedEfficiency: "85% cache hit ratio, origin shield protection, sub-millisecond reads",
      improvementSummary: "Offloads 85% of static and dynamic API traffic to the edge, slashing EC2 bandwidth costs while accelerating global latency.",
      pillarAlignments: ["Performance Efficiency", "Security", "Cost Optimization"],
    },
    {
      layer: "Security",
      legacyService: "Default AWS Managed Keys, Public Subnet Hosts",
      legacyCost: 327.20,
      legacyEfficiency: "Exposed public interfaces, lack of centralized audit trails",
      recommendedService: "AWS KMS Customer-Managed Keys + VPC PrivateLink Endpoints",
      recommendedCost: 262.00,
      recommendedEfficiency: "Isolated private subnets, envelope encryption, SOC2/HIPAA compliance",
      improvementSummary: "Removes public IP exposure by routing traffic entirely through AWS PrivateLink and dedicated encrypted gateways.",
      pillarAlignments: ["Security", "Operational Excellence"],
    },
  ],
  migrationTerraformHcl: `# =============================================================================
# CostPilot Target Architecture: AWS Well-Architected & Cost-Optimized Blueprint
# Monthly Budget: $1,180.00/mo (Saved $1,660.00/mo — 58.5% Budget Reduction)
# Pillars: Cost Optimization • Performance Efficiency • Reliability • Security
# =============================================================================

# 1. Multi-AZ VPC with Private Subnets & VPC Endpoints
resource "aws_vpc" "well_architected" {
  cidr_block           = "10.0.0.0/16"
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = {
    Name       = "costpilot-target-vpc"
    tf_address = "aws_vpc.well_architected"
    Compliance = "well-architected"
  }
}

# 2. Serverless Graviton3 Container Compute (Replaces 4x oversized c5.2xlarge)
resource "aws_ecs_cluster" "app_cluster" {
  name = "costpilot-optimized-cluster"

  setting {
    name  = "containerInsights"
    value = "enabled"
  }
}

resource "aws_ecs_task_definition" "app_task" {
  family                   = "costpilot-workload"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = "1024"
  memory                   = "2048"
  runtime_platform {
    cpu_architecture        = "ARM64" # AWS Graviton3: 25% price-performance gain
    operating_system_family = "LINUX"
  }

  container_definitions = jsonencode([{
    name      = "api-service"
    image     = "128949014901.dkr.ecr.us-east-1.amazonaws.com/api:latest"
    essential = true
    portMappings = [{ containerPort = 8080, hostPort = 8080 }]
  }])
}

# 3. Amazon Aurora Serverless v2 PostgreSQL (Replaces self-managed EC2 Postgres)
resource "aws_rds_cluster" "aurora_serverless" {
  cluster_identifier = "costpilot-aurora-cluster"
  engine             = "aurora-postgresql"
  engine_mode        = "provisioned"
  engine_version     = "15.4"
  database_name      = "costpilot"
  master_username    = "dbadmin"
  manage_master_user_password = true

  serverlessv2_scaling_configuration {
    min_capacity = 0.5 # Scales down to 0.5 ACU ($0.06/hr) during low traffic
    max_capacity = 8.0
  }

  storage_encrypted = true
  deletion_protection = true

  tags = {
    tf_address = "aws_rds_cluster.aurora_serverless"
    Tier       = "database"
  }
}

# 4. Standardized gp3 Storage with S3 Glacier Lifecycle
resource "aws_ebs_volume" "app_persistent_storage" {
  availability_zone = "us-east-1a"
  size              = 100
  type              = "gp3"
  iops              = 3000 # Baseline included free with gp3
  throughput        = 125  # Baseline included free with gp3
  encrypted         = true

  tags = {
    Name       = "costpilot-app-gp3"
    tf_address = "aws_ebs_volume.app_persistent_storage"
  }
}

# 5. Amazon CloudFront Global Edge Cache (Cuts 85% of origin egress bandwidth)
resource "aws_cloudfront_distribution" "api_cdn" {
  enabled             = true
  is_ipv6_enabled     = true
  default_root_object = "index.html"

  origin {
    domain_name = "api.internal.costpilot.io"
    origin_id   = "CostPilotOrigin"
  }

  default_cache_behavior {
    allowed_methods  = ["GET", "HEAD", "OPTIONS"]
    cached_methods   = ["GET", "HEAD"]
    target_origin_id = "CostPilotOrigin"
    viewer_protocol_policy = "redirect-to-https"

    forwarded_values {
      query_string = false
      cookies { forward = "none" }
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }
}`,
};

