# CostPilot Threat Model, Vulnerability Audit & Security Evaluation

## 1. Controlled Dependency Vulnerability Remediation (Phase 1 #1)

| Metric / Package | Pre-Audit (`Next 14.2.35`) | Post-Controlled Upgrade (`Next 15.5.31`) | Applicability & Residual Risk Analysis |
|---|---:|---:|---|
| **Total Advisories (`npm audit`)** | `11` | **`2`** (-81.8%) | Verified via `npm audit --json` before and after upgrade. |
| **Critical Severity** | `2` | **`0`** (-100%) | Upgraded `next` `14.2.35 -> ^15.5.31` (resolving Windows RCE `GHSA-p293-qw3h-jr36`, Image AVIF/SVG RCEs `GHSA-2xp9-vwfh-vxw4`/`GHSA-2464-fhr4-w9xw`, RSC DoS/SSRF advisories) while preserving React 18 & NextAuth `4.24.15` peer compatibility (`serverExternalPackages: ["pg"]`). |
| **High Severity** | `7` | **`1`** (`postcss`) | Upgraded `nodemailer` `7.0.13 -> ^11.4.1` & `eslint-config-next` `14.1.0 -> ^15.5.31`. Remaining `postcss <=8.5.22` is a **build-time internal dep** inside `next` (no runtime CSS parsing of untrusted input). |
| **Moderate Severity** | `2` | **`1`** (`next`) | `GHSA-pc58-hwjq-p385` / `<=16.3.0-preview.10` (`next@16.5.3` omitted as breaking major change requiring React 19; CostPilot routes do not forward arbitrary external HTTP responses from RSC fetches). |

---

## 2. STRIDE Matrix, Database RLS Evaluation & Redis Failure Policies

### PostgreSQL Row-Level Security (RLS) Evaluation (Phase 1 #3)
- Implemented in [schema.sql](file:///Users/bhargav_29/Downloads/costpilot/database/schema.sql) via `tenant_isolation_policy` on `accounts`, `scans`, `findings`, `recommendations`, `well_architected_reviews`, and `audit_log`.
- **Connection Pooling Consideration:** CostPilot uses bounded `pg` pools (`max: 10`). Session-level `SET app.tenant_email` would risk tenant context leakage across pooled borrows if cleanup failed. Therefore RLS is designed strictly around **transaction-scoped `SET LOCAL app.tenant_email = ...`** inside `BEGIN ... COMMIT` (which resets automatically when the transaction terminates), paired with `app.bypass_rls` for background Scanner/Agent worker transactions and `current_user = 'costpilot_dashboard'` for read-only reporting.
- **Residual Limitation:** Because no live PostgreSQL instance is available in this sandbox, RLS enforcement and `SET LOCAL` behavior were audited in SQL and application transaction handlers rather than executed live against PostgreSQL.

### Endpoint-Specific Redis Failure Policies (Phase 1 #5)

| Endpoint Tier | Routes | When Distributed Redis Healthy | When Redis Unavailable / Circuit Open |
|---|---|---|---|
| `auth_strict` (`10/min`) | `/api/auth/send-reset-email`, `/api/auth/reset-password`, `/api/auth/callback/email-login` | Atomic Lua `EVAL` (`redis-lua`) | **Never unrestricted:** if `REQUIRE_DISTRIBUTED_RL_STRICT=true` (or prod `RATE_LIMIT_FAIL_CLOSED=true`), returns **HTTP 503** (`redis-fail-closed`). Otherwise tightens local quota to `max(2, floor(limit / RATE_LIMIT_REPLICA_COUNT))` (`3/min/pod` at 3 replicas). |
| `compute_api` (`20/min`) | `/api/aws/scan`, `/api/terraform/propose`, `/api/db/test` | Atomic Lua `EVAL` (`redis-lua`) | Same strict policy: **HTTP 503** fail-closed or tightened per-pod limit (`6/min/pod`). |
| `chat_ai` / `health_probe` / `api_default` | `/api/chat`, `/api/health`, `/api/metrics`, general `/api/*` | Atomic Lua `EVAL` (`redis-lua`) | Fails open gracefully to bounded 10k LRU memory limiter (`memory-fallback`). |

### Protected Prometheus `/api/metrics` Endpoint (Phase 1 #6)
- Previously exposed metrics unauthenticated when `METRICS_SCRAPE_TOKEN` was unset.
- Remediated in [dashboard/app/api/metrics/route.ts](file:///Users/bhargav_29/Downloads/costpilot/dashboard/app/api/metrics/route.ts): requires either constant-time `Authorization: Bearer <METRICS_SCRAPE_TOKEN>`, authenticated write-privileged NextAuth session (`admin` / `finops_lead`), or explicit `ALLOW_PUBLIC_METRICS=true` dev opt-in; returns **`HTTP 401`** otherwise.

### Atomic Concurrent Reset-Token Consumption (Phase 1 #4)
- [reset-password/route.ts](file:///Users/bhargav_29/Downloads/costpilot/dashboard/app/api/auth/reset-password/route.ts) enforces atomic cross-replica claiming via both Redis `SET costpilot:used_jti:<jti> 1 NX EX <ttl>` AND PostgreSQL `INSERT INTO used_reset_tokens ... ON CONFLICT (token_jti) DO NOTHING`.
- Live race test (`10` parallel requests across 2 separate Next.js 15 replicas `:3111` and `:3112`) produced **`ok=1` (`HTTP 200`), `conflict=9` (`HTTP 409`)**.

---

## 3. External Scanner & Secret Scan Status

- **Secret Scan (`git ls-files`):** **0 real secret hits** (only synthetic test placeholder `ghp_testtoken123` and example `k8s/secrets.example.yaml`).
- **Blocked Scanners (`Phase 1 #7`):** `OWASP ZAP`, `Trivy`, `pip-audit`, and `gitleaks` binaries are not installed in this macOS environment and Docker daemon is not running (`DOCKER_RUNNING=no`).
