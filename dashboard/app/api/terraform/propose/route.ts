import { NextRequest, NextResponse } from "next/server";
import { ApiAuthError, requireApiSession } from "@/lib/auth-options";
import {
  getPgPool,
  hasSqlInjectionSignature,
  InvalidJsonError,
  PayloadTooLargeError,
  readJsonBodyWithLimit,
  validatePostgresUrl,
} from "@/lib/security";
import {
  buildArchitectureChangeBundle,
  DependencyProofSummary,
  LoadVerificationMetrics,
} from "@/lib/terraform-security";
import { AuditLogEntry } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 30;

async function openGithubPullRequest(params: {
  repo: string;
  token: string;
  baseBranch: string;
  branchName: string;
  filePath: string;
  content: string;
  title: string;
  body: string;
}): Promise<{ prUrl: string; prNumber: number }> {
  const cleanRepo = params.repo.trim().replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "");
  if (!/^[^/\s]+\/[^/\s]+$/.test(cleanRepo)) {
    throw new Error("GitHub repository must be in owner/repo format.");
  }

  const headers = {
    Authorization: `Bearer ${params.token.trim()}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "User-Agent": "CostPilot-GitOps",
  };
  const apiBase = `https://api.github.com/repos/${cleanRepo}`;

  const refRes = await fetch(`${apiBase}/git/ref/heads/${encodeURIComponent(params.baseBranch)}`, {
    headers,
  });
  if (!refRes.ok) {
    const errText = await refRes.text();
    throw new Error(`Could not resolve base branch '${params.baseBranch}' on ${cleanRepo}: ${errText}`);
  }
  const refData = (await refRes.json()) as { object?: { sha?: string } };
  const baseSha = refData.object?.sha;
  if (!baseSha) throw new Error("Missing base branch commit SHA from GitHub.");

  const createBranchRes = await fetch(`${apiBase}/git/refs`, {
    method: "POST",
    headers,
    body: JSON.stringify({ ref: `refs/heads/${params.branchName}`, sha: baseSha }),
  });
  if (!createBranchRes.ok) {
    const errText = await createBranchRes.text();
    throw new Error(`Failed creating branch ${params.branchName}: ${errText}`);
  }

  let existingFileSha: string | undefined;
  const getFileRes = await fetch(
    `${apiBase}/contents/${params.filePath}?ref=${encodeURIComponent(params.branchName)}`,
    { headers }
  );
  if (getFileRes.ok) {
    const fileJson = (await getFileRes.json()) as { sha?: string };
    existingFileSha = fileJson.sha;
  }

  const putFileRes = await fetch(`${apiBase}/contents/${params.filePath}`, {
    method: "PUT",
    headers,
    body: JSON.stringify({
      message: params.title,
      content: Buffer.from(params.content, "utf8").toString("base64"),
      branch: params.branchName,
      ...(existingFileSha ? { sha: existingFileSha } : {}),
    }),
  });
  if (!putFileRes.ok) {
    const errText = await putFileRes.text();
    throw new Error(`Failed writing ${params.filePath}: ${errText}`);
  }

  const prRes = await fetch(`${apiBase}/pulls`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      title: params.title,
      head: params.branchName,
      base: params.baseBranch,
      body: params.body,
    }),
  });
  if (!prRes.ok) {
    const errText = await prRes.text();
    throw new Error(`Failed opening Pull Request: ${errText}`);
  }
  const prData = (await prRes.json()) as { html_url: string; number: number };
  return { prUrl: prData.html_url, prNumber: prData.number };
}

async function persistAuditLogsBestEffort(dbUrl: string, logs: AuditLogEntry[]): Promise<void> {
  const urlCheck = dbUrl ? validatePostgresUrl(dbUrl) : { valid: false };
  if (!urlCheck.valid || !urlCheck.sanitizedUrl || logs.length === 0) return;

  const pool = getPgPool(urlCheck.sanitizedUrl);
  try {
    for (const log of logs) {
      await pool.query(
        `INSERT INTO audit_log (event_type, severity, actor, resource_id, summary, details)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
        [
          log.event_type,
          log.severity,
          log.actor,
          log.resource_id,
          log.summary,
          JSON.stringify(log.details || {}),
        ]
      );
    }
  } catch {
    // Non-blocking audit persistence
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireApiSession({ requireWrite: true });
    const body = await readJsonBodyWithLimit<{
      accountId?: string;
      region?: string;
      layer?: string;
      legacyService?: string;
      recommendedService?: string;
      legacyCost?: number;
      recommendedCost?: number;
      improvementSummary?: string;
      targetHcl?: string;
      isProtected?: boolean;
      isDeletionProposal?: boolean;
      refactorFromAddress?: string;
      refactorToAddress?: string;
      dependencyProof?: DependencyProofSummary;
      loadVerification?: LoadVerificationMetrics;
      azureDbUrl?: string;
      githubRepo?: string;
      githubToken?: string;
      githubBaseBranch?: string;
    }>(req, 131_072);

    if (!body.accountId || !body.region || !body.layer || !body.legacyService || !body.recommendedService) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_REQUEST",
          error: "Missing required architecture change details (accountId, region, layer, legacyService, recommendedService).",
        },
        { status: 400 }
      );
    }

    const suspiciousFields = [
      body.accountId,
      body.region,
      body.layer,
      body.legacyService,
      body.recommendedService,
    ];
    if (suspiciousFields.some((v) => hasSqlInjectionSignature(v || ""))) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_INPUT_PATTERN",
          error: "Rejected potentially unsafe input pattern.",
        },
        { status: 400 }
      );
    }

    const bundle = buildArchitectureChangeBundle({
      accountId: body.accountId,
      region: body.region,
      layer: body.layer,
      legacyService: body.legacyService,
      recommendedService: body.recommendedService,
      legacyCost: Number(body.legacyCost ?? 0),
      recommendedCost: Number(body.recommendedCost ?? 0),
      improvementSummary: body.improvementSummary || "AWS Well-Architected efficiency upgrade",
      targetHcl: body.targetHcl,
      isProtected: Boolean(body.isProtected),
      isDeletionProposal: Boolean(body.isDeletionProposal),
      refactorFromAddress: body.refactorFromAddress,
      refactorToAddress: body.refactorToAddress,
      dependencyProof: body.dependencyProof,
      loadVerification: body.loadVerification,
    });

    bundle.auditLogs = bundle.auditLogs.map((entry) => ({
      ...entry,
      actor: `${session.email} (${session.role})`,
    }));

    let githubCreated = false;
    const repo = (body.githubRepo || process.env.GITHUB_REPO || "").trim();
    const token = (body.githubToken || process.env.GITHUB_TOKEN || "").trim();
    const baseBranch = (body.githubBaseBranch || process.env.GITHUB_BASE_BRANCH || "main").trim();

    if (repo && token) {
      const combinedHcl = bundle.movesHcl
        ? `${bundle.hclContent}\n\n${bundle.movesHcl}\n`
        : bundle.hclContent;

      const gh = await openGithubPullRequest({
        repo,
        token,
        baseBranch,
        branchName: bundle.branchName,
        filePath: bundle.filePath,
        content: combinedHcl,
        title: bundle.pr.title,
        body: [
          `## CostPilot Well-Architected Redesign`,
          ``,
          `- **Requested By:** \`${session.email}\` (\`${session.role}\`)`,
          `- **AWS Account:** \`#${body.accountId}\` (\`${body.region}\`)`,
          `- **Layer:** ${body.layer}`,
          `- **Current Setup:** ${body.legacyService} ($${Number(body.legacyCost ?? 0).toFixed(2)}/mo)`,
          `- **Recommended Setup:** ${body.recommendedService} ($${Number(body.recommendedCost ?? 0).toFixed(2)}/mo)`,
          `- **Estimated Savings:** -$${bundle.pr.estimated_savings.toFixed(2)}/mo`,
          ``,
          `### Security, AST & Traffic Verification (${bundle.securityChecks.length}/${bundle.securityChecks.length} Passed)`,
          ...bundle.securityChecks.map((c) => `- [x] **${c.ruleId}** (${c.name}): ${c.detail}`),
          ``,
          `Merge this PR to trigger GitHub Actions \`terraform apply\`.`,
        ].join("\n"),
      });
      bundle.pr.pr_url = gh.prUrl;
      bundle.pr.pr_number = gh.prNumber;
      githubCreated = true;

      bundle.auditLogs.push({
        id: `audit-gh-pr-${Date.now()}`,
        event_type: "github_pr_opened",
        resource_id: bundle.pr.resource_id,
        resource_type: bundle.pr.resource_type,
        severity: "success",
        actor: `${session.email} (${session.role})`,
        summary: `Opened live GitHub PR #${gh.prNumber} on ${repo} (${bundle.filePath})`,
        details: { repo, prNumber: gh.prNumber, prUrl: gh.prUrl, branch: bundle.branchName },
        created_at: new Date().toISOString(),
      });
    }

    const dbUrl = (body.azureDbUrl || process.env.DATABASE_URL || "").trim();
    await persistAuditLogsBestEffort(dbUrl, bundle.auditLogs);

    return NextResponse.json({
      ok: true,
      githubCreated,
      pr: bundle.pr,
      hclContent: bundle.hclContent,
      movesHcl: bundle.movesHcl,
      filePath: bundle.filePath,
      securityChecks: bundle.securityChecks,
      auditLogs: bundle.auditLogs,
    });
  } catch (err: unknown) {
    if (err instanceof ApiAuthError || err instanceof PayloadTooLargeError || err instanceof InvalidJsonError) {
      return NextResponse.json(
        { ok: false, code: "REQUEST_REJECTED", error: err.message },
        { status: err.statusCode }
      );
    }
    const typed = err as Error & {
      code?: string;
      securityChecks?: unknown;
      auditLog?: AuditLogEntry;
    };
    const status = typed.code === "TERRAFORM_SECURITY_BLOCKED" ? 403 : 422;
    return NextResponse.json(
      {
        ok: false,
        code: typed.code || "PROPOSAL_FAILED",
        error: typed.message || "Failed to generate Terraform proposal.",
        securityChecks: typed.securityChecks,
        auditLog: typed.auditLog,
      },
      { status }
    );
  }
}
