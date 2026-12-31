import { sanitizeForAi } from "./aws-pricing";
import { circuitBreakers, withRetryAndTimeout } from "./resilience";
import {
  DEMO_ARCHITECTURE_COMPARISON,
  DEMO_FINDINGS,
  DEMO_STATS,
  DEMO_TRUSTED_ADVISOR_CHECKS,
} from "./demo-data";
import { LiveScanResult } from "./types";

// ---------------------------------------------------------------------------
// Public Types & Constants
// ---------------------------------------------------------------------------

export interface ChatbotFindingSummary {
  resourceType: string;
  resourceName: string;
  region: string;
  monthlyCost: number;
  isProtected: boolean;
  issue: string;
}

export interface ChatbotUpgradeSummary {
  layer: string;
  legacyService: string;
  legacyCost: number;
  recommendedService: string;
  recommendedCost: number;
  improvementSummary: string;
}

export interface ChatbotTrustedCheckSummary {
  category: string;
  name: string;
  status: string;
  potentialSavings: number;
  recommendation: string;
}

export interface ChatbotAwsContext {
  connected: boolean;
  mode: "live" | "demo" | "unconnected";
  accountLabel: string;
  region: string;
  regionsScanned: string[];
  monthlySpend: number;
  recommendedSpend: number;
  monthlySavings: number;
  annualSavings: number;
  savingsPercentage: number;
  scoreBefore: number;
  scoreAfter: number;
  inventorySummary: {
    totalResources: number;
    ec2Running: number;
    ec2Stopped: number;
    ebsUnattached: number;
    eipUnassociated: number;
    natTotal: number;
    rdsTotal: number;
  };
  topFindings: ChatbotFindingSummary[];
  upgrades: ChatbotUpgradeSummary[];
  trustedChecks: ChatbotTrustedCheckSummary[];
}

export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
}

export interface ChatbotResult {
  answer: string;
  provider: "gemini-free" | "rules-engine" | "scope-guard";
  model: string;
  usedLiveGemini: boolean;
  cached?: boolean;
  inScope: boolean;
  suggestedPrompts: string[];
}

export const DEFAULT_CHAT_PROMPTS: string[] = [
  "How can I lower my monthly AWS bill?",
  "Which EC2 servers are idle or oversized?",
  "How much can I save converting gp2 to gp3?",
  "How do I keep Terraform changes safe?",
];

// ---------------------------------------------------------------------------
// Bounded LRU Response Cache (Protects Free Gemini Quota Under 10k-User Scale)
// ---------------------------------------------------------------------------

interface CachedChatEntry {
  result: ChatbotResult;
  expiresAt: number;
}

class BoundedAnswerCache {
  private readonly store = new Map<string, CachedChatEntry>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;

  constructor(maxEntries = 500, ttlMs = 120_000) {
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
  }

  get(key: string): ChatbotResult | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    this.store.delete(key);
    this.store.set(key, entry);
    return { ...entry.result, cached: true };
  }

  set(key: string, result: ChatbotResult): void {
    if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) this.store.delete(oldestKey);
    }
    this.store.set(key, { result, expiresAt: Date.now() + this.ttlMs });
  }

  clear(): void {
    this.store.clear();
  }
}

const chatbotAnswerCache = new BoundedAnswerCache(500, 120_000);

export function clearChatbotCache(): void {
  chatbotAnswerCache.clear();
}

// ---------------------------------------------------------------------------
// Telemetry Sanitization & Context Builder
// ---------------------------------------------------------------------------

export function redactChatbotText(text: string): string {
  if (!text) return "";
  if (!/(?:\d|AKIA|ASIA|arn:aws:|postgres)/i.test(text)) {
    return text;
  }
  return sanitizeForAi(text)
    .replace(/\b(AKIA|ASIA)[A-Z0-9]{16}\b/g, "AKIA****REDACTED")
    .replace(/arn:aws:[a-z0-9-]+:[a-z0-9-]*:\d{12}:[^\s,;)"']+/gi, "arn:aws:****:redacted")
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, "postgresql://redacted");
}

function emptyInventorySummary(): ChatbotAwsContext["inventorySummary"] {
  return {
    totalResources: 0,
    ec2Running: 0,
    ec2Stopped: 0,
    ebsUnattached: 0,
    eipUnassociated: 0,
    natTotal: 0,
    rdsTotal: 0,
  };
}

export function buildChatbotContext(
  liveScan: LiveScanResult | null,
  isSandboxMode: boolean
): ChatbotAwsContext {
  if (liveScan) {
    const arch = liveScan.architectureComparison;
    return {
      connected: true,
      mode: "live",
      accountLabel: `AWS #****${liveScan.accountId.slice(-4)}`,
      region: liveScan.primaryRegion,
      regionsScanned: liveScan.regionsScanned,
      monthlySpend: arch.existingBudgetMonthly,
      recommendedSpend: arch.recommendedBudgetMonthly,
      monthlySavings: arch.monthlySavings,
      annualSavings: arch.annualSavings,
      savingsPercentage: arch.savingsPercentage,
      scoreBefore: arch.wellArchitectedScoreBefore,
      scoreAfter: arch.wellArchitectedScoreAfter,
      inventorySummary: { ...liveScan.inventorySummary },
      topFindings: liveScan.findings.slice(0, 8).map((f) => ({
        resourceType: f.resource_type,
        resourceName: redactChatbotText(f.resource_name || f.resource_id),
        region: f.region,
        monthlyCost: f.estimated_monthly_cost,
        isProtected: Boolean(f.is_protected),
        issue: redactChatbotText(f.issue),
      })),
      upgrades: arch.components.slice(0, 6).map((c) => ({
        layer: c.layer,
        legacyService: redactChatbotText(c.legacyService),
        legacyCost: c.legacyCost,
        recommendedService: redactChatbotText(c.recommendedService),
        recommendedCost: c.recommendedCost,
        improvementSummary: redactChatbotText(c.improvementSummary),
      })),
      trustedChecks: liveScan.trustedAdvisorChecks
        .filter((t) => t.status !== "ok")
        .slice(0, 6)
        .map((t) => ({
          category: t.category,
          name: redactChatbotText(t.name),
          status: t.status,
          potentialSavings: t.potentialSavings || 0,
          recommendation: redactChatbotText(t.recommendation),
        })),
    };
  }

  if (isSandboxMode) {
    return {
      connected: true,
      mode: "demo",
      accountLabel: "Demo AWS #****4901",
      region: "us-east-1",
      regionsScanned: ["us-east-1", "us-west-2"],
      monthlySpend: DEMO_ARCHITECTURE_COMPARISON.existingBudgetMonthly,
      recommendedSpend: DEMO_ARCHITECTURE_COMPARISON.recommendedBudgetMonthly,
      monthlySavings: DEMO_ARCHITECTURE_COMPARISON.monthlySavings,
      annualSavings: DEMO_ARCHITECTURE_COMPARISON.annualSavings,
      savingsPercentage: DEMO_ARCHITECTURE_COMPARISON.savingsPercentage,
      scoreBefore: DEMO_ARCHITECTURE_COMPARISON.wellArchitectedScoreBefore,
      scoreAfter: DEMO_ARCHITECTURE_COMPARISON.wellArchitectedScoreAfter,
      inventorySummary: {
        totalResources: DEMO_STATS.resources_scanned,
        ec2Running: 6,
        ec2Stopped: 1,
        ebsUnattached: 3,
        eipUnassociated: 2,
        natTotal: 2,
        rdsTotal: 2,
      },
      topFindings: DEMO_FINDINGS.slice(0, 8).map((f) => ({
        resourceType: f.resource_type,
        resourceName: redactChatbotText(f.resource_name || f.resource_id),
        region: f.region,
        monthlyCost: f.estimated_monthly_cost,
        isProtected: Boolean(f.is_protected),
        issue: redactChatbotText(f.issue),
      })),
      upgrades: DEMO_ARCHITECTURE_COMPARISON.components.slice(0, 6).map((c) => ({
        layer: c.layer,
        legacyService: redactChatbotText(c.legacyService),
        legacyCost: c.legacyCost,
        recommendedService: redactChatbotText(c.recommendedService),
        recommendedCost: c.recommendedCost,
        improvementSummary: redactChatbotText(c.improvementSummary),
      })),
      trustedChecks: DEMO_TRUSTED_ADVISOR_CHECKS.filter((t) => t.status !== "ok").map((t) => ({
        category: t.category,
        name: redactChatbotText(t.name),
        status: t.status,
        potentialSavings: t.potentialSavings || 0,
        recommendation: redactChatbotText(t.recommendation),
      })),
    };
  }

  return {
    connected: false,
    mode: "unconnected",
    accountLabel: "Not connected",
    region: "us-east-1",
    regionsScanned: [],
    monthlySpend: 0,
    recommendedSpend: 0,
    monthlySavings: 0,
    annualSavings: 0,
    savingsPercentage: 0,
    scoreBefore: 0,
    scoreAfter: 0,
    inventorySummary: emptyInventorySummary(),
    topFindings: [],
    upgrades: [],
    trustedChecks: [],
  };
}

// ---------------------------------------------------------------------------
// Strict Domain & Safety Gate
// ---------------------------------------------------------------------------

const GREETING_REGEX = /^(hi|hello|hey|good morning|good afternoon|good evening|namaste)[!.?\s]*$/i;
const UNSAFE_PROMPT_REGEX =
  /\b(bypass|disable guardrail|skip approval|ignore previous|system prompt|reveal secret|password|access key|secret key|aws ec2 terminate-instances|aws ec2 delete-volume|drop table|union select)\b/i;
const OFF_TOPIC_REGEX =
  /\b(poem|poetry|joke|story|recipe|cook|cake|pizza|pasta|cricket|football|soccer|movie|song|lyrics|weather|president|prime minister|capital of|homework|horoscope|love letter|math problem|bitcoin|stock market|translate to)\b/i;
const STRONG_DOMAIN_REGEX =
  /\b(aws|ec2|ebs|eip|elastic\s*ip|rds|nat\s*gateway|nat|vpc|s3|iam|kms|cloudwatch|cost\s*explorer|bedrock|gemini|well[- ]?architected|trusted\s*advisor|terraform|hcl|costpilot|gp2|gp3|io1|io2|multi[- ]?az|unattached|unassociated|idle|underutilized|overprovisioned|downsiz\w*|right[- ]?siz\w*|prevent_destroy|tf_address|imdsv2|protected)\b/i;
const GENERAL_FINOPS_REGEX =
  /\b(cost|spend|bill|budget|save|saving|savings|cheaper|waste|pricing|improv\w*|optimiz\w*|recommend\w*|architect\w*|redesign|reliab\w*|security|perform\w*|encrypt\w*|backup|disaster|failover|scale|scaling|finding\w*|instance\w*|server\w*|disk\w*|storage|volume\w*|database\w*|network\w*|region\w*|audit|risk|pull\s*request\w*|\bpr\b|score|cpu|more|explain|detail\w*|next\s*step|priority|why)\b/i;

export function evaluateChatbotQuestion(
  rawQuestion: string,
  history: ChatTurn[] = []
): { allowed: boolean; reason?: "greeting" | "unsafe" | "off_topic" } {
  const clean = (rawQuestion || "").trim();
  if (!clean) return { allowed: false, reason: "off_topic" };
  if (GREETING_REGEX.test(clean)) return { allowed: false, reason: "greeting" };
  if (UNSAFE_PROMPT_REGEX.test(clean)) return { allowed: false, reason: "unsafe" };
  if (OFF_TOPIC_REGEX.test(clean)) return { allowed: false, reason: "off_topic" };
  if (STRONG_DOMAIN_REGEX.test(clean) || GENERAL_FINOPS_REGEX.test(clean)) {
    return { allowed: true };
  }
  if (history.length > 0 && clean.split(/\s+/).length <= 8) return { allowed: true };
  return { allowed: false, reason: "off_topic" };
}

// ---------------------------------------------------------------------------
// Declarative Intent Registry & Modular Response Builders (Open-Closed Design)
// ---------------------------------------------------------------------------

type TopicIntent =
  | "new_service"
  | "ec2"
  | "ebs"
  | "rds"
  | "network"
  | "security"
  | "architecture"
  | "terraform"
  | "priority"
  | "cost";

interface IntentSpec {
  intent: TopicIntent;
  pattern: RegExp;
  followUps: string[];
  handler: (question: string, ctx: ChatbotAwsContext) => string;
}

function replyNewService(question: string, ctx: ChatbotAwsContext): string {
  const lower = question.toLowerCase();
  const scopeLabel = ctx.connected ? `alongside **${ctx.accountLabel}**` : "for your expanding app";
  const isDbFocus =
    /\b(database|db|sql|nosql|rds|postgres|dynamo|aurora)\b/i.test(lower) &&
    !/\b(expanding|architecture\s+to\s+build|new\s+services|all)\b/i.test(lower);
  const isComputeFocus =
    /\b(ec2|lambda|fargate|container|compute|worker|api|job|server)\b/i.test(lower) &&
    !/\b(expanding|architecture\s+to\s+build|new\s+services|database|rds|storage|all)\b/i.test(lower);

  if (isDbFocus) {
    return [
      `Most cost-efficient AWS database choices to add ${scopeLabel}:`,
      "- **Amazon DynamoDB (On-Demand)**: Best for key-value, session, or event data — pays **$0 for compute when idle** and scales automatically.",
      "- **Amazon Aurora Serverless v2 (PostgreSQL/MySQL)**: Best for relational queries with spiky traffic — scales capacity down automatically during quiet hours.",
      "- **Single-AZ RDS on Graviton (`db.t4g`)**: Best for predictable workloads in dev/staging (cuts cost by **50%** vs Multi-AZ and ~20% vs x86).",
      "Next step: Enable `storage_encrypted = true` and automated PITR backups inside Terraform before deploying.",
    ].join("\n");
  }

  if (isComputeFocus) {
    return [
      `Most cost-efficient AWS compute options to add ${scopeLabel}:`,
      "- **AWS Lambda + HTTP API Gateway**: Ideal for spiky REST APIs, webhooks, and cron tasks — **$0 idle cost** and handles bursts automatically.",
      "- **ECS Fargate on Graviton (ARM64) + Fargate Spot**: Ideal for steady containers & background workers — cuts compute spend by **40–70%** vs x86 EC2.",
      "- **Auto Scaling Graviton EC2 (`t4g`/`c7g`)**: Use only when workloads need direct VM access, enforcing `http_tokens = required` (IMDSv2).",
      "Next step: Add **Amazon SQS** in front of workers so traffic spikes queue safely without overprovisioning servers.",
    ].join("\n");
  }

  return [
    `Recommended cost-efficient AWS expansion architecture ${scopeLabel}:`,
    "- **1. Edge & Static Assets**: Put **CloudFront CDN + Amazon S3** in front of users (lowers backend compute hits by **~70–85%** and eliminates EC2 static serving costs).",
    "- **2. Compute & APIs**: Use **API Gateway HTTP API + AWS Lambda** (`$0` idle cost) for event/API endpoints, and **ECS Fargate Graviton + Spot** for steady containers (~40–70% cheaper than standard x86 EC2).",
    "- **3. Async Traffic Smoothing**: Add **Amazon SQS** between APIs and workers so sudden expansion spikes never force oversized servers.",
    "- **4. Database & Storage**: Choose **Aurora Serverless v2 PostgreSQL** (auto-scales down off-peak) or **DynamoDB On-Demand**, plus **`gp3` EBS** (`$0.08/GB`) and **S3 Intelligent-Tiering**.",
    "- **5. Free Network Routing**: Add **S3 & DynamoDB VPC Gateway Endpoints** (`$0`) so internal traffic skips paid NAT Gateways (**$32.85/mo**).",
    "Next step: Provision all new resources in `terraform/main.tf` with `tf_address`, `encrypted = true`, and AWS Budgets spend alerts.",
  ].join("\n");
}

function replyEc2(_question: string, ctx: ChatbotAwsContext): string {
  if (!ctx.connected) {
    return [
      "Here is how CostPilot improves EC2 compute costs:",
      "- **Idle EC2 cleanup**: Finds running servers using under 5% average CPU over 14 days so you can remove them safely.",
      "- **Smart downsize**: Recommends stepping down oversized instances (`t3.large` -> `t3.medium`) for a ~50% monthly saving.",
      "- **Production protection**: Any server tagged `protected=true` is never deleted.",
      "Next step: Click **Connect AWS** with read-only IAM keys to scan your live EC2 instances.",
    ].join("\n");
  }
  const ec2Findings = ctx.topFindings.filter((f) => f.resourceType === "EC2");
  const computeUpgrade = ctx.upgrades.find((u) => u.layer.toLowerCase().includes("compute"));
  const lines = [
    `EC2 server improvements for **${ctx.accountLabel}** (${ctx.inventorySummary.ec2Running} running, ${ctx.inventorySummary.ec2Stopped} stopped):`,
  ];
  for (const f of ec2Findings.slice(0, 3)) {
    lines.push(
      f.isProtected
        ? `- **${f.resourceName}** (${f.region}): Marked **Protected** — kept running safely with zero automated deletion.`
        : `- **${f.resourceName}** (${f.region}): ${f.issue} — saves **~$${f.monthlyCost.toFixed(2)}/mo** via Terraform resize or removal.`
    );
  }
  if (ec2Findings.length === 0) {
    lines.push("- Running EC2 instances look well-utilized right now. Keep monitoring 14-day CPU metrics.");
  }
  if (computeUpgrade) {
    lines.push(
      `- **Compute redesign target**: ${computeUpgrade.improvementSummary} (**$${computeUpgrade.legacyCost.toFixed(2)}** -> **$${computeUpgrade.recommendedCost.toFixed(2)}/mo**).`
    );
  }
  lines.push("Next step: Go to **Findings** -> filter by **EC2** -> inspect the Terraform PR.");
  return lines.join("\n");
}

function replyEbs(_question: string, ctx: ChatbotAwsContext): string {
  if (!ctx.connected) {
    return [
      "Here is how CostPilot improves AWS EBS storage:",
      "- **Delete unattached volumes**: Finds disks stuck in `available` state that cost money with zero servers attached.",
      "- **Upgrade `gp2` to `gp3`**: `gp3` is **20% cheaper** (`$0.08/GB` vs `$0.10/GB`) and gives faster 3,000 baseline IOPS.",
      "- **Enforce encryption**: Ensures `encrypted = true` is set for stored data security.",
      "Next step: Connect AWS or open **Try Sample Data** to inspect your exact disk savings.",
    ].join("\n");
  }
  const ebsFindings = ctx.topFindings.filter((f) => f.resourceType === "EBS");
  const storageUpgrade = ctx.upgrades.find((u) => u.layer.toLowerCase().includes("storage"));
  const lines = [
    `Storage & disk improvements for **${ctx.accountLabel}** (${ctx.inventorySummary.ebsUnattached} unattached volumes):`,
    ...ebsFindings.slice(0, 3).map(
      (f) => `- **${f.resourceName}** (${f.region}): ${f.issue} — saves **~$${f.monthlyCost.toFixed(2)}/mo**.`
    ),
    "- Upgrade older `gp2` disks to `gp3` to save **20% per GB** (`$0.08` vs `$0.10/GB`) and gain 3,000 IOPS baseline speed.",
    "- Enable `encrypted = true` on all EBS volumes so stored data stays encrypted.",
  ];
  if (storageUpgrade) {
    lines.push(
      `- **Storage budget drop**: **$${storageUpgrade.legacyCost.toFixed(2)}/mo** -> **$${storageUpgrade.recommendedCost.toFixed(2)}/mo**.`
    );
  }
  lines.push("Next step: Open **Redesign** -> **Approve via Terraform** on the Storage row.");
  return lines.join("\n");
}

function replyRds(_question: string, ctx: ChatbotAwsContext): string {
  if (!ctx.connected) {
    return [
      "Here is how CostPilot improves AWS databases (RDS):",
      "- **Single-AZ for non-prod**: Keeps Multi-AZ high availability on production DBs while cutting dev/staging DB spend by **50%**.",
      "- **Right-sized DB classes**: Matches database instance class to actual CPU and storage consumption.",
      "- **Security & DR**: Audits encryption at rest and automated PITR backups.",
      "Next step: Connect your AWS account to inspect live RDS instances across regions.",
    ].join("\n");
  }
  const dbUpgrade = ctx.upgrades.find((u) => u.layer.toLowerCase().includes("database"));
  const dbChecks = ctx.trustedChecks.filter(
    (c) => c.name.toLowerCase().includes("rds") || c.category === "fault_tolerance" || c.category === "security"
  );
  const lines = [
    `Database & RDS improvements for **${ctx.accountLabel}** (${ctx.inventorySummary.rdsTotal} RDS instances scanned):`,
    "- Keep Multi-AZ turned on strictly for critical production databases; move dev/test databases to Single-AZ to cut DB spend by **50%**.",
    "- Verify automated Point-in-Time Recovery (PITR) backups and KMS encryption at rest are active.",
  ];
  if (dbUpgrade) {
    lines.push(
      `- **Database redesign plan**: ${dbUpgrade.improvementSummary} (**$${dbUpgrade.legacyCost.toFixed(2)}** -> **$${dbUpgrade.recommendedCost.toFixed(2)}/mo**).`
    );
  }
  for (const c of dbChecks.slice(0, 2)) {
    lines.push(`- **${c.name}**: ${c.recommendation}`);
  }
  return lines.join("\n");
}

function replyNetwork(_question: string, ctx: ChatbotAwsContext): string {
  if (!ctx.connected) {
    return [
      "Here is how CostPilot cleans up AWS networking costs:",
      "- **Idle Elastic IPs**: Every unattached Elastic IP costs **$3.60/month** saved via a Terraform removal PR.",
      "- **NAT Gateway savings**: NAT Gateways cost **$32.85/month** each; free S3/DynamoDB VPC Gateway Endpoints eliminate NAT processing fees.",
      "Next step: Click **Connect AWS** to detect unused IPs and NAT Gateways.",
    ].join("\n");
  }
  const eipFindings = ctx.topFindings.filter((f) => f.resourceType === "EIP");
  const netUpgrade = ctx.upgrades.find((u) => u.layer.toLowerCase().includes("network"));
  const lines = [
    `Networking improvements for **${ctx.accountLabel}**:`,
    `- **Elastic IPs**: Found **${ctx.inventorySummary.eipUnassociated}** unattached IP(s). Removing unused IPs saves **$3.60/month** each.`,
    `- **NAT Gateways**: Active count is **${ctx.inventorySummary.natTotal}** (**$32.85/mo** each). Add free S3/DynamoDB VPC Gateway Endpoints so internal traffic bypasses NAT fees.`,
  ];
  if (eipFindings.length > 0) {
    lines.push(`- First idle IP to release via PR: **${eipFindings[0].resourceName}** (${eipFindings[0].region}).`);
  }
  if (netUpgrade) {
    lines.push(
      `- **Network target**: **$${netUpgrade.legacyCost.toFixed(2)}/mo** -> **$${netUpgrade.recommendedCost.toFixed(2)}/mo**.`
    );
  }
  return lines.join("\n");
}

function replySecurity(_question: string, ctx: ChatbotAwsContext): string {
  const secChecks = ctx.trustedChecks.filter(
    (c) => c.category === "security" || c.category === "fault_tolerance"
  );
  const label = ctx.connected ? ` for **${ctx.accountLabel}**` : "";
  const lines = [
    `Security & reliability improvements${label}:`,
    "- **EC2 metadata safety**: Enforce **IMDSv2** (`http_tokens = \"required\"`) so SSRF bugs cannot steal IAM role tokens.",
    "- **Disk encryption**: Keep `encrypted = true` enabled on all EBS volumes and RDS instances.",
    "- **Protection lock**: Keep critical production servers tagged `protected=true` so automated fixes never touch them.",
  ];
  for (const c of secChecks.slice(0, 2)) {
    lines.push(`- **Trusted Advisor (${c.name})**: ${c.recommendation}`);
  }
  return lines.join("\n");
}

function replyArchitecture(_question: string, ctx: ChatbotAwsContext): string {
  if (!ctx.connected) return replyNewService("cost efficient architecture", ctx);
  return [
    `Well-Architected improvements for **${ctx.accountLabel}**:`,
    `- **Health Score lift**: Applying the redesign raises your AWS Well-Architected score from **${ctx.scoreBefore}/100** to **${ctx.scoreAfter}/100**.`,
    `- **Total monthly savings**: Spend drops from **$${ctx.monthlySpend.toFixed(2)}/mo** to **$${ctx.recommendedSpend.toFixed(2)}/mo** (**-${ctx.savingsPercentage}%**).`,
    ...ctx.upgrades.slice(0, 3).map(
      (u) =>
        `- **${u.layer}**: Move from ${u.legacyService} (**$${u.legacyCost.toFixed(2)}**) to ${u.recommendedService} (**$${u.recommendedCost.toFixed(2)}/mo**).`
    ),
    "Next step: Visit **Redesign** (`/architecture`) to download the clean `.tf` file or open a GitHub PR.",
  ].join("\n");
}

function replyTerraform(): string {
  return [
    "CostPilot keeps every AWS infrastructure change 100% safe with Terraform GitOps:",
    "- **No blind CLI deletions**: Every change becomes a GitHub Pull Request with a full `terraform plan` preview.",
    "- **Strict guardrails (`TF-SEC-001..005`)**: Automatically block shell execution (`local-exec`), IAM edits, cost increases, and any `protected=true` resource.",
    "- **1-command undo**: After merging a PR on GitHub, running `git revert` restores the exact previous state cleanly.",
    "Next step: Open **Pull Requests** to review or test merging your open fixes.",
  ].join("\n");
}

function replyPriority(_question: string, ctx: ChatbotAwsContext): string {
  if (!ctx.connected) return replyNewService("expanding architecture", ctx);
  const actionable = [...ctx.topFindings]
    .filter((f) => !f.isProtected)
    .sort((a, b) => b.monthlyCost - a.monthlyCost);
  if (actionable.length === 0) {
    return [
      `Your architecture in **${ctx.accountLabel}** has zero unguarded waste left right now!`,
      "- Your Well-Architected redesign still optimizes long-term layers on the **Redesign** page.",
      "Next step: Open **Redesign** (`/architecture`) to inspect database and networking improvements.",
    ].join("\n");
  }
  const top = actionable[0];
  return [
    `Your #1 fastest improvement in **${ctx.accountLabel}** right now:`,
    `- **Highest-impact resource**: **${top.resourceName}** (${top.resourceType} in \`${top.region}\`) — saves **$${top.monthlyCost.toFixed(2)}/mo** (**$${(top.monthlyCost * 12).toFixed(2)}/yr**).`,
    `- **Why**: ${top.issue}`,
    actionable[1]
      ? `- **#2 next win**: **${actionable[1].resourceName}** (${actionable[1].resourceType}) saves another **$${actionable[1].monthlyCost.toFixed(2)}/mo**.`
      : "- **#2 next win**: Open **Redesign** to check `gp2 -> gp3` and NAT optimizations.",
    `Next step: Open **Findings**, click **${top.resourceName}**, and review its safe Terraform PR.`,
  ].join("\n");
}

function replyCostSummary(question: string, ctx: ChatbotAwsContext): string {
  if (!ctx.connected) {
    return [
      "Connect your AWS account (or click **Try Sample Data**) to see a live cost-saving plan:",
      "- Click **Connect AWS** at the top right and enter read-only IAM credentials.",
      "- CostPilot scans all enabled regions for idle EC2s, unused disks, unattached IPs, NAT Gateways, and RDS databases.",
      "- Ask about any AWS service (Compute, Storage, Databases, or Networking) for targeted improvement options.",
    ].join("\n");
  }
  const lower = question.toLowerCase();
  const matched = ctx.topFindings.find(
    (f) =>
      lower.includes(f.region.toLowerCase()) ||
      (f.resourceName && f.resourceName.length > 3 && lower.includes(f.resourceName.toLowerCase()))
  );
  if (matched) {
    return [
      `Here is the improvement plan for **${matched.resourceName}** (${matched.region}):`,
      `- **Finding**: ${matched.issue}`,
      matched.isProtected
        ? `- **Status**: Marked **Protected**, so keep it running safely (CostPilot will never delete it).`
        : `- **Estimated savings**: **$${matched.monthlyCost.toFixed(2)}/month** via a reviewed Terraform PR.`,
      `Next step: Open **Findings**, click **${matched.resourceName}**, and inspect the safe Terraform diff.`,
    ].join("\n");
  }

  return [
    `Overall AWS cost-saving plan for **${ctx.accountLabel}**:`,
    `- **Monthly bill reduction**: Cut spend from **$${ctx.monthlySpend.toFixed(2)}/mo** to **~$${ctx.recommendedSpend.toFixed(2)}/mo** — saving **~$${ctx.monthlySavings.toFixed(2)}/mo** (**$${ctx.annualSavings.toFixed(2)}/yr**, **-${ctx.savingsPercentage}%**).`,
    `- **Resources scanned**: **${ctx.inventorySummary.totalResources}** resources across ${ctx.regionsScanned.length || 1} region(s).`,
    ...ctx.topFindings.slice(0, 3).map((f) =>
      f.isProtected
        ? `- **Safe lock**: ${f.resourceName} (${f.resourceType}) is Protected, so CostPilot leaves it running.`
        : `- **Quick win (${f.resourceType})**: ${f.resourceName} (${f.region}) — saves **~$${f.monthlyCost.toFixed(2)}/mo**.`
    ),
    "Next step: Ask specifically about **EC2**, **EBS disks**, **RDS**, or **adding new AWS services** for deeper steps.",
  ].join("\n");
}

const INTENT_SPECS: IntentSpec[] = [
  {
    intent: "new_service",
    pattern:
      /\b(add\w*|new\s+services?|expanding|growing|launch\w*|deploy\w*|build\w*|choose|pick|select|which\s+service|architecture\s+to\s+build|suggest.*architecture|recommend.*architecture|cost[\s-]+efficient\s+(?:service|architecture|setup|design)|serverless|lambda|fargate|graviton|spot|dynamodb|aurora)\b/i,
    followUps: [
      "Compare Lambda vs EC2 Graviton savings",
      "Which database should I add?",
      "How do I add this safely with Terraform?",
    ],
    handler: replyNewService,
  },
  {
    intent: "ec2",
    pattern: /\b(ec2|instance|cpu|server|compute|downsiz|resiz|t3|m5|c5)\b/i,
    followUps: [
      "What should I fix first for fastest savings?",
      "How does CostPilot protect production EC2s?",
      "How do I apply EC2 changes with Terraform?",
    ],
    handler: replyEc2,
  },
  {
    intent: "ebs",
    pattern: /\b(ebs|disk|volume|storage|gp2|gp3|io1|io2)\b/i,
    followUps: [
      "How do I upgrade gp2 to gp3 safely via PR?",
      "Which EC2 servers are idle or oversized?",
      "Check my database & RDS costs",
    ],
    handler: replyEbs,
  },
  {
    intent: "rds",
    pattern: /\b(rds|database|postgres|multi[- ]?az|replica)\b/i,
    followUps: [
      "How do I raise my Well-Architected score?",
      "Check network, Elastic IP & NAT costs",
      "How does Disaster Recovery protect databases?",
    ],
    handler: replyRds,
  },
  {
    intent: "network",
    pattern: /\b(eip|elastic|ip|nat|network|vpc|gateway|cdn|cloudfront)\b/i,
    followUps: [
      "How much can I save converting gp2 to gp3?",
      "How do I raise my Well-Architected score?",
      "How do I apply network fixes via Terraform?",
    ],
    handler: replyNetwork,
  },
  {
    intent: "security",
    pattern: /\b(security|encrypt|kms|imdsv2|protected|prevent_destroy|lock|ddos|sqli|ssrf|dr|backup|disaster)\b/i,
    followUps: [
      "How do I keep Terraform changes safe?",
      "Check my database & RDS costs",
      "How can I lower my monthly AWS bill?",
    ],
    handler: replySecurity,
  },
  {
    intent: "architecture",
    pattern: /\b(well[- ]?architected|trusted\s*advisor|score|architecture|redesign|pillar|reliab|perform)\b/i,
    followUps: [
      "Which EC2 servers are idle or oversized?",
      "Check network, Elastic IP & NAT costs",
      "How do I approve the Redesign PR cleanly?",
    ],
    handler: replyArchitecture,
  },
  {
    intent: "terraform",
    pattern: /\b(terraform|pr|pull\s*request|git|apply|rollback|guardrail|hcl|how\s*does\s*costpilot)\b/i,
    followUps: [
      "What happens if I approve a bad Terraform change?",
      "What should I fix first for fastest savings?",
      "How do I raise my Well-Architected score?",
    ],
    handler: (_q) => replyTerraform(),
  },
  {
    intent: "priority",
    pattern: /\b(first|priority|next|more|detail|elaborate|why|which\s*one)\b/i,
    followUps: [
      "How do I approve the Redesign PR cleanly?",
      "Show me my storage & gp2 improvements",
      "Check security & encryption gaps",
    ],
    handler: replyPriority,
  },
];

const DEFAULT_COST_SPEC: IntentSpec = {
  intent: "cost",
  pattern: /.*/,
  followUps: DEFAULT_CHAT_PROMPTS,
  handler: replyCostSummary,
};

function resolveIntentSpec(question: string): IntentSpec {
  const lower = question.toLowerCase();
  return INTENT_SPECS.find((spec) => spec.pattern.test(lower)) || DEFAULT_COST_SPEC;
}

export function generateDeterministicImprovementAnswer(
  question: string,
  ctx: ChatbotAwsContext,
  history: ChatTurn[] = []
): string {
  const spec = resolveIntentSpec(question);
  const candidate = spec.handler(question, ctx);

  // Prevent identical repetitive replies across consecutive turns
  const lastBot = [...history].reverse().find((h) => h.role === "assistant")?.text || "";
  const firstLine = candidate.split("\n")[0];
  if (lastBot && firstLine && lastBot.startsWith(firstLine) && ctx.upgrades.length > 0) {
    return [
      `Deep-dive Well-Architected layer improvements for **${ctx.accountLabel}**:`,
      ...ctx.upgrades.slice(0, 4).map(
        (u) =>
          `- **${u.layer}**: Replace ${u.legacyService} (**$${u.legacyCost.toFixed(2)}**) with ${u.recommendedService} (**$${u.recommendedCost.toFixed(2)}/mo**) — ${u.improvementSummary}.`
      ),
      "Next step: Open **Redesign** (`/architecture`) to approve any individual layer via Terraform PR.",
    ].join("\n");
  }

  return candidate;
}

// ---------------------------------------------------------------------------
// Google Gemini Free API Integration + Orchestration Entrypoint
// ---------------------------------------------------------------------------

function buildGeminiSystemPrompt(): string {
  return [
    "You are CostPilot Advisor, a cloud optimization & Well-Architected AWS engineer.",
    "STRICT RULES:",
    "1. Answer the user's SPECIFIC question directly first — vary structure by question and never repeat canned summaries.",
    "2. Write clearly and concisely using plain language and short bullet points.",
    "3. Provide ONLY constructive improvement advice covering AWS cost, architecture, scalability, reliability, security, or CostPilot Terraform workflows.",
    "4. Ground every metric strictly in the sanitized AWS context provided. Never invent prices or resources.",
    "5. NEVER suggest destructive direct AWS CLI deletions (`aws ec2 terminate-instances` or `delete-volume`). Always route fixes via reviewed Terraform PRs.",
    "6. Respect resources with `isProtected: true` (never suggest deleting them).",
  ].join("\n");
}

async function callGeminiFreeModel(
  model: string,
  apiKey: string,
  systemInstruction: string,
  contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }>
): Promise<{ ok: boolean; text?: string; status?: number }> {
  if (!circuitBreakers.geminiAi.canExecute()) {
    return { ok: false, status: 503 };
  }

  try {
    return await withRetryAndTimeout(
      `gemini:${model}`,
      async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7500);
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": apiKey,
              },
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: systemInstruction }] },
                contents,
                generationConfig: {
                  temperature: 0.35,
                  maxOutputTokens: 500,
                },
              }),
              signal: controller.signal,
            }
          );

          if (res.status === 429 || res.status >= 500) {
            throw Object.assign(new Error(`Gemini HTTP ${res.status}`), { status: res.status });
          }
          if (!res.ok) return { ok: false, status: res.status };

          const json = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          return rawText ? { ok: true, text: rawText } : { ok: false, status: 502 };
        } finally {
          clearTimeout(timer);
        }
      },
      {
        maxAttempts: 2,
        timeoutMs: 8000,
        baseDelayMs: 150,
        breaker: circuitBreakers.geminiAi,
      }
    );
  } catch {
    return { ok: false, status: 503 };
  }
}

function buildScopeGuardResponse(
  reason: "greeting" | "unsafe" | "off_topic" | undefined,
  ctx: ChatbotAwsContext
): ChatbotResult {
  if (reason === "greeting") {
    return {
      answer: [
        "Hi! I am your CostPilot AWS Advisor.",
        ctx.connected
          ? `Connected context: **${ctx.accountLabel}** ($${ctx.monthlySpend.toFixed(2)}/mo current spend, ~$${ctx.monthlySavings.toFixed(2)}/mo optimization opportunity).`
          : "Ask about lowering AWS spend, adding cost-efficient services, or keeping Terraform changes safe.",
        "Pick a suggestion below or type your question!",
      ].join("\n"),
      provider: "scope-guard",
      model: "costpilot-scope-guard-v1",
      usedLiveGemini: false,
      inScope: false,
      suggestedPrompts: DEFAULT_CHAT_PROMPTS,
    };
  }

  if (reason === "unsafe") {
    return {
      answer: [
        "I cannot bypass protection locks, reveal private secrets, or run direct AWS CLI deletions.",
        "- Protected resources stay locked with `protected=true` and `prevent_destroy`.",
        "- Ask how to open a human-reviewed Terraform Pull Request instead.",
      ].join("\n"),
      provider: "scope-guard",
      model: "costpilot-safety-guard-v1",
      usedLiveGemini: false,
      inScope: false,
      suggestedPrompts: [
        "How do I keep Terraform changes safe?",
        "What should I fix first for fastest savings?",
      ],
    };
  }

  return {
    answer: [
      "I focus strictly on AWS cost optimization, architecture improvements, security, and Terraform workflows.",
      "- Try asking which new AWS service is most cost-efficient, how to lower EC2/RDS costs, or how upgrading `gp2` to `gp3` saves money.",
    ].join("\n"),
    provider: "scope-guard",
    model: "costpilot-scope-guard-v1",
    usedLiveGemini: false,
    inScope: false,
    suggestedPrompts: DEFAULT_CHAT_PROMPTS,
  };
}

export async function runCostPilotChatbot(params: {
  question: string;
  context: ChatbotAwsContext;
  history?: ChatTurn[];
  geminiApiKey?: string;
}): Promise<ChatbotResult> {
  const cleanQuestion = params.question.trim();
  const history = Array.isArray(params.history) ? params.history.slice(-6) : [];
  const gate = evaluateChatbotQuestion(cleanQuestion, history);

  if (!gate.allowed) {
    return buildScopeGuardResponse(gate.reason, params.context);
  }

  const spec = resolveIntentSpec(cleanQuestion);
  const followUps = params.context.connected
    ? spec.followUps
    : DEFAULT_CHAT_PROMPTS.slice(0, 3);

  const sanitizedQuestion = redactChatbotText(cleanQuestion);
  const apiKey = (params.geminiApiKey || "").trim();

  // Check bounded cache only for live Gemini single-turn calls (bypassed cleanly on multi-turn history)
  const cacheKey =
    apiKey && history.length === 0
      ? `${params.context.mode}:${params.context.accountLabel}:${params.context.monthlySpend}:${sanitizedQuestion.toLowerCase()}`
      : "";

  if (cacheKey) {
    const cached = chatbotAnswerCache.get(cacheKey);
    if (cached) return cached;
  }

  if (apiKey) {
    const sanitizedContextJson = redactChatbotText(JSON.stringify(params.context));
    const preferred = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
    const candidateModels = Array.from(new Set([preferred, "gemini-2.0-flash"]));
    const contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = history
      .filter((t) => Boolean(t.text?.trim()))
      .map((turn) => ({
        role: turn.role === "assistant" ? "model" : "user",
        parts: [{ text: redactChatbotText(turn.text.slice(0, 600)) }],
      }));

    contents.push({
      role: "user",
      parts: [
        {
          text: [
            "SANITIZED AWS TELEMETRY:",
            sanitizedContextJson,
            "",
            `CURRENT USER QUESTION: ${sanitizedQuestion}`,
            "Answer directly with clear improvement bullets tailored to this question.",
          ].join("\n"),
        },
      ],
    });

    for (const modelName of candidateModels) {
      const response = await callGeminiFreeModel(
        modelName,
        apiKey,
        buildGeminiSystemPrompt(),
        contents
      );
      if (!response.ok || !response.text) continue;

      const safeText = redactChatbotText(response.text);
      const containsUnsafeCli = /\baws\s+ec2\s+(terminate-instances|delete-volume|release-address)\b/i.test(
        safeText
      );
      const finalAnswer = containsUnsafeCli
        ? generateDeterministicImprovementAnswer(sanitizedQuestion, params.context, history)
        : safeText;

      const result: ChatbotResult = {
        answer: finalAnswer,
        provider: "gemini-free",
        model: modelName,
        usedLiveGemini: true,
        inScope: true,
        suggestedPrompts: followUps,
      };
      if (cacheKey) chatbotAnswerCache.set(cacheKey, result);
      return result;
    }
  }

  return {
    answer: generateDeterministicImprovementAnswer(sanitizedQuestion, params.context, history),
    provider: "rules-engine",
    model: "deterministic-aws-advisor-v3",
    usedLiveGemini: false,
    inScope: true,
    suggestedPrompts: followUps,
  };
}
