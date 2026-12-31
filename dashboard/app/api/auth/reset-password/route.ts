import { NextRequest, NextResponse } from "next/server";
import { markResetJtiConsumed, verifyResetToken } from "@/lib/reset-token";
import {
  getPgPool,
  hashPasswordScrypt,
  InvalidJsonError,
  PayloadTooLargeError,
  readJsonBodyWithLimit,
  validatePostgresUrl,
} from "@/lib/security";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await readJsonBodyWithLimit<{
      email?: string;
      token?: string;
      newPassword?: string;
    }>(req, 16_384);

    const token = (body.token || "").trim();
    const email = (body.email || "").trim().toLowerCase();
    const newPassword = body.newPassword || "";

    if (!token) {
      return NextResponse.json({ ok: false, error: "Missing reset token." }, { status: 400 });
    }
    if (newPassword.length < 8) {
      return NextResponse.json(
        { ok: false, error: "Password must be at least 8 characters." },
        { status: 400 }
      );
    }

    const result = verifyResetToken(token, email || undefined, { consume: false });
    if (!result.valid || !result.email || !result.jti || !result.exp) {
      const status = result.error?.includes("already been used") ? 409 : 400;
      return NextResponse.json({ ok: false, error: result.error }, { status });
    }

    // 1. Atomic cross-replica Redis claim when distributed Redis is attached
    const redisUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
    const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
    if (redisUrl && redisToken) {
      try {
        const ttlSec = Math.max(60, Math.ceil((result.exp - Date.now()) / 1000));
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 800);
        const res = await fetch(redisUrl.replace(/\/+$/, ""), {
          method: "POST",
          headers: {
            Authorization: `Bearer ${redisToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(["SET", `costpilot:used_jti:${result.jti}`, "1", "NX", "EX", String(ttlSec)]),
          signal: controller.signal,
        }).finally(() => clearTimeout(timer));

        if (res.ok) {
          const data = (await res.json()) as { result?: string | null };
          if (data.result !== "OK") {
            return NextResponse.json(
              {
                ok: false,
                error: "This password reset link has already been used. Please request a new one.",
              },
              { status: 409 }
            );
          }
        }
      } catch {
        // Proceed to DB/local atomic check below
      }
    }

    // 2. Single-use DB-backed + local JTI replay guard
    const dbUrl = (process.env.DATABASE_URL || "").trim();
    const dbCheck = dbUrl ? validatePostgresUrl(dbUrl, { allowPrivateHosts: true }) : { valid: false };
    if (dbCheck.valid && dbCheck.sanitizedUrl) {
      const pool = getPgPool(dbCheck.sanitizedUrl);
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(`
          CREATE TABLE IF NOT EXISTS used_reset_tokens (
            token_jti VARCHAR(64) PRIMARY KEY,
            email VARCHAR(255) NOT NULL,
            expires_at TIMESTAMPTZ NOT NULL,
            used_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )
        `);
        const claimed = await client.query<{ token_jti: string }>(
          `INSERT INTO used_reset_tokens (token_jti, email, expires_at)
           VALUES ($1, $2, to_timestamp($3 / 1000.0))
           ON CONFLICT (token_jti) DO NOTHING
           RETURNING token_jti`,
          [result.jti, result.email.toLowerCase(), result.exp]
        );
        if (claimed.rows.length === 0) {
          await client.query("ROLLBACK");
          return NextResponse.json(
            {
              ok: false,
              error: "This password reset link has already been used. Please request a new one.",
            },
            { status: 409 }
          );
        }

        const newHash = hashPasswordScrypt(newPassword);
        await client.query(
          `UPDATE users
              SET password_hash = $1,
                  failed_login_attempts = 0,
                  locked_until = NULL,
                  updated_at = NOW()
            WHERE email = $2`,
          [newHash, result.email.toLowerCase()]
        );
        await client.query("COMMIT");
      } catch {
        await client.query("ROLLBACK").catch(() => {});
        // Fall through to in-memory replay consumption if DB tables are uninitialized
      } finally {
        client.release();
      }
    }

    if (!markResetJtiConsumed(result.jti, result.exp)) {
      return NextResponse.json(
        {
          ok: false,
          error: "This password reset link has already been used. Please request a new one.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      ok: true,
      email: result.email,
    });
  } catch (err: unknown) {
    if (err instanceof PayloadTooLargeError || err instanceof InvalidJsonError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.statusCode });
    }
    const message = err instanceof Error ? err.message : "Password reset failed.";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
