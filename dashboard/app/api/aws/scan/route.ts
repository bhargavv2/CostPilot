import { NextRequest, NextResponse } from "next/server";
import { Client } from "pg";
import { AwsScanError, executeLiveAwsScan } from "@/lib/aws-scanner";
import { LiveScanResult } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

async function persistScanBestEffort(
  dbUrl: string,
  accountName: string,
  roleArn: string | undefined,
  aiEngine: string,
  scan: LiveScanResult
): Promise<void> {
  const needsSsl =
    dbUrl.includes("azure.com") ||
    dbUrl.includes("sslmode=require") ||
    dbUrl.includes("neon.tech") ||
    dbUrl.includes("supabase");

  const client = new Client({
    connectionString: dbUrl,
    connectionTimeoutMillis: 3000,
    ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });

  try {
    await client.connect();
    await client.query(
      `INSERT INTO accounts (account_id, account_name, role_arn, primary_region, ai_engine, azure_db_connected)
       VALUES ($1, $2, $3, $4, $5, TRUE)
       ON CONFLICT (account_id) DO UPDATE SET
         account_name = EXCLUDED.account_name,
         role_arn = EXCLUDED.role_arn,
         primary_region = EXCLUDED.primary_region,
         ai_engine = EXCLUDED.ai_engine,
         updated_at = NOW()`,
      [scan.accountId, accountName || `AWS #${scan.accountId}`, roleArn || null, scan.primaryRegion, aiEngine]
    );

    const scanRes = await client.query<{ id: string }>(
      `INSERT INTO scans (account_id, completed_at, scanner_type, resources_scanned, findings_count, status)
       VALUES ($1, NOW(), 'ec2_idle', $2, $3, 'completed')
       RETURNING id`,
      [scan.accountId, scan.inventorySummary.totalResources, scan.findings.length]
    );
    const scanId = scanRes.rows[0]?.id;

    if (scanId && scan.findings.length > 0) {
      for (const f of scan.findings.slice(0, 25)) {
        await client.query(
          `INSERT INTO findings (scan_id, account_id, resource_id, resource_type, resource_name, region, issue, metrics, tf_address, estimated_monthly_cost, is_protected, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12)`,
          [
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
            f.status,
          ]
        );
      }
    }
  } catch {
    // Best-effort optional persistence — never fail the live scan response
  } finally {
    await client.end().catch(() => {});
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      authMethod?: "keys" | "role";
      accessKeyId?: string;
      secretAccessKey?: string;
      sessionToken?: string;
      roleArn?: string;
      region?: string;
      aiEngine?: "bedrock" | "gemini";
      accountName?: string;
      azureDbUrl?: string;
    };

    const authMethod = body.authMethod === "role" ? "role" : "keys";
    const region = (body.region || "us-east-1").trim();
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
        body.accountName || "",
        authMethod === "role" ? body.roleArn : undefined,
        aiEngine,
        scan
      );
    }

    return NextResponse.json({ ok: true, scan });
  } catch (err: unknown) {
    if (err instanceof AwsScanError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.statusCode });
    }
    const message = err instanceof Error ? err.message : "Failed to scan AWS account";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
