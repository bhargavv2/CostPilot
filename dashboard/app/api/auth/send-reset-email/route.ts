import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { signResetToken } from "@/lib/reset-token";
import {
  escapeHtml,
  InvalidJsonError,
  isValidEmail,
  PayloadTooLargeError,
  readJsonBodyWithLimit,
} from "@/lib/security";

export const runtime = "nodejs";

function resolveBaseOrigin(req: NextRequest): string {
  const candidate =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXTAUTH_URL ||
    req.headers.get("origin") ||
    (req.headers.get("x-forwarded-host")
      ? `${req.headers.get("x-forwarded-proto") || "https"}://${req.headers.get("x-forwarded-host")}`
      : req.nextUrl.origin) ||
    "http://localhost:3000";

  return candidate.replace(/\/+$/, "");
}

export async function POST(req: NextRequest) {
  try {
    const body = await readJsonBodyWithLimit<{ email?: string }>(req, 16_384);
    const email = (body.email || "").trim().toLowerCase();

    if (!isValidEmail(email)) {
      return NextResponse.json(
        { success: false, error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const signedToken = signResetToken(email);
    const origin = resolveBaseOrigin(req);
    const resetPath = `/reset-password?token=${encodeURIComponent(
      signedToken
    )}&email=${encodeURIComponent(email)}`;
    const resetUrl = `${origin}${resetPath}`;
    const safeEmailHtml = escapeHtml(email);
    const safeResetUrlHtml = escapeHtml(resetUrl);

    const gmailUser = (process.env.GMAIL_USER || "").trim();
    const gmailAppPassword = (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
    const resendApiKey = (process.env.RESEND_API_KEY || "").trim();

    const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Reset Your CostPilot Password</title>
</head>
<body style="margin: 0; padding: 0; background-color: #09090b; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #f4f4f5;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #09090b; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table width="100%" style="max-width: 520px; background-color: #111114; border: 1px solid #27272a; border-radius: 14px; padding: 32px; text-align: left;">
          <tr>
            <td style="padding-bottom: 20px; border-bottom: 1px solid #27272a;">
              <strong style="font-size: 16px; color: #ffffff;">CostPilot</strong>
            </td>
          </tr>
          <tr>
            <td style="padding-top: 24px;">
              <h2 style="font-size: 18px; font-weight: 600; color: #ffffff; margin: 0 0 12px 0;">
                Reset your password
              </h2>
              <p style="font-size: 14px; line-height: 1.6; color: #d4d4d8; margin: 0 0 16px 0;">
                We received a request to reset the password for <strong style="color: #ffffff;">${safeEmailHtml}</strong>.
              </p>
              <p style="font-size: 13px; line-height: 1.5; color: #a1a1aa; margin: 0 0 24px 0;">
                Click the button below to choose a new password. This link expires in 60 minutes.
              </p>
              <p style="margin: 0 0 24px 0;">
                <a href="${safeResetUrlHtml}" target="_blank" style="display: inline-block; background-color: #f4f4f5; color: #09090b; font-size: 13px; font-weight: 600; text-decoration: none; padding: 11px 22px; border-radius: 8px;">
                  Reset Password
                </a>
              </p>
              <p style="font-size: 11px; color: #71717a; margin: 0 0 8px 0;">
                Or copy this URL into your browser:
              </p>
              <p style="font-size: 11px; font-family: monospace; color: #a1a1aa; word-break: break-all; background-color: #09090b; padding: 10px; border-radius: 8px; border: 1px solid #27272a; margin: 0;">
                ${safeResetUrlHtml}
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();

    const textContent = `Reset your CostPilot password for ${email}:\n\n${resetUrl}\n\nThis link expires in 60 minutes.`;

    // Option 1: Gmail SMTP (port 465 SSL) — NEVER return reset tokens in the HTTP response body
    if (gmailUser && gmailAppPassword) {
      const transporter = nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: {
          user: gmailUser,
          pass: gmailAppPassword,
        },
      });

      await transporter.sendMail({
        from: `"CostPilot" <${gmailUser}>`,
        to: email,
        subject: "[CostPilot] Reset Your Password",
        text: textContent,
        html: htmlContent,
      });

      return NextResponse.json({
        success: true,
        delivered: true,
        provider: "gmail",
        recipient: email,
        gmailInboxUrl: "https://mail.google.com/mail/u/0/#search/CostPilot",
      });
    }

    // Option 2: Resend HTTP email API — NEVER return reset tokens in the HTTP response body
    if (resendApiKey) {
      const resendRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL || "CostPilot <onboarding@resend.dev>",
          to: [email],
          subject: "[CostPilot] Reset Your Password",
          html: htmlContent,
          text: textContent,
        }),
      });

      if (!resendRes.ok) {
        const errBody = await resendRes.text();
        throw new Error(`Resend error: ${errBody}`);
      }

      return NextResponse.json({
        success: true,
        delivered: true,
        provider: "resend",
        recipient: email,
        gmailInboxUrl: "https://mail.google.com",
      });
    }

    // In production, never expose reset tokens over HTTP when SMTP is unconfigured
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json(
        {
          success: false,
          delivered: false,
          error:
            "Email delivery service is not configured. Add GMAIL_USER and GMAIL_APP_PASSWORD in Vercel Environment Variables.",
        },
        { status: 503 }
      );
    }

    // Local development preview fallback
    return NextResponse.json({
      success: true,
      delivered: false,
      simulated: true,
      recipient: email,
      token: signedToken,
      resetLink: resetPath,
      gmailInboxUrl: "https://mail.google.com",
      note: "Local dev preview: add GMAIL_USER and GMAIL_APP_PASSWORD to dispatch real reset emails.",
    });
  } catch (err: unknown) {
    if (err instanceof PayloadTooLargeError || err instanceof InvalidJsonError) {
      return NextResponse.json({ success: false, error: err.message }, { status: err.statusCode });
    }
    const message = err instanceof Error ? err.message : "Failed to send reset email.";
    console.error("Error sending reset email:", message);
    return NextResponse.json(
      { success: false, delivered: false, error: message },
      { status: 500 }
    );
  }
}
