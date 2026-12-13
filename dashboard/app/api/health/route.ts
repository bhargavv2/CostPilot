import { NextResponse } from "next/server";
import { getPgPool, getPoolMetrics, validatePostgresUrl } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  const dbUrl = (process.env.DATABASE_URL || "").trim();

  let dbStatus: "unconfigured" | "healthy" | "degraded" = "unconfigured";
  let dbLatencyMs: number | null = null;

  if (dbUrl) {
    const check = validatePostgresUrl(dbUrl, { allowPrivateHosts: true });
    if (check.valid && check.sanitizedUrl) {
      try {
        const pool = getPgPool(check.sanitizedUrl);
        await pool.query("SELECT 1");
        dbStatus = "healthy";
        dbLatencyMs = Date.now() - startedAt;
      } catch {
        dbStatus = "degraded";
        dbLatencyMs = Date.now() - startedAt;
      }
    } else {
      dbStatus = "degraded";
    }
  }

  const healthy = dbStatus !== "degraded";
  return NextResponse.json(
    {
      ok: healthy,
      service: "costpilot-dashboard",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      database: {
        status: dbStatus,
        latencyMs: dbLatencyMs,
        pools: getPoolMetrics(),
      },
      security: {
        encryptionAtRest: "AES-256-GCM + pgcrypto",
        transportTls: "HTTPS + PostgreSQL TLS",
        rateLimiting: process.env.UPSTASH_REDIS_REST_URL ? "redis-distributed" : "bounded-sliding-window",
        authSession: "NextAuth-JWT-8h",
      },
    },
    { status: healthy ? 200 : 503 }
  );
}
