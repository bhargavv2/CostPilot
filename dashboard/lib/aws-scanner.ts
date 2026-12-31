import { STSClient, GetCallerIdentityCommand, AssumeRoleCommand } from "@aws-sdk/client-sts";
import {
  EC2Client,
  DescribeRegionsCommand,
  DescribeInstancesCommand,
  DescribeVolumesCommand,
  DescribeAddressesCommand,
  DescribeNatGatewaysCommand,
} from "@aws-sdk/client-ec2";
import { CloudWatchClient, GetMetricDataCommand, type MetricDataQuery } from "@aws-sdk/client-cloudwatch";
import { CostExplorerClient, GetCostAndUsageCommand } from "@aws-sdk/client-cost-explorer";
import { RDSClient, DescribeDBInstancesCommand } from "@aws-sdk/client-rds";
import { BedrockRuntimeClient, InvokeModelCommand } from "@aws-sdk/client-bedrock-runtime";
import {
  analyzeDiscoveredAws,
  RawAwsDiscovery,
  RawEbsVolume,
  RawEc2Instance,
  RawElasticIp,
  RawNatGateway,
  RawRdsInstance,
} from "./aws-analyzer";
import { round2, sanitizeForAi } from "./aws-pricing";
import { circuitBreakers, withRetryAndTimeout } from "./resilience";
import { AwsBillingBreakdown, LiveScanResult } from "./types";

export class AwsScanError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export interface ScanRequestInput {
  authMethod: "keys" | "role";
  accessKeyId?: string;
  secretAccessKey?: string;
  sessionToken?: string;
  roleArn?: string;
  region: string;
  aiEngine: "bedrock" | "gemini";
}

interface AwsCredentials {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
}

function tagsToMap(tags?: Array<{ Key?: string; Value?: string }>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of tags || []) {
    if (t.Key) out[t.Key] = t.Value ?? "";
  }
  return out;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("AWS API request timed out")), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function resolveCredentials(input: ScanRequestInput): Promise<{
  credentials: AwsCredentials;
  accountId: string;
  callerArn: string;
}> {
  const targetRegion = input.region || "us-east-1";
  let credentials: AwsCredentials;

  if (input.authMethod === "role") {
    const roleArn = (input.roleArn || "").trim();
    if (!roleArn.startsWith("arn:aws:iam::")) {
      throw new AwsScanError(
        400,
        "Please enter a valid IAM Role ARN (arn:aws:iam::<12-digit-id>:role/<RoleName>) or switch to Access Keys."
      );
    }

    const hostKey = process.env.AWS_ACCESS_KEY_ID;
    const hostSecret = process.env.AWS_SECRET_ACCESS_KEY;
    if (!hostKey || !hostSecret) {
      throw new AwsScanError(
        400,
        "Cross-account IAM Role assumption requires host AWS credentials on the server. Switch to Access Keys and enter your read-only IAM Access Key ID & Secret Access Key."
      );
    }

    const stsHost = new STSClient({
      region: targetRegion,
      credentials: { accessKeyId: hostKey, secretAccessKey: hostSecret },
      maxAttempts: 2,
    });
    const assumed = await withTimeout(
      stsHost.send(
        new AssumeRoleCommand({
          RoleArn: roleArn,
          RoleSessionName: "costpilot-readonly-scan",
          DurationSeconds: 900,
        })
      ),
      5000
    );

    if (!assumed.Credentials?.AccessKeyId || !assumed.Credentials?.SecretAccessKey) {
      throw new AwsScanError(401, "Failed to obtain temporary credentials via STS AssumeRole.");
    }

    credentials = {
      accessKeyId: assumed.Credentials.AccessKeyId,
      secretAccessKey: assumed.Credentials.SecretAccessKey,
      sessionToken: assumed.Credentials.SessionToken,
    };
  } else {
    const accessKeyId = (input.accessKeyId || "").trim();
    const secretAccessKey = (input.secretAccessKey || "").trim();
    if (!accessKeyId || !secretAccessKey) {
      throw new AwsScanError(
        400,
        "Please enter both Access Key ID and Secret Access Key."
      );
    }
    credentials = {
      accessKeyId,
      secretAccessKey,
      ...(input.sessionToken?.trim() ? { sessionToken: input.sessionToken.trim() } : {}),
    };
  }

  try {
    const sts = new STSClient({ region: targetRegion, credentials, maxAttempts: 2 });
    const identity = await withTimeout(sts.send(new GetCallerIdentityCommand({})), 5000);
    if (!identity.Account) {
      throw new AwsScanError(401, "Could not resolve AWS Account ID from credentials.");
    }
    return {
      credentials,
      accountId: identity.Account,
      callerArn: identity.Arn || `arn:aws:iam::${identity.Account}:root`,
    };
  } catch (err: unknown) {
    if (err instanceof AwsScanError) throw err;
    const msg = err instanceof Error ? err.message : "Invalid AWS credentials";
    throw new AwsScanError(401, `AWS authentication failed: ${msg}`);
  }
}

async function getEnabledRegions(credentials: AwsCredentials, primaryRegion: string): Promise<string[]> {
  try {
    const ec2 = new EC2Client({ region: primaryRegion, credentials, maxAttempts: 1 });
    const res = await withRetryAndTimeout(
      "ec2:DescribeRegions",
      () => ec2.send(new DescribeRegionsCommand({ AllRegions: false })),
      { maxAttempts: 2, timeoutMs: 3500, baseDelayMs: 120, breaker: circuitBreakers.awsEc2 }
    );
    const regions = (res.Regions || [])
      .map((r) => r.RegionName)
      .filter((r): r is string => Boolean(r));
    if (regions.length > 0) {
      return [primaryRegion, ...regions.filter((r) => r !== primaryRegion)];
    }
  } catch {
    // Fall back to common regions when DescribeRegions is restricted or circuit open
  }
  const fallback = [primaryRegion, "us-east-1", "us-east-2", "us-west-2", "ap-south-1", "eu-west-1"];
  return Array.from(new Set(fallback));
}

async function fetchCloudWatchCpu(
  credentials: AwsCredentials,
  region: string,
  instances: RawEc2Instance[]
): Promise<void> {
  const running = instances.filter((i) => i.state === "running");
  if (running.length === 0) return;

  const cw = new CloudWatchClient({ region, credentials, maxAttempts: 1 });
  const now = new Date();
  const startTime = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

  // Batch up to 50 instances (150 metric queries per API call; AWS limit is 500)
  for (let i = 0; i < running.length; i += 50) {
    const chunk = running.slice(i, i + 50);
    const queries: MetricDataQuery[] = [];

    chunk.forEach((inst, idx) => {
      queries.push({
        Id: `cpu_avg_${idx}`,
        MetricStat: {
          Metric: {
            Namespace: "AWS/EC2",
            MetricName: "CPUUtilization",
            Dimensions: [{ Name: "InstanceId", Value: inst.instanceId }],
          },
          Period: 86400,
          Stat: "Average",
        },
      });
      queries.push({
        Id: `cpu_max_${idx}`,
        MetricStat: {
          Metric: {
            Namespace: "AWS/EC2",
            MetricName: "CPUUtilization",
            Dimensions: [{ Name: "InstanceId", Value: inst.instanceId }],
          },
          Period: 86400,
          Stat: "Maximum",
        },
      });
    });

    try {
      const res = await withRetryAndTimeout(
        "cloudwatch:GetMetricData",
        () =>
          cw.send(
            new GetMetricDataCommand({
              StartTime: startTime,
              EndTime: now,
              MetricDataQueries: queries,
            })
          ),
        { maxAttempts: 2, timeoutMs: 4000, baseDelayMs: 150, breaker: circuitBreakers.awsCloudWatch }
      );

      for (const r of res.MetricDataResults || []) {
        if (!r.Id || !r.Values || r.Values.length === 0) continue;
        const avg = r.Values.reduce((s, v) => s + v, 0) / r.Values.length;
        const peak = Math.max(...r.Values);
        const match = r.Id.match(/^(cpu_avg|cpu_max)_(\d+)$/);
        if (!match) continue;
        const inst = chunk[Number(match[2])];
        if (!inst) continue;

        if (match[1] === "cpu_avg") {
          inst.avgCpu = round2(avg);
        } else {
          inst.p95Cpu = round2(peak);
          inst.maxCpu = round2(peak);
        }
      }
    } catch {
      // Keep instance without CloudWatch telemetry if cloudwatch:GetMetricData is restricted
    }
  }
}

async function scanSingleRegion(
  credentials: AwsCredentials,
  region: string
): Promise<{
  ok: boolean;
  ec2: RawEc2Instance[];
  ebs: RawEbsVolume[];
  eips: RawElasticIp[];
  nats: RawNatGateway[];
  rds: RawRdsInstance[];
}> {
  const ec2Client = new EC2Client({ region, credentials, maxAttempts: 1 });
  const rdsClient = new RDSClient({ region, credentials, maxAttempts: 1 });

  const [ec2Res, ebsRes, eipRes, natRes, rdsRes] = await Promise.allSettled([
    withRetryAndTimeout(
      `ec2:DescribeInstances(${region})`,
      () => ec2Client.send(new DescribeInstancesCommand({})),
      { maxAttempts: 2, timeoutMs: 2500, baseDelayMs: 120, breaker: circuitBreakers.awsEc2 }
    ),
    withRetryAndTimeout(
      `ec2:DescribeVolumes(${region})`,
      () => ec2Client.send(new DescribeVolumesCommand({})),
      { maxAttempts: 2, timeoutMs: 2500, baseDelayMs: 120, breaker: circuitBreakers.awsEc2 }
    ),
    withRetryAndTimeout(
      `ec2:DescribeAddresses(${region})`,
      () => ec2Client.send(new DescribeAddressesCommand({})),
      { maxAttempts: 2, timeoutMs: 2500, baseDelayMs: 120, breaker: circuitBreakers.awsEc2 }
    ),
    withRetryAndTimeout(
      `ec2:DescribeNatGateways(${region})`,
      () => ec2Client.send(new DescribeNatGatewaysCommand({})),
      { maxAttempts: 2, timeoutMs: 2500, baseDelayMs: 120, breaker: circuitBreakers.awsEc2 }
    ),
    withRetryAndTimeout(
      `rds:DescribeDBInstances(${region})`,
      () => rdsClient.send(new DescribeDBInstancesCommand({})),
      { maxAttempts: 2, timeoutMs: 2500, baseDelayMs: 120, breaker: circuitBreakers.awsEc2 }
    ),
  ]);

  const ec2: RawEc2Instance[] = [];
  if (ec2Res.status === "fulfilled") {
    for (const reservation of ec2Res.value.Reservations || []) {
      for (const inst of reservation.Instances || []) {
        if (!inst.InstanceId || inst.State?.Name === "terminated") continue;
        const tags = tagsToMap(inst.Tags);
        ec2.push({
          instanceId: inst.InstanceId,
          name: tags.Name || inst.InstanceId,
          instanceType: inst.InstanceType || "t3.micro",
          state: inst.State?.Name || "unknown",
          region,
          launchTime: inst.LaunchTime?.toISOString(),
          publicIp: inst.PublicIpAddress,
          httpTokens: inst.MetadataOptions?.HttpTokens,
          tags,
        });
      }
    }
  }

  const ebs: RawEbsVolume[] = [];
  if (ebsRes.status === "fulfilled") {
    for (const vol of ebsRes.value.Volumes || []) {
      if (!vol.VolumeId) continue;
      const tags = tagsToMap(vol.Tags);
      ebs.push({
        volumeId: vol.VolumeId,
        name: tags.Name || vol.VolumeId,
        volumeType: vol.VolumeType || "gp3",
        sizeGb: vol.Size || 0,
        state: vol.State || "available",
        encrypted: Boolean(vol.Encrypted),
        region,
        createTime: vol.CreateTime?.toISOString(),
        tags,
      });
    }
  }

  const eips: RawElasticIp[] = [];
  if (eipRes.status === "fulfilled") {
    for (const addr of eipRes.value.Addresses || []) {
      const allocationId = addr.AllocationId || addr.PublicIp || "";
      if (!allocationId) continue;
      const tags = tagsToMap(addr.Tags);
      eips.push({
        allocationId,
        publicIp: addr.PublicIp || "",
        domain: addr.Domain || "vpc",
        associated: Boolean(addr.AssociationId || addr.InstanceId),
        name: tags.Name || addr.PublicIp || allocationId,
        region,
        tags,
      });
    }
  }

  const nats: RawNatGateway[] = [];
  if (natRes.status === "fulfilled") {
    for (const nat of natRes.value.NatGateways || []) {
      if (!nat.NatGatewayId || nat.State === "deleted") continue;
      const tags = tagsToMap(nat.Tags);
      nats.push({
        natGatewayId: nat.NatGatewayId,
        name: tags.Name || nat.NatGatewayId,
        state: nat.State || "available",
        vpcId: nat.VpcId || "",
        region,
        tags,
      });
    }
  }

  const rds: RawRdsInstance[] = [];
  if (rdsRes.status === "fulfilled") {
    for (const db of rdsRes.value.DBInstances || []) {
      if (!db.DBInstanceIdentifier) continue;
      rds.push({
        dbIdentifier: db.DBInstanceIdentifier,
        instanceClass: db.DBInstanceClass || "db.t3.micro",
        engine: db.Engine || "postgres",
        allocatedStorageGb: db.AllocatedStorage || 20,
        multiAz: Boolean(db.MultiAZ),
        encrypted: Boolean(db.StorageEncrypted),
        publiclyAccessible: Boolean(db.PubliclyAccessible),
        status: db.DBInstanceStatus || "available",
        region,
        tags: tagsToMap(db.TagList),
      });
    }
  }

  if (ec2.length > 0) {
    await fetchCloudWatchCpu(credentials, region, ec2);
  }

  const anySucceeded =
    ec2Res.status === "fulfilled" ||
    ebsRes.status === "fulfilled" ||
    eipRes.status === "fulfilled";

  return { ok: anySucceeded, ec2, ebs, eips, nats, rds };
}

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function fetchCostExplorerBilling(credentials: AwsCredentials): Promise<AwsBillingBreakdown> {
  const ce = new CostExplorerClient({ region: "us-east-1", credentials, maxAttempts: 1 });
  const now = new Date();
  const tomorrow = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  const thirtyDaysAgo = new Date(tomorrow.getTime() - 30 * 24 * 60 * 60 * 1000);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  try {
    const [dailyRes, mtdRes] = await Promise.all([
      withRetryAndTimeout(
        "ce:GetCostAndUsage(daily)",
        () =>
          ce.send(
            new GetCostAndUsageCommand({
              TimePeriod: { Start: isoDay(thirtyDaysAgo), End: isoDay(tomorrow) },
              Granularity: "DAILY",
              Metrics: ["UnblendedCost"],
            })
          ),
        { maxAttempts: 2, timeoutMs: 4500, baseDelayMs: 150, breaker: circuitBreakers.awsCostExplorer }
      ),
      withRetryAndTimeout(
        "ce:GetCostAndUsage(monthly)",
        () =>
          ce.send(
            new GetCostAndUsageCommand({
              TimePeriod: { Start: isoDay(monthStart), End: isoDay(tomorrow) },
              Granularity: "MONTHLY",
              Metrics: ["UnblendedCost"],
              GroupBy: [{ Type: "DIMENSION", Key: "SERVICE" }],
            })
          ),
        { maxAttempts: 2, timeoutMs: 4500, baseDelayMs: 150, breaker: circuitBreakers.awsCostExplorer }
      ),
    ]);

    const dailySpend = (dailyRes.ResultsByTime || []).map((r) => ({
      date: r.TimePeriod?.Start || "",
      amount: round2(Number(r.Total?.UnblendedCost?.Amount || 0)),
    }));
    const last30DaysSpend = round2(dailySpend.reduce((s, d) => s + d.amount, 0));

    const serviceTotals = new Map<string, number>();
    let monthToDateSpend = 0;
    for (const period of mtdRes.ResultsByTime || []) {
      for (const group of period.Groups || []) {
        const svc = group.Keys?.[0] || "Other";
        const amt = Number(group.Metrics?.UnblendedCost?.Amount || 0);
        monthToDateSpend += amt;
        if (amt > 0) {
          serviceTotals.set(svc, round2((serviceTotals.get(svc) || 0) + amt));
        }
      }
    }

    const topServices = Array.from(serviceTotals.entries())
      .map(([service, amount]) => ({ service, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8);

    const dayOfMonth = Math.max(1, now.getUTCDate());
    const projectedMonthlySpend = round2((monthToDateSpend / dayOfMonth) * 30);

    return {
      monthToDateSpend: round2(monthToDateSpend),
      last30DaysSpend,
      projectedMonthlySpend,
      currency: "USD",
      costExplorerAvailable: true,
      topServices,
      dailySpend,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Cost Explorer unavailable";
    return {
      monthToDateSpend: 0,
      last30DaysSpend: 0,
      projectedMonthlySpend: 0,
      currency: "USD",
      costExplorerAvailable: false,
      costExplorerMessage: msg.includes("AccessDenied")
        ? "Add ce:GetCostAndUsage IAM permission (and enable AWS Cost Explorer) to read exact monthly AWS bills."
        : msg,
      topServices: [],
      dailySpend: [],
    };
  }
}

async function generateAiAdvisorSummary(
  credentials: AwsCredentials,
  primaryRegion: string,
  aiEngine: "bedrock" | "gemini",
  discoverySummary: string
): Promise<LiveScanResult["aiSummary"]> {
  const sanitizedPrompt = sanitizeForAi(
    `You are a senior AWS Well-Architected FinOps advisor. In 2 concise plain-English sentences, summarize the priority optimization for this AWS scan:\n${discoverySummary}`
  );

  if (aiEngine === "bedrock") {
    const modelId = process.env.BEDROCK_MODEL_ID || "anthropic.claude-3-haiku-20240307-v1:0";
    try {
      const client = new BedrockRuntimeClient({
        region: primaryRegion || "us-east-1",
        credentials,
        maxAttempts: 1,
      });
      const body = JSON.stringify({
        anthropic_version: "bedrock-2023-05-31",
        max_tokens: 180,
        messages: [{ role: "user", content: sanitizedPrompt }],
      });
      const response = await withTimeout(
        client.send(
          new InvokeModelCommand({
            modelId,
            contentType: "application/json",
            accept: "application/json",
            body: Buffer.from(body),
          })
        ),
        4000
      );
      const parsed = JSON.parse(new TextDecoder().decode(response.body)) as {
        content?: Array<{ text?: string }>;
      };
      const text = parsed.content?.[0]?.text?.trim();
      if (text) {
        return { engine: "bedrock", model: modelId, usedLlm: true, note: text };
      }
    } catch {
      return {
        engine: "rules",
        model: modelId,
        usedLlm: false,
        note: "Evaluated with deterministic Well-Architected checks (Amazon Bedrock model access or bedrock:InvokeModel was not enabled).",
      };
    }
  }

  if (aiEngine === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return {
        engine: "rules",
        model: "gemini-2.0-flash",
        usedLlm: false,
        note: "Evaluated with deterministic Well-Architected checks (set GEMINI_API_KEY in Vercel to enable live Gemini narrative).",
      };
    }
    try {
      const res = await withTimeout(
        fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
            apiKey
          )}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ contents: [{ parts: [{ text: sanitizedPrompt }] }] }),
          }
        ),
        4000
      );
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) {
          return { engine: "gemini", model: "gemini-2.0-flash", usedLlm: true, note: text };
        }
      }
    } catch {
      // Fallback below
    }
    return {
      engine: "rules",
      model: "gemini-2.0-flash",
      usedLlm: false,
      note: "Evaluated with deterministic Well-Architected checks (Gemini API request fell back cleanly).",
    };
  }

  return {
    engine: "rules",
    model: "deterministic-finops-v1",
    usedLlm: false,
    note: "Evaluated live AWS inventory and CloudWatch telemetry.",
  };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await worker(items[idx]);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker());
  await Promise.all(workers);
  return results;
}

export async function executeLiveAwsScan(input: ScanRequestInput): Promise<LiveScanResult> {
  const primaryRegion = input.region || "us-east-1";
  const { credentials, accountId, callerArn } = await resolveCredentials(input);

  const [regions, billing] = await Promise.all([
    getEnabledRegions(credentials, primaryRegion),
    fetchCostExplorerBilling(credentials),
  ]);

  // Bounded concurrency pool (max 6 regions in-flight) prevents socket saturation on multi-region AWS accounts
  const regionResults = await mapWithConcurrency(regions, 6, async (r) => ({
    region: r,
    data: await scanSingleRegion(credentials, r),
  }));

  const regionsScanned = regionResults.filter((r) => r.data.ok).map((r) => r.region);
  if (regionsScanned.length === 0) {
    throw new AwsScanError(
      403,
      `Authenticated as #${accountId}, but EC2 read permissions were denied or timed out across regions. Attach AmazonEC2ReadOnlyAccess / ReadOnlyAccess (plus cloudwatch:GetMetricData & ce:GetCostAndUsage) to your IAM user.`
    );
  }
  const ec2 = regionResults.flatMap((r) => r.data.ec2);
  const ebs = regionResults.flatMap((r) => r.data.ebs);
  const eips = regionResults.flatMap((r) => r.data.eips);
  const nats = regionResults.flatMap((r) => r.data.nats);
  const rds = regionResults.flatMap((r) => r.data.rds);

  const summaryText = `Regions scanned: ${regionsScanned.length}. EC2: ${ec2.length}, EBS: ${ebs.length}, EIP: ${eips.length}, NAT: ${nats.length}, RDS: ${rds.length}. 30d AWS Spend: $${billing.last30DaysSpend.toFixed(2)}.`;
  const aiSummary = await generateAiAdvisorSummary(
    credentials,
    primaryRegion,
    input.aiEngine,
    summaryText
  );

  const discovery: RawAwsDiscovery = {
    accountId,
    callerArn,
    primaryRegion,
    regionsScanned: regionsScanned.length > 0 ? regionsScanned : [primaryRegion],
    billing,
    ec2,
    ebs,
    eips,
    nats,
    rds,
    aiSummary,
  };

  return analyzeDiscoveredAws(discovery);
}
