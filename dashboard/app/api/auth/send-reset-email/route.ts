import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, token } = body;

    if (!email || !token) {
      return NextResponse.json(
        { error: "Email and token are required" },
        { status: 400 }
      );
    }

    // Determine the base application URL
    const origin =
      process.env.NEXT_PUBLIC_APP_URL ||
      req.headers.get("origin") ||
      "http://localhost:3000";

    const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(
      token
    )}&email=${encodeURIComponent(email)}`;

    const gmailUser = process.env.GMAIL_USER;
    const gmailAppPassword = process.env.GMAIL_APP_PASSWORD;

    // Email HTML Template
    const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Reset Your CostPilot Password</title>
</head>
<body style="margin: 0; padding: 0; background-color: #090a0d; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #f4f4f5;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #090a0d; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table width="100%" max-width="560px" style="max-width: 560px; background-color: #121318; border: 1px solid #27272a; border-radius: 16px; padding: 36px 32px; text-align: left;">
          <!-- Logo & Header -->
          <tr>
            <td style="padding-bottom: 24px; border-bottom: 1px solid #27272a;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td width="36" style="vertical-align: middle;">
                    <div style="width: 32px; height: 32px; background-color: #18181b; border: 1px solid #3f3f46; border-radius: 8px; text-align: center; line-height: 32px; font-weight: bold; font-size: 16px; color: #ffffff;">
                      🧭
                    </div>
                  </td>
                  <td style="vertical-align: middle; padding-left: 12px;">
                    <span style="font-size: 18px; font-weight: 700; color: #ffffff; letter-spacing: -0.5px;">CostPilot</span>
                    <span style="display: block; font-size: 10px; font-family: monospace; color: #a1a1aa; text-transform: uppercase;">Cloud FinOps Security</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Message Body -->
          <tr>
            <td style="padding-top: 28px; padding-bottom: 24px;">
              <h2 style="font-size: 20px; font-weight: 700; color: #ffffff; margin: 0 0 12px 0;">
                Password Reset Request
              </h2>
              <p style="font-size: 14px; line-height: 1.6; color: #d4d4d8; margin: 0 0 20px 0;">
                We received a request to change the password for your CostPilot account associated with <strong style="color: #ffffff;">${email}</strong>.
              </p>
              <p style="font-size: 14px; line-height: 1.6; color: #a1a1aa; margin: 0 0 28px 0;">
                Click the button below to choose a new password. This link is single-use and will expire in <strong>60 minutes</strong>.
              </p>

              <!-- Action Button -->
              <table width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center" style="padding: 12px 0 24px 0;">
                    <a href="${resetUrl}" target="_blank" style="display: inline-block; background-color: #f4f4f5; color: #090a0d; font-size: 14px; font-weight: 600; text-decoration: none; padding: 12px 28px; border-radius: 10px; box-shadow: 0 2px 4px rgba(0,0,0,0.2);">
                      Reset Password Now &rarr;
                    </a>
                  </td>
                </tr>
              </table>

              <!-- Link Fallback -->
              <p style="font-size: 12px; line-height: 1.5; color: #71717a; margin: 0 0 8px 0;">
                Or copy and paste this secure URL directly into your web browser:
              </p>
              <p style="font-size: 11px; font-family: monospace; line-height: 1.4; color: #38bdf8; word-break: break-all; background-color: #090a0d; padding: 12px; border-radius: 8px; border: 1px solid #27272a; margin: 0 0 24px 0;">
                ${resetUrl}
              </p>
            </td>
          </tr>

          <!-- Security Footer -->
          <tr>
            <td style="padding-top: 20px; border-top: 1px solid #27272a; font-size: 11px; color: #71717a; line-height: 1.5;">
              <p style="margin: 0 0 8px 0;">
                If you did not request a password reset, you can safely ignore this email — your existing password remains unchanged.
              </p>
              <p style="margin: 0; font-family: monospace; font-size: 10px; color: #52525b;">
                CostPilot Cloud FinOps • Automated Cloud Waste Optimization
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;

    const textContent = `
[CostPilot] Password Reset Request

We received a request to change the password for your CostPilot account associated with ${email}.

Click the link below or paste it into your browser to reset your password (valid for 60 minutes):
${resetUrl}

If you did not request this, you can safely ignore this message.
    `.trim();

    // If Google credentials are provided, send live email through Gmail
    if (gmailUser && gmailAppPassword) {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: gmailUser,
          pass: gmailAppPassword,
        },
      });

      await transporter.sendMail({
        from: `"CostPilot Cloud Security" <${gmailUser}>`,
        to: email,
        subject: "[CostPilot] Reset Your Account Password",
        text: textContent,
        html: htmlContent,
      });

      return NextResponse.json({
        success: true,
        delivered: true,
        provider: "gmail",
        recipient: email,
        resetUrl,
      });
    }

    // Fallback: If no Google credentials set yet, return simulated success with direct Gmail launch link
    return NextResponse.json({
      success: true,
      delivered: false,
      simulated: true,
      provider: "google_inbox",
      recipient: email,
      resetUrl,
      gmailInboxUrl: `https://mail.google.com/mail/u/0/#search/CostPilot`,
      note: "Set GMAIL_USER and GMAIL_APP_PASSWORD in .env.local to dispatch live emails through your Google account.",
    });
  } catch (err: any) {
    console.error("Error sending reset email:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to dispatch email" },
      { status: 500 }
    );
  }
}
