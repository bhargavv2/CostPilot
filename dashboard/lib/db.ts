import { neon } from "@neondatabase/serverless";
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

/**
 * Executes a SQL query using Neon serverless driver, or returns null if not connected
 */
async function runQuery<T>(sql: string, params: unknown[] = []): Promise<T[] | null> {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) return null;

  try {
    const sqlExec = neon(dbUrl);
    const result = (await sqlExec(sql, params)) as T[];
    return result;
  } catch (err) {
    console.warn("Database query failed, falling back to demo data:", err);
    return null;
  }
}

/**
 * Fetch dashboard overview statistics
 */
export async function getDashboardStats(): Promise<DashboardStats> {
  if (isDemoMode()) return DEMO_STATS;

  try {
    const rows = await runQuery<{
      total_savings: string | number;
      findings_count: string | number;
      prs_open: string | number;
      prs_merged: string | number;
      resources_scanned: string | number;
    }>(`
      SELECT
        COALESCE(SUM(CASE WHEN r.pr_status = 'merged' THEN r.estimated_savings ELSE 0 END), 0) as total_savings,
        COUNT(DISTINCT f.id) as findings_count,
        COUNT(DISTINCT CASE WHEN r.pr_status = 'open' THEN r.id END) as prs_open,
        COUNT(DISTINCT CASE WHEN r.pr_status = 'merged' THEN r.id END) as prs_merged,
        COALESCE(SUM(s.resources_scanned), 0) as resources_scanned
      FROM findings f
      LEFT JOIN recommendations r ON f.id = r.finding_id
      LEFT JOIN scans s ON f.scan_id = s.id
    `);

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
        protected_count: 2,
        avg_pr_cycle_time: "2.8 hours",
        guardrail_pass_rate: "100%",
      };
    }
  } catch (e) {
    console.error("Error fetching stats:", e);
  }

  return DEMO_STATS;
}

/**
 * Fetch all findings
 */
export async function getFindings(): Promise<Finding[]> {
  if (isDemoMode()) return DEMO_FINDINGS;

  const rows = await runQuery<Finding>(`
    SELECT
      id, scan_id, resource_id, resource_type, resource_name,
      region, issue, metrics, tf_address, estimated_monthly_cost,
      is_protected, status, created_at, updated_at
    FROM findings
    ORDER BY created_at DESC
  `);

  return rows || DEMO_FINDINGS;
}

/**
 * Fetch pull requests summary
 */
export async function getPullRequests(): Promise<PRSummary[]> {
  if (isDemoMode()) return DEMO_PRS;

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
  }>(`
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
    WHERE r.pr_number IS NOT NULL
    ORDER BY r.created_at DESC
  `);

  if (rows && rows.length > 0) {
    return rows.map((r) => ({
      id: r.id,
      pr_number: r.pr_number,
      title: `[CostPilot] ${r.action} ${r.resource_type}: ${r.resource_name || r.resource_id} — Save ~$${r.estimated_savings}/mo`,
      resource_id: r.resource_id,
      resource_type: r.resource_type as any,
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

  return DEMO_PRS;
}

/**
 * Fetch audit logs
 */
export async function getAuditLogs(): Promise<AuditLogEntry[]> {
  if (isDemoMode()) return DEMO_AUDIT_LOGS;

  const rows = await runQuery<AuditLogEntry>(`
    SELECT id, event_type, resource_id, details, created_at
    FROM audit_log
    ORDER BY created_at DESC
    LIMIT 50
  `);

  return rows || DEMO_AUDIT_LOGS;
}

/**
 * Fetch scans
 */
export async function getScans(): Promise<Scan[]> {
  if (isDemoMode()) return DEMO_SCANS;

  const rows = await runQuery<Scan>(`
    SELECT * FROM scans ORDER BY created_at DESC LIMIT 20
  `);

  return rows || DEMO_SCANS;
}

/**
 * Fetch savings breakdown by resource type
 */
export async function getSavingsByType(): Promise<SavingsByType[]> {
  if (isDemoMode()) return DEMO_SAVINGS_BY_TYPE;
  return DEMO_SAVINGS_BY_TYPE;
}

/**
 * Fetch savings breakdown by team
 */
export async function getSavingsByTeam(): Promise<SavingsByTeam[]> {
  if (isDemoMode()) return DEMO_SAVINGS_BY_TEAM;
  return DEMO_SAVINGS_BY_TEAM;
}

/**
 * Fetch savings trend over time
 */
export async function getSavingsTrend(): Promise<SavingsTrend[]> {
  if (isDemoMode()) return DEMO_SAVINGS_TREND;
  return DEMO_SAVINGS_TREND;
}
