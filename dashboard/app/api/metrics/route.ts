import { NextRequest, NextResponse } from "next/server";
import { renderPrometheusMetrics } from "@/lib/telemetry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const configuredToken = process.env.METRICS_SCRAPE_TOKEN?.trim();
  if (configuredToken) {
    const auth = req.headers.get("authorization") || "";
    if (auth !== `Bearer ${configuredToken}`) {
      return NextResponse.json({ ok: false, error: "Unauthorized metrics scrape" }, { status: 401 });
    }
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
