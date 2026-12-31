# CostPilot Architecture & Performance Engineering Reference

## 1. System Architecture Overview

CostPilot separates read-only cloud telemetry collection, AI-assisted analysis, deterministic Terraform HCL refactoring, and GitOps approval into isolated security domains:

1. **Control Plane (`dashboard/` — Next.js 14 App Router)**
   - **Authentication & RBAC:** NextAuth JWT sessions (8h TTL), Google/GitHub OAuth, salted `scrypt` (`N=16384, r=8, p=1`) email auth with 5-attempt / 15-minute lockout, and single-use `jti`-tracked password reset tokens.
   - **Middleware Edge Gate ([middleware.ts](file:///Users/bhargav_29/Downloads/costpilot/dashboard/middleware.ts)):** Module-hoisted security headers (CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`) and distributed Redis Lua rate limiting with circuit-breaker failover ([rate-limit.ts](file:///Users/bhargav_29/Downloads/costpilot/dashboard/lib/rate-limit.ts)).
   - **Resilient Upstreams ([resilience.ts](file:///Users/bhargav_29/Downloads/costpilot/dashboard/lib/resilience.ts)):** Per-service `CircuitBreaker` state machines (`awsEc2`, `awsCloudWatch`, `awsCostExplorer`, `awsBedrock`, `geminiAi`, `githubApi`), bounded timeouts, and exponential backoff with full jitter.
   - **Observability ([telemetry.ts](file:///Users/bhargav_29/Downloads/costpilot/dashboard/lib/telemetry.ts), [/api/metrics](file:///Users/bhargav_29/Downloads/costpilot/dashboard/app/api/metrics/route.ts), [grafana-dashboard.json](file:///Users/bhargav_29/Downloads/costpilot/docs/grafana-dashboard.json)):** W3C `traceparent` / `X-Trace-Id` propagation, optional OTLP/HTTP trace export, and Prometheus `text/plain; version=0.0.4` metrics.

2. **Scanner & Deterministic Agent (`scanner/`, `agent/`, `agent/hclrefactor/`)**
   - **Scanner (`scanner/`):** Bounded CloudWatch `GetMetricData` batches (50 instances per HTTP call) and transactional multi-row `execute_values` inserts ([create_findings_batch](file:///Users/bhargav_29/Downloads/costpilot/scanner/scanner/db.py)).
   - **Dependency Graph (`agent/agent/dependency_graph.py`):** $O(\deg(v))$ indexed 30–90 day correlation across VPC Flow Logs, CloudTrail, Route53 DNS, and failover standby topology before allowing any deletion proposal.
   - **Go `hclwrite` AST Engine (`agent/hclrefactor/`):** Mutates targeted resource attributes across nested modules and emits deduplicated `moved {}` blocks without destroying stateful databases/instances.
   - **Pre-PR k6 Gate (`agent/agent/load_verifier.py`):** Replays HTTP traffic against ephemeral Terraform staging and aborts PR creation if P99 latency degrades `> 5%` or error rate increases.

3. **Data Layer (`database/schema.sql`, [db.ts](file:///Users/bhargav_29/Downloads/costpilot/dashboard/lib/db.ts))**
   - Tenant-scoped queries filtered strictly by normalized `owner_email`.
   - Independent CTE aggregation in `getDashboardStats()` avoiding Cartesian scan/finding join inflation.
   - Explicit `BEGIN ... COMMIT / ROLLBACK` transactions in `/api/aws/scan`, `/api/terraform/propose`, and `/api/auth/reset-password`, with bounded `pg` pool sizes (`max: 10`, `MAX_POOLS: 25`, `statement_timeout: 8000ms`).

---

## 2. PostgreSQL Schema, Indexes & EXPLAIN ANALYZE Profile Queries

> **Note:** No local or remote PostgreSQL server is installed/running in this sandbox environment, so live query execution plans (`EXPLAIN (ANALYZE, BUFFERS)`) were not executed at runtime. All schema indexes and query rewrites were audited statically and verified against transactional mocks.

Reproducible profiling commands to execute against a live PostgreSQL instance after loading [schema.sql](file:///Users/bhargav_29/Downloads/costpilot/database/schema.sql):

```sql
-- 1. Verify index-backed tenant findings scan (replaces unindexed Seq Scan + Sort)
EXPLAIN (ANALYZE, BUFFERS)
SELECT f.id, f.resource_id, f.resource_type, f.estimated_monthly_cost, f.status
FROM findings f
LEFT JOIN scans s ON f.scan_id = s.id
WHERE COALESCE(f.owner_email, s.owner_email) = 'alice@acme.io'
ORDER BY f.created_at DESC
LIMIT 200;

-- 2. Verify CTE aggregation prevents Cartesian SUM(resources_scanned) inflation
EXPLAIN (ANALYZE, BUFFERS)
WITH tenant_scans AS (
  SELECT id, COALESCE(resources_scanned, 0) AS resources_scanned
  FROM scans
  WHERE owner_email = 'alice@acme.io'
),
tenant_findings AS (
  SELECT f.id, f.is_protected
  FROM findings f
  LEFT JOIN scans s ON f.scan_id = s.id
  WHERE COALESCE(f.owner_email, s.owner_email) = 'alice@acme.io'
)
SELECT
  (SELECT COUNT(*) FROM tenant_findings) AS findings_count,
  COALESCE((SELECT SUM(resources_scanned) FROM tenant_scans), 0) AS resources_scanned;

-- 3. Verify partial index usage for open/merged PR queries
EXPLAIN (ANALYZE, BUFFERS)
SELECT r.id, r.pr_number, r.pr_status, f.resource_id
FROM recommendations r
JOIN findings f ON r.finding_id = f.id
WHERE r.pr_number IS NOT NULL
  AND COALESCE(r.owner_email, f.owner_email) = 'alice@acme.io'
ORDER BY r.created_at DESC
LIMIT 100;
```

### Key Indexes Added in `database/schema.sql`
- `idx_findings_owner_created ON findings(owner_email, created_at DESC)`
- `idx_findings_account_status ON findings(account_id, status)`
- `idx_scans_owner_created ON scans(owner_email, created_at DESC)`
- `idx_scans_account_created ON scans(account_id, created_at DESC)`
- `idx_recommendations_pr_created ON recommendations(created_at DESC) WHERE pr_number IS NOT NULL`
- `idx_war_owner_reviewed ON well_architected_reviews(owner_email, reviewed_at DESC)`
- `idx_audit_log_actor_created ON audit_log(actor, created_at DESC)`
- `used_reset_tokens(token_jti PRIMARY KEY)` + `idx_used_reset_tokens_exp`

---

## 3. Kubernetes & High-Availability Design ([k8s/manifests.yaml](file:///Users/bhargav_29/Downloads/costpilot/k8s/manifests.yaml))

- `costpilot-web` runs minimum `3` replicas (`HorizontalPodAutoscaler` `3 -> 50` pods at 60% CPU / 75% memory) with `PodDisruptionBudget` `minAvailable: 2` and zone `topologySpreadConstraints`.
- Rolling updates enforce `maxUnavailable: 0`, `maxSurge: 25%`, `terminationGracePeriodSeconds: 30`, and `preStop: sleep 5` to drain active keep-alive connections before `SIGTERM`.
- `/api/health` readiness & liveness probes fail cleanly with `HTTP 503` if PostgreSQL becomes unreachable.
- Pods expose Prometheus annotations (`prometheus.io/scrape: "true"`, `prometheus.io/path: "/api/metrics"`, `prometheus.io/port: "3000"`).
