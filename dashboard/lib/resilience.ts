/**
 * Resiliency primitives for external dependencies (AWS SDK, Gemini, GitHub, Postgres):
 * - Bounded timeouts per attempt
 * - Exponential backoff with full jitter (decorrelates thundering herds)
 * - Stateful Closed / Open / Half-Open Circuit Breakers
 */

export type CircuitState = "closed" | "open" | "half_open";

export class CircuitOpenError extends Error {
  readonly service: string;
  readonly retryAfterMs: number;

  constructor(service: string, retryAfterMs: number) {
    super(`Circuit breaker open for '${service}'; retry in ${Math.ceil(retryAfterMs / 1000)}s`);
    this.name = "CircuitOpenError";
    this.service = service;
    this.retryAfterMs = retryAfterMs;
  }
}

export class UpstreamTimeoutError extends Error {
  readonly operation: string;
  readonly timeoutMs: number;

  constructor(operation: string, timeoutMs: number) {
    super(`Upstream operation '${operation}' timed out after ${timeoutMs}ms`);
    this.name = "UpstreamTimeoutError";
    this.operation = operation;
    this.timeoutMs = timeoutMs;
  }
}

export class CircuitBreaker {
  readonly name: string;
  readonly failureThreshold: number;
  readonly cooldownMs: number;
  private state: CircuitState = "closed";
  private consecutiveFailures = 0;
  private openedAtMs = 0;
  private totalTrips = 0;

  constructor(name: string, options: { failureThreshold?: number; cooldownMs?: number } = {}) {
    this.name = name;
    this.failureThreshold = Math.max(1, options.failureThreshold ?? 5);
    this.cooldownMs = Math.max(1_000, options.cooldownMs ?? 30_000);
  }

  getState(nowMs = Date.now()): CircuitState {
    if (this.state === "open" && nowMs - this.openedAtMs >= this.cooldownMs) {
      this.state = "half_open";
    }
    return this.state;
  }

  canExecute(nowMs = Date.now()): boolean {
    const current = this.getState(nowMs);
    return current === "closed" || current === "half_open";
  }

  remainingCooldownMs(nowMs = Date.now()): number {
    if (this.getState(nowMs) !== "open") return 0;
    return Math.max(0, this.cooldownMs - (nowMs - this.openedAtMs));
  }

  recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.state = "closed";
  }

  recordFailure(nowMs = Date.now()): void {
    this.consecutiveFailures += 1;
    if (this.state === "half_open" || this.consecutiveFailures >= this.failureThreshold) {
      if (this.state !== "open") {
        this.totalTrips += 1;
      }
      this.state = "open";
      this.openedAtMs = nowMs;
    }
  }

  reset(): void {
    this.state = "closed";
    this.consecutiveFailures = 0;
    this.openedAtMs = 0;
  }

  snapshot(): {
    name: string;
    state: CircuitState;
    consecutiveFailures: number;
    totalTrips: number;
  } {
    return {
      name: this.name,
      state: this.getState(),
      consecutiveFailures: this.consecutiveFailures,
      totalTrips: this.totalTrips,
    };
  }
}

const TRANSIENT_ERROR_CODES = new Set([
  "ThrottlingException",
  "Throttling",
  "TooManyRequestsException",
  "RequestLimitExceeded",
  "ProvisionedThroughputExceededException",
  "ServiceUnavailable",
  "ServiceUnavailableException",
  "SlowDown",
  "TimeoutError",
  "AbortError",
  "ECONNRESET",
  "ETIMEDOUT",
  "ECONNREFUSED",
  "EAI_AGAIN",
]);

export function isTransientError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof UpstreamTimeoutError) return true;
  if (typeof err === "object") {
    const e = err as {
      name?: string;
      code?: string;
      $metadata?: { httpStatusCode?: number };
      statusCode?: number;
      status?: number;
      message?: string;
    };
    const code = e.name || e.code || "";
    if (TRANSIENT_ERROR_CODES.has(code)) return true;
    const status = e.$metadata?.httpStatusCode ?? e.statusCode ?? e.status;
    if (status && (status === 408 || status === 429 || status >= 500)) return true;
    const msg = (e.message || "").toLowerCase();
    if (
      msg.includes("throttl") ||
      msg.includes("rate exceeded") ||
      msg.includes("timed out") ||
      msg.includes("timeout") ||
      msg.includes("socket hang up") ||
      msg.includes("econnreset")
    ) {
      return true;
    }
  }
  return false;
}

export function withTimeoutPromise<T>(
  operationName: string,
  promise: Promise<T>,
  timeoutMs: number
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new UpstreamTimeoutError(operationName, timeoutMs)), timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export function computeBackoffDelayMs(
  attemptIndex: number,
  baseDelayMs = 150,
  maxDelayMs = 2_000,
  rng: () => number = Math.random
): number {
  const cap = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attemptIndex));
  return Math.max(10, Math.floor(rng() * cap));
}

export async function withRetryAndTimeout<T>(
  operationName: string,
  fn: (attempt: number) => Promise<T>,
  options: {
    maxAttempts?: number;
    timeoutMs?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    breaker?: CircuitBreaker;
    shouldRetry?: (err: unknown) => boolean;
    sleepFn?: (ms: number) => Promise<void>;
  } = {}
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  const timeoutMs = Math.max(50, options.timeoutMs ?? 4_500);
  const baseDelayMs = Math.max(10, options.baseDelayMs ?? 150);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? 2_000);
  const shouldRetry = options.shouldRetry ?? isTransientError;
  const sleepFn =
    options.sleepFn ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  if (options.breaker && !options.breaker.canExecute()) {
    throw new CircuitOpenError(options.breaker.name, options.breaker.remainingCooldownMs());
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const result = await withTimeoutPromise(operationName, fn(attempt + 1), timeoutMs);
      options.breaker?.recordSuccess();
      return result;
    } catch (err: unknown) {
      lastError = err;
      const retryable = attempt + 1 < maxAttempts && shouldRetry(err);
      if (!retryable) {
        if (options.breaker && shouldRetry(err)) {
          options.breaker.recordFailure();
        }
        throw err;
      }
      const delayMs = computeBackoffDelayMs(attempt, baseDelayMs, maxDelayMs);
      await sleepFn(delayMs);
    }
  }

  if (options.breaker) {
    options.breaker.recordFailure();
  }
  throw lastError;
}

// Shared circuit breakers across CostPilot upstream integrations
export const circuitBreakers = {
  awsEc2: new CircuitBreaker("aws-ec2", { failureThreshold: 5, cooldownMs: 20_000 }),
  awsCloudWatch: new CircuitBreaker("aws-cloudwatch", { failureThreshold: 4, cooldownMs: 20_000 }),
  awsCostExplorer: new CircuitBreaker("aws-cost-explorer", { failureThreshold: 3, cooldownMs: 30_000 }),
  awsBedrock: new CircuitBreaker("aws-bedrock", { failureThreshold: 3, cooldownMs: 30_000 }),
  geminiAi: new CircuitBreaker("gemini-api", { failureThreshold: 3, cooldownMs: 30_000 }),
  githubApi: new CircuitBreaker("github-api", { failureThreshold: 4, cooldownMs: 30_000 }),
};
