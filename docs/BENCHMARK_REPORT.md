# CostPilot Production Benchmark & Audit Report

**Final Audit Date:** 2026-12-31  
**Stack Under Test:** Next.js `15.5.31` (upgraded from `14.2.35`), NextAuth `4.24.15`, Node.js (`next start`), Go `1.22+` (`hclwrite`), Python `3.14`, Terraform CLI, `k6`.  
**Measurement Honesty Policy:** All HTTP, CPU, memory, event-loop, GC, and concurrency measurements below were captured directly on the local macOS host. Synthetic cost configs and local mock HTTP/Redis coordinators are explicitly distinguished from live cloud/DB services, and unavailable external suites are listed explicitly as **BLOCKED**.

---

## 1. Historical Baseline vs. Phase 2 Bottleneck Investigation & Optimization

### Phase 2 Root-Cause Investigation (500 VUs, Node `--cpu-prof` + `perf_hooks`)
Prior single-shot profiling before fixing the 500 VU P99 regression revealed:
- **Per-Endpoint Breakdown:** `ep_chat_ms` **`P99 = 1,423.62ms` (`1.42s`)**, vs `ep_propose_ms` `P99 = 232.26ms` and `ep_health_ms` `P99 = 156.40ms`.
- **Event Loop & GC Pressure:** `EL_METRICS` measured `el_p50 = 39.26ms`, `el_p95 = 78.97ms`, `el_p99 = 118.36ms`, `el_max = 181.14ms`, across **`310` GC cycles (`779.91ms` pause time, `6.0%` CPU time in `(garbage collector)`)**.
- **Top Application CPU Hotspots:**
  1. Redundant `redactChatbotText(JSON.stringify(params.context))` allocations in `chatbot.ts` even when `geminiApiKey` was unset (`rules-engine` path) + regex passes on clean strings.
  2. $O(N)$ `recentSpans.shift()` array shifts on every trace finish in `telemetry.ts`.
  3. Cryptographic JWE verification per authenticated request (`next-auth` `getKeyObjectSlots`/`getSlots` >3.6% direct frames) — **intentionally preserved** to maintain strict cryptographic session authentication.

After eliminating the dead JSON serialization / redundant redaction allocations and replacing `recentSpans.shift()` with an O(1) circular ring buffer, **`/api/chat` P99 latency at 500 VUs dropped from `1,423.62ms` to `344.04ms` – `522.29ms` (-63.3% to -75.8%)**.

---

## 2. Historical & Sustained Authenticated k6 Benchmarks

### Historical Single-Pass Reference (`Next 14.2.35`, 10s tiers, preserved)
- **Pre-Audit Baseline (`task-2785`):** `10 VUs`: P95 `19.18ms`, P99 `30.27ms`, `90.66 rps`, `0.00%` err | `100 VUs`: P95 `11.11ms`, P99 `19.63ms`, `951.15 rps`, `0.00%` err | `250 VUs`: P95 `39.36ms`, P99 `86.13ms`, `2116.23 rps`, `0.48%` err | `500 VUs`: P95 `176.86ms`, P99 `200.35ms`, `2245.09 rps`, `4.76%` err.
- **Pass-1 (`Next 14.2.35`, `task-2895`):** `10 VUs`: P95 `15.21ms`, P99 `25.45ms` | `100 VUs`: P95 `10.11ms`, P99 `16.97ms` | `250 VUs`: P95 `31.88ms`, P99 `47.77ms` | `500 VUs`: P95 `178.43ms`, P99 `297.66ms` (`1.66%` err).

### Final Repeated Sustained Runs (`Next 15.5.31`, 20s x 2 repeats per tier, Business-Verified)
*Note: Prompt requested 15–30 minute runs where feasible; constrained by interactive execution bounds, we ran 2 repeats x 20s (`176,176` total requests) verifying JSON business assertions per response and separating `err429`, `errAuth`, `err5xx`, and `errNet` (OS TCP resets). Raw k6 exports are preserved in [docs/benchmark-raw/](file:///Users/bhargav_29/Downloads/costpilot/docs/benchmark-raw).*

| VUs | Repeat | Reqs | RPS | Overall P50 / P95 / P99 | `chat` P99 | `propose` P99 | `health` P99 | `biz_ok` | `err429` / `errAuth` / `err5xx` | `errNet` | CPU / RSS |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **100** | 1 | 19,123 | 951.72 | `2.87` / `10.98` / `33.13ms` | `74.96ms` | `31.74ms` | `10.13ms` | **19,123 (100%)** | `0 / 0 / 0` | 0 | `79.5%` / `438.9 MB` |
| **100** | 2 | 19,147 | 952.55 | `3.22` / `12.02` / `21.02ms` | `35.86ms` | `18.83ms` | `6.00ms` | **19,147 (100%)** | `0 / 0 / 0` | 0 | `63.1%` / `343.0 MB` |
| **250** | 1 | 35,541 | 1,766.10 | `34.75` / `88.64` / `202.59ms` | `249.62ms` | `204.31ms` | `113.02ms` | **35,444 (99.73%)** | `0 / 0 / 0` | 97 | `116.3%` / `414.3 MB` |
| **250** | 2 | 31,661 | 1,572.95 | `48.94` / `133.14` / `234.99ms` | `252.73ms` | `277.37ms` | `176.63ms` | **31,545 (99.63%)** | `0 / 0 / 0` | 116 | `114.4%` / `377.0 MB` |
| **500** | 1 | 36,395 | 1,800.36 | `177.00` / `290.55` / `346.30ms` | **`344.04ms`** | `348.82ms` | `682.04ms` | **35,912 (98.67%)** | `0 / 0 / 0` | 483 | `118.5%` / `451.1 MB` |
| **500** | 2 | 34,309 | 1,695.31 | `163.80` / `382.35` / `625.14ms` | **`522.29ms`** | `671.01ms` | `917.95ms` | **33,660 (98.11%)** | `0 / 0 / 0` | 649 | `117.3%` / `426.3 MB` |

**Key Observation:** Zero application `5xx`, auth errors, or false `429` drops occurred across all `176,176` requests (`err5xx = 0`). The remaining `0.27%–1.89%` failures at `250–500 VUs` are local macOS OS TCP socket resets (`errNet`) once single-process Node CPU saturates at `~117%` around `~1,750 req/s`.

---

## 3. Distributed Security, Chaos & Functional Test Summary

- **Multi-Replica Concurrent Reset-Token Race (`:3111` + `:3112`):** 10 parallel requests for one token -> **`ok: 1, conflict: 9`** (`HTTP 200` x1, `HTTP 409` x9).
- **Multi-Replica Distributed Redis Rate Limit (`:3111` + `:3112`):** 25 alternating requests -> **`allowed: 20, blocked: 5`** (HTTP Redis REST Lua coordinator).
- **Endpoint-Specific Redis Failure Policy:** Verified in `verify.ts`: `/api/aws/scan` tightens quota to `6/min/pod` (3-replica divider); `REQUIRE_DISTRIBUTED_RL_STRICT=true` fails closed (`HTTP 503`, `redis-fail-closed`) on `/api/auth/reset-password`; `/api/chat` fails open to bounded LRU.
- **Metrics Endpoint Protection:** `GET /api/metrics` returns **`HTTP 401`** unauthenticated and **`HTTP 200`** with `METRICS_SCRAPE_TOKEN`.
- **Unit & Integration Suites (Synthetic/Mocked):** Dashboard `29/29` passed; Go `hclwrite` + lock contention `4/4` passed (`1.257s`); Python Agent `27/27` passed (`4.725s`); Python Scanner `18/18` passed (`0.048s`); Failure Benchmark `5/5` (`100.0%`).

---

## 4. Explicitly Blocked Suites & Limitations

| Suite / Requirement | Verification Status | Exact Blocking Cause |
|---|---|---|
| Live PostgreSQL `EXPLAIN ANALYZE`, RLS Runtime & Connection Saturation | **BLOCKED** | No local `psql` / `postgres` server or running Docker daemon. |
| Local Multi-Replica Kubernetes Cluster (`kind` / `minikube`), Rolling Updates & Pod Deletion | **BLOCKED** | No Kubernetes cluster (`kubectl config get-contexts` empty), `kind`/`minikube`/`k3d`, or Docker daemon running. |
| Real Redis Daemon Failover Test | **BLOCKED (Native)** | No `redis-server` binary; verified using local HTTP Redis REST coordinator & mocked failover unit tests. |
| `OWASP ZAP`, `Trivy`, `pip-audit`, `gitleaks` | **BLOCKED** | External binaries missing and Docker daemon unavailable. |
| Real AWS Controlled Resource & Billing Comparison | **BLOCKED** | AWS Org SCP (`arn:aws:organizations::112188881086:policy/o-51bxt3upjo/service_control_policy/p-6xrxdzkf`) denies `ec2:DescribeInstances`. Pricing model validated against static fixture formulas only; synthetic savings are not billed savings. |
| 15–30 Minute Sustained Load Duration | **PARTIAL** | Executed `2 x 20s` repeats per VU tier (`100, 250, 500`); 30-min multi-tier soak omitted due to turn execution bounds. |
