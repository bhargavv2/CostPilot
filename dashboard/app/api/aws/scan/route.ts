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
import {
  incrementWorkflowMetric,
  recordHttpObservation,
  startTraceSpan,
} from "@/lib/telemetry";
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
  scan: LiveScanResult,
  allowPrivateHosts: boolean
): Promise<{ persisted: boolean; error?: string }> {
  const urlCheck = validatePostgresUrl(dbUrl, { allowPrivateHosts });
  if (!urlCheck.valid || !urlCheck.sanitizedUrl) {
    return { persisted: false, error: urlCheck.error };
  }

  const pool = getPgPool(urlCheck.sanitizedUrl);
  const client = await pool.connect();

  try {
    if (!migratedPools.has(pool)) {
      await client
        .query(`
          ALTER TABLE accounts ADD COLUMN IF NOT EXISTS owner_email VARCHAR(255);
          ALTER TABLE accounts ADD COLUMN IF NOT EXISTS role_arn_encrypted TEXT;
          ALTER TABLE scans ADD COLUMN IF NOT EXISTS owner_email VARCHAR(255);
          ALTER TABLE findings ADD COLUMN IF NOT EXISTS owner_email VARCHAR(255);
          ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS owner_email VARCHAR(255);
          ALTER TABLE well_architected_reviews ADD COLUMN IF NOT EXISTS owner_email VARCHAR(255);
        `)
        .catch(() => {});
      migratedPools.add(pool);
    }

    await client.query("BEGIN");

    const encryptedRoleArn = roleArn ? encryptField(roleArn) : null;
    const maskedRoleLabel = roleArn
      ? `${roleArn.slice(0, 13)}****${roleArn.slice(-8)}`
      : null;

    await client.query(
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

    const scanRes = await client.query<{ id: string }>(
      `INSERT INTO scans (account_id, owner_email, completed_at, scanner_type, resources_scanned, findings_count, status)
       VALUES ($1, $2, NOW(), 'ec2_idle', $3, $4, 'completed')
       RETURNING id`,
      [scan.accountId, ownerEmail, scan.inventorySummary.totalResources, scan.findings.length]
    );
    const scanId = scanRes.rows[0]?.id;

    // Single transaction with batched multi-row inserts guarantees all-or-nothing persistence
    const findingsSlice = scan.findings.slice(0, 25);
    if (scanId && findingsSlice.length > 0) {
      const fValues: string[] = [];
      const fParams: unknown[] = [];
      findingsSlice.forEach((f, idx) => {
        const o = idx * 13;
        fValues.push(
          `($${o + 1}, $${o + 2}, $${o + 3}, $${o + 4}, $${o + 5}, $${o + 6}, $${o + 7}, $${o + 8}, $${o + 9}::jsonb, $${o + 10}, $${o + 11}, $${o + 12}, $${o + 13})`
        );
        fParams.push(
          scanId,
          scan.accountId,
          ownerEmail,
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
      await client.query(
        `INSERT INTO findings (scan_id, account_id, owner_email, resource_id, resource_type, resource_name, region, issue, metrics, tf_address, estimated_monthly_cost, is_protected, status)
         VALUES ${fValues.join(", ")}`,
        fParams
      );
    }

    const arch = scan.architectureComparison;
    await client.query(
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
    );

    if (scan.auditLogs.length > 0) {
      const aValues: string[] = [];
      const aParams: unknown[] = [];
      scan.auditLogs.forEach((log, idx) => {
        const o = idx * 7;
        aValues.push(
          `($${o + 1}, $${o + 2}, $${o + 3}, $${o + 4}, $${o + 5}, $${o + 6}, $${o + 7}::jsonb)`
        );
        aParams.push(
          log.event_type,
          log.severity,
          ownerEmail,
          ownerEmail,
          log.resource_id,
          log.summary,
          JSON.stringify(log.details || {})
        );
      });
      await client.query(
        `INSERT INTO audit_log (event_type, severity, actor, owner_email, resource_id, summary, details)
         VALUES ${aValues.join(", ")}`,
        aParams
      );
    }

    await client.query("COMMIT");
    return { persisted: true };
  } catch (err: unknown) {
    await client.query("ROLLBACK").catch(() => {});
    return {
      persisted: false,
      error: err instanceof Error ? err.message : "Transaction rolled back",
    };
  } finally {
    client.release();
  }
}

export async function POST(req: NextRequest) {
  const trace = startTraceSpan("api.aws.scan", req.headers.get("traceparent"), {
    route: "/api/aws/scan",
  });
  let statusCode = 200;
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
      statusCode = 400;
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

    const userSuppliedDb = (body.azureDbUrl || "").trim();
    const envDb = (process.env.DATABASE_URL || "").trim();
    const dbUrl = userSuppliedDb || envDb;
    if (dbUrl.startsWith("postgres")) {
      await persistScanBestEffort(
        dbUrl,
        session.email,
        body.accountName || "",
        authMethod === "role" ? body.roleArn : undefined,
        aiEngine,
        scan,
        !userSuppliedDb
      );
    }

    incrementWorkflowMetric("aws_scan", "success");
    return NextResponse.json(
      { ok: true, scan },
      { headers: { "X-Trace-Id": trace.span.traceId, traceparent: trace.traceparent } }
    );
  } catch (err: unknown) {
    if (err instanceof ApiAuthError || err instanceof PayloadTooLargeError || err instanceof InvalidJsonError) {
      statusCode = err.statusCode;
      incrementWorkflowMetric("aws_scan", "rejected");
      return NextResponse.json(
        { ok: false, code: "REQUEST_REJECTED", error: err.message },
        { status: err.statusCode, headers: { "X-Trace-Id": trace.span.traceId } }
      );
    }
    if (err instanceof AwsScanError) {
      statusCode = err.statusCode;
      incrementWorkflowMetric("aws_scan", "aws_error");
      console.error(
        JSON.stringify({ event: "aws_scan_rejected", status: err.statusCode, message: err.message })
      );
      return NextResponse.json(
        { ok: false, code: "AWS_SCAN_ERROR", error: err.message },
        { status: err.statusCode, headers: { "X-Trace-Id": trace.span.traceId } }
      );
    }
    statusCode = 500;
    incrementWorkflowMetric("aws_scan", "internal_error");
    const message = err instanceof Error ? err.message : "Failed to scan AWS account";
    console.error(JSON.stringify({ event: "aws_scan_failed", status: 500, message }));
    return NextResponse.json(
      { ok: false, code: "INTERNAL_SCAN_ERROR", error: message },
      { status: 500, headers: { "X-Trace-Id": trace.span.traceId } }
    );
  } finally {
    const finished = trace.finish(statusCode >= 500 ? "ERROR" : "OK", { statusCode });
    recordHttpObservation("/api/aws/scan", "POST", statusCode, finished.durationMs || 0);
  }
}
