import { NextRequest, NextResponse } from "next/server";
import { getPgPool, getPoolMetrics, validatePostgresUrl } from "@/lib/security";
import { recordHttpObservation, startTraceSpan } from "@/lib/telemetry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const trace = startTraceSpan("api.health", req.headers.get("traceparent"), { route: "/api/health" });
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
  const statusCode = healthy ? 200 : 503;
  const finished = trace.finish(healthy ? "OK" : "ERROR", { dbStatus, statusCode });
  recordHttpObservation("/api/health", "GET", statusCode, finished.durationMs || 0);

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
    { status: statusCode, headers: { "X-Trace-Id": trace.span.traceId, traceparent: trace.traceparent } }
  );
}
