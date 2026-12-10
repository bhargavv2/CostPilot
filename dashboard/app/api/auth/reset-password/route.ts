import { NextRequest, NextResponse } from "next/server";
import { verifyResetToken } from "@/lib/reset-token";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      email?: string;
      token?: string;
      newPassword?: string;
    };

    const token = (body.token || "").trim();
    const email = (body.email || "").trim();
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
    if (!result.valid) {
      return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
    }

    return NextResponse.json({
      ok: true,
      email: result.email,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Password reset failed.";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
