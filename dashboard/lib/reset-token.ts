import crypto from "crypto";

function getResetSecret(): string {
  return (
    process.env.NEXTAUTH_SECRET ||
    process.env.AUTH_SECRET ||
    crypto
      .createHash("sha256")
      .update(process.env.VERCEL_URL || process.env.VERCEL_GIT_COMMIT_SHA || "costpilot-local-preview")
      .digest("hex")
  );
}

export function signResetToken(email: string, ttlMs = 60 * 60 * 1000): string {
  const payload = {
    email: email.trim().toLowerCase(),
    exp: Date.now() + ttlMs,
    nonce: crypto.randomBytes(6).toString("hex"),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getResetSecret())
    .update(encoded)
    .digest("base64url");
  return `v1.${encoded}.${sig}`;
}

export function verifyResetToken(
  token: string,
  expectedEmail?: string
): { valid: boolean; email?: string; error?: string } {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") {
    return { valid: false, error: "Invalid password reset token format." };
  }

  const [, encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getResetSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, error: "Password reset link signature is invalid." };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as {
      email?: string;
      exp?: number;
    };
    if (!parsed.email || !parsed.exp) {
      return { valid: false, error: "Malformed reset token." };
    }
    if (Date.now() > parsed.exp) {
      return { valid: false, error: "Password reset link has expired. Please request a new one." };
    }
    if (expectedEmail && parsed.email.toLowerCase() !== expectedEmail.trim().toLowerCase()) {
      return { valid: false, error: "Reset token does not match this email address." };
    }
    return { valid: true, email: parsed.email };
  } catch {
    return { valid: false, error: "Could not parse reset token." };
  }
}
