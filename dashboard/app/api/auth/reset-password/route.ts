import { NextRequest, NextResponse } from "next/server";
import { verifyResetToken } from "@/lib/reset-token";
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

    const result = verifyResetToken(token, email || undefined);
    if (!result.valid || !result.email) {
      return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
    }

    // Update PostgreSQL user credential hash & clear any failed lockout if DB is attached
    const dbUrl = (process.env.DATABASE_URL || "").trim();
    const dbCheck = dbUrl ? validatePostgresUrl(dbUrl) : { valid: false };
    if (dbCheck.valid && dbCheck.sanitizedUrl) {
      try {
        const pool = getPgPool(dbCheck.sanitizedUrl);
        const newHash = hashPasswordScrypt(newPassword);
        await pool.query(
          `UPDATE users
              SET password_hash = $1,
                  failed_login_attempts = 0,
                  locked_until = NULL,
                  updated_at = NOW()
            WHERE email = $2`,
          [newHash, result.email.toLowerCase()]
        );
      } catch {
        // Ignore gracefully if users table has not been initialized yet
      }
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
