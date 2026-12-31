import { NextRequest, NextResponse } from "next/server";
import { ApiAuthError, requireApiSession } from "@/lib/auth-options";
import { AwsScanError, executeLiveAwsScan } from "@/lib/aws-scanner";
import {
  encryptField,
  getPgPool,
  InvalidJsonError,
  isValidAwsRegion,
  PayloadTooLargeError,
  readJsonBodyWithLimit,
  validatePostgresUrl,
} from "@/lib/security";
import { LiveScanResult } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const migratedPools = new WeakSet<object>();

async function persistScanBestEffort(
  dbUrl: string,
  ownerEmail: string,
  accountName: string,
  roleArn: string | undefined,
  aiEngine: string,
  scan: LiveScanResult
): Promise<void> {
  const urlCheck = validatePostgresUrl(dbUrl);
  if (!urlCheck.valid || !urlCheck.sanitizedUrl) return;

  const pool = getPgPool(urlCheck.sanitizedUrl);

  try {
    if (!migratedPools.has(pool)) {
      await pool
        .query(`
          ALTER TABLE accounts ADD COLUMN IF NOT EXISTS owner_email VARCHAR(255);
          ALTER TABLE accounts ADD COLUMN IF NOT EXISTS role_arn_encrypted TEXT;
          ALTER TABLE scans ADD COLUMN IF NOT EXISTS owner_email VARCHAR(255);
          ALTER TABLE well_architected_reviews ADD COLUMN IF NOT EXISTS owner_email VARCHAR(255);
        `)
        .catch(() => {});
      migratedPools.add(pool);
    }

    const encryptedRoleArn = roleArn ? encryptField(roleArn) : null;
    const maskedRoleLabel = roleArn
      ? `${roleArn.slice(0, 13)}****${roleArn.slice(-8)}`
      : null;

    await pool.query(
      `INSERT INTO accounts (account_id, account_name, role_arn, role_arn_encrypted, owner_email, primary_region, ai_engine, azure_db_connected)
       VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
       ON CONFLICT (account_id) DO UPDATE SET
         account_name = EXCLUDED.account_name,
         role_arn = EXCLUDED.role_arn,
         role_arn_encrypted = EXCLUDED.role_arn_encrypted,
         owner_email = EXCLUDED.owner_email,
         primary_region = EXCLUDED.primary_region,
         ai_engine = EXCLUDED.ai_engine,
         updated_at = NOW()`,
      [
        scan.accountId,
        accountName || `AWS #${scan.accountId}`,
        maskedRoleLabel,
        encryptedRoleArn,
        ownerEmail,
        scan.primaryRegion,
        aiEngine,
      ]
    );

    const scanRes = await pool.query<{ id: string }>(
      `INSERT INTO scans (account_id, owner_email, completed_at, scanner_type, resources_scanned, findings_count, status)
       VALUES ($1, $2, NOW(), 'ec2_idle', $3, $4, 'completed')
       RETURNING id`,
      [scan.accountId, ownerEmail, scan.inventorySummary.totalResources, scan.findings.length]
    );
    const scanId = scanRes.rows[0]?.id;

    // Batch multi-row findings, audit_log, and Well-Architected review writes concurrently
    // instead of sequential N+1 roundtrips to Azure/Neon PostgreSQL.
    const dbTasks: Array<Promise<unknown>> = [];

    const findingsSlice = scan.findings.slice(0, 25);
    if (scanId && findingsSlice.length > 0) {
      const fValues: string[] = [];
      const fParams: unknown[] = [];
      findingsSlice.forEach((f, idx) => {
        const o = idx * 12;
        fValues.push(
          `($${o + 1}, $${o + 2}, $${o + 3}, $${o + 4}, $${o + 5}, $${o + 6}, $${o + 7}, $${o + 8}::jsonb, $${o + 9}, $${o + 10}, $${o + 11}, $${o + 12})`
        );
        fParams.push(
          scanId,
          scan.accountId,
          f.resource_id,
          f.resource_type,
          f.resource_name,
          f.region,
          f.issue,
          JSON.stringify(f.metrics),
          f.tf_address,
          f.estimated_monthly_cost,
          f.is_protected,
          f.status
        );
      });
      dbTasks.push(
        pool.query(
          `INSERT INTO findings (scan_id, account_id, resource_id, resource_type, resource_name, region, issue, metrics, tf_address, estimated_monthly_cost, is_protected, status)
           VALUES ${fValues.join(", ")}`,
          fParams
        )
      );
    }

    const arch = scan.architectureComparison;
    dbTasks.push(
      pool.query(
        `INSERT INTO well_architected_reviews (account_id, owner_email, existing_budget_monthly, target_budget_monthly, monthly_savings, annual_savings, budget_reduction_percentage, efficiency_gain, score_before, score_after, architecture_components, target_terraform_hcl)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12)`,
        [
          scan.accountId,
          ownerEmail,
          arch.existingBudgetMonthly,
          arch.recommendedBudgetMonthly,
          arch.monthlySavings,
          arch.annualSavings,
          arch.savingsPercentage,
          arch.efficiencyGain,
          arch.wellArchitectedScoreBefore,
          arch.wellArchitectedScoreAfter,
          JSON.stringify(arch.components),
          arch.migrationTerraformHcl,
        ]
      )
    );

    if (scan.auditLogs.length > 0) {
      const aValues: string[] = [];
      const aParams: unknown[] = [];
      scan.auditLogs.forEach((log, idx) => {
        const o = idx * 6;
        aValues.push(`($${o + 1}, $${o + 2}, $${o + 3}, $${o + 4}, $${o + 5}, $${o + 6}::jsonb)`);
        aParams.push(
          log.event_type,
          log.severity,
          ownerEmail,
          log.resource_id,
          log.summary,
          JSON.stringify(log.details || {})
        );
      });
      dbTasks.push(
        pool.query(
          `INSERT INTO audit_log (event_type, severity, actor, resource_id, summary, details)
           VALUES ${aValues.join(", ")}`,
          aParams
        )
      );
    }

    await Promise.all(dbTasks);
  } catch {
    // Best-effort optional persistence — never fail the live scan response
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireApiSession();
    const body = await readJsonBodyWithLimit<{
      authMethod?: "keys" | "role";
      accessKeyId?: string;
      secretAccessKey?: string;
      sessionToken?: string;
      roleArn?: string;
      region?: string;
      aiEngine?: "bedrock" | "gemini";
      accountName?: string;
      azureDbUrl?: string;
    }>(req, 65_536);

    const authMethod = body.authMethod === "role" ? "role" : "keys";
    const region = (body.region || "us-east-1").trim();
    if (!isValidAwsRegion(region)) {
      return NextResponse.json(
        { ok: false, code: "INVALID_REGION", error: "Invalid primary AWS region format." },
        { status: 400 }
      );
    }

    const aiEngine = body.aiEngine === "gemini" ? "gemini" : "bedrock";

    const scan = await executeLiveAwsScan({
      authMethod,
      accessKeyId: body.accessKeyId,
      secretAccessKey: body.secretAccessKey,
      sessionToken: body.sessionToken,
      roleArn: body.roleArn,
      region,
      aiEngine,
    });

    const dbUrl = (body.azureDbUrl || process.env.DATABASE_URL || "").trim();
    if (dbUrl.startsWith("postgres")) {
      await persistScanBestEffort(
        dbUrl,
        session.email,
        body.accountName || "",
        authMethod === "role" ? body.roleArn : undefined,
        aiEngine,
        scan
      );
    }

    return NextResponse.json({ ok: true, scan });
  } catch (err: unknown) {
    if (err instanceof ApiAuthError || err instanceof PayloadTooLargeError || err instanceof InvalidJsonError) {
      return NextResponse.json(
        { ok: false, code: "REQUEST_REJECTED", error: err.message },
        { status: err.statusCode }
      );
    }
    if (err instanceof AwsScanError) {
      console.error(
        JSON.stringify({ event: "aws_scan_rejected", status: err.statusCode, message: err.message })
      );
      return NextResponse.json(
        { ok: false, code: "AWS_SCAN_ERROR", error: err.message },
        { status: err.statusCode }
      );
    }
    const message = err instanceof Error ? err.message : "Failed to scan AWS account";
    console.error(JSON.stringify({ event: "aws_scan_failed", status: 500, message }));
    return NextResponse.json(
      { ok: false, code: "INTERNAL_SCAN_ERROR", error: message },
      { status: 500 }
    );
  }
}
