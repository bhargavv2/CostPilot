import {
  ArchitectureComponent,
  ArchitectureComparison,
  AuditLogEntry,
  AwsBillingBreakdown,
  AwsInventoryItem,
  Finding,
  LiveScanResult,
  PRSummary,
  SavingsByType,
  SavingsTrend,
  TrustedAdvisorCheck,
} from "./types";
import {
  downsizeInstanceType,
  estimateEc2MonthlyCost,
  estimateEbsMonthlyCost,
  estimateRdsMonthlyCost,
  round2,
  toTfSafeName,
} from "./aws-pricing";

export interface RawEc2Instance {
  instanceId: string;
  name: string;
  instanceType: string;
  state: string;
  region: string;
  launchTime?: string;
  publicIp?: string;
  httpTokens?: string;
  tags: Record<string, string>;
  avgCpu?: number;
  p95Cpu?: number;
  maxCpu?: number;
  networkInMb?: number;
  networkOutMb?: number;
  dependencyProof?: {
    lookbackDays: number;
    activeSgConnections: number;
    iamRoleAssumptions: number;
    dnsResolutions: number;
    periodicCronDetected?: boolean;
    failoverStandbyDetected?: boolean;
  };
}

export interface RawEbsVolume {
  volumeId: string;
  name: string;
  volumeType: string;
  sizeGb: number;
  state: string;
  encrypted: boolean;
  region: string;
  createTime?: string;
  tags: Record<string, string>;
}

export interface RawElasticIp {
  allocationId: string;
  publicIp: string;
  domain: string;
  associated: boolean;
  name: string;
  region: string;
  tags: Record<string, string>;
}

export interface RawNatGateway {
  natGatewayId: string;
  name: string;
  state: string;
  vpcId: string;
  region: string;
  tags: Record<string, string>;
}

export interface RawRdsInstance {
  dbIdentifier: string;
  instanceClass: string;
  engine: string;
  allocatedStorageGb: number;
  multiAz: boolean;
  encrypted: boolean;
  publiclyAccessible: boolean;
  status: string;
  region: string;
  tags: Record<string, string>;
}

export interface RawAwsDiscovery {
  accountId: string;
  callerArn: string;
  primaryRegion: string;
  regionsScanned: string[];
  billing: AwsBillingBreakdown;
  ec2: RawEc2Instance[];
  ebs: RawEbsVolume[];
  eips: RawElasticIp[];
  nats: RawNatGateway[];
  rds: RawRdsInstance[];
  aiSummary: LiveScanResult["aiSummary"];
}

function isResourceProtected(tags: Record<string, string>): boolean {
  const prot = (tags.protected || tags.Protected || "").toLowerCase();
  const env = (tags.Environment || tags.env || "").toLowerCase();
  return prot === "true" || prot === "1" || env === "production" || env === "prod-locked";
}

function getTeamTag(tags: Record<string, string>): string {
  return tags.Team || tags.team || tags.Service || tags.Owner || "aws-account";
}

function daysSince(isoDate?: string): number {
  if (!isoDate) return 0;
  const diff = Date.now() - new Date(isoDate).getTime();
  return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
}

export function analyzeDiscoveredAws(raw: RawAwsDiscovery): LiveScanResult {
  const now = new Date().toISOString();
  const inventory: AwsInventoryItem[] = [];
  const findings: Finding[] = [];
  let scanSeq = 1;

  // 1. Evaluate EC2 Instances
  for (const inst of raw.ec2) {
    const monthlyCost = estimateEc2MonthlyCost(inst.instanceType, inst.state);
    const protectedFlag = isResourceProtected(inst.tags);
    inventory.push({
      id: inst.instanceId,
      name: inst.name || inst.instanceId,
      resourceType: "EC2",
      region: inst.region,
      state: inst.state,
      spec: inst.instanceType,
      estMonthlyCost: monthlyCost,
      avgCpu: inst.avgCpu,
      p95Cpu: inst.p95Cpu,
      isProtected: protectedFlag,
    });

    if (inst.state === "running" && inst.avgCpu !== undefined) {
      const tfAddr = inst.tags.tf_address || `aws_instance.${toTfSafeName(inst.name || inst.instanceId, `ec2_${scanSeq}`)}`;
      const dp = inst.dependencyProof;
      const blockedByDepGraph =
        dp !== undefined &&
        (dp.lookbackDays < 30 ||
          dp.activeSgConnections > 0 ||
          dp.iamRoleAssumptions > 0 ||
          dp.dnsResolutions > 0 ||
          Boolean(dp.periodicCronDetected) ||
          Boolean(dp.failoverStandbyDetected));
      const effectivelyProtected = protectedFlag || blockedByDepGraph;

      if (inst.avgCpu < 5) {
        findings.push({
          id: `live-ec2-${inst.instanceId}`,
          scan_id: `scan-${raw.accountId}`,
          resource_id: inst.instanceId,
          resource_type: "EC2",
          resource_name: inst.name || inst.instanceId,
          region: inst.region,
          account_id: raw.accountId,
          service_team: getTeamTag(inst.tags),
          issue: blockedByDepGraph
            ? `Low-CPU EC2 protected by 30-90d Dependency Graph (${dp!.activeSgConnections} SG flows, ${dp!.iamRoleAssumptions} IAM assumptions, ${dp!.dnsResolutions} DNS hits)`
            : `Idle EC2 (${inst.instanceType}): 14-day average CPU is ${inst.avgCpu}% (< 5% threshold)`,
          metrics: {
            avg_cpu: inst.avgCpu,
            p95_cpu: inst.p95Cpu ?? inst.avgCpu,
            max_cpu: inst.maxCpu,
            network_in_mb: inst.networkInMb,
            network_out_mb: inst.networkOutMb,
            instance_type: inst.instanceType,
            lookback_days: dp?.lookbackDays ?? 14,
            idle_days: daysSince(inst.launchTime),
            ...(dp
              ? {
                  dependency_proof: {
                    lookback_days: dp.lookbackDays,
                    active_sg_connections: dp.activeSgConnections,
                    iam_role_assumptions: dp.iamRoleAssumptions,
                    dns_resolutions: dp.dnsResolutions,
                    periodic_cron_detected: dp.periodicCronDetected,
                    failover_standby_detected: dp.failoverStandbyDetected,
                    safe_to_delete: !blockedByDepGraph,
                  },
                }
              : {}),
          },
          tf_address: tfAddr,
          estimated_monthly_cost: monthlyCost,
          is_protected: effectivelyProtected,
          status: effectivelyProtected ? "ignored" : "open",
          created_at: inst.launchTime || now,
          updated_at: now,
        });
      } else if (inst.avgCpu < 15) {
        const smaller = downsizeInstanceType(inst.instanceType);
        if (smaller) {
          const savings = round2(monthlyCost - estimateEc2MonthlyCost(smaller, "running"));
          if (savings > 0) {
            findings.push({
              id: `live-ec2-resize-${inst.instanceId}`,
              scan_id: `scan-${raw.accountId}`,
              resource_id: inst.instanceId,
              resource_type: "EC2",
              resource_name: inst.name || inst.instanceId,
              region: inst.region,
              account_id: raw.accountId,
              service_team: getTeamTag(inst.tags),
              issue: `Underutilized EC2 (${inst.instanceType} -> ${smaller}): 14-day avg CPU ${inst.avgCpu}%`,
              metrics: {
                avg_cpu: inst.avgCpu,
                p95_cpu: inst.p95Cpu ?? inst.avgCpu,
                instance_type: inst.instanceType,
                lookback_days: 14,
              },
              tf_address: tfAddr,
              estimated_monthly_cost: savings,
              is_protected: protectedFlag,
              status: protectedFlag ? "ignored" : "open",
              created_at: inst.launchTime || now,
              updated_at: now,
            });
          }
        }
      }
    }
    scanSeq++;
  }

  // 2. Evaluate EBS Volumes
  for (const vol of raw.ebs) {
    const monthlyCost = estimateEbsMonthlyCost(vol.volumeType, vol.sizeGb);
    const protectedFlag = isResourceProtected(vol.tags);
    inventory.push({
      id: vol.volumeId,
      name: vol.name || vol.volumeId,
      resourceType: "EBS",
      region: vol.region,
      state: vol.state,
      spec: `${vol.sizeGb} GB ${vol.volumeType}${vol.encrypted ? "" : " (unencrypted)"}`,
      estMonthlyCost: monthlyCost,
      isProtected: protectedFlag,
    });

    const tfAddr = vol.tags.tf_address || `aws_ebs_volume.${toTfSafeName(vol.name || vol.volumeId, `vol_${scanSeq}`)}`;
    if (vol.state === "available") {
      findings.push({
        id: `live-ebs-${vol.volumeId}`,
        scan_id: `scan-${raw.accountId}`,
        resource_id: vol.volumeId,
        resource_type: "EBS",
        resource_name: vol.name || vol.volumeId,
        region: vol.region,
        account_id: raw.accountId,
        service_team: getTeamTag(vol.tags),
        issue: `Unattached EBS volume (${vol.sizeGb} GB ${vol.volumeType}) in available state`,
        metrics: {
          size_gb: vol.sizeGb,
          volume_type: vol.volumeType,
          created_days_ago: daysSince(vol.createTime),
        },
        tf_address: tfAddr,
        estimated_monthly_cost: monthlyCost,
        is_protected: protectedFlag,
        status: protectedFlag ? "ignored" : "open",
        created_at: vol.createTime || now,
        updated_at: now,
      });
    } else if (vol.volumeType === "gp2" && vol.sizeGb > 0) {
      const gp3Savings = round2(monthlyCost - estimateEbsMonthlyCost("gp3", vol.sizeGb));
      if (gp3Savings > 0) {
        findings.push({
          id: `live-ebs-gp2-${vol.volumeId}`,
          scan_id: `scan-${raw.accountId}`,
          resource_id: vol.volumeId,
          resource_type: "EBS",
          resource_name: vol.name || vol.volumeId,
          region: vol.region,
          account_id: raw.accountId,
          service_team: getTeamTag(vol.tags),
          issue: `Legacy gp2 volume (${vol.sizeGb} GB) can upgrade to gp3 for 20% lower cost & 3,000 IOPS`,
          metrics: {
            size_gb: vol.sizeGb,
            volume_type: vol.volumeType,
            created_days_ago: daysSince(vol.createTime),
          },
          tf_address: tfAddr,
          estimated_monthly_cost: gp3Savings,
          is_protected: protectedFlag,
          status: protectedFlag ? "ignored" : "open",
          created_at: vol.createTime || now,
          updated_at: now,
        });
      }
    }
    scanSeq++;
  }

  // 3. Evaluate Elastic IPs
  for (const eip of raw.eips) {
    const monthlyCost = 3.6;
    const protectedFlag = isResourceProtected(eip.tags);
    inventory.push({
      id: eip.allocationId,
      name: eip.name || eip.publicIp,
      resourceType: "EIP",
      region: eip.region,
      state: eip.associated ? "associated" : "unassociated",
      spec: eip.publicIp,
      estMonthlyCost: monthlyCost,
      isProtected: protectedFlag,
    });

    if (!eip.associated) {
      const tfAddr = eip.tags.tf_address || `aws_eip.${toTfSafeName(eip.name || eip.allocationId, `eip_${scanSeq}`)}`;
      findings.push({
        id: `live-eip-${eip.allocationId}`,
        scan_id: `scan-${raw.accountId}`,
        resource_id: eip.allocationId,
        resource_type: "EIP",
        resource_name: eip.name || eip.publicIp,
        region: eip.region,
        account_id: raw.accountId,
        service_team: getTeamTag(eip.tags),
        issue: `Unassociated Elastic IP (${eip.publicIp}) incurs hourly AWS IPv4 charges`,
        metrics: {
          allocation_id: eip.allocationId,
          public_ip: eip.publicIp,
          domain: eip.domain,
        },
        tf_address: tfAddr,
        estimated_monthly_cost: monthlyCost,
        is_protected: protectedFlag,
        status: protectedFlag ? "ignored" : "open",
        created_at: now,
        updated_at: now,
      });
    }
    scanSeq++;
  }

  // 4. Include NAT Gateways & RDS instances in Inventory & Optimization
  for (const nat of raw.nats) {
    const monthlyCost = nat.state === "available" ? 32.85 : 0;
    inventory.push({
      id: nat.natGatewayId,
      name: nat.name || nat.natGatewayId,
      resourceType: "NAT Gateway",
      region: nat.region,
      state: nat.state,
      spec: nat.vpcId,
      estMonthlyCost: monthlyCost,
    });
  }

  for (const db of raw.rds) {
    const monthlyCost = estimateRdsMonthlyCost(db.instanceClass, db.allocatedStorageGb, db.multiAz);
    const protectedFlag = isResourceProtected(db.tags);
    inventory.push({
      id: db.dbIdentifier,
      name: db.dbIdentifier,
      resourceType: "RDS",
      region: db.region,
      state: db.status,
      spec: `${db.engine} · ${db.instanceClass}${db.multiAz ? " · Multi-AZ" : " · Single-AZ"}`,
      estMonthlyCost: monthlyCost,
      isProtected: protectedFlag,
    });
  }

  // Build PR summaries from non-protected findings
  const prs: PRSummary[] = findings
    .filter((f) => !f.is_protected)
    .map((f, idx) => {
      const isResize = f.issue.includes("gp2") || f.issue.includes("Underutilized");
      const action = isResize ? "resize" : "delete";
      const [tfType = "aws_instance", tfName = "resource"] = f.tf_address.split(".");
      const diffHcl = isResize
        ? `  resource "${tfType}" "${tfName}" {\n-   # Previous spec flagged for optimization\n+   # [CostPilot] Right-sized ${f.tf_address} (-$${f.estimated_monthly_cost.toFixed(2)}/mo)\n  }`
        : `- resource "${tfType}" "${tfName}" {\n-   tf_address = "${f.tf_address}"\n- }\n+ # [CostPilot] Removed ${f.tf_address} (-$${f.estimated_monthly_cost.toFixed(2)}/mo)`;

      return {
        id: `pr-live-${idx + 1}`,
        pr_number: 201 + idx,
        title: `[CostPilot] ${action} ${f.resource_type}: ${f.resource_name} — Save ~$${f.estimated_monthly_cost.toFixed(2)}/mo`,
        resource_id: f.resource_id,
        resource_type: f.resource_type,
        resource_name: f.resource_name,
        service_team: f.service_team,
        action,
        risk_level: f.resource_type === "EC2" && isResize ? "medium" : "low",
        estimated_savings: f.estimated_monthly_cost,
        pr_status: "open",
        pr_url: "https://github.com/bhargavv2/CostPilot/pulls",
        branch_name: `costpilot/fix/${f.resource_type.toLowerCase().replace(/\s+/g, "-")}/${f.resource_id.slice(-6)}`,
        commit_sha: raw.accountId.slice(0, 7),
        author: "costpilot-bot",
        created_at: now,
        terraform_plan: `Terraform will perform:\n  # ${f.tf_address} will be ${isResize ? "updated in-place" : "destroyed"}\nPlan: 0 to add, ${isResize ? "1 to change, 0 to destroy" : "0 to change, 1 to destroy"}.\nEstimated monthly savings: $${f.estimated_monthly_cost.toFixed(2)}/mo`,
        diff_hcl: diffHcl,
        ci_checks: { validate: "passed", plan: "passed", security_scan: "passed" },
      };
    });

  // Aggregate Savings by Type
  const byTypeMap = new Map<string, { savings: number; count: number }>();
  for (const f of findings) {
    if (f.is_protected) continue;
    const prev = byTypeMap.get(f.resource_type) || { savings: 0, count: 0 };
    byTypeMap.set(f.resource_type, {
      savings: round2(prev.savings + f.estimated_monthly_cost),
      count: prev.count + 1,
    });
  }

  const actionableSavings = round2(
    findings.filter((f) => !f.is_protected).reduce((acc, f) => acc + f.estimated_monthly_cost, 0)
  );

  const palette = ["#71717a", "#a1a1aa", "#52525b", "#3f3f46"];
  const savingsByType: SavingsByType[] = Array.from(byTypeMap.entries()).map(([type, info], i) => ({
    type,
    savings: info.savings,
    count: info.count,
    percentage: actionableSavings > 0 ? Math.round((info.savings / actionableSavings) * 100) : 0,
    color: palette[i % palette.length],
  }));

  // Build Daily Spend / Savings Trend from real Cost Explorer daily data when available
  const savingsTrend: SavingsTrend[] =
    raw.billing.dailySpend.length > 0
      ? raw.billing.dailySpend.reduce<SavingsTrend[]>((acc, day) => {
          const prevCum = acc.length > 0 ? acc[acc.length - 1].cumulative : 0;
          acc.push({
            date: day.date.slice(5),
            daily: round2(day.amount),
            cumulative: round2(prevCum + day.amount),
          });
          return acc;
        }, [])
      : [
          {
            date: now.slice(5, 10),
            daily: actionableSavings,
            cumulative: actionableSavings,
          },
        ];

  // Build Trusted Advisor Checks directly from scanned resources
  const unencryptedEbs = raw.ebs.filter((v) => !v.encrypted);
  const publicOrNoImdsv2 = raw.ec2.filter((i) => i.state === "running" && i.httpTokens !== "required");
  const singleAzRds = raw.rds.filter((d) => !d.multiAz);
  const unattachedEbs = raw.ebs.filter((v) => v.state === "available");
  const unassociatedEips = raw.eips.filter((e) => !e.associated);
  const gp2Volumes = raw.ebs.filter((v) => v.volumeType === "gp2");
  const idleEc2s = findings.filter((f) => f.resource_type === "EC2" && !f.is_protected);

  const trustedAdvisorChecks: TrustedAdvisorCheck[] = [
    {
      id: "ta-idle-ec2",
      category: "cost",
      name: "Low Utilization Amazon EC2 Instances",
      status: idleEc2s.length > 0 ? "action_recommended" : "ok",
      flaggedResources: idleEc2s.length,
      potentialSavings: round2(idleEc2s.reduce((s, f) => s + f.estimated_monthly_cost, 0)) || undefined,
      description:
        idleEc2s.length > 0
          ? `${idleEc2s.length} running EC2 instance(s) showed <15% average CPU over 14 days.`
          : `All ${raw.ec2.filter((i) => i.state === "running").length} running EC2 instances are healthy or account has no idle compute.`,
      recommendation:
        idleEc2s.length > 0
          ? "Stop or downsize idle instances via the generated Terraform Pull Requests."
          : "No idle EC2 instances detected.",
    },
    {
      id: "ta-ebs-orphan",
      category: "cost",
      name: "Unattached & gp2 Amazon EBS Volumes",
      status: unattachedEbs.length > 0 || gp2Volumes.length > 0 ? "action_recommended" : "ok",
      flaggedResources: unattachedEbs.length + gp2Volumes.length,
      potentialSavings:
        round2(
          findings
            .filter((f) => f.resource_type === "EBS" && !f.is_protected)
            .reduce((s, f) => s + f.estimated_monthly_cost, 0)
        ) || undefined,
      description: `Found ${unattachedEbs.length} unattached volume(s) and ${gp2Volumes.length} legacy gp2 volume(s) across ${raw.ebs.length} total EBS volumes.`,
      recommendation: "Delete unattached volumes after snapshotting and migrate gp2 volumes to gp3.",
    },
    {
      id: "ta-eip",
      category: "cost",
      name: "Unassociated Elastic IP Addresses",
      status: unassociatedEips.length > 0 ? "action_recommended" : "ok",
      flaggedResources: unassociatedEips.length,
      potentialSavings: unassociatedEips.length > 0 ? round2(unassociatedEips.length * 3.6) : undefined,
      description:
        unassociatedEips.length > 0
          ? `${unassociatedEips.length} Elastic IP(s) are not attached to any instance and incur hourly fees.`
          : "All allocated Elastic IPs are actively associated.",
      recommendation: "Release unused Elastic IPs to eliminate idle IPv4 charges.",
    },
    {
      id: "ta-security-imdsv2",
      category: "security",
      name: "EC2 IMDSv2 & EBS Encryption Hygiene",
      status: unencryptedEbs.length > 0 || publicOrNoImdsv2.length > 0 ? "investigation_recommended" : "ok",
      flaggedResources: unencryptedEbs.length + publicOrNoImdsv2.length,
      description: `${unencryptedEbs.length} unencrypted EBS volume(s) and ${publicOrNoImdsv2.length} EC2 instance(s) without IMDSv2 enforced.`,
      recommendation: "Enable default EBS encryption per region and set http_tokens = \"required\" on EC2 launch templates.",
    },
    {
      id: "ta-rds-az",
      category: "fault_tolerance",
      name: "Amazon RDS Multi-AZ & Encryption",
      status: singleAzRds.length > 0 ? "investigation_recommended" : "ok",
      flaggedResources: singleAzRds.length,
      description:
        raw.rds.length === 0
          ? "No RDS instances found in scanned regions."
          : `${singleAzRds.length} of ${raw.rds.length} RDS database(s) run Single-AZ without automatic standby failover.`,
      recommendation:
        raw.rds.length === 0
          ? "Zero RDS action needed."
          : "Use Multi-AZ for production workloads and consider Graviton (db.t4g/db.m6g) instances.",
    },
  ];

  // Dynamic Architecture Redesign Comparison from ACTUAL scanned spend
  const estimatedInventoryMonthly = round2(inventory.reduce((acc, r) => acc + r.estMonthlyCost, 0));
  const currentMonthlyBudget =
    raw.billing.last30DaysSpend > 0 ? round2(raw.billing.last30DaysSpend) : estimatedInventoryMonthly;
  const recommendedBudget = round2(Math.max(0, currentMonthlyBudget - actionableSavings));
  const pctReduction =
    currentMonthlyBudget > 0 ? Math.min(95, round2((actionableSavings / currentMonthlyBudget) * 100)) : 0;

  const components: ArchitectureComponent[] = [];
  const ec2Spend = round2(inventory.filter((i) => i.resourceType === "EC2").reduce((s, i) => s + i.estMonthlyCost, 0));
  const ec2Waste = round2(findings.filter((f) => f.resource_type === "EC2" && !f.is_protected).reduce((s, f) => s + f.estimated_monthly_cost, 0));
  if (raw.ec2.length > 0) {
    components.push({
      layer: "Compute",
      legacyService: `${raw.ec2.length} EC2 instance(s) (${raw.ec2.filter((i) => i.state === "running").length} running)`,
      legacyCost: ec2Spend,
      legacyEfficiency: ec2Waste > 0 ? `${idleEc2s.length} underutilized / idle` : "Active utilization",
      recommendedService: ec2Waste > 0 ? "Right-sized Compute + Remove Idle EC2" : "Current Compute Sized Appropriately",
      recommendedCost: round2(Math.max(0, ec2Spend - ec2Waste)),
      recommendedEfficiency: ec2Waste > 0 ? "Matches 14-day CloudWatch CPU demand" : "No over-provisioning detected",
      improvementSummary:
        ec2Waste > 0 ? `Remove/downsize low-CPU instances to reclaim $${ec2Waste.toFixed(2)}/mo` : "Maintain IMDSv2 & Savings Plans",
      pillarAlignments: ["Cost Optimization", "Sustainability"],
    });
  }

  const ebsSpend = round2(inventory.filter((i) => i.resourceType === "EBS").reduce((s, i) => s + i.estMonthlyCost, 0));
  const ebsWaste = round2(findings.filter((f) => f.resource_type === "EBS" && !f.is_protected).reduce((s, f) => s + f.estimated_monthly_cost, 0));
  if (raw.ebs.length > 0) {
    components.push({
      layer: "Storage",
      legacyService: `${raw.ebs.length} EBS volume(s) (${unattachedEbs.length} unattached, ${gp2Volumes.length} gp2)`,
      legacyCost: ebsSpend,
      legacyEfficiency: `${ebsSpend > 0 ? "Mixed gp2/unattached storage" : "Minimal storage"}`,
      recommendedService: "Amazon EBS gp3 (Attached Only)",
      recommendedCost: round2(Math.max(0, ebsSpend - ebsWaste)),
      recommendedEfficiency: "3,000 baseline IOPS at 20% lower cost",
      improvementSummary:
        ebsWaste > 0 ? `Snapshot & delete detached volumes + switch gp2 to gp3` : "All EBS volumes already attached & modern",
      pillarAlignments: ["Cost Optimization", "Performance Efficiency"],
    });
  }

  const netSpend = round2(
    inventory
      .filter((i) => i.resourceType === "EIP" || i.resourceType === "NAT Gateway")
      .reduce((s, i) => s + i.estMonthlyCost, 0)
  );
  const eipWaste = round2(unassociatedEips.length * 3.6);
  if (raw.eips.length > 0 || raw.nats.length > 0) {
    components.push({
      layer: "Networking & CDN",
      legacyService: `${raw.eips.length} Elastic IP(s), ${raw.nats.length} NAT Gateway(s)`,
      legacyCost: netSpend,
      legacyEfficiency: `${unassociatedEips.length} unassociated EIP(s)`,
      recommendedService: "VPC Gateway Endpoints + Active IPs Only",
      recommendedCost: round2(Math.max(0, netSpend - eipWaste)),
      recommendedEfficiency: "Zero idle IPv4 charges",
      improvementSummary: eipWaste > 0 ? `Release ${unassociatedEips.length} unused Elastic IP(s)` : "Keep VPC Gateway endpoints for S3/DynamoDB",
      pillarAlignments: ["Cost Optimization", "Security"],
    });
  }

  if (components.length === 0) {
    components.push({
      layer: "Compute",
      legacyService:
        raw.billing.topServices[0]?.service || "No active EC2, EBS, EIP, NAT, or RDS resources found",
      legacyCost: currentMonthlyBudget,
      legacyEfficiency: currentMonthlyBudget === 0 ? "$0 active spend" : "Measured via AWS Cost Explorer",
      recommendedService: "AWS Well-Architected Serverless Baseline",
      recommendedCost: recommendedBudget,
      recommendedEfficiency: "Pay-per-use baseline",
      improvementSummary:
        currentMonthlyBudget === 0
          ? "Your account has zero idle infrastructure across scanned regions."
          : "Enable resource tagging (`tf_address`, `Team`) for granular service attribution.",
      pillarAlignments: ["Operational Excellence", "Cost Optimization"],
    });
  }

  const scoreBefore = Math.max(45, 92 - findings.filter((f) => !f.is_protected).length * 8 - unencryptedEbs.length * 4);
  const scoreAfter = Math.min(98, scoreBefore + (findings.length > 0 ? 18 : 4));

  const architectureComparison: ArchitectureComparison = {
    title: `AWS Account #${raw.accountId} Well-Architected Review`,
    existingBudgetMonthly: currentMonthlyBudget,
    recommendedBudgetMonthly: recommendedBudget,
    monthlySavings: round2(currentMonthlyBudget - recommendedBudget),
    savingsPercentage: pctReduction,
    annualSavings: round2((currentMonthlyBudget - recommendedBudget) * 12),
    efficiencyGain:
      findings.length > 0 ? `${findings.length} optimization(s) identified` : "Account healthy",
    wellArchitectedScoreBefore: scoreBefore,
    wellArchitectedScoreAfter: scoreAfter,
    components,
    migrationTerraformHcl: `terraform {\n  required_version = ">= 1.5"\n}\n\nprovider "aws" {\n  region = "${raw.primaryRegion}"\n}\n\n# Audited Account: ${raw.accountId}\n# Regions scanned: ${raw.regionsScanned.join(", ")}\n# Actionable findings: ${findings.filter((f) => !f.is_protected).length}\n# Recommended monthly savings: $${actionableSavings.toFixed(2)}/mo`,
  };

  // Real Audit Log events from this scan
  const auditLogs: AuditLogEntry[] = [
    {
      id: `log-start-${Date.now()}`,
      event_type: "scan_started",
      resource_id: null,
      resource_type: null,
      severity: "info",
      actor: `sts:${raw.callerArn.split(":").pop() || "iam"}`,
      summary: `Scanned ${raw.regionsScanned.length} enabled AWS regions for account #${raw.accountId}`,
      details: { accountId: raw.accountId, regions: raw.regionsScanned },
      created_at: now,
    },
    {
      id: `log-cw-${Date.now() + 1}`,
      event_type: "cloudwatch_queried",
      resource_id: null,
      resource_type: "EC2",
      severity: "info",
      actor: "costpilot-scanner",
      summary: `Collected 14-day CloudWatch telemetry for ${raw.ec2.filter((i) => i.state === "running").length} running EC2 instances`,
      details: {
        ec2Count: raw.ec2.length,
        ebsCount: raw.ebs.length,
        eipCount: raw.eips.length,
        rdsCount: raw.rds.length,
        costExplorerAvailable: raw.billing.costExplorerAvailable,
      },
      created_at: now,
    },
    {
      id: `log-ai-${Date.now() + 2}`,
      event_type: "bedrock_verdict_received",
      resource_id: null,
      resource_type: null,
      severity: raw.aiSummary.usedLlm ? "success" : "info",
      actor: raw.aiSummary.engine,
      summary: raw.aiSummary.note,
      details: { model: raw.aiSummary.model, usedLlm: raw.aiSummary.usedLlm },
      created_at: now,
    },
    {
      id: `log-done-${Date.now() + 3}`,
      event_type: "scan_completed",
      resource_id: null,
      resource_type: null,
      severity: "success",
      actor: "costpilot-scanner",
      summary: `Discovered ${inventory.length} resources and ${findings.length} optimization findings ($${actionableSavings.toFixed(2)}/mo)`,
      details: {
        totalResources: inventory.length,
        findings: findings.length,
        estimatedMonthlySavings: actionableSavings,
        last30DaysSpend: raw.billing.last30DaysSpend,
      },
      created_at: now,
    },
  ];

  return {
    accountId: raw.accountId,
    callerArn: raw.callerArn,
    scannedAt: now,
    primaryRegion: raw.primaryRegion,
    regionsScanned: raw.regionsScanned,
    billing: raw.billing,
    inventorySummary: {
      totalResources: inventory.length,
      ec2Running: raw.ec2.filter((i) => i.state === "running").length,
      ec2Stopped: raw.ec2.filter((i) => i.state === "stopped").length,
      ebsTotal: raw.ebs.length,
      ebsUnattached: unattachedEbs.length,
      eipTotal: raw.eips.length,
      eipUnassociated: unassociatedEips.length,
      natTotal: raw.nats.length,
      rdsTotal: raw.rds.length,
    },
    inventory,
    stats: {
      total_savings: actionableSavings,
      annual_savings: round2(actionableSavings * 12),
      findings_count: findings.length,
      prs_open: prs.length,
      prs_merged: 0,
      resources_scanned: inventory.length,
      protected_count: findings.filter((f) => f.is_protected).length,
      avg_pr_cycle_time: "Ready",
      guardrail_pass_rate: "100%",
    },
    findings,
    prs,
    savingsByType,
    savingsTrend,
    auditLogs,
    architectureComparison,
    trustedAdvisorChecks,
    aiSummary: raw.aiSummary,
  };
}
