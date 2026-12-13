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
| **Safety Guardrails** | `agent/agent/guardrails.py` | Deterministic Python | Blocks deletion if `is_protected=true`, `avg_cpu > 10%`, `risk_level == "high"`, duplicate open PR exists, or resource matches forbidden prefixes (`aws_iam`, `aws_secretsmanager`, `aws_s3_bucket`, `aws_dynamodb_table`, `aws_security_group`). |
| **Deterministic Fixer** | `agent/agent/terraform_fixer.py` | Python Regex/AST, Terraform CLI | LLM never emits HCL code. Fixer locates the exact resource block matching `tf_address`, applies the edit, runs `terraform fmt` + `validate` + `plan`, and reverts on any syntax failure. |
| **Orchestration** | [k8s/manifests.yaml](k8s/manifests.yaml) | Kubernetes CronJobs (`kind`) | Runs Scanner (`0 */6 * * *`, 256Mi limit) and Agent (`0 1,7,13,19 * * *`, 512Mi limit + git clone initContainer) under strict resource quotas. |
| **CI/CD Pipeline** | [.github/workflows/terraform-cicd.yml](.github/workflows/terraform-cicd.yml) | GitHub Actions | Runs `terraform validate` & `plan` on PRs, enforces human review on `main` for `terraform apply`, and updates PR status (`merged`/`closed`) in PostgreSQL. |
| **Web Dashboard** | `dashboard/` | Next.js 14 App Router, Vercel | Multi-tenant FinOps workspace with Google/GitHub/Email auth, Gmail password reset (`/api/auth/send-reset-email`), AWS + Azure DB plugin modal, PR diff inspector, Well-Architected Redesign Studio (`/architecture`), and Simple-English **AWS Improvement Chatbot** (`/api/chat` backed by **Google Gemini Free API** + deterministic rules fallback). |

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
├── scanner/                           # Read-only AWS waste scanner & 15 unit tests
├── agent/                             # AI redaction, guardrails, HCL fixer, PR bot & 20 unit tests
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

### Run Python Unit Tests & Verify Terraform
```bash
cd scanner && PYTHONPATH=. python3 -m unittest discover -s tests -p 'test_*.py'
cd ../agent && PYTHONPATH=. python3 -m unittest discover -s tests -p 'test_*.py'
cd ../terraform && terraform fmt -check
```

### Local Kubernetes (`kind`) & Clean Teardown ($0 Ongoing AWS Cost)
```bash
./scripts/setup-kind.sh
# Destroy AWS demo resources anytime:
cd terraform && terraform destroy -auto-approve
```

---

## 4. Automatic GitHub Sync

- **Auto-Push on Commit (`.git/hooks/post-commit`)**: Every commit made on `main` pushes automatically to `origin/main`.
- **Live Watch Sync (`scripts/sync-github.sh`)**: Automatically stages, commits, and pushes saved edits every 15 seconds while coding:
  ```bash
  ./scripts/sync-github.sh --watch   # Continuous watch mode
  ./scripts/sync-github.sh           # Sync pending edits once right now
  ```

---

## 5. License

Licensed under the MIT License — see [LICENSE](LICENSE).
