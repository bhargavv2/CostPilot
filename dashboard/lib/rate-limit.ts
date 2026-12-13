/**
 * Edge-safe distributed + bounded sliding-window rate limiter.
 * Zero Node-only imports so it runs in both Next.js Edge Middleware and Node tests.
 */

export interface RateLimitPolicy {
  tier: "auth_strict" | "compute_api" | "chat_ai" | "health_probe" | "api_default";
  limit: number;
  windowMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  tier: string;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
  distributed: boolean;
}

interface BucketEntry {
  windowStartMs: number;
  count: number;
  prevCount: number;
}

export class BoundedSlidingWindowLimiter {
  private readonly maxEntries: number;
  private readonly buckets = new Map<string, BucketEntry>();

  constructor(maxEntries = 10_000) {
    this.maxEntries = Math.max(100, maxEntries);
  }

  get size(): number {
    return this.buckets.size;
  }

  clear(): void {
    this.buckets.clear();
  }

  check(
    key: string,
    limit: number,
    windowMs = 60_000,
    nowMs = Date.now(),
    tier = "api_default"
  ): RateLimitDecision {
    const existing = this.buckets.get(key);
    let entry: BucketEntry;

    if (!existing) {
      // Evict oldest entry when bounded capacity is reached to prevent memory exhaustion under DDoS
      if (this.buckets.size >= this.maxEntries) {
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey !== undefined) {
          this.buckets.delete(oldestKey);
        }
      }
      entry = { windowStartMs: nowMs, count: 0, prevCount: 0 };
    } else {
      // Refresh LRU insertion order
      this.buckets.delete(key);
      const elapsed = nowMs - existing.windowStartMs;
      if (elapsed >= windowMs * 2) {
        entry = { windowStartMs: nowMs, count: 0, prevCount: 0 };
      } else if (elapsed >= windowMs) {
        entry = {
          windowStartMs: existing.windowStartMs + windowMs,
          count: 0,
          prevCount: existing.count,
        };
      } else {
        entry = existing;
      }
    }

    const elapsedInWindow = Math.max(0, nowMs - entry.windowStartMs);
    const prevWeight = Math.max(0, 1 - elapsedInWindow / windowMs);
    const weightedCurrent = entry.prevCount * prevWeight + entry.count;

    const resetAtMs = entry.windowStartMs + windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));

    if (weightedCurrent + 1 > limit) {
      this.buckets.set(key, entry);
      return {
        allowed: false,
        tier,
        limit,
        remaining: 0,
        resetAtMs,
        retryAfterSeconds,
        distributed: false,
      };
    }

    entry.count += 1;
    this.buckets.set(key, entry);

    const remaining = Math.max(0, Math.floor(limit - (weightedCurrent + 1)));
    return {
      allowed: true,
      tier,
      limit,
      remaining,
      resetAtMs,
      retryAfterSeconds,
      distributed: false,
    };
  }
}

export const edgeRateLimiter = new BoundedSlidingWindowLimiter(10_000);

export function resolveRateLimitPolicy(pathname: string): RateLimitPolicy {
  if (
    pathname.startsWith("/api/auth/send-reset-email") ||
    pathname.startsWith("/api/auth/reset-password") ||
    pathname.startsWith("/api/auth/callback/email-login")
  ) {
    return { tier: "auth_strict", limit: 10, windowMs: 60_000 };
  }

  if (
    pathname.startsWith("/api/aws/scan") ||
    pathname.startsWith("/api/db/test") ||
    pathname.startsWith("/api/terraform/propose")
  ) {
    return { tier: "compute_api", limit: 20, windowMs: 60_000 };
  }

  if (pathname.startsWith("/api/chat")) {
    return { tier: "chat_ai", limit: 30, windowMs: 60_000 };
  }

  if (pathname === "/api/health") {
    return { tier: "health_probe", limit: 300, windowMs: 60_000 };
  }

  return { tier: "api_default", limit: 120, windowMs: 60_000 };
}

export function extractClientIp(headers: Headers): string {
  const cfIp = headers.get("cf-connecting-ip");
  if (cfIp && cfIp.trim()) return cfIp.trim();

  const forwarded = headers.get("x-forwarded-for");
  if (forwarded && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }

  const realIp = headers.get("x-real-ip");
  if (realIp && realIp.trim()) return realIp.trim();

  return "unknown-client";
}

export async function checkApiRateLimit(
  pathname: string,
  clientIp: string
): Promise<RateLimitDecision> {
  const policy = resolveRateLimitPolicy(pathname);
  const bucketKey = `${policy.tier}:${clientIp}`;

  const redisUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (redisUrl && redisToken) {
    try {
      const nowSec = Math.floor(Date.now() / 1000);
      const windowSec = Math.floor(policy.windowMs / 1000);
      const redisKey = `costpilot:rl:${bucketKey}:${Math.floor(nowSec / windowSec)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 800);

      const res = await fetch(`${redisUrl.replace(/\/+$/, "")}/pipeline`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${redisToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify([
          ["INCR", redisKey],
          ["EXPIRE", redisKey, windowSec, "NX"],
        ]),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (res.ok) {
        const data = (await res.json()) as Array<{ result?: number }>;
        const count = Number(data?.[0]?.result ?? 1);
        const resetAtMs = (Math.floor(nowSec / windowSec) + 1) * windowSec * 1000;
        const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - Date.now()) / 1000));
        return {
          allowed: count <= policy.limit,
          tier: policy.tier,
          limit: policy.limit,
          remaining: Math.max(0, policy.limit - count),
          resetAtMs,
          retryAfterSeconds,
          distributed: true,
        };
      }
    } catch {
      // Fail-open to bounded local memory limiter if Redis has transient network jitter
    }
  }

  return edgeRateLimiter.check(bucketKey, policy.limit, policy.windowMs, Date.now(), policy.tier);
}
