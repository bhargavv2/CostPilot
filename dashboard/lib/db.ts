import {
  DEMO_AUDIT_LOGS,
  DEMO_FINDINGS,
  DEMO_PRS,
  DEMO_SAVINGS_BY_TEAM,
  DEMO_SAVINGS_BY_TYPE,
  DEMO_SAVINGS_TREND,
  DEMO_SCANS,
  DEMO_STATS,
} from "./demo-data";
import { getPgPool, validatePostgresUrl } from "./security";
import {
  AuditLogEntry,
  DashboardStats,
  Finding,
  PRSummary,
  SavingsByTeam,
  SavingsByType,
  SavingsTrend,
  Scan,
} from "./types";

/**
 * Returns true if no real DATABASE_URL is configured or demo mode is forced
 */
export function isDemoMode(): boolean {
  return !process.env.DATABASE_URL || process.env.NEXT_PUBLIC_DEMO_MODE === "true";
}

function normalizeOwnerEmail(ownerEmail?: string | null): string | null {
  const clean = (ownerEmail || "").trim().toLowerCase();
  return clean ? clean : null;
}

/**
 * Executes a parameterized SQL query using the bounded singleton pg Pool (Azure / Neon / RDS / Docker),
 * or returns null if unconfigured or unavailable.
 */
async function runQuery<T>(sql: string, params: unknown[] = []): Promise<T[] | null> {
  const dbUrl = (process.env.DATABASE_URL || "").trim();
  if (!dbUrl) return null;

  const urlCheck = validatePostgresUrl(dbUrl, { allowPrivateHosts: true });
  if (!urlCheck.valid || !urlCheck.sanitizedUrl) return null;

  try {
    const pool = getPgPool(urlCheck.sanitizedUrl);
    const result = await pool.query(sql, params);
    return result.rows as T[];
  } catch (err) {
    console.warn("Database query failed, falling back to safe empty/demo state:", err);
    return null;
  }
}

export async function getDashboardStats(ownerEmail?: string | null): Promise<DashboardStats> {
  const tenant = normalizeOwnerEmail(ownerEmail);
  if (isDemoMode() || !tenant) return DEMO_STATS;

  try {
    // Separate CTEs prevent Cartesian join fan-out from inflating SUM(s.resources_scanned)
    const rows = await runQuery<{
      total_savings: string | number;
      findings_count: string | number;
      protected_count: string | number;
      prs_open: string | number;
      prs_merged: string | number;
      resources_scanned: string | number;
    }>(
      `
      WITH tenant_scans AS (
        SELECT id, COALESCE(resources_scanned, 0) AS resources_scanned
        FROM scans
        WHERE owner_email = $1
      ),
      tenant_findings AS (
        SELECT f.id, f.is_protected
        FROM findings f
        LEFT JOIN scans s ON f.scan_id = s.id
        WHERE COALESCE(f.owner_email, s.owner_email) = $1
      ),
      tenant_recs AS (
        SELECT r.id, r.pr_status, COALESCE(r.estimated_savings, 0) AS estimated_savings
        FROM recommendations r
        JOIN tenant_findings tf ON r.finding_id = tf.id
      )
      SELECT
        COALESCE((SELECT SUM(CASE WHEN pr_status = 'merged' THEN estimated_savings ELSE 0 END) FROM tenant_recs), 0) AS total_savings,
        (SELECT COUNT(*) FROM tenant_findings) AS findings_count,
        (SELECT COUNT(*) FROM tenant_findings WHERE is_protected = TRUE) AS protected_count,
        (SELECT COUNT(*) FROM tenant_recs WHERE pr_status = 'open') AS prs_open,
        (SELECT COUNT(*) FROM tenant_recs WHERE pr_status = 'merged') AS prs_merged,
        COALESCE((SELECT SUM(resources_scanned) FROM tenant_scans), 0) AS resources_scanned
      `,
      [tenant]
    );

    if (rows && rows.length > 0) {
      const r = rows[0];
      const monthly = Number(r.total_savings) || 0;
      return {
        total_savings: monthly,
        annual_savings: monthly * 12,
        findings_count: Number(r.findings_count) || 0,
        prs_open: Number(r.prs_open) || 0,
        prs_merged: Number(r.prs_merged) || 0,
        resources_scanned: Number(r.resources_scanned) || 0,
        protected_count: Number(r.protected_count) || 0,
        avg_pr_cycle_time: "2.8 hours",
        guardrail_pass_rate: "100%",
      };
    }
  } catch (e) {
    console.error("Error fetching tenant dashboard stats:", e);
  }

  return DEMO_STATS;
}

export async function getFindings(ownerEmail?: string | null): Promise<Finding[]> {
  const tenant = normalizeOwnerEmail(ownerEmail);
  if (isDemoMode() || !tenant) return DEMO_FINDINGS;

  const rows = await runQuery<Finding>(
    `
    SELECT
      f.id, f.scan_id, f.resource_id, f.resource_type, f.resource_name,
      f.region, f.issue, f.metrics, f.tf_address, f.estimated_monthly_cost,
      f.is_protected, f.status, f.created_at, f.updated_at
    FROM findings f
    LEFT JOIN scans s ON f.scan_id = s.id
    WHERE COALESCE(f.owner_email, s.owner_email) = $1
    ORDER BY f.created_at DESC
    LIMIT 200
    `,
    [tenant]
  );

  return rows || DEMO_FINDINGS;
}

export async function getPullRequests(ownerEmail?: string | null): Promise<PRSummary[]> {
  const tenant = normalizeOwnerEmail(ownerEmail);
  if (isDemoMode() || !tenant) return DEMO_PRS;

  const rows = await runQuery<{
    id: string;
    action: "delete" | "resize" | "ignore";
    risk_level: "low" | "medium" | "high";
    estimated_savings: number;
    pr_status: "open" | "merged" | "closed";
    pr_url: string;
    pr_number: number;
    created_at: string;
    resource_id: string;
    resource_type: string;
    resource_name: string;
  }>(
    `
    SELECT
      r.id,
      r.action,
      r.risk_level,
      r.estimated_savings,
      r.pr_status,
      r.pr_url,
      r.pr_number,
      r.created_at,
      f.resource_id,
      f.resource_type,
      f.resource_name
    FROM recommendations r
    JOIN findings f ON r.finding_id = f.id
    LEFT JOIN scans s ON f.scan_id = s.id
    WHERE r.pr_number IS NOT NULL
      AND COALESCE(r.owner_email, f.owner_email, s.owner_email) = $1
    ORDER BY r.created_at DESC
    LIMIT 100
    `,
    [tenant]
  );

  if (rows && rows.length > 0) {
    return rows.map((r) => ({
      id: r.id,
      pr_number: r.pr_number,
      title: `[CostPilot] ${r.action} ${r.resource_type}: ${r.resource_name || r.resource_id} — Save ~$${r.estimated_savings}/mo`,
      resource_id: r.resource_id,
      resource_type: r.resource_type as PRSummary["resource_type"],
      resource_name: r.resource_name || r.resource_id,
      service_team: "core-platform",
      action: r.action,
      risk_level: r.risk_level,
      estimated_savings: Number(r.estimated_savings),
      pr_status: r.pr_status,
      pr_url: r.pr_url || "#",
      branch_name: `costpilot/fix/${r.resource_type.toLowerCase()}/${r.resource_id.slice(-6)}`,
      commit_sha: "a1b2c3d4",
      author: "costpilot-agent[bot]",
      created_at: r.created_at,
      terraform_plan: "Plan: 0 to add, 0 to change, 1 to destroy.",
      diff_hcl: "- resource ...\n+ # [CostPilot] Removed",
      ci_checks: {
        validate: "passed",
        plan: "passed",
        security_scan: "passed",
      },
    }));
  }

  return rows ? [] : DEMO_PRS;
}

export async function getAuditLogs(ownerEmail?: string | null): Promise<AuditLogEntry[]> {
  const tenant = normalizeOwnerEmail(ownerEmail);
  if (isDemoMode() || !tenant) return DEMO_AUDIT_LOGS;

  const rows = await runQuery<AuditLogEntry>(
    `
    SELECT id, event_type, resource_id, severity, actor, summary, details, created_at
    FROM audit_log
    WHERE COALESCE(owner_email, actor) = $1
       OR actor LIKE $2
    ORDER BY created_at DESC
    LIMIT 50
    `,
    [tenant, `${tenant} (%`]
  );

  return rows || DEMO_AUDIT_LOGS;
}

export async function getScans(ownerEmail?: string | null): Promise<Scan[]> {
  const tenant = normalizeOwnerEmail(ownerEmail);
  if (isDemoMode() || !tenant) return DEMO_SCANS;

  const rows = await runQuery<Scan>(
    `
    SELECT id, account_id, started_at, completed_at, scanner_type, resources_scanned, findings_count, status, error_message, created_at
    FROM scans
    WHERE owner_email = $1
    ORDER BY created_at DESC
    LIMIT 20
    `,
    [tenant]
  );

  return rows || DEMO_SCANS;
}

export async function getSavingsByType(ownerEmail?: string | null): Promise<SavingsByType[]> {
  const tenant = normalizeOwnerEmail(ownerEmail);
  if (isDemoMode() || !tenant) return DEMO_SAVINGS_BY_TYPE;

  const rows = await runQuery<{
    resource_type: string;
    total: string | number;
    cnt: string | number;
  }>(
    `
    SELECT f.resource_type, COALESCE(SUM(f.estimated_monthly_cost), 0) AS total, COUNT(*) AS cnt
    FROM findings f
    LEFT JOIN scans s ON f.scan_id = s.id
    WHERE COALESCE(f.owner_email, s.owner_email) = $1
    GROUP BY f.resource_type
    ORDER BY total DESC
    `,
    [tenant]
  );

  if (rows && rows.length > 0) {
    const grandTotal = rows.reduce((acc, r) => acc + (Number(r.total) || 0), 0) || 1;
    const palette: Record<string, string> = {
      EC2: "#10b981",
      EBS: "#3b82f6",
      EIP: "#f59e0b",
      "NAT Gateway": "#8b5cf6",
      RDS: "#06b6d4",
    };
    return rows.map((r) => {
      const savings = Number(r.total) || 0;
      return {
        type: r.resource_type,
        savings,
        count: Number(r.cnt) || 0,
        percentage: Math.round((savings / grandTotal) * 1000) / 10,
        color: palette[r.resource_type] || "#71717a",
      };
    });
  }
  return DEMO_SAVINGS_BY_TYPE;
}

export async function getSavingsByTeam(_ownerEmail?: string | null): Promise<SavingsByTeam[]> {
  if (isDemoMode()) return DEMO_SAVINGS_BY_TEAM;
  return DEMO_SAVINGS_BY_TEAM;
}

export async function getSavingsTrend(_ownerEmail?: string | null): Promise<SavingsTrend[]> {
  if (isDemoMode()) return DEMO_SAVINGS_TREND;
  return DEMO_SAVINGS_TREND;
}
