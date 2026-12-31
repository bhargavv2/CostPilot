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

const MAX_CONSUMED_JTI = 10_000;
const consumedJtiStore = new Map<string, number>();

export function signResetToken(email: string, ttlMs = 60 * 60 * 1000): string {
  const jti = crypto.randomBytes(12).toString("hex");
  const payload = {
    email: email.trim().toLowerCase(),
    exp: Date.now() + ttlMs,
    nonce: jti,
    jti,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getResetSecret())
    .update(encoded)
    .digest("base64url");
  return `v1.${encoded}.${sig}`;
}

function pruneExpiredConsumedJtis(now: number): void {
  for (const [key, exp] of consumedJtiStore.entries()) {
    if (exp <= now) {
      consumedJtiStore.delete(key);
    }
  }
  while (consumedJtiStore.size >= MAX_CONSUMED_JTI) {
    const oldest = consumedJtiStore.keys().next().value;
    if (!oldest) break;
    consumedJtiStore.delete(oldest);
  }
}

export function isResetJtiConsumed(jti: string, now = Date.now()): boolean {
  const exp = consumedJtiStore.get(jti);
  if (!exp) return false;
  if (exp <= now) {
    consumedJtiStore.delete(jti);
    return false;
  }
  return true;
}

/**
 * Marks a reset token's JTI as consumed (single-use replay protection).
 * Returns false if already consumed (replay detected).
 */
export function markResetJtiConsumed(jti: string, expMs: number, now = Date.now()): boolean {
  if (!jti) return false;
  pruneExpiredConsumedJtis(now);
  if (isResetJtiConsumed(jti, now)) {
    return false;
  }
  consumedJtiStore.set(jti, expMs);
  return true;
}

export function clearConsumedResetTokensForTest(): void {
  consumedJtiStore.clear();
}

export function verifyResetToken(
  token: string,
  expectedEmail?: string,
  options: { consume?: boolean } = {}
): { valid: boolean; email?: string; jti?: string; exp?: number; error?: string } {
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
      nonce?: string;
      jti?: string;
    };
    const jti = (parsed.jti || parsed.nonce || "").trim();
    if (!parsed.email || !parsed.exp || !jti) {
      return { valid: false, error: "Malformed reset token." };
    }
    if (Date.now() > parsed.exp) {
      return { valid: false, error: "Password reset link has expired. Please request a new one." };
    }
    if (expectedEmail && parsed.email.toLowerCase() !== expectedEmail.trim().toLowerCase()) {
      return { valid: false, error: "Reset token does not match this email address." };
    }
    if (isResetJtiConsumed(jti)) {
      return {
        valid: false,
        error: "This password reset link has already been used. Please request a new one.",
      };
    }
    if (options.consume && !markResetJtiConsumed(jti, parsed.exp)) {
      return {
        valid: false,
        error: "This password reset link has already been used. Please request a new one.",
      };
    }
    return { valid: true, email: parsed.email, jti, exp: parsed.exp };
  } catch {
    return { valid: false, error: "Could not parse reset token." };
  }
}
