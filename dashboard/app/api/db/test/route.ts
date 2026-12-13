import { NextRequest, NextResponse } from "next/server";
import { ApiAuthError, requireApiSession } from "@/lib/auth-options";
import {
  getPgPool,
  InvalidJsonError,
  PayloadTooLargeError,
  readJsonBodyWithLimit,
  validatePostgresUrl,
} from "@/lib/security";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    await requireApiSession();
    const body = await readJsonBodyWithLimit<{ connectionString?: string }>(req, 16_384);
    const connectionString = (body.connectionString || "").trim();

    const validation = validatePostgresUrl(connectionString);
    if (!validation.valid || !validation.sanitizedUrl) {
      return NextResponse.json(
        { ok: false, error: validation.error || "Invalid PostgreSQL connection string." },
        { status: 400 }
      );
    }

    const started = Date.now();
    const pool = getPgPool(validation.sanitizedUrl);
    const res = await pool.query<{ version: string }>("SELECT version()");
    const latencyMs = Date.now() - started;

    return NextResponse.json({
      ok: true,
      latencyMs,
      sslVerified:
        validation.sanitizedUrl.includes("sslmode=verify") ||
        Boolean(process.env.DB_SSL_CA) ||
        process.env.DB_SSL_REJECT_UNAUTHORIZED === "true",
      version: res.rows[0]?.version?.split(",")[0] || "PostgreSQL connected",
    });
  } catch (err: unknown) {
    if (err instanceof ApiAuthError || err instanceof PayloadTooLargeError || err instanceof InvalidJsonError) {
      return NextResponse.json(
        { ok: false, code: "REQUEST_REJECTED", error: err.message },
        { status: err.statusCode }
      );
    }
    const message = err instanceof Error ? err.message : "Database connection failed";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
