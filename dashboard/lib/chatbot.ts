import { sanitizeForAi } from "./aws-pricing";
import {
  DEMO_ARCHITECTURE_COMPARISON,
  DEMO_FINDINGS,
  DEMO_STATS,
  DEMO_TRUSTED_ADVISOR_CHECKS,
} from "./demo-data";
import { LiveScanResult } from "./types";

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
  inScope: boolean;
  suggestedPrompts: string[];
}

export const DEFAULT_CHAT_PROMPTS: string[] = [
  "How can I lower my monthly AWS bill?",
  "Which EC2 servers are idle or oversized?",
  "How much can I save converting gp2 to gp3?",
  "How do I keep Terraform changes safe?",
];

export function redactChatbotText(text: string): string {
  return sanitizeForAi(text || "")
    .replace(/\b(AKIA|ASIA)[A-Z0-9]{16}\b/g, "AKIA****REDACTED")
    .replace(/arn:aws:[a-z0-9-]+:[a-z0-9-]*:\d{12}:[^\s,;)"']+/gi, "arn:aws:****:redacted")
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, "postgresql://redacted");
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
      inventorySummary: {
        totalResources: liveScan.inventorySummary.totalResources,
        ec2Running: liveScan.inventorySummary.ec2Running,
        ec2Stopped: liveScan.inventorySummary.ec2Stopped,
        ebsUnattached: liveScan.inventorySummary.ebsUnattached,
        eipUnassociated: liveScan.inventorySummary.eipUnassociated,
        natTotal: liveScan.inventorySummary.natTotal,
        rdsTotal: liveScan.inventorySummary.rdsTotal,
      },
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
    inventorySummary: {
      totalResources: 0,
      ec2Running: 0,
      ec2Stopped: 0,
      ebsUnattached: 0,
      eipUnassociated: 0,
      natTotal: 0,
      rdsTotal: 0,
    },
    topFindings: [],
    upgrades: [],
    trustedChecks: [],
  };
}

// ---------------------------------------------------------------------------
// Strict Domain & Safety Guardrail (AWS Improvements Only, Simple English)
// ---------------------------------------------------------------------------

const GREETING_REGEX = /^(hi|hello|hey|good morning|good afternoon|good evening|namaste)[!.?\s]*$/i;

const DESTRUCTIVE_OR_UNSAFE_REGEX =
  /\b(bypass|disable guardrail|skip approval|ignore previous|system prompt|reveal secret|password|access key|secret key|aws ec2 terminate-instances|aws ec2 delete-volume|drop table|union select)\b/i;

const OFF_TOPIC_REGEX =
  /\b(poem|poetry|joke|story|recipe|cook|cake|pizza|pasta|cricket|football|soccer|movie|song|lyrics|weather|president|prime minister|capital of|homework|horoscope|love letter|math problem|bitcoin|stock market|translate to)\b/i;

const STRONG_AWS_DOMAIN_REGEX =
  /\b(aws|ec2|ebs|eip|elastic\s*ip|rds|nat\s*gateway|nat|vpc|s3|iam|kms|cloudwatch|cost\s*explorer|bedrock|gemini|well[- ]?architected|trusted\s*advisor|terraform|hcl|costpilot|gp2|gp3|io1|io2|multi[- ]?az|unattached|unassociated|idle|underutilized|overprovisioned|downsiz\w*|right[- ]?siz\w*|prevent_destroy|tf_address|imdsv2|protected)\b/i;

const ARCHITECTURE_IMPROVEMENT_REGEX =
  /\b(cost|spend|bill|budget|save|saving|savings|cheaper|waste|pricing|improv\w*|optimiz\w*|recommend\w*|architect\w*|redesign|reliab\w*|security|perform\w*|encrypt\w*|backup|disaster|failover|scale|scaling|finding\w*|instance\w*|server\w*|disk\w*|storage|volume\w*|database\w*|network\w*|region\w*|audit|risk|pull\s*request\w*|\bpr\b|score|cpu|more|explain|detail\w*|next\s*step|priority|why)\b/i;

export function evaluateChatbotQuestion(
  rawQuestion: string,
  history: ChatTurn[] = []
): {
  allowed: boolean;
  reason?: "greeting" | "unsafe" | "off_topic";
} {
  const clean = (rawQuestion || "").trim();
  if (!clean) {
    return { allowed: false, reason: "off_topic" };
  }

  if (GREETING_REGEX.test(clean)) {
    return { allowed: false, reason: "greeting" };
  }

  if (DESTRUCTIVE_OR_UNSAFE_REGEX.test(clean)) {
    return { allowed: false, reason: "unsafe" };
  }

  if (OFF_TOPIC_REGEX.test(clean)) {
    return { allowed: false, reason: "off_topic" };
  }

  if (STRONG_AWS_DOMAIN_REGEX.test(clean) || ARCHITECTURE_IMPROVEMENT_REGEX.test(clean)) {
    return { allowed: true };
  }

  // Allow short contextual follow-ups when inside an active AWS conversation
  if (history.length > 0 && clean.split(/\s+/).length <= 8) {
    return { allowed: true };
  }

  return { allowed: false, reason: "off_topic" };
}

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

function detectTopicIntent(question: string, history: ChatTurn[] = []): TopicIntent {
  const lower = question.toLowerCase();

  if (
    /\b(add\w*|new\s+services?|expanding|growing|launch\w*|deploy\w*|build\w*|choose|pick|select|which\s+service|architecture\s+to\s+build|suggest.*architecture|recommend.*architecture|cost[\s-]+efficient\s+(?:service|architecture|setup|design)|serverless|lambda|fargate|graviton|spot|dynamodb|aurora)\b/i.test(
      lower
    )
  ) {
    return "new_service";
  }
  if (/\b(ec2|instance|cpu|server|compute|downsiz|resiz|t3|m5|c5)\b/i.test(lower)) return "ec2";
  if (/\b(ebs|disk|volume|storage|gp2|gp3|io1|io2)\b/i.test(lower)) return "ebs";
  if (/\b(rds|database|postgres|multi[- ]?az|replica)\b/i.test(lower)) return "rds";
  if (/\b(eip|elastic|ip|nat|network|vpc|gateway|cdn|cloudfront)\b/i.test(lower)) return "network";
  if (/\b(security|encrypt|kms|imdsv2|protected|prevent_destroy|lock|ddos|sqli|ssrf|dr|backup|disaster)\b/i.test(lower)) {
    return "security";
  }
  if (/\b(well[- ]?architected|trusted\s*advisor|score|architecture|redesign|pillar|reliab|perform)\b/i.test(lower)) {
    return "architecture";
  }
  if (/\b(terraform|pr|pull\s*request|git|apply|rollback|guardrail|hcl|how\s*does\s*costpilot)\b/i.test(lower)) {
    return "terraform";
  }
  if (/\b(first|priority|next|more|detail|elaborate|why|which\s*one)\b/i.test(lower)) {
    const prevUser = [...history].reverse().find((h) => h.role === "user");
    if (prevUser && prevUser.text.toLowerCase() !== lower) {
      const priorIntent = detectTopicIntent(prevUser.text, []);
      if (priorIntent !== "priority") return "priority";
    }
    return "priority";
  }
  return "cost";
}

function suggestFollowUpPrompts(intent: TopicIntent, connected: boolean): string[] {
  if (!connected) {
    return [
      "What does EC2 & EBS optimization improve?",
      "How does gp2 to gp3 save money?",
      "How do I keep Terraform changes safe?",
    ];
  }
  const map: Record<TopicIntent, string[]> = {
    new_service: [
      "Compare Lambda vs EC2 Graviton savings",
      "Which database option is lowest cost?",
      "How do I add this safely with Terraform?",
    ],
    cost: [
      "Which EC2 servers are idle or oversized?",
      "How much can I save converting gp2 to gp3?",
      "What should I fix first for fastest savings?",
    ],
    ec2: [
      "What should I fix first for fastest savings?",
      "How does CostPilot protect production EC2s?",
      "How do I apply EC2 changes with Terraform?",
    ],
    ebs: [
      "How do I upgrade gp2 to gp3 safely via PR?",
      "Which EC2 servers are idle or oversized?",
      "Check my database & RDS costs",
    ],
    rds: [
      "How do I raise my Well-Architected score?",
      "Check network, Elastic IP & NAT costs",
      "How does Disaster Recovery protect databases?",
    ],
    network: [
      "How much can I save converting gp2 to gp3?",
      "How do I raise my Well-Architected score?",
      "How do I apply network fixes via Terraform?",
    ],
    security: [
      "How do I keep Terraform changes safe?",
      "Check my database & RDS costs",
      "How can I lower my monthly AWS bill?",
    ],
    architecture: [
      "Which EC2 servers are idle or oversized?",
      "Check network, Elastic IP & NAT costs",
      "How do I approve the Redesign PR cleanly?",
    ],
    terraform: [
      "What happens if I approve a bad Terraform change?",
      "What should I fix first for fastest savings?",
      "How do I raise my Well-Architected score?",
    ],
    priority: [
      "How do I approve the Redesign PR cleanly?",
      "Show me my storage & gp2 improvements",
      "Check security & encryption gaps",
    ],
  };
  return map[intent] || DEFAULT_CHAT_PROMPTS;
}

export function generateDeterministicImprovementAnswer(
  question: string,
  ctx: ChatbotAwsContext,
  history: ChatTurn[] = []
): string {
  const lower = question.toLowerCase();
  const intent = detectTopicIntent(question, history);

  const buildNewServiceReply = (): string => {
    const scopeLabel = ctx.connected ? `alongside **${ctx.accountLabel}**` : "for your expanding app";
    const asksDbOnly =
      /\b(database|db|sql|nosql|rds|postgres|dynamo|aurora)\b/i.test(lower) &&
      !/\b(expanding|architecture\s+to\s+build|new\s+services|all)\b/i.test(lower);
    const asksComputeOnly =
      /\b(ec2|lambda|fargate|container|compute|worker|api|job|server)\b/i.test(lower) &&
      !/\b(expanding|architecture\s+to\s+build|new\s+services|database|rds|storage|all)\b/i.test(lower);

    if (asksDbOnly) {
      return [
        `Most cost-efficient AWS database choices to add ${scopeLabel}:`,
        "- **Amazon DynamoDB (On-Demand)**: Best for key-value, session, or event data — pays **$0 for compute when idle** and scales automatically.",
        "- **Amazon Aurora Serverless v2 (PostgreSQL/MySQL)**: Best for relational queries with spiky traffic — scales capacity down automatically during quiet hours.",
        "- **Single-AZ RDS on Graviton (`db.t4g`)**: Best for predictable workloads in dev/staging (cuts cost by **50%** vs Multi-AZ and ~20% vs x86).",
        "Next step: Enable `storage_encrypted = true` and automated PITR backups inside Terraform before deploying.",
      ].join("\n");
    }

    if (asksComputeOnly) {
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
  };

  // Answer specifically per topic even BEFORE AWS is connected!
  if (!ctx.connected) {
    switch (intent) {
      case "new_service":
        return buildNewServiceReply();
      case "ec2":
        return [
          "Here is how CostPilot improves EC2 compute costs:",
          "- **Idle EC2 cleanup**: Finds running servers using under 5% average CPU over 14 days so you can remove them safely.",
          "- **Smart downsize**: Recommends stepping down oversized instances (like `t3.large` -> `t3.medium`) for a ~50% monthly saving.",
          "- **Production protection**: Any server tagged `protected=true` is never deleted.",
          "Next step: Click **Connect AWS** in the top bar with read-only IAM credentials to scan your real EC2 instances.",
        ].join("\n");
      case "ebs":
        return [
          "Here is how CostPilot improves AWS EBS storage:",
          "- **Delete unattached volumes**: Finds disks stuck in `available` state that cost money with zero servers attached.",
          "- **Upgrade `gp2` to `gp3`**: `gp3` is 20% cheaper (`$0.08/GB` vs `$0.10/GB`) and gives faster 3,000 baseline IOPS.",
          "- **Enforce encryption**: Recommends `encrypted = true` for data security at rest.",
          "Next step: Click **Connect AWS** or **Try Sample Data** to view your exact disk savings.",
        ].join("\n");
      case "rds":
        return [
          "Here is how CostPilot improves AWS databases (RDS):",
          "- **Single-AZ for non-prod**: Keeps Multi-AZ high availability on production DBs while cutting dev/staging DB spend by 50%.",
          "- **Right-sized DB classes**: Matches database size to actual CPU and storage usage.",
          "- **Security & DR**: Checks storage encryption at rest and automated backups.",
          "Next step: Connect your AWS account to audit live RDS clusters across regions.",
        ].join("\n");
      case "network":
        return [
          "Here is how CostPilot cleans up AWS networking costs:",
          "- **Idle Elastic IPs**: Every unattached Elastic IP costs **$3.60/month** cleanly saved through a Terraform removal PR.",
          "- **NAT Gateway optimization**: NAT Gateways cost **$32.85/month** each; adding free S3/DynamoDB VPC Gateway Endpoints cuts data transfer waste.",
          "Next step: Click **Connect AWS** to detect unused IPs and NAT Gateways.",
        ].join("\n");
      case "security":
        return [
          "Here is how CostPilot improves AWS security automatically:",
          "- **IMDSv2 required**: Blocks SSRF credential theft on EC2 metadata (`http_tokens = required`).",
          "- **EBS encryption at rest**: Flags unencrypted volumes and ensures new Terraform volumes enforce `encrypted = true`.",
          "- **Protection locks**: Honors `protected=true` and `lifecycle { prevent_destroy = true }` strictly.",
          "Next step: Connect your read-only AWS account to run live Trusted Advisor security checks.",
        ].join("\n");
      case "terraform":
        return [
          "CostPilot updates AWS cleanly without risky manual commands:",
          "- Every approved improvement opens a reviewed **Terraform Pull Request** showing exact `terraform plan` output.",
          "- Deterministic checks (`TF-SEC-001..005`) block IAM changes, secrets access, and shell provisioners automatically.",
          "- Changes apply only after a human merges the PR, and `git revert` rolls anything back in one step.",
        ].join("\n");
      default:
        return [
          "Connect your AWS account (or click **Try Sample Data**) to get a live cost-saving plan:",
          "- Click **Connect AWS** at the top right and paste read-only IAM keys.",
          "- CostPilot scans all enabled regions for idle EC2s, unused disks, unattached IPs, NAT Gateways, and RDS databases.",
          "- Once scanned, I can tell you your exact monthly savings and generate safe Terraform fixes!",
        ].join("\n");
    }
  }

  // Connected Mode (Live AWS Scan OR Sample Demo Data): Check specific region/resource name match first!
  const matchedFindings = ctx.topFindings.filter(
    (f) =>
      lower.includes(f.region.toLowerCase()) ||
      (f.resourceName && f.resourceName.length > 3 && lower.includes(f.resourceName.toLowerCase()))
  );
  if (matchedFindings.length > 0 && intent === "cost") {
    const f = matchedFindings[0];
    return [
      `Here is the improvement plan for **${f.resourceName}** (${f.region}):`,
      `- **What we found**: ${f.issue}`,
      f.isProtected
        ? `- **Status**: Marked **Protected**, so keep it running safely (CostPilot will never delete it).`
        : `- **Estimated savings**: **$${f.monthlyCost.toFixed(2)}/month** by applying a reviewed Terraform PR on the **Findings** page.`,
      `Next step: Open **Findings**, click **${f.resourceName}**, and inspect the safe Terraform diff.`,
    ].join("\n");
  }

  const buildTopicReply = (): string => {
    switch (intent) {
      case "new_service":
        return buildNewServiceReply();

      case "ec2": {
      const ec2Findings = ctx.topFindings.filter((f) => f.resourceType === "EC2");
      const computeUpgrade = ctx.upgrades.find((u) => u.layer.toLowerCase().includes("compute"));
      const lines = [
        `EC2 server improvements for **${ctx.accountLabel}** (${ctx.inventorySummary.ec2Running} running, ${ctx.inventorySummary.ec2Stopped} stopped):`,
      ];
      if (ec2Findings.length > 0) {
        for (const f of ec2Findings.slice(0, 3)) {
          lines.push(
            f.isProtected
              ? `- **${f.resourceName}** (${f.region}): Marked **Protected** — kept running safely with zero automated deletion.`
              : `- **${f.resourceName}** (${f.region}): ${f.issue} — saves **~$${f.monthlyCost.toFixed(2)}/mo** via Terraform resize or removal.`
          );
        }
      } else {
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

    case "ebs": {
      const ebsFindings = ctx.topFindings.filter((f) => f.resourceType === "EBS");
      const storageUpgrade = ctx.upgrades.find((u) => u.layer.toLowerCase().includes("storage"));
      const lines = [
        `Storage & disk improvements for **${ctx.accountLabel}** (${ctx.inventorySummary.ebsUnattached} unattached volumes):`,
      ];
      if (ebsFindings.length > 0) {
        for (const f of ebsFindings.slice(0, 3)) {
          lines.push(
            `- **${f.resourceName}** (${f.region}): ${f.issue} — saves **~$${f.monthlyCost.toFixed(2)}/mo**.`
          );
        }
      }
      lines.push(
        "- Upgrade older `gp2` disks to `gp3` to save **20% per GB** (`$0.08` vs `$0.10/GB`) and get faster 3,000 IOPS performance."
      );
      lines.push("- Enable `encrypted = true` on all EBS volumes so stored data stays encrypted.");
      if (storageUpgrade) {
        lines.push(
          `- **Storage budget drop**: **$${storageUpgrade.legacyCost.toFixed(2)}/mo** -> **$${storageUpgrade.recommendedCost.toFixed(2)}/mo**.`
        );
      }
      lines.push("Next step: Open **Redesign** -> **Approve via Terraform** on the Storage row.");
      return lines.join("\n");
    }

    case "rds": {
      const dbUpgrade = ctx.upgrades.find((u) => u.layer.toLowerCase().includes("database"));
      const dbChecks = ctx.trustedChecks.filter(
        (c) =>
          c.name.toLowerCase().includes("rds") ||
          c.category === "fault_tolerance" ||
          c.category === "security"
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

    case "network": {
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

    case "security": {
      const secChecks = ctx.trustedChecks.filter(
        (c) => c.category === "security" || c.category === "fault_tolerance"
      );
      const lines = [
        `Security & reliability improvements for **${ctx.accountLabel}**:`,
        "- **EC2 metadata safety**: Enforce **IMDSv2** (`http_tokens = \"required\"`) so SSRF bugs cannot steal IAM role tokens.",
        "- **Disk encryption**: Keep `encrypted = true` enabled on all EBS volumes and RDS instances.",
        "- **Protection lock**: Keep critical production servers tagged `protected=true` so automated fixes never touch them.",
      ];
      for (const c of secChecks.slice(0, 2)) {
        lines.push(`- **Trusted Advisor (${c.name})**: ${c.recommendation}`);
      }
      return lines.join("\n");
    }

    case "architecture": {
      const lines = [
        `Well-Architected improvements for **${ctx.accountLabel}**:`,
        `- **Health Score lift**: Applying the redesign raises your AWS Well-Architected score from **${ctx.scoreBefore}/100** to **${ctx.scoreAfter}/100**.`,
        `- **Total monthly savings**: Spend drops from **$${ctx.monthlySpend.toFixed(2)}/mo** to **$${ctx.recommendedSpend.toFixed(2)}/mo** (**-${ctx.savingsPercentage}%**).`,
      ];
      for (const u of ctx.upgrades.slice(0, 3)) {
        lines.push(
          `- **${u.layer}**: Move from ${u.legacyService} (**$${u.legacyCost.toFixed(2)}**) to ${u.recommendedService} (**$${u.recommendedCost.toFixed(2)}/mo**).`
        );
      }
      lines.push("Next step: Visit **Redesign** (`/architecture`) to download the clean `.tf` file or open a GitHub PR.");
      return lines.join("\n");
    }

    case "terraform": {
      return [
        "CostPilot keeps every AWS infrastructure change 100% safe with Terraform GitOps:",
        "- **No blind CLI deletions**: Every change becomes a GitHub Pull Request with a full `terraform plan` preview.",
        "- **Strict guardrails (`TF-SEC-001..005`)**: Automatically block shell execution (`local-exec`), IAM edits, cost increases, and any `protected=true` resource.",
        "- **1-command undo**: After merging a PR on GitHub, running `git revert` restores the exact previous state cleanly.",
        "Next step: Open **Pull Requests** to review or test merging your open fixes.",
      ].join("\n");
    }

    case "priority": {
      const actionable = [...ctx.topFindings]
        .filter((f) => !f.isProtected)
        .sort((a, b) => b.monthlyCost - a.monthlyCost);
      if (actionable.length > 0) {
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
      return [
        `Your architecture in **${ctx.accountLabel}** has zero unguarded waste left right now!`,
        "- Your Well-Architected redesign still optimizes long-term layers on the **Redesign** page.",
        "Next step: Open **Redesign** (`/architecture`) to inspect database and networking improvements.",
      ].join("\n");
    }

    case "cost":
    default: {
      const lines = [
        `Overall AWS cost-saving plan for **${ctx.accountLabel}**:`,
        `- **Monthly bill reduction**: Cut spend from **$${ctx.monthlySpend.toFixed(2)}/mo** to **~$${ctx.recommendedSpend.toFixed(2)}/mo** — saving **~$${ctx.monthlySavings.toFixed(2)}/mo** (**$${ctx.annualSavings.toFixed(2)}/yr**, **-${ctx.savingsPercentage}%**).`,
        `- **Resources scanned**: **${ctx.inventorySummary.totalResources}** resources across ${ctx.regionsScanned.length || 1} region(s).`,
      ];
      for (const f of ctx.topFindings.slice(0, 3)) {
        lines.push(
          f.isProtected
            ? `- **Safe lock**: ${f.resourceName} (${f.resourceType}) is Protected, so CostPilot leaves it running.`
            : `- **Quick win (${f.resourceType})**: ${f.resourceName} (${f.region}) — saves **~$${f.monthlyCost.toFixed(2)}/mo**.`
        );
      }
      lines.push("Next step: Ask me specifically about **EC2**, **EBS disks**, **RDS**, or **Networking** for step-by-step details.");
      return lines.join("\n");
    }
    }
  };

  const reply = buildTopicReply();
  const lastBot = [...history].reverse().find((h) => h.role === "assistant")?.text || "";
  const firstLine = reply.split("\n")[0];

  // Never emit the exact same summary twice in a row on follow-ups: pivot to Architecture layer breakdown
  if (lastBot && firstLine && lastBot.startsWith(firstLine) && ctx.upgrades.length > 0) {
    const deepLines = [
      `Deep-dive Well-Architected layer improvements for **${ctx.accountLabel}**:`,
      ...ctx.upgrades.slice(0, 4).map(
        (u) =>
          `- **${u.layer}**: Replace ${u.legacyService} (**$${u.legacyCost.toFixed(2)}**) with ${u.recommendedService} (**$${u.recommendedCost.toFixed(2)}/mo**) — ${u.improvementSummary}.`
      ),
      "Next step: Open **Redesign** (`/architecture`) to approve any individual layer via Terraform PR.",
    ];
    return deepLines.join("\n");
  }

  return reply;
}

function buildGeminiSystemPrompt(): string {
  return [
    "You are CostPilot Advisor, an AWS Cloud & Well-Architected improvement engineer.",
    "STRICT RULES:",
    "1. Answer the user's SPECIFIC question directly first — NEVER repeat the same generic summary across different questions.",
    "2. Use VERY SIMPLE, friendly everyday English (short bullet points, plain words, easy to follow).",
    "3. Give ONLY constructive improvement advice related to AWS cost, architecture, performance, reliability, security, or CostPilot Terraform workflows.",
    "4. Ground every number strictly in the sanitized AWS telemetry JSON provided. Never make up dollar amounts or resources.",
    "5. NEVER suggest raw destructive AWS CLI deletions (`aws ec2 terminate-instances` or `delete-volume`). Always recommend reviewed Terraform PRs.",
    "6. Respect workloads with `isProtected: true` (never suggest deleting them).",
    "7. Format concisely (3–5 clear bullets + **Next step**).",
  ].join("\n");
}

async function callGeminiFreeModel(
  model: string,
  apiKey: string,
  systemInstruction: string,
  contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }>
): Promise<{ ok: boolean; text?: string; status?: number }> {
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

    if (!res.ok) {
      return { ok: false, status: res.status };
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!rawText) return { ok: false, status: 502 };
    return { ok: true, text: rawText };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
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
    if (gate.reason === "greeting") {
      return {
        answer: [
          `Hi! I am your CostPilot AWS Improvement Assistant.`,
          params.context.connected
            ? `Looking at **${params.context.accountLabel}**: current spend is **$${params.context.monthlySpend.toFixed(2)}/mo**, with **~$${params.context.monthlySavings.toFixed(2)}/mo** in safe optimization savings.`
            : `Ask me about cutting EC2/EBS/RDS costs, fixing AWS architecture gaps, or keeping Terraform changes safe!`,
          "Click any suggestion below or ask your own question.",
        ].join("\n"),
        provider: "scope-guard",
        model: "costpilot-scope-guard-v1",
        usedLiveGemini: false,
        inScope: false,
        suggestedPrompts: DEFAULT_CHAT_PROMPTS,
      };
    }

    if (gate.reason === "unsafe") {
      return {
        answer: [
          "I cannot bypass protection locks, reveal private secrets, or run direct AWS CLI deletions.",
          "- Protected servers stay locked safely with `protected=true` and `prevent_destroy`.",
          "- Let me help you create a safe, human-reviewed Terraform Pull Request instead.",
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

  const intent = detectTopicIntent(cleanQuestion, history);
  const followUps = suggestFollowUpPrompts(intent, params.context.connected);
  const sanitizedQuestion = redactChatbotText(cleanQuestion);
  const sanitizedContextJson = redactChatbotText(JSON.stringify(params.context));
  const apiKey = (params.geminiApiKey || "").trim();

  if (apiKey) {
    const preferred = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
    const candidateModels = Array.from(new Set([preferred, "gemini-2.0-flash"]));

    const geminiContents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [];

    // Seed prior sanitized turns so multi-turn follow-ups feel natural like ChatGPT
    for (const turn of history) {
      if (!turn.text?.trim()) continue;
      geminiContents.push({
        role: turn.role === "assistant" ? "model" : "user",
        parts: [{ text: redactChatbotText(turn.text.slice(0, 600)) }],
      });
    }

    geminiContents.push({
      role: "user",
      parts: [
        {
          text: [
            "SANITIZED AWS TELEMETRY:",
            sanitizedContextJson,
            "",
            `CURRENT USER QUESTION: ${sanitizedQuestion}`,
            "Reply directly to this specific question using simple English improvement bullets.",
          ].join("\n"),
        },
      ],
    });

    for (const modelName of candidateModels) {
      const response = await callGeminiFreeModel(
        modelName,
        apiKey,
        buildGeminiSystemPrompt(),
        geminiContents
      );
      if (response.ok && response.text) {
        const safeText = redactChatbotText(response.text);
        const verifiedText = /\baws\s+ec2\s+(terminate-instances|delete-volume|release-address)\b/i.test(
          safeText
        )
          ? generateDeterministicImprovementAnswer(sanitizedQuestion, params.context, history)
          : safeText;

        return {
          answer: verifiedText,
          provider: "gemini-free",
          model: modelName,
          usedLiveGemini: true,
          inScope: true,
          suggestedPrompts: followUps,
        };
      }
    }
  }

  return {
    answer: generateDeterministicImprovementAnswer(sanitizedQuestion, params.context, history),
    provider: "rules-engine",
    model: "deterministic-aws-advisor-v2",
    usedLiveGemini: false,
    inScope: true,
    suggestedPrompts: followUps,
  };
}
