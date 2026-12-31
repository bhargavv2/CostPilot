import crypto from "crypto";
import { circuitBreakers } from "./resilience";
import { getPoolMetrics } from "./security";

export interface TraceSpanRecord {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  startTimeMs: number;
  endTimeMs?: number;
  durationMs?: number;
  status: "OK" | "ERROR";
  attributes: Record<string, string | number | boolean>;
}

const HISTOGRAM_BUCKETS_MS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500];
const MAX_RECENT_SPANS = 200;

interface HistogramData {
  buckets: number[];
  sumMs: number;
  count: number;
}

const requestCounts = new Map<string, number>();
const requestHistograms = new Map<string, HistogramData>();
const workflowCounters = new Map<string, number>();
const recentSpans: Array<TraceSpanRecord | undefined> = new Array(MAX_RECENT_SPANS);
let recentSpanCursor = 0;
let recentSpanTotal = 0;

function parseTraceparent(header?: string | null): { traceId?: string; parentSpanId?: string } {
  if (!header) return {};
  const match = header.trim().match(/^00-([a-f0-9]{32})-([a-f0-9]{16})-[a-f0-9]{2}$/i);
  if (!match) return {};
  return { traceId: match[1].toLowerCase(), parentSpanId: match[2].toLowerCase() };
}

export function startTraceSpan(
  name: string,
  incomingTraceparent?: string | null,
  attributes: Record<string, string | number | boolean> = {}
): {
  span: TraceSpanRecord;
  traceparent: string;
  finish: (status: "OK" | "ERROR", extraAttrs?: Record<string, string | number | boolean>) => TraceSpanRecord;
} {
  const parent = parseTraceparent(incomingTraceparent);
  const traceId = parent.traceId || crypto.randomBytes(16).toString("hex");
  const spanId = crypto.randomBytes(8).toString("hex");
  const span: TraceSpanRecord = {
    traceId,
    spanId,
    ...(parent.parentSpanId ? { parentSpanId: parent.parentSpanId } : {}),
    name,
    startTimeMs: performance.now(),
    status: "OK",
    attributes,
  };
  const traceparent = `00-${traceId}-${spanId}-01`;

  return {
    span,
    traceparent,
    finish(status, extraAttrs) {
      const end = performance.now();
      span.endTimeMs = end;
      span.durationMs = Math.max(0, Number((end - span.startTimeMs).toFixed(3)));
      span.status = status;
      if (extraAttrs) {
        Object.assign(span.attributes, extraAttrs);
      }

      // O(1) circular ring buffer insertion eliminates array.shift() GC churn under 500 VUs
      recentSpans[recentSpanCursor] = span;
      recentSpanCursor = (recentSpanCursor + 1) % MAX_RECENT_SPANS;
      if (recentSpanTotal < MAX_RECENT_SPANS) recentSpanTotal += 1;

      const otlpEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();
      if (otlpEndpoint) {
        void exportSpanBestEffort(otlpEndpoint, span);
      }
      return span;
    },
  };
}

async function exportSpanBestEffort(endpoint: string, span: TraceSpanRecord): Promise<void> {
  try {
    const startNs = Math.floor(Date.now() * 1_000_000);
    const endNs = startNs + Math.floor((span.durationMs || 1) * 1_000_000);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 500);
    await fetch(`${endpoint.replace(/\/+$/, "")}/v1/traces`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        resourceSpans: [
          {
            resource: {
              attributes: [{ key: "service.name", value: { stringValue: "costpilot-dashboard" } }],
            },
            scopeSpans: [
              {
                scope: { name: "costpilot.otel", version: "1.0.0" },
                spans: [
                  {
                    traceId: span.traceId,
                    spanId: span.spanId,
                    parentSpanId: span.parentSpanId,
                    name: span.name,
                    startTimeUnixNano: String(startNs),
                    endTimeUnixNano: String(endNs),
                    status: { code: span.status === "OK" ? 1 : 2 },
                  },
                ],
              },
            ],
          },
        ],
      }),
    }).finally(() => clearTimeout(timer));
  } catch {
    // Telemetry export never impacts request paths
  }
}

export function recordHttpObservation(
  route: string,
  method: string,
  statusCode: number,
  durationMs: number
): void {
  const countKey = `${route}|${method}|${statusCode}`;
  requestCounts.set(countKey, (requestCounts.get(countKey) || 0) + 1);

  let hist = requestHistograms.get(route);
  if (!hist) {
    hist = { buckets: new Array(HISTOGRAM_BUCKETS_MS.length).fill(0), sumMs: 0, count: 0 };
    requestHistograms.set(route, hist);
  }
  hist.count += 1;
  hist.sumMs += durationMs;
  for (let i = 0; i < HISTOGRAM_BUCKETS_MS.length; i += 1) {
    if (durationMs <= HISTOGRAM_BUCKETS_MS[i]) {
      hist.buckets[i] += 1;
    }
  }
}

export function incrementWorkflowMetric(metricName: string, labelKey: string, delta = 1): void {
  const fullKey = `${metricName}|${labelKey}`;
  workflowCounters.set(fullKey, (workflowCounters.get(fullKey) || 0) + delta);
}

export function getRecentTraceSpans(): TraceSpanRecord[] {
  const out: TraceSpanRecord[] = [];
  for (let i = 0; i < recentSpanTotal; i += 1) {
    const idx =
      recentSpanTotal < MAX_RECENT_SPANS
        ? i
        : (recentSpanCursor + i) % MAX_RECENT_SPANS;
    const item = recentSpans[idx];
    if (item) out.push(item);
  }
  return out;
}

export function clearTelemetryForTest(): void {
  requestCounts.clear();
  requestHistograms.clear();
  workflowCounters.clear();
  recentSpans.fill(undefined);
  recentSpanCursor = 0;
  recentSpanTotal = 0;
}

export function renderPrometheusMetrics(): string {
  const lines: string[] = [];

  lines.push("# HELP costpilot_http_requests_total Total HTTP requests handled by CostPilot API.");
  lines.push("# TYPE costpilot_http_requests_total counter");
  for (const [k, v] of requestCounts.entries()) {
    const [route, method, status] = k.split("|");
    lines.push(
      `costpilot_http_requests_total{route="${route}",method="${method}",status="${status}"} ${v}`
    );
  }

  lines.push("# HELP costpilot_http_request_duration_ms Request latency distribution in milliseconds.");
  lines.push("# TYPE costpilot_http_request_duration_ms histogram");
  for (const [route, hist] of requestHistograms.entries()) {
    HISTOGRAM_BUCKETS_MS.forEach((le, i) => {
      lines.push(
        `costpilot_http_request_duration_ms_bucket{route="${route}",le="${le}"} ${hist.buckets[i]}`
      );
    });
    lines.push(`costpilot_http_request_duration_ms_bucket{route="${route}",le="+Inf"} ${hist.count}`);
    lines.push(`costpilot_http_request_duration_ms_sum{route="${route}"} ${hist.sumMs.toFixed(3)}`);
    lines.push(`costpilot_http_request_duration_ms_count{route="${route}"} ${hist.count}`);
  }

  lines.push("# HELP costpilot_workflow_events_total Critical workflow counters (scans, chatbot, terraform).");
  lines.push("# TYPE costpilot_workflow_events_total counter");
  for (const [k, v] of workflowCounters.entries()) {
    const [workflow, outcome] = k.split("|");
    lines.push(`costpilot_workflow_events_total{workflow="${workflow}",outcome="${outcome}"} ${v}`);
  }

  lines.push("# HELP costpilot_circuit_breaker_state Upstream circuit state (0=closed, 0.5=half_open, 1=open).");
  lines.push("# TYPE costpilot_circuit_breaker_state gauge");
  lines.push("# HELP costpilot_circuit_breaker_trips_total Total times an upstream circuit breaker opened.");
  lines.push("# TYPE costpilot_circuit_breaker_trips_total counter");
  for (const cb of Object.values(circuitBreakers)) {
    const snap = cb.snapshot();
    const numericState = snap.state === "open" ? 1 : snap.state === "half_open" ? 0.5 : 0;
    lines.push(`costpilot_circuit_breaker_state{service="${snap.name}"} ${numericState}`);
    lines.push(`costpilot_circuit_breaker_trips_total{service="${snap.name}"} ${snap.totalTrips}`);
  }

  const pools = getPoolMetrics();
  lines.push("# HELP costpilot_db_pool_active Number of cached PostgreSQL connection pools.");
  lines.push("# TYPE costpilot_db_pool_active gauge");
  lines.push(`costpilot_db_pool_active ${pools.activePools}`);
  lines.push("# HELP costpilot_db_pool_max Maximum cached PostgreSQL connection pools.");
  lines.push("# TYPE costpilot_db_pool_max gauge");
  lines.push(`costpilot_db_pool_max ${pools.maxPools}`);

  const mem = process.memoryUsage();
  lines.push("# HELP costpilot_process_resident_memory_bytes Process RSS memory in bytes.");
  lines.push("# TYPE costpilot_process_resident_memory_bytes gauge");
  lines.push(`costpilot_process_resident_memory_bytes ${mem.rss}`);
  lines.push("# HELP costpilot_process_uptime_seconds Process uptime in seconds.");
  lines.push("# TYPE costpilot_process_uptime_seconds gauge");
  lines.push(`costpilot_process_uptime_seconds ${Math.floor(process.uptime())}`);

  return `${lines.join("\n")}\n`;
}
