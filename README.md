# CostPilot — Autonomous AWS Cost Optimization & Well-Architected Cloud Redesign

> **Core Engineering Rule:** *"The LLM decides and explains; deterministic code makes the edits."*

## 1. System Architecture

![CostPilot End-to-End Architecture](.github/architecture.svg)

### Architectural Layers & Component Responsibilities

| Layer | Directory / File | Technology | Architectural Responsibility |
|---|---|---|---|
| **Cloud Infrastructure** | [terraform/main.tf](terraform/main.tf) | Terraform >= 1.5, AWS | Provisions baseline cloud resources tagged with `tf_address` for exact HCL mapping and `protected=true` (`prevent_destroy = true`) for guardrail testing. |
| **Scanner Runtime** | `scanner/` | Python 3.11, Boto3, psycopg2 | Read-only scanner collecting CloudWatch 14-day CPU metrics, EBS attachment states, and unassociated EIPs; masks account IDs before database persistence. |
| **Database Layer** | [database/schema.sql](database/schema.sql) | PostgreSQL / Azure Data Studio | Relational schema (`accounts`, `scans`, `findings`, `recommendations`, `well_architected_reviews`, `audit_log`) with a read-only `costpilot_dashboard` role. |
| **AI Decision Engine** | `agent/agent/bedrock_client.py` | Amazon Bedrock / Google Gemini | Strips 12-digit AWS account IDs, ARNs, and public IPs before inference; validates strict JSON verdicts (`action`, `risk_level`, `reasoning`) with safe circuit-breaker fallback (`ignore`). |
| **Safety Guardrails** | `agent/agent/guardrails.py` & `dependency_graph.py` | Deterministic Python | Correlates 30–90d VPC Flow Logs, CloudTrail IAM assumptions, and Route53 DNS queries into a directed dependency proof (`DeletionProof`); blocks deletion of warm-standby failover nodes, monthly cron jobs, `is_protected=true`, high-risk verdicts, or forbidden resource prefixes (`aws_iam`, `aws_secretsmanager`, `aws_s3_bucket`, `aws_dynamodb_table`, `aws_security_group`). |
| **Go HCL AST Refactor** | `agent/hclrefactor/main.go` & `terraform_fixer.py` | Go `hashicorp/hcl/v2/hclwrite` + Terraform CLI | LLM never emits HCL code. Parses existing `.tf` ASTs across arbitrarily nested modules, mutates only vetted scalar attributes (`instance_type`, `instance_class`, `type`) in place preserving comments/formatting, generates idempotent `moved {}` blocks when refactoring resource addresses so zero production state is destroyed, and runs `fmt` + `validate` + `plan` with atomic rollback. |
| **Pre-PR k6 P99 Harness** | `agent/agent/load_verifier.py` | Ephemeral Terraform + Grafana `k6` | Before opening any resize PR, spins up an isolated ephemeral Terraform staging workspace, replays captured production HTTP traffic against both baseline and candidate configurations, tears down staging deterministically, and automatically aborts PR creation if P99 latency degrades `> 5%` or error rates increase. |
| **Failure Benchmark & Multi-Account Audit** | `scanner/scanner/main.py` | Boto3 STS Read-Only + Benchmark CLI | Cross-account read-only `AssumeRole` collector (`ExternalId` supported, zero write actions) + Cross-AZ transfer & NAT Gateway S3 egress trap detectors + reproducible adversarial benchmark (`--benchmark`). |
| **Orchestration** | [k8s/manifests.yaml](k8s/manifests.yaml) | Kubernetes CronJobs (`kind`) | Runs Scanner (`0 */6 * * *`, 256Mi limit) and Agent (`0 1,7,13,19 * * *`, 512Mi limit + git clone initContainer) under strict resource quotas. |
| **CI/CD Pipeline** | [.github/workflows/terraform-cicd.yml](.github/workflows/terraform-cicd.yml) | GitHub Actions | Runs `terraform validate` & `plan` on PRs, enforces human review on `main` for `terraform apply`, and updates PR status (`merged`/`closed`) in PostgreSQL. |
| **Web Dashboard** | `dashboard/` | Next.js 14 App Router, Vercel | Multi-tenant FinOps workspace with Google/GitHub/Email auth, Gmail password reset (`/api/auth/send-reset-email`), AWS + Azure DB plugin modal, PR diff inspector, Well-Architected Redesign Studio (`/architecture`), **Failure Benchmark** (`/how-it-works`), and **AWS Improvement Chatbot** (`/api/chat` backed by **Google Gemini Free API** + Strategy Registry + 500-entry LRU cache + **Clear chat**). |

### Defense-in-Depth Security, 10k-User Scalability & Disaster Recovery

1. **Zero AWS Write Permissions in Runtime Pods**: The Scanner and Agent assume read-only IAM permissions (`ec2:Describe*`, `cloudwatch:GetMetricStatistics`, `pricing:GetProducts`, `bedrock:InvokeModel`). Neither container can terminate EC2 instances or delete EBS volumes directly.
2. **Database Encryption (In Transit & Field/At-Rest)**: All external PostgreSQL connections (`Azure`, `Neon`, `RDS`, `Supabase`) enforce TLS (`sslmode=require` / `verify-full` + `DB_SSL_CA` support). Sensitive IAM Role ARNs are AES-256-GCM encrypted (`dashboard/lib/security.ts`) into `role_arn_encrypted`, EBS volumes enable `encrypted = true`, and raw AWS `Secret Access Key` values remain strictly ephemeral in React memory (never persisted to disk or database).
3. **Server-Side Authentication, RBAC & Brute-Force Lockout**: Every protected API route (`/api/aws/scan`, `/api/db/test`, `/api/terraform/propose`) validates an HttpOnly 8-hour NextAuth JWT (`requireApiSession()`), enforces RBAC (`admin`/`finops_lead` vs read-only `viewer`), hashes email passwords with salted `scrypt` + constant-time `timingSafeEqual`, and locks accounts for 15 minutes after 5 failed attempts when connected to PostgreSQL.
4. **SQL Injection, SSRF & DDoS Hardening**: All database queries use strict parameterized SQL (`$1, $2` in Node `pg` / `%s` tuples in Python `psycopg2`), `validatePostgresUrl()` blocks cloud metadata (`169.254.169.254`) and private SSRF targets, and `dashboard/middleware.ts` applies CSP/HSTS/X-Frame headers + route-tiered sliding-window rate limits (optional Upstash Redis REST or 10k-bucket bounded LRU memory limiter).
5. **High-Concurrency Horizontal Scaling (10,000+ Users)**: Bounded singleton `pg.Pool` caching (`DB_POOL_MAX=10`), Vercel/CDN edge offloading, and Kubernetes `HorizontalPodAutoscaler` (`minReplicas: 3` → `maxReplicas: 50` on CPU 60% / Memory 75%) backed by `PodDisruptionBudget` (`minAvailable: 2`), `NetworkPolicy`, and `/api/health` readiness probes.
6. **Disaster Recovery (RPO/RTO & Automated Backups)**: [scripts/dr-backup-restore.sh](scripts/dr-backup-restore.sh) runs compressed, SHA-256 checksummed, optional AES-256-CBC encrypted PostgreSQL (`pg_dump`/`pg_restore`) + Terraform state snapshots, alongside versioned S3/DynamoDB locked remote backend support and 1-command `git revert` infrastructure rollback.

| Pillar | Recovery / Scale Guarantee | Implementation |
|---|---|---|
| **DDoS & API Abuse** | Auth endpoints throttled at `10 req/min/IP`; heavy scan/TF endpoints at `20 req/min/IP`; JSON payloads capped (`16KB–256KB`) | [dashboard/middleware.ts](dashboard/middleware.ts), [dashboard/lib/rate-limit.ts](dashboard/lib/rate-limit.ts), `readJsonBodyWithLimit()` |
| **10,000+ Concurrent Users** | Zero-downtime rolling deploys, multi-AZ topology spread, auto-scaling `3 → 50` pods + pooled DB connections | [k8s/manifests.yaml](k8s/manifests.yaml), `getPgPool()`, `/api/health` |
| **Disaster Recovery** | **RPO**: <= 5 min (PITR / scheduled WAL backups) • **RTO**: <= 15 min DB restore & < 5 min infra rollback | [scripts/dr-backup-restore.sh](scripts/dr-backup-restore.sh), S3 KMS + DynamoDB lock, `git revert` |

---

## 2. Repository Structure

```
costpilot/
├── README.md                          # System architecture, quick start & sync guide
├── .env.example                       # Unified env template (AWS, Postgres/Azure, Gmail, Vercel)
├── docker-compose.yml                 # Local Postgres + scanner + agent dev stack
├── terraform/
│   ├── main.tf                        # Unified provider, backend, variables, resources & outputs
│   └── terraform.tfvars.example
├── database/
│   ├── schema.sql                     # Unified PostgreSQL & Azure Data Studio schema
│   └── seed.sql                       # Historical FinOps audit & savings dataset
├── scanner/                           # Read-only AWS scanner, Cross-AZ/NAT traps, multi-account CLI & 15+ unit tests
├── agent/
│   ├── hclrefactor/                   # Go hclwrite AST engine + multi-module moved{} generator & tests
│   └── agent/                         # dependency_graph.py, load_verifier.py (k6), guardrails.py, bedrock_client.py, main.py
├── k8s/
│   ├── manifests.yaml                 # Namespace, ConfigMap, HPA Web Deployment (3-50 pods), PDB, NetworkPolicy & CronJobs
│   └── secrets.example.yaml
├── .github/
│   ├── architecture.svg               # Enterprise system architecture diagram displayed at top of README
│   └── workflows/terraform-cicd.yml   # Plan on PR, apply on merge, sync DB status
├── dashboard/
│   ├── middleware.ts                  # Edge security headers (CSP/HSTS) & distributed sliding-window DDoS rate limiter
│   ├── app/                           # 8 UI routes + 7 API routes (/api/chat, /api/aws/scan, /api/terraform/propose, /api/health, auth, db)
│   ├── components/                    # AuthContext, CostPilotChatbot, Onboarding, Cards, Charts, Tables, Modals
│   ├── lib/                           # security.ts (AES-256-GCM/scrypt/pg.Pool), chatbot.ts (Gemini Free), auth-options.ts, aws-scanner.ts
│   └── tests/verify.ts                # 19 automated tests (cost math, AES-GCM, scrypt, RBAC, SQLi, SSRF, DDoS, Gemini Chatbot)
└── scripts/
    ├── dr-backup-restore.sh           # Encrypted Postgres & Terraform state DR backup/restore
    ├── setup-kind.sh                  # Local kind Kubernetes bootstrap
    └── sync-github.sh                 # One-shot & continuous watch sync to GitHub
```

---

## 3. Quick Start

### Launch the Next.js Dashboard Locally
```bash
cp .env.example dashboard/.env.local
cd dashboard
npm install
npm run dev
# Open http://localhost:3000
```

### Run Go HCL AST Tests, Python Unit Tests & Failure Benchmark
```bash
# 1. Deterministic Go hclwrite AST + moved{} tests
cd agent/hclrefactor && go test -v ./...

# 2. Python Agent tests (including Dependency Graph + Ephemeral Terraform/k6 P99 Harness)
cd .. && PYTHONPATH=. python3 -m unittest discover -s tests -p 'test_*.py'

# 3. Scanner tests & reproducible Adversarial Failure Benchmark
cd ../scanner && PYTHONPATH=. python3 -m unittest discover -s tests -p 'test_*.py'
PYTHONPATH=scanner:agent python3 -m scanner.main --benchmark

# 4. Dashboard TypeScript + Security + Chatbot + Gate verification
cd ../dashboard && npx tsc --noEmit
```

### Local Kubernetes (`kind`) & Clean Teardown ($0 Ongoing AWS Cost)
```bash
./scripts/setup-kind.sh
# Destroy AWS demo resources anytime:
cd terraform && terraform destroy -auto-approve
```

---

## 4. Published Edge-Case Failure Benchmark & Partner Read-Only Audit Protocol

Why CPU-only LLM cost recommendations fail in messy production AWS accounts — and how CostPilot's deterministic gates catch every failure class (`PYTHONPATH=scanner:agent python3 -m scanner.main --benchmark`):

| Case | Production Scenario | Why Naive CPU-Only AI Fails | CostPilot Deterministic Guardrail | Benchmark Verification |
|---|---|---|---|---|
| **TRAP-01** | **Cross-AZ Chattering Microservices** (18 TB/mo across `us-east-1a <-> 1b`) | Downsizes instance vCPU (`-$45/mo`) while completely ignoring `$360/mo` inter-AZ data transfer billing (`$0.02/GB`) | `analyze_network_transfer_traps()` inspects Flow Log `src_az != dst_az` bytes and flags AZ co-location / topology routing | Caught (`$360.00/mo` trap surfaced) |
| **TRAP-02** | **NAT Gateway S3/DynamoDB Spike** (11 TB/mo through NAT @ `$0.045/GB`) | Flags `4%` CPU worker nodes as "idle" while ignoring `$495/mo` avoidable NAT egress charges | Detects Flow Log `via_nat_gateway` port `443` S3/DynamoDB destinations and prescribes `$0` VPC Gateway Endpoints | Caught (`$495.00/mo` egress surfaced) |
| **TRAP-03** | **0% CPU Warm-Standby Failover DB** (`rds-dr-standby-01`) | Proposes deleting DR failover replica due to 45 days of `0.2%` client CPU | 90-day `InfrastructureDependencyGraph` correlates Route53 `Failover=SECONDARY` + replication topology **before** LLM inference | Blocked pre-LLM (`failover_standby_detected=true`) |
| **TRAP-04** | **Day-30 Monthly Payroll Batch Worker** (0% CPU for 29 days) | 14-day CloudWatch scan sees `0.0%` CPU between runs and recommends instance deletion | 90-day CloudTrail `AssumeRole` + `MONTHLY_PERIODIC_BURST` Flow Log detector blocks deletion with SHA-256 proof | Blocked (`iam_role_assumptions >= 1`, `periodic_cron_detected=true`) |
| **TRAP-05** | **`m6i.large -> t3.medium` Burstable Exhaustion** (`11.5%` avg CPU) | Approves burst instance downsize that exhausts CPU credits under traffic bursts (`+142%` P99 latency, `+2.4%` errors) | `load_verifier.py` spins up ephemeral Terraform workspace, replays HTTP traffic via `k6`, and aborts PR on `> +5%` P99 delta | Aborted pre-PR & `.tf` rolled back cleanly |
| **TRAP-06** | **Multi-Module RDS Address Refactor** (`aws_db_instance` -> `module.db`) | LLM rewrites raw `.tf` or changes resource address without `moved {}` causing destructive DB replacement | `agent/hclrefactor/main.go` (`hclwrite` AST) mutates `instance_class` in place and appends deduplicated `moved {}` in root `moves.tf` | Verified (`go test`, 0 destroy + `moved {}` generated) |

### Partner Read-Only Multi-Account Audit Protocol (External Startups / Labs)
To collect live anonymized field benchmarks across 3–5 external AWS accounts **with zero blast radius**:
1. Each partner creates a **Read-Only IAM Role** (`ReadOnlyAccess` / `SecurityAudit` + optional `ce:GetCostAndUsage`) trusting your CostPilot auditor AWS principal with a random `ExternalId` and zero write permissions.
2. Run CostPilot's anonymized collector (all 12-digit Account IDs are SHA-256 hashed + last-4 masked prior to export):
   ```bash
   PYTHONPATH=scanner:agent python3 -m scanner.main --audit-accounts partners.json > partner_benchmark.json
   ```
3. Compare Naive AI proposals against CostPilot's Dependency Graph + Cross-AZ/NAT Trap + Pre-PR k6 gates before publishing external partner cohort metrics.

---

## 5. Automatic GitHub Sync

- **Auto-Push on Commit (`.git/hooks/post-commit`)**: Every commit made on `main` pushes automatically to `origin/main`.
- **Live Watch Sync (`scripts/sync-github.sh`)**: Automatically stages, commits, and pushes saved edits every 15 seconds while coding:
  ```bash
  ./scripts/sync-github.sh --watch   # Continuous watch mode
  ./scripts/sync-github.sh           # Sync pending edits once right now
  ```

---

## 6. License

Licensed under the MIT License — see [LICENSE](LICENSE).

---

## Author

**Bhargav Tanguturi** — AWS Certified Solutions Architect – Associate · Cloud, DevOps & Applied AI Engineer  
[Portfolio](https://bhargav-portfolio-nine-theta.vercel.app) · [GitHub](https://github.com/bhargavv2) · [LinkedIn](https://www.linkedin.com/in/bhargav-tanguturi-5b36b6240) · [Email](mailto:bhargavtanguturi2@gmail.com)
