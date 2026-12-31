/**
 * Edge-safe distributed Redis + bounded local sliding-window rate limiter.
 * Supports atomic Redis Lua (`EVAL`) over Upstash/Redis REST and fail-open
 * circuit breaking so transient Redis outages never stall request paths.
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
  backend: "redis-lua" | "redis-pipeline" | "memory-fallback";
}

interface BucketEntry {
  windowStartMs: number;
  count: number;
  prevCount: number;
}

// Atomic Lua fixed-window counter with guaranteed TTL (prevents TTL-less key leaks)
const REDIS_ATOMIC_RL_LUA = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("TTL", KEYS[1])
if ttl < 0 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
`.trim();

// Lightweight Redis circuit breaker so a dead Redis endpoint trips open fast (15s cooldown)
let redisConsecutiveFailures = 0;
let redisOpenUntilMs = 0;
const REDIS_FAILURE_THRESHOLD = 3;
const REDIS_COOLDOWN_MS = 15_000;

export function resetRedisLimiterBreakerForTest(): void {
  redisConsecutiveFailures = 0;
  redisOpenUntilMs = 0;
}

export function getRedisLimiterBreakerState(): {
  failures: number;
  open: boolean;
  openUntilMs: number;
} {
  return {
    failures: redisConsecutiveFailures,
    open: Date.now() < redisOpenUntilMs,
    openUntilMs: redisOpenUntilMs,
  };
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
        backend: "memory-fallback",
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
      backend: "memory-fallback",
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

  if (pathname === "/api/health" || pathname === "/api/metrics") {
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

  if (redisUrl && redisToken && Date.now() >= redisOpenUntilMs) {
    try {
      const nowMs = Date.now();
      const nowSec = Math.floor(nowMs / 1000);
      const windowSec = Math.max(1, Math.floor(policy.windowMs / 1000));
      const redisKey = `costpilot:rl:${bucketKey}:${Math.floor(nowSec / windowSec)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 800);
      const base = redisUrl.replace(/\/+$/, "");

      try {
        // Primary atomic path: Redis Lua EVAL script via REST command endpoint
        const evalRes = await fetch(base, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${redisToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(["EVAL", REDIS_ATOMIC_RL_LUA, "1", redisKey, String(windowSec)]),
          signal: controller.signal,
        });

        if (evalRes.ok) {
          const payload = (await evalRes.json()) as { result?: unknown };
          if (Array.isArray(payload.result) && payload.result.length >= 1) {
            const count = Number(payload.result[0] ?? 1);
            const ttlSec = Math.max(1, Number(payload.result[1] ?? windowSec));
            redisConsecutiveFailures = 0;
            return {
              allowed: count <= policy.limit,
              tier: policy.tier,
              limit: policy.limit,
              remaining: Math.max(0, policy.limit - count),
              resetAtMs: nowMs + ttlSec * 1000,
              retryAfterSeconds: ttlSec,
              distributed: true,
              backend: "redis-lua",
            };
          }
        }

        // Secondary Upstash REST /pipeline path when bare root EVAL isn't supported
        const pipeRes = await fetch(`${base}/pipeline`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${redisToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify([
            ["INCR", redisKey],
            ["EXPIRE", redisKey, windowSec, "NX"],
            ["TTL", redisKey],
          ]),
          signal: controller.signal,
        });

        if (pipeRes.ok) {
          const data = (await pipeRes.json()) as Array<{ result?: number }>;
          const count = Number(data?.[0]?.result ?? 1);
          const ttlRaw = Number(data?.[2]?.result ?? windowSec);
          const ttlSec = ttlRaw > 0 ? ttlRaw : windowSec;
          redisConsecutiveFailures = 0;
          return {
            allowed: count <= policy.limit,
            tier: policy.tier,
            limit: policy.limit,
            remaining: Math.max(0, policy.limit - count),
            resetAtMs: nowMs + ttlSec * 1000,
            retryAfterSeconds: ttlSec,
            distributed: true,
            backend: "redis-pipeline",
          };
        }
      } finally {
        clearTimeout(timer);
      }

      redisConsecutiveFailures += 1;
      if (redisConsecutiveFailures >= REDIS_FAILURE_THRESHOLD) {
        redisOpenUntilMs = Date.now() + REDIS_COOLDOWN_MS;
      }
    } catch {
      redisConsecutiveFailures += 1;
      if (redisConsecutiveFailures >= REDIS_FAILURE_THRESHOLD) {
        redisOpenUntilMs = Date.now() + REDIS_COOLDOWN_MS;
      }
    }
  }

  return edgeRateLimiter.check(bucketKey, policy.limit, policy.windowMs, Date.now(), policy.tier);
}
