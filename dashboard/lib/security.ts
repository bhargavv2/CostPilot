import crypto from "crypto";
import { Pool, type PoolConfig } from "pg";
import type { NextRequest } from "next/server";

// ---------------------------------------------------------------------------
// 1. Key Resolution & Authenticated Field Encryption (AES-256-GCM)
// ---------------------------------------------------------------------------

function resolveMasterKey(): Buffer {
  const raw =
    process.env.ENCRYPTION_KEY?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    "costpilot-dev-encryption-key-change-in-production";

  return crypto.createHash("sha256").update(raw, "utf8").digest();
}

export function encryptField(plaintext: string): string {
  if (!plaintext) return "";
  const key = resolveMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptField(token: string): string {
  if (!token) return "";
  if (!token.startsWith("enc:v1:")) {
    throw new Error("Unsupported encrypted field format.");
  }
  const parts = token.split(":");
  if (parts.length !== 5) {
    throw new Error("Malformed encrypted payload.");
  }
  const [, , ivB64, tagB64, ctB64] = parts;
  const iv = Buffer.from(ivB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  const ciphertext = Buffer.from(ctB64, "base64url");
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error("Invalid IV or GCM authentication tag length.");
  }

  const key = resolveMasterKey();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plain.toString("utf8");
}

// ---------------------------------------------------------------------------
// 2. Salted scrypt Password Hashing & Constant-Time Verification
// ---------------------------------------------------------------------------

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

export function hashPasswordScrypt(password: string): string {
  if (password.length < 8) {
    throw new Error("Password must be at least 8 characters long.");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived.toString("hex")}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") {
    return false;
  }
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];
  if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p) || !salt || !expectedHex) {
    return false;
  }

  const expectedBuf = Buffer.from(expectedHex, "hex");
  const actualBuf = crypto.scryptSync(password, salt, expectedBuf.length, { N, r, p });
  return (
    actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf)
  );
}

// ---------------------------------------------------------------------------
// 3. Postgres URL Validation (SSRF Guard) & Bounded Connection Pool
// ---------------------------------------------------------------------------

const PRIVATE_HOST_REGEX =
  /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|::1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|.*\.internal|.*\.local)$/i;
const METADATA_IP_REGEX = /^(169\.254\.\d+\.\d+|fd00:ec2::254|metadata\.google\.internal)$/i;

export function validatePostgresUrl(
  rawUrl: string,
  options: { allowPrivateHosts?: boolean } = {}
): { valid: boolean; sanitizedUrl?: string; hostname?: string; error?: string } {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed.startsWith("postgres://") && !trimmed.startsWith("postgresql://")) {
    return {
      valid: false,
      error: "Connection string must start with postgresql:// or postgres://.",
    };
  }
  if (/[\x00-\x1f\x7f]/.test(trimmed)) {
    return { valid: false, error: "Connection string contains invalid control characters." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: "Malformed PostgreSQL connection URI." };
  }

  const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!hostname) {
    return { valid: false, error: "PostgreSQL hostname is missing." };
  }

  // Always block cloud link-local instance metadata endpoints (SSRF protection)
  if (METADATA_IP_REGEX.test(hostname)) {
    return { valid: false, error: "Blocked unsafe cloud metadata host address." };
  }

  const isProd = process.env.NODE_ENV === "production";
  const allowPrivate =
    options.allowPrivateHosts ?? process.env.ALLOW_PRIVATE_DB_HOSTS === "true";

  if (isProd && !allowPrivate && PRIVATE_HOST_REGEX.test(hostname)) {
    return {
      valid: false,
      error: "Private/loopback PostgreSQL hosts are blocked in production unless explicitly permitted.",
    };
  }

  return { valid: true, sanitizedUrl: trimmed, hostname };
}

export function resolvePgSslConfig(dbUrl: string): PoolConfig["ssl"] {
  const lower = dbUrl.toLowerCase();
  const needsSsl =
    lower.includes("azure.com") ||
    lower.includes("sslmode=require") ||
    lower.includes("sslmode=verify-ca") ||
    lower.includes("sslmode=verify-full") ||
    lower.includes("neon.tech") ||
    lower.includes("supabase") ||
    lower.includes("rds.amazonaws.com");

  if (!needsSsl) return undefined;

  const customCa = process.env.DB_SSL_CA?.replace(/\\n/g, "\n").trim();
  const strictVerify =
    process.env.DB_SSL_REJECT_UNAUTHORIZED === "true" ||
    lower.includes("sslmode=verify-full") ||
    lower.includes("sslmode=verify-ca") ||
    Boolean(customCa);

  return {
    rejectUnauthorized: strictVerify,
    ...(customCa ? { ca: customCa } : {}),
  };
}

const MAX_POOLS = 25;
const poolCache = new Map<string, Pool>();

export function getPgPool(dbUrl: string): Pool {
  const key = crypto.createHash("sha256").update(dbUrl).digest("hex");
  const existing = poolCache.get(key);
  if (existing) {
    poolCache.delete(key);
    poolCache.set(key, existing);
    return existing;
  }

  if (poolCache.size >= MAX_POOLS) {
    const oldestKey = poolCache.keys().next().value;
    if (oldestKey) {
      const oldestPool = poolCache.get(oldestKey);
      poolCache.delete(oldestKey);
      void oldestPool?.end().catch(() => {});
    }
  }

  const ssl = resolvePgSslConfig(dbUrl);
  const pool = new Pool({
    connectionString: dbUrl,
    max: Number(process.env.DB_POOL_MAX || 10),
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 4_500,
    statement_timeout: 8_000,
    allowExitOnIdle: true,
    ...(ssl ? { ssl } : {}),
  });

  poolCache.set(key, pool);
  return pool;
}

export function getPoolMetrics(): { activePools: number; maxPools: number } {
  return { activePools: poolCache.size, maxPools: MAX_POOLS };
}

// ---------------------------------------------------------------------------
// 4. Input, SQL Injection, XSS & RBAC Safety Validators
// ---------------------------------------------------------------------------

const EMAIL_REGEX = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
const AWS_REGION_REGEX = /^[a-z]{2}-[a-z]+-\d+$/;
const AWS_ACCOUNT_REGEX = /^\d{12}$/;
const SQLI_PATTERNS: RegExp[] = [
  /(['"`]\s*(?:or|and)\s+['"`]?\w+['"`]?\s*=\s*['"`]?\w+)/i,
  /(;\s*(?:drop|alter|truncate|delete|insert|update|create|exec)\s+)/i,
  /(\bunion\s+(?:all\s+)?select\b)/i,
  /(--\s*$|\/\*[\s\S]*\*\/)/,
  /\x00/,
];

export function isValidEmail(email: string): boolean {
  const clean = (email || "").trim();
  return clean.length <= 254 && EMAIL_REGEX.test(clean);
}

export function isValidAwsRegion(region: string): boolean {
  return AWS_REGION_REGEX.test((region || "").trim());
}

export function isValidAccountId(accountId: string): boolean {
  return AWS_ACCOUNT_REGEX.test((accountId || "").trim());
}

export function hasSqlInjectionSignature(value: string): boolean {
  if (!value) return false;
  return SQLI_PATTERNS.some((pattern) => pattern.test(value));
}

export function hasWriteRole(role?: string | null): boolean {
  return role === "admin" || role === "finops_lead";
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export class PayloadTooLargeError extends Error {
  readonly statusCode = 413;
}

export class InvalidJsonError extends Error {
  readonly statusCode = 400;
}

export async function readJsonBodyWithLimit<T>(
  req: NextRequest,
  maxBytes = 262_144
): Promise<T> {
  const declaredLen = Number(req.headers.get("content-length") || "0");
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    throw new PayloadTooLargeError(`Request payload exceeds ${Math.round(maxBytes / 1024)}KB limit.`);
  }

  const rawText = await req.text();
  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    throw new PayloadTooLargeError(`Request payload exceeds ${Math.round(maxBytes / 1024)}KB limit.`);
  }

  if (!rawText.trim()) {
    throw new InvalidJsonError("Empty JSON request body.");
  }

  try {
    return JSON.parse(rawText) as T;
  } catch {
    throw new InvalidJsonError("Malformed JSON request body.");
  }
}
