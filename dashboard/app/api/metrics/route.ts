import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth-options";
import { renderPrometheusMetrics } from "@/lib/telemetry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function timingSafeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  const configuredToken = process.env.METRICS_SCRAPE_TOKEN?.trim();
  const authHeader = req.headers.get("authorization") || "";

  let authorized = false;

  if (configuredToken) {
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (bearer && timingSafeMatch(bearer, configuredToken)) {
      authorized = true;
    }
  }

  if (!authorized && !configuredToken) {
    // Allow authenticated admin / finops_lead operators when no static scrape token is set
    try {
      const session = await requireApiSession({ requireWrite: true });
      if (session.email) authorized = true;
    } catch {
      authorized = false;
    }
  }

  // Only allow unauthenticated scrape when explicitly opted in for internal cluster/dev smoke tests
  if (!authorized && !configuredToken && process.env.ALLOW_PUBLIC_METRICS === "true") {
    authorized = true;
  }

  if (!authorized) {
    return NextResponse.json(
      { ok: false, code: "UNAUTHORIZED_METRICS", error: "Authentication or scrape token required." },
      { status: 401 }
    );
  }

  const body = renderPrometheusMetrics();
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; version=0.0.4; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
