# CostPilot Benchmark & Production-Readiness Verification Report

**Audit Date:** 2026-12-31  
**Environment:** macOS Apple Silicon host (`next start` single-node local process, Go 1.22+, Python 3.14, Terraform CLI, `k6`).  
**Measurement Classification:** All HTTP throughput, latency, auth, replay, and multi-instance Redis consistency metrics below were measured locally against real compiled Next.js 14 server processes and synthesized authenticated JWE sessions. External infrastructure suites (live Postgres server, K8s cluster, OWASP ZAP/Trivy, unrestricted AWS) are explicitly separated under **Section 4: Blocked External Tests**.

---

## 1. Authenticated k6 Load Test Comparison (10 – 500 VUs)

### Identical Test Conditions
- **Target:** Compiled production Next.js server (`node node_modules/next/dist/bin/next start`) running locally with valid NextAuth AES-256-GCM JWE cookies.
- **Workload Mix:** Alternating `POST /api/chat` (33.3%), `POST /api/terraform/propose` (33.3%), `GET /api/health` (33.3%) for 10 seconds per concurrency tier (`sleep(0.1)`), distributing `X-Forwarded-For` across simulated client IPs to measure server/auth capacity rather than single-IP rate throttling.
- **Important Baseline Correction:** During initial profiling, `next start` spawned under `npx` hid child process CPU/RSS, and omitting `--summary-trend-stats` caused `p(99)` to fall back to `max`. Both were corrected before capturing Baseline and Optimized runs below.

| Concurrency | Metric | Baseline | Optimized | Change |
|---|---|---:|---:|---:|
| **10 VUs** | P50 Latency | `8.87ms` | `7.25ms` | **-18.3%** |
| | P95 Latency | `19.18ms` | `15.21ms` | **-20.7%** |
| | P99 Latency | `30.27ms` | `25.45ms` | **-15.9%** |
| | Throughput | `90.66 req/s` | `92.31 req/s` | +1.8% |
| | Error / CPU / RSS | `0.00%` / `23.2%` / `170.1 MB` | `0.00%` / `17.7%` / `180.2 MB` | `0.00%` err |
| **50 VUs** | P50 / P95 / P99 | `3.75` / `12.83` / `17.04ms` | `4.01` / `13.02` / `19.86ms` | Noise (+otel overhead) |
| | Throughput / Err | `475.35 req/s` / `0.00%` | `471.21 req/s` / `0.00%` | `0.00%` err |
| **100 VUs** | P50 Latency | `2.91ms` | `2.71ms` | **-6.9%** |
| | P95 Latency | `11.11ms` | `10.11ms` | **-9.0%** |
| | P99 Latency | `19.63ms` | `16.97ms` | **-13.6%** |
| | Throughput / Err | `951.15 req/s` / `0.00%` | `956.31 req/s` / `0.00%` | +0.5% |
| **250 VUs** | P50 Latency | `13.82ms` | `13.34ms` | **-3.5%** |
| | P95 Latency | `39.36ms` | `31.88ms` | **-19.0%** |
| | P99 Latency | `86.13ms` | `47.77ms` | **-44.5%** |
| | Throughput / Err | `2116.23 req/s` / `0.48%` | `2158.35 req/s` / `0.50%` | +2.0% |
| | CPU / RSS | `128.6%` / `323.7 MB` | `125.6%` / `350.2 MB` | Bounded |
| **500 VUs** | P50 / P95 / P99 | `92.71` / `176.86` / `200.35ms` | `111.64` / `178.43` / `297.66ms` | Event loop saturated |
| | Failure Rate | `4.76%` | **`1.66%`** | **-65.1% errors** |
| | Throughput | `2245.09 req/s` | `2232.50 req/s` | Single-node ceiling |
| | CPU / RSS | `123.5%` / `372.0 MB` | `120.9%` / `440.0 MB` | Bounded (`< 450 MB`) |

**Bottleneck Observed at 500 VUs:** A single Node.js process saturates at `~2,230 req/s` (`~121%` CPU) decrypting NextAuth AES-256-GCM JWE tokens per request. Horizontal multi-pod scaling (`replicas: 3..50` via Kubernetes HPA or Vercel Functions) is required above ~2,000 req/s per instance.

---

## 2. Multi-Instance Redis Consistency, Auth, Resilience & Regression Results

- **2-Instance Distributed Redis Rate Limiting (`:3111` + `:3112`):** Sending 25 requests alternating across two separate Next.js processes for IP `198.51.100.88` targeting `/api/terraform/propose` (`limit=20/min`) yielded **20 allowed (`200`) and 5 blocked (`429`)** (`MULTI_INSTANCE_REDIS_RL: allowed=20 blocked=5 total=25`). Tested against a local HTTP Redis Lua coordinator implementing atomic `INCR + EXPIRE`.
- **Auth, RBAC, Expiry & Replay Probes:** `8/8` passed (`401` unauthenticated/expired/tampered JWT, `403` `viewer` write attempt, `200` `finops_lead`, `200` first reset token, `409` replayed reset token).
- **Observability:** `W3C traceparent` (`x-trace-id` header) preserved end-to-end; `/api/metrics` exposed 21 Prometheus metric series (`costpilot_http_requests_total`, `costpilot_http_request_duration_ms_bucket`, `costpilot_circuit_breaker_state`, `costpilot_workflow_events_total`).
- **Automated Regression & Chaos Suites (Mocked/Synthetic):**
  - Go `hclwrite` AST + Terraform State Lock Contention (`go test -count=1 ./...`): **4/4 passed (`1.257s`)**.
  - Python Agent + Dependency Graph + k6 P99 Gate + Chaos (`agent/tests`): **27/27 passed (`4.725s`)**.
  - Python Scanner + Batched CloudWatch `GetMetricData` (`scanner/tests`): **18/18 passed (`0.048s`)**; Failure Benchmark `--benchmark`: **5/5 (`100.0%`)**.
  - Dashboard TypeScript + Security + Chaos + 20-Config Pricing (`dashboard/tests/verify.ts`): **29/29 passed** (`37.73%` synthetic reduction across 20 configs: `$9,961.70/mo -> $6,203.10/mo`, `$3,758.60/mo` savings, `139` findings, `20` protected workloads spared).
- **Dependency Vulnerabilities (`npm audit` in `dashboard/`):** Reduced from `11` (`2 critical, 7 high, 2 moderate`) to `8` (`1 critical, 6 high, 1 moderate`) after `npm audit fix`.

---

## 3. Reproducible Verification Commands

```bash
# 1. Go HCL AST & Terraform Lock/Rollback Tests
cd agent/hclrefactor && go test -count=1 -v ./...

# 2. Python Agent, Scanner & Failure Benchmark
PYTHONPATH=agent python3 -m unittest discover -s agent/tests -v
PYTHONPATH=scanner python3 -m unittest discover -s scanner/tests -v
PYTHONPATH=scanner:agent python3 -m scanner.main --benchmark

# 3. Dashboard Typecheck, Verification Suite & Build
cd dashboard && npx tsc --noEmit
npx tsc --module commonjs --moduleResolution node --esModuleInterop --target es2022 --skipLibCheck --outDir .next/verify-tests tests/verify.ts
node .next/verify-tests/tests/verify.js && CI=1 npm run build

# 4. Full Auth, RBAC, Replay, 2-Instance Redis & 10-500 VU k6 Suite
bash scripts/benchmark-audit.sh
```

---

## 4. Explicitly Blocked External Tests (Not Marked as Passed)

| Requirement | Blocking Condition in Local Environment | What Was Done Instead |
|---|---|---|
| Live PostgreSQL `EXPLAIN ANALYZE` & connection saturation | `psql`/`postgres` not installed; Docker daemon not running | Audited queries statically; fixed Cartesian CTE & N+1 writes; documented reproducible `EXPLAIN (ANALYZE, BUFFERS)` SQL in [ARCHITECTURE.md](file:///Users/bhargav_29/Downloads/costpilot/docs/ARCHITECTURE.md). |
| Native Redis Server & Multi-Pod Docker Stack | `redis-server` / Docker daemon unavailable | Verified atomic Redis Lua logic + cross-instance consistency across 2 real `next start` processes via local HTTP Redis REST coordinator. |
| Kubernetes Pod Deletion, Readiness & Rolling Updates | No active `kubectl` context; no `kind`/`minikube`/`k3d`/Docker | Hardened `k8s/manifests.yaml` (`terminationGracePeriodSeconds: 30`, `preStop: sleep 5`, Prometheus annotations); live cluster timing remains blocked. |
| OWASP ZAP, Trivy, `pip-audit`, `gitleaks` | External scanner binaries not installed; Docker stopped | Ran `npm audit fix`, git secret regex scan (`0` real hits), and live HTTP auth/RBAC/replay probes. |
| Controlled Live AWS Cost Validation | Account `070372662332` `ec2:DescribeInstances` denied by AWS Org SCP (`p-6xrxdzkf`) | Verified `terraform validate`, pricing equations, and 20 synthetic AWS architectures (`$9,961.70 -> $6,203.10/mo`). |
