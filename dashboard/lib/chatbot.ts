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
  "Which servers or disks are wasting money?",
  "How can I make my AWS architecture better?",
  "How do I apply these improvements safely?",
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
      topFindings: liveScan.findings.slice(0, 6).map((f) => ({
        resourceType: f.resource_type,
        resourceName: redactChatbotText(f.resource_name || f.resource_id),
        region: f.region,
        monthlyCost: f.estimated_monthly_cost,
        isProtected: Boolean(f.is_protected),
        issue: redactChatbotText(f.issue),
      })),
      upgrades: arch.components.slice(0, 5).map((c) => ({
        layer: c.layer,
        legacyService: redactChatbotText(c.legacyService),
        legacyCost: c.legacyCost,
        recommendedService: redactChatbotText(c.recommendedService),
        recommendedCost: c.recommendedCost,
        improvementSummary: redactChatbotText(c.improvementSummary),
      })),
      trustedChecks: liveScan.trustedAdvisorChecks
        .filter((t) => t.status !== "ok")
        .slice(0, 5)
        .map((t) => ({
          category: t.category,
          name: t.name,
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
      topFindings: DEMO_FINDINGS.slice(0, 6).map((f) => ({
        resourceType: f.resource_type,
        resourceName: redactChatbotText(f.resource_name || f.resource_id),
        region: f.region,
        monthlyCost: f.estimated_monthly_cost,
        isProtected: Boolean(f.is_protected),
        issue: redactChatbotText(f.issue),
      })),
      upgrades: DEMO_ARCHITECTURE_COMPARISON.components.slice(0, 5).map((c) => ({
        layer: c.layer,
        legacyService: redactChatbotText(c.legacyService),
        legacyCost: c.legacyCost,
        recommendedService: redactChatbotText(c.recommendedService),
        recommendedCost: c.recommendedCost,
        improvementSummary: redactChatbotText(c.improvementSummary),
      })),
      trustedChecks: DEMO_TRUSTED_ADVISOR_CHECKS.filter((t) => t.status !== "ok").map((t) => ({
        category: t.category,
        name: t.name,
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
  /\b(poem|poetry|joke|story|recipe|cook|cake|pizza|cricket|football|soccer|movie|song|lyrics|weather|president|prime minister|capital of|homework|horoscope|love letter|math problem|bitcoin|stock market|translate to)\b/i;

const STRONG_AWS_DOMAIN_REGEX =
  /\b(aws|ec2|ebs|eip|elastic\s*ip|rds|nat\s*gateway|nat|vpc|s3|iam|kms|cloudwatch|cost\s*explorer|bedrock|gemini|well[- ]?architected|trusted\s*advisor|terraform|hcl|costpilot|gp2|gp3|io1|io2|multi[- ]?az|unattached|unassociated|idle|underutilized|overprovisioned|downsiz\w*|right[- ]?siz\w*|prevent_destroy|tf_address|imdsv2|protected)\b/i;

const ARCHITECTURE_IMPROVEMENT_REGEX =
  /\b(cost|spend|bill|budget|save|saving|savings|cheaper|waste|pricing|improv\w*|optimiz\w*|recommend\w*|architect\w*|redesign|reliab\w*|security|perform\w*|encrypt\w*|backup|disaster|failover|scale|scaling|finding\w*|instance\w*|server\w*|disk\w*|storage|volume\w*|database\w*|network\w*|region\w*|audit|risk|pull\s*request\w*|\bpr\b|score|cpu)\b/i;

export function evaluateChatbotQuestion(rawQuestion: string): {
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

  return { allowed: false, reason: "off_topic" };
}

export function generateDeterministicImprovementAnswer(
  question: string,
  ctx: ChatbotAwsContext
): string {
  const lower = question.toLowerCase();

  if (!ctx.connected) {
    return [
      "Your AWS account is not connected yet, so here is how to get started:",
      "- Click Connect AWS in the top bar and enter a read-only IAM Access Key or Role ARN.",
      "- CostPilot will safely scan EC2 CPU, unused disks, idle IP addresses, NAT Gateways, and RDS databases.",
      "- Once the scan finishes, ask me again and I will give you a simple step-by-step plan to cut waste and improve reliability.",
    ].join("\n");
  }

  // Specific topic: EC2 / Servers / CPU
  if (/\b(ec2|instance|cpu|server|compute|downsiz|resiz)\b/i.test(lower)) {
    const ec2Findings = ctx.topFindings.filter((f) => f.resourceType === "EC2");
    const computeUpgrade = ctx.upgrades.find((u) => u.layer.toLowerCase().includes("compute"));
    const lines: string[] = [
      `Here is how you can improve your EC2 servers in ${ctx.accountLabel}:`,
    ];
    if (ec2Findings.length > 0) {
      for (const f of ec2Findings.slice(0, 3)) {
        lines.push(
          f.isProtected
            ? `- ${f.resourceName} (${f.region}) is marked Protected, so CostPilot keeps it running safely and will not delete it.`
            : `- ${f.resourceName} (${f.region}): ${f.issue}. Right-sizing or turning off unused servers saves ~$${f.monthlyCost.toFixed(2)}/mo.`
        );
      }
    } else {
      lines.push(
        "- All active EC2 servers show healthy CPU load right now. Keep checking 14-day averages regularly."
      );
    }
    if (computeUpgrade) {
      lines.push(
        `- Architecture tip: ${computeUpgrade.improvementSummary} (drops Compute cost from $${computeUpgrade.legacyCost.toFixed(2)} to $${computeUpgrade.recommendedCost.toFixed(2)}/mo).`
      );
    }
    lines.push("Next step: Open Redesign or Findings and approve a safe Terraform PR.");
    return lines.join("\n");
  }

  // Specific topic: Storage / EBS / Disks / gp2 / gp3
  if (/\b(ebs|disk|volume|storage|gp2|gp3)\b/i.test(lower)) {
    const ebsFindings = ctx.topFindings.filter((f) => f.resourceType === "EBS");
    const storageUpgrade = ctx.upgrades.find((u) => u.layer.toLowerCase().includes("storage"));
    const lines: string[] = [
      `Here is how you can improve your EBS storage disks in ${ctx.accountLabel}:`,
    ];
    if (ebsFindings.length > 0) {
      for (const f of ebsFindings.slice(0, 3)) {
        lines.push(
          `- ${f.resourceName} (${f.region}): ${f.issue}. Cleaning or upgrading this saves ~$${f.monthlyCost.toFixed(2)}/mo.`
        );
      }
    }
    lines.push(
      "- Upgrade older gp2 disks to gp3: gp3 costs 20% less per GB ($0.08 vs $0.10) and gives faster baseline speed."
    );
    lines.push("- Make sure every EBS disk uses encrypted = true so stored data stays safe.");
    if (storageUpgrade) {
      lines.push(
        `- Storage savings target: $${storageUpgrade.legacyCost.toFixed(2)}/mo -> $${storageUpgrade.recommendedCost.toFixed(2)}/mo.`
      );
    }
    return lines.join("\n");
  }

  // Specific topic: RDS / Database / Reliability
  if (/\b(rds|database|multi[- ]?az|backup|reliab|failover)\b/i.test(lower)) {
    const dbUpgrade = ctx.upgrades.find((u) => u.layer.toLowerCase().includes("database"));
    const dbChecks = ctx.trustedChecks.filter(
      (c) =>
        c.name.toLowerCase().includes("rds") ||
        c.category === "fault_tolerance" ||
        c.category === "security"
    );
    const lines: string[] = [
      `Here is how you can improve your AWS databases and reliability in ${ctx.accountLabel}:`,
      "- Turn on automated backups and encryption at rest for every production RDS database.",
      "- Use Multi-AZ only for critical production databases; switch test or dev databases to Single-AZ to cut database cost in half.",
    ];
    if (dbUpgrade) {
      lines.push(
        `- Database plan: ${dbUpgrade.improvementSummary} ($${dbUpgrade.legacyCost.toFixed(2)} -> $${dbUpgrade.recommendedCost.toFixed(2)}/mo).`
      );
    }
    for (const c of dbChecks.slice(0, 2)) {
      lines.push(`- ${c.name}: ${c.recommendation}`);
    }
    return lines.join("\n");
  }

  // Specific topic: Network / EIP / NAT Gateway
  if (/\b(eip|elastic|ip|nat|network|vpc|gateway)\b/i.test(lower)) {
    const eipFindings = ctx.topFindings.filter((f) => f.resourceType === "EIP");
    const netUpgrade = ctx.upgrades.find((u) => u.layer.toLowerCase().includes("network"));
    const lines: string[] = [
      `Here is how you can clean up and improve networking in ${ctx.accountLabel}:`,
      `- You currently have ${ctx.inventorySummary.eipUnassociated} unused Elastic IPs ($3.60/mo each) and ${ctx.inventorySummary.natTotal} NAT Gateways ($32.85/mo each).`,
    ];
    if (eipFindings.length > 0) {
      lines.push(
        `- Release unattached Elastic IPs through Terraform PRs to stop paying hourly fees for idle IPv4 addresses.`
      );
    }
    lines.push(
      "- Add a free S3/DynamoDB VPC Gateway Endpoint so traffic does not pass through paid NAT Gateways."
    );
    if (netUpgrade) {
      lines.push(
        `- Network improvement estimate: $${netUpgrade.legacyCost.toFixed(2)} -> $${netUpgrade.recommendedCost.toFixed(2)}/mo.`
      );
    }
    return lines.join("\n");
  }

  // Specific topic: Terraform / Safe changes / How apply works
  if (/\b(terraform|pr|pull request|safe|apply|guardrail|protected|rollback)\b/i.test(lower)) {
    return [
      "CostPilot keeps every AWS change 100% safe using GitOps:",
      "- Never deletes live AWS resources directly: every fix is created as a Terraform Pull Request so you can inspect the exact plan first.",
      "- Protected rule: Any server tagged protected=true or prevent_destroy=true is automatically blocked from deletion.",
      "- Instant undo: If an approved change causes any issue, one git revert restores the earlier AWS setup cleanly.",
      "Next step: Visit Pull Requests or click Approve via Terraform on the Redesign page.",
    ].join("\n");
  }

  // Default comprehensive Simple-English AWS Improvement Plan (Cost + Architecture)
  const lines: string[] = [
    `Here are the best ways to improve ${ctx.accountLabel} right now:`,
    `- Monthly spend improvement: You can lower spend from $${ctx.monthlySpend.toFixed(2)}/mo to ~$${ctx.recommendedSpend.toFixed(2)}/mo — saving ~$${ctx.monthlySavings.toFixed(2)}/mo ($${ctx.annualSavings.toFixed(2)}/yr, -${ctx.savingsPercentage}%).`,
    `- Architecture score: Following the redesign lifts your Well-Architected score from ${ctx.scoreBefore} to ${ctx.scoreAfter}/100.`,
  ];

  for (const f of ctx.topFindings.slice(0, 3)) {
    lines.push(
      f.isProtected
        ? `- Safe lock: ${f.resourceName} (${f.resourceType}) is Protected, so leave it running as-is.`
        : `- Quick win (${f.resourceType}): ${f.resourceName} in ${f.region} — ${f.issue} (saves ~$${f.monthlyCost.toFixed(2)}/mo).`
    );
  }

  if (ctx.topFindings.length === 0 && ctx.upgrades.length > 0) {
    for (const u of ctx.upgrades.slice(0, 2)) {
      lines.push(
        `- ${u.layer}: Switch to ${u.recommendedService} (${u.improvementSummary}).`
      );
    }
  }

  lines.push(
    "Next step: Open the Redesign page and click Approve via Terraform to review the safe plan before applying."
  );
  return lines.join("\n");
}

function buildGeminiSystemPrompt(): string {
  return [
    "You are CostPilot Advisor, an AWS Cloud & Well-Architected improvement assistant.",
    "STRICT RULES YOU MUST FOLLOW:",
    "1. Use very SIMPLE, clear everyday English (short bullet points, plain words, easy for anyone to understand).",
    "2. Give ONLY helpful improvement recommendations related to the user's AWS account, AWS costs, performance, reliability, security, or CostPilot Terraform workflows.",
    "3. If a question is NOT about AWS or cloud architecture improvements, politely refuse in 1 sentence and suggest asking about their AWS cost savings or architecture.",
    "4. Base every figure strictly on the provided sanitized AWS context. Do not invent resources or dollars.",
    "5. NEVER suggest destructive direct AWS CLI deletions (no aws ec2 terminate-instances / delete-volume). Always recommend CostPilot's reviewed Terraform Pull Requests.",
    "6. Respect workloads marked isProtected=true (never recommend deleting them).",
    "7. Keep answers concise (3 to 5 bullet points plus 1 short Next Step).",
  ].join("\n");
}

async function callGeminiFreeModel(
  model: string,
  apiKey: string,
  systemInstruction: string,
  userPrompt: string
): Promise<{ ok: boolean; text?: string; status?: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);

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
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.25,
            maxOutputTokens: 450,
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
  geminiApiKey?: string;
}): Promise<ChatbotResult> {
  const cleanQuestion = params.question.trim();
  const gate = evaluateChatbotQuestion(cleanQuestion);

  if (!gate.allowed) {
    if (gate.reason === "greeting") {
      return {
        answer: [
          `Hello! I am your CostPilot AWS Improvement Assistant.`,
          params.context.connected
            ? `I can see your ${params.context.accountLabel} summary ($${params.context.monthlySpend.toFixed(2)}/mo current spend, ~$${params.context.monthlySavings.toFixed(2)}/mo potential savings).`
            : `Connect your read-only AWS account anytime, or ask how to lower cloud spend and improve reliability.`,
          `Pick one of the questions below to get simple improvement steps!`,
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
          "I cannot help bypass protection locks, reveal private credentials, or delete AWS resources with direct CLI commands.",
          "- Protected servers stay locked safely with protected=true and prevent_destroy.",
          "- Instead, let me show you safe improvements you can review first as a Terraform Pull Request.",
        ].join("\n"),
        provider: "scope-guard",
        model: "costpilot-safety-guard-v1",
        usedLiveGemini: false,
        inScope: false,
        suggestedPrompts: [
          "How do I apply these improvements safely?",
          "Which resources are safe to clean up?",
        ],
      };
    }

    return {
      answer: [
        "I only answer questions about improving your AWS account, cloud costs, and architecture in simple English.",
        "- Try asking which EC2 servers or EBS disks are wasting money, how to raise your Well-Architected score, or how Terraform keeps changes safe.",
      ].join("\n"),
      provider: "scope-guard",
      model: "costpilot-scope-guard-v1",
      usedLiveGemini: false,
      inScope: false,
      suggestedPrompts: DEFAULT_CHAT_PROMPTS,
    };
  }

  const sanitizedQuestion = redactChatbotText(cleanQuestion);
  const sanitizedContextJson = redactChatbotText(JSON.stringify(params.context));
  const apiKey = (params.geminiApiKey || "").trim();

  if (apiKey) {
    const preferred = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
    const candidateModels = Array.from(new Set([preferred, "gemini-2.0-flash"]));
    const userPrompt = [
      "USER AWS TELEMETRY (SANITIZED):",
      sanitizedContextJson,
      "",
      "USER QUESTION:",
      sanitizedQuestion,
      "",
      "Respond in simple English with actionable improvement bullets only.",
    ].join("\n");

    for (const modelName of candidateModels) {
      const response = await callGeminiFreeModel(
        modelName,
        apiKey,
        buildGeminiSystemPrompt(),
        userPrompt
      );
      if (response.ok && response.text) {
        // Post-sanitize output in case any identifier slipped into completion
        const safeText = redactChatbotText(response.text);
        // Strip accidental destructive CLI suggestions if LLM echoed them
        const verifiedText = /\baws\s+ec2\s+(terminate-instances|delete-volume|release-address)\b/i.test(
          safeText
        )
          ? generateDeterministicImprovementAnswer(sanitizedQuestion, params.context)
          : safeText;

        return {
          answer: verifiedText,
          provider: "gemini-free",
          model: modelName,
          usedLiveGemini: true,
          inScope: true,
          suggestedPrompts: DEFAULT_CHAT_PROMPTS,
        };
      }
    }
  }

  // Deterministic simple-English improvement fallback (when GEMINI_API_KEY is unset or free quota is exhausted)
  return {
    answer: generateDeterministicImprovementAnswer(sanitizedQuestion, params.context),
    provider: "rules-engine",
    model: "deterministic-aws-advisor-v1",
    usedLiveGemini: false,
    inScope: true,
    suggestedPrompts: DEFAULT_CHAT_PROMPTS,
  };
}
