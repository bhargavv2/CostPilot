# CostPilot — Autonomous AWS Cost Optimization & Well-Architected Cloud Redesign

> **Core Engineering Rule:** *"The LLM decides and explains; deterministic Go AST, dependency graph proofs, and pre-PR load tests validate every edit before a human-reviewed Pull Request is opened."*

## 1. System Architecture

![CostPilot End-to-End Architecture](.github/architecture.svg)

**End-to-End Control & Data Flow:**
1. **Ingress, Auth & Edge Gate** -> Google/GitHub OAuth, salted `scrypt` login, single-use `jti` reset tokens, endpoint-specific Redis Lua rate limits (`HTTP 503` fail-closed/tightened on auth/compute), security headers, and K8s HPA/PDB/`preStop` scaling.
2. **Next.js 15 Control Plane** -> Tenant-isolated FinOps portal (`18` App/API routes), `CircuitBreaker` + full-jitter upstream retries, W3C `traceparent`, protected Prometheus `/api/metrics`, Grafana dashboard, and `/api/chat` AI advisor.
3. **Read-Only Scanner & Cost Engine** -> 6-region bounded SDK fanout, `50x` batched CloudWatch `GetMetricData`, Cross-AZ (`$0.02/GB`) & NAT S3 (`$0.045/GB`) trap rules, and Well-Architected comparisons.
4. **PostgreSQL RLS, Redis & DR** -> Transaction-local `SET LOCAL app.tenant_email` Row-Level Security, CTE dashboard aggregation, composite/partial indexes, atomic `SET NX` reset locks, AES-256-GCM Role ARNs, and encrypted backup/restore.
5. **90d Dependency Graph & Sanitized AI** -> Correlates VPC Flow Logs, CloudTrail, and Route53 (`DeletionProof`) to block standby/monthly-cron deletes pre-LLM, then redacts secrets/account IDs/IPs before Bedrock/Gemini schema validation.
6. **Go `hclwrite` AST & Guardrails** -> Mutates nested `.tf` modules in place without LLM HCL generation and emits deduplicated `moved {}` blocks so stateful DBs/EC2s are never destroyed.
7. **Pre-PR Ephemeral Staging & `k6` Gate** -> Provisions ephemeral Terraform staging, replays HTTP load, and aborts PRs + rolls back `.tf` if candidate P99 latency degrades `> +5%` or errors increase.
8. **GitOps PR & Human Merge CI/CD** -> Opens PR with plan diff and `k6` table, verifies Go/Python/TS suites + `terraform plan`, and runs `terraform apply` against **Target AWS (9)** only after human merge.

### Architectural Layers & Component Responsibilities

| Layer | Directory / File | Technology | Architectural Responsibility |
|---|---|---|---|
| **Cloud Infrastructure** | [terraform/main.tf](terraform/main.tf) | Terraform `>= 1.5`, AWS | Provisions baseline cloud resources tagged with `tf_address` for exact HCL mapping and `protected=true` (`prevent_destroy = true`) locks, plus production remote S3/KMS/DynamoDB state-locking support. |
| **Scanner Runtime** | `scanner/` | Python 3, Boto3, psycopg2 | Read-only scanner batching CloudWatch `GetMetricData` up to 50 instances per call, detecting Cross-AZ (`$0.02/GB`) and NAT S3 egress (`$0.045/GB`) traps, and committing transactional multi-row finding batches (`create_findings_batch`). |
| **Database & RLS Layer** | [database/schema.sql](database/schema.sql), [dashboard/lib/db.ts](dashboard/lib/db.ts) | PostgreSQL, pgcrypto, RLS | Multi-tenant relational schema (`users`, `accounts`, `scans`, `findings`, `recommendations`, `well_architected_reviews`, `audit_log`, `used_reset_tokens`) with strict `owner_email` scoping, CTE aggregation, composite/partial indexes, transaction-local PostgreSQL RLS (`SET LOCAL app.tenant_email`), and a restricted read-only `costpilot_dashboard` role. |
| **AI Decision & Sanitization** | [agent/agent/bedrock_client.py](agent/agent/bedrock_client.py) | Amazon Bedrock / Google Gemini | Strips 12-digit AWS account IDs, ARNs, AKIA keys, URIs, and IPv4s prior to inference; retries transient throttling with exponential backoff + jitter; validates strict JSON schemas with safe fallback (`ignore`). |
| **Safety Guardrails** | `agent/agent/guardrails.py` & `dependency_graph.py` | Deterministic Python | $O(\deg(v))$ indexed 30–90 day correlation across VPC Flow Logs, CloudTrail IAM assumptions, and Route53 DNS (`DeletionProof`); blocks deletions on active traffic, warm-standby DBs, monthly batch workers, `is_protected=true`, high-risk verdicts, or forbidden prefixes (`aws_iam`, `aws_secretsmanager`, `aws_s3_bucket`, `aws_dynamodb_table`, `aws_security_group`). |
| **Go HCL AST Refactor** | [agent/hclrefactor/main.go](agent/hclrefactor/main.go) | Go `hashicorp/hcl/v2/hclwrite` | Parses `.tf` ASTs across arbitrarily nested modules, mutates only vetted scalar attributes in place preserving comments/formatting, emits idempotent `moved {}` blocks (zero destructive state replacement), and verifies `terraform fmt` + `validate`. |
| **Pre-PR k6 P99 Gate** | [agent/agent/load_verifier.py](agent/agent/load_verifier.py) | Ephemeral Terraform + Grafana `k6` | Provisions isolated ephemeral Terraform staging, replays HTTP traffic against baseline vs candidate specs, tears down staging deterministically, and aborts PRs if P99 latency degrades `> 5%` or error rate increases. |
| **Control Plane & Observability** | `dashboard/` | Next.js `15.5.31`, NextAuth `4.24.15`, OTel, Prometheus | Multi-tenant FinOps workspace (`18` App/API routes) with Google/GitHub/Email (`scrypt`) auth, single-use cross-replica password reset (`SET NX EX` + `used_reset_tokens`), per-upstream `CircuitBreaker` + full-jitter retries ([resilience.ts](dashboard/lib/resilience.ts)), W3C `traceparent` + protected Prometheus `/api/metrics`, [grafana-dashboard.json](docs/grafana-dashboard.json), and Gemini Free / rules AWS Advisor chatbot (`/api/chat`). |
| **Edge Gate & Rate Limiting** | [dashboard/middleware.ts](dashboard/middleware.ts), [rate-limit.ts](dashboard/lib/rate-limit.ts) | Next.js Middleware, Redis Lua | Module-hoisted security headers (CSP, HSTS, `X-Frame-Options: DENY`) and endpoint-specific Redis Lua rate limiting (`fail_closed_or_tighten` on auth/privileged compute routes; graceful LRU fallback on chat/health). |
| **Kubernetes & CI/CD** | [k8s/manifests.yaml](k8s/manifests.yaml), [.github/workflows/terraform-cicd.yml](.github/workflows/terraform-cicd.yml) | Kubernetes HPA/PDB/CronJobs, GitHub Actions | Web deployment (`3–50` HPA pods, `preStop: sleep 5`, `terminationGracePeriodSeconds: 30`, Prometheus annotations, `NetworkPolicy`) plus GitOps CI verification (`go test`, Python tests, `--benchmark`, TS checks, `terraform plan` PR gate, merge-only `apply`). |

---

## 2. Security, Scalability & Observability Guarantees

1. **Controlled Vulnerability Posture (`0` Critical Advisories):** Upgraded `next` `14.2.35 -> ^15.5.31`, `eslint-config-next`, and `nodemailer@^11.4.1`, reducing `npm audit` findings from `11` (`2 critical, 7 high, 2 moderate`) to `2` (`0 critical`, 1 build-only `postcss`, 1 moderate `next`). Git secret scans returned `0` real secrets.
2. **Atomic Multi-Replica Auth & Tenant Isolation:**
   - All live DB reads/writes filter strictly by authenticated `owner_email`; AWS Secret Access Keys stay exclusively in client React RAM and IAM Role ARNs are encrypted at rest (`AES-256-GCM`).
   - Password reset tokens carry a single-use `jti` claimed atomically in Redis (`SET NX EX`) and PostgreSQL (`used_reset_tokens`), blocking concurrent replays across replicas (`HTTP 409`).
   - `/api/metrics` requires `Authorization: Bearer <METRICS_SCRAPE_TOKEN>`, write-privileged NextAuth session, or explicit dev opt-in (`HTTP 401` otherwise).
3. **Resilience Under Upstream Faults:** Dedicated [CircuitBreaker](dashboard/lib/resilience.ts) instances isolate failing EC2, CloudWatch, Cost Explorer, Bedrock, Gemini, GitHub, and Redis dependencies with bounded timeouts and full-jitter exponential backoff; DB writes execute inside `BEGIN ... COMMIT / ROLLBACK` transactions.
4. **Tail-Latency & GC Engineering:** Profiling at `500 VUs` identified redundant JSON stringification/redaction on non-Gemini `/api/chat` requests and `Array.shift()` overhead in telemetry rings as the main GC bottleneck; fixing both reduced `/api/chat` P99 at `500 VUs` from `1,423.62ms` to `344.04ms`–`522.29ms` (**-63.3% to -75.8%**) without weakening authentication.

---

## 3. Repository Structure

```
costpilot/
├── README.md                              # System architecture, quick start & benchmark links
├── .env.example                           # Env template (AWS, Postgres, Redis, NextAuth, OTel, Gmail)
├── docker-compose.yml                     # Local PostgreSQL + scanner + agent dev stack
├── terraform/
│   ├── main.tf                            # AWS baseline resources (`tf_address` & `prevent_destroy` locks)
│   └── terraform.tfvars.example
├── database/
│   ├── schema.sql                         # Multi-tenant schema, RLS policies, composite indexes & read-only role
│   └── seed.sql                           # Sample audit dataset
├── scanner/                               # Read-only Python scanner, batched CloudWatch & Cross-AZ/NAT traps
├── agent/
│   ├── hclrefactor/                       # Go hclwrite AST engine, moved{} generator & Terraform lock tests
│   └── agent/                             # dependency_graph.py, load_verifier.py (k6), guardrails, Bedrock/PR clients
├── k8s/
│   ├── manifests.yaml                     # HPA (3–50 pods), PDB, zero-trust NetworkPolicy, preStop & CronJobs
│   └── secrets.example.yaml
├── .github/
│   ├── architecture.svg                   # Architecture diagram displayed at top of README
│   └── workflows/terraform-cicd.yml       # Automated Go/Python/TS verification, PR plan & merge-gated apply
├── docs/
│   ├── ARCHITECTURE.md                    # Component deep dive, approval/rollback workflow, onboarding & SQL profiles
│   ├── THREAT_MODEL.md                    # STRIDE matrix, npm audit analysis, RLS & Redis failure policies
│   ├── BENCHMARK_REPORT.md                # Baseline vs sustained 100–500 VU metrics & blocked-test transparency
│   ├── grafana-dashboard.json             # Provisionable Grafana panels matching /api/metrics
│   └── benchmark-raw/                     # Raw k6 JSON summary exports (100, 250, 500 VUs)
├── dashboard/
│   ├── middleware.ts                      # Edge security headers & tiered Redis Lua rate limiter
│   ├── app/                               # UI pages + API routes (/api/chat, /api/aws/scan, /api/metrics, etc.)
│   ├── components/                        # Dashboard charts, tables, modals, onboarding & chatbot UI
│   ├── lib/                               # db.ts, security.ts, resilience.ts, telemetry.ts, rate-limit.ts, chatbot.ts
│   └── tests/verify.ts                    # 29 automated tests (cost math, crypto, RBAC, replay, Redis, telemetry)
└── scripts/
    ├── benchmark-audit.sh                 # Reproducible Auth, 2-replica Redis race & sustained k6 audit runner
    ├── dr-backup-restore.sh               # Compressed & AES-256 encrypted Postgres + Terraform state DR utility
    ├── setup-kind.sh                      # Local kind Kubernetes bootstrap
    └── sync-github.sh                     # GitHub sync helper
```

---

## 4. Verification, Benchmarks & Technical Documentation

For complete evidence, failure transparency (explicitly distinguishing verified local runs vs externally blocked PostgreSQL/K8s/ZAP/Trivy/AWS SCP environments), and onboarding details, see:
- **Architecture, Approval Workflows & Onboarding:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Threat Model, CVE Remediation & RLS Evaluation:** [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md)
- **Benchmark Report & Raw k6 Artifacts:** [docs/BENCHMARK_REPORT.md](docs/BENCHMARK_REPORT.md) and [docs/benchmark-raw/](docs/benchmark-raw)

### Quick Reproducible Verification Commands
```bash
# 1. Go HCL AST & Terraform state-lock contention tests (4/4)
cd agent/hclrefactor && go test -count=1 -v ./...

# 2. Python Agent (27/27), Scanner (18/18) & 5-Trap Failure Benchmark (5/5)
cd ../.. && PYTHONPATH=agent python3 -m unittest discover -s agent/tests -v
PYTHONPATH=scanner python3 -m unittest discover -s scanner/tests -v
PYTHONPATH=scanner:agent python3 -m scanner.main --benchmark

# 3. Dashboard TypeScript check, Verification Suite (29/29) & Next.js 15.5.31 Build
cd dashboard && npx tsc --noEmit
npx tsc --module commonjs --moduleResolution node --esModuleInterop --target es2022 --skipLibCheck --outDir .next/verify-tests tests/verify.ts
node .next/verify-tests/tests/verify.js && CI=1 npm run build

# 4. Reproducible Auth, 2-Replica Reset Race/Redis Consistency & 100–500 VU k6 Suite
cd .. && SUSTAINED_SECS=20 REPEATS=2 bash scripts/benchmark-audit.sh
```

---

## 5. Edge-Case Failure Benchmark (`--benchmark`)

| Case | Production Scenario | Naive CPU-Only AI Failure | CostPilot Deterministic Guardrail |
|---|---|---|---|
| **TRAP-01** | **Cross-AZ Chattering** (`18 TB/mo`) | Resizes vCPU (`-$45/mo`), misses `$360/mo` AZ transfer charges | VPC Flow Log `src_az != dst_az` analyzer catches `$360.00/mo` trap |
| **TRAP-02** | **NAT S3/DynamoDB Egress** (`11 TB/mo`) | Flags 4% CPU NAT nodes, misses `$495/mo` NAT egress fees | Recommends `$0` S3/DynamoDB VPC Gateway Endpoint (`$495.00/mo`) |
| **TRAP-03** | **0% CPU Warm-Standby DB** | Proposes deleting passive failover replica | 90d Dependency Graph (`Route53 Failover`) blocks pre-LLM |
| **TRAP-04** | **Day-30 Monthly Payroll Worker** | Flags 29 days of `0%` CPU as idle | CloudTrail `AssumeRole` + monthly burst flow signature blocks deletion |
| **TRAP-05** | **`m6i.large -> t3.medium` Burst Exhaustion** | Approves downsize -> `+142%` production P99 spike | Ephemeral Terraform + `k6` P99 gate (`> +5%`) aborts PR automatically |
| **TRAP-06** | **Nested Module DB Refactor** | LLM rewrites raw `.tf` -> destroys/recreates stateful DB | Go `hclwrite` AST mutates scalar attribute & writes `moved {}` block |

---

## 6. License & Author

Licensed under the MIT License — see [LICENSE](LICENSE).

**Bhargav Tanguturi** — AWS Certified Solutions Architect – Associate · Cloud, DevOps & Applied AI Engineer  
[Portfolio](https://bhargav-portfolio-nine-theta.vercel.app) · [GitHub](https://github.com/bhargavv2) · [LinkedIn](https://www.linkedin.com/in/bhargav-tanguturi-5b36b6240) · [Email](mailto:bhargavtanguturi2@gmail.com)
