# CostPilot — Autonomous AWS Cost Optimization & Well-Architected Cloud Redesign

> **Core Engineering Rule:** *"The LLM decides and explains; deterministic code makes the edits."*

---

## 1. Full System Architecture

```
+---------------------------------------------------------------------------------------------------+
|                                   1. TARGET AWS CLOUD ACCOUNT                                     |
|  - Idle EC2 Instances (CPU < 5%)      - Unattached EBS Volumes (gp3/io2, state: available)        |
|  - Unassociated Elastic IPs           - Protected Workloads (protected=true, prevent_destroy)     |
|  Contract: Every resource carries a `tf_address` tag mapping runtime AWS IDs back to HCL blocks.  |
+---------------------------------------------------------------------------------------------------+
                     |                                                         ^
                     | Read-Only Boto3 API                                     | GitHub Actions Apply
                     | (ec2:Describe*, cloudwatch:GetMetricStatistics)         | (OIDC / Merge Gate)
                     v                                                         |
+----------------------------------------+                         +--------------------------------+
|  2. SCANNER (Python + K8s CronJob)     |                         |  6. CI/CD & GITOPS PIPELINE    |
|  - Schedule: 0 */6 * * * (256Mi limit) |                         |  - GitHub PR with HCL diff &   |
|  - Detects EC2, EBS, EIP waste         |                         |    `terraform plan` preview    |
|  - Masks AWS Account IDs in logs       |                         |  - Human review & merge gate   |
+----------------------------------------+                         |  - Syncs `merged` status to DB |
                     |                                             +--------------------------------+
                     | Writes scans & findings                                 ^
                     v                                                         | Atomic PR Branch
+----------------------------------------+                         +--------------------------------+
|  3. DATA LAYER (PostgreSQL / Azure DB) |                         |  5. DETERMINISTIC AGENT POD    |
|  - Tables: accounts, scans, findings,  | ----------------------> |  - Puts strict JSON limits on  |
|    recommendations, audit_log,         |  Reads open findings    |    AI verdicts                 |
|    well_architected_reviews            |                         |  - Enforces Python Guardrails  |
|  - Read-only `costpilot_dashboard` role|<----------------------- |  - Matches `tf_address` in HCL |
+----------------------------------------+  Writes verdicts & logs |  - Runs `fmt` + `validate`     |
                     |                                             +--------------------------------+
                     | Read-Only Queries                                       |            ^
                     v                                           Sanitized     |            | Strict JSON
+----------------------------------------+                       Metrics       v            | Verdict
|  4. NEXT.JS 14 DASHBOARD (Vercel)      |                         +--------------------------------+
|  - Auth: Google, GitHub, Email & Gmail |                         |  AI REASONING ENGINE           |
|    password reset API route            |                         |  - Amazon Bedrock (Claude 3)   |
|  - AWS & Azure DB Plugin Onboarding    |                         |  - Google Gemini API           |
|  - Well-Architected Redesign (-58.5%)  |                         |  - PII/ARN/IP Redaction Layer  |
+----------------------------------------+                         +--------------------------------+
```

### End-to-End Flow Diagram

```mermaid
flowchart TD
    User["FinOps User (Google / GitHub / Email Login)"] --> UI["Next.js 14 Dashboard (Vercel)"]
    UI -->|"Plugin AWS IAM Role + Azure DB"| DB[("PostgreSQL / Azure Data Studio")]
    AWS["AWS Cloud Resources (Tagged with tf_address)"] -->|"Read-Only Describe & CloudWatch (Every 6h)"| Scanner["Python Boto3 Scanner Pod"]
    Scanner -->|"Store Scans & Findings"| DB
    DB -->|"Fetch Open Findings"| Agent["Python Remediation Agent Pod"]
    Agent -->|"1. Redact Account IDs, ARNs & IPs"| AI["Amazon Bedrock (Claude 3) / Google Gemini"]
    AI -->|"2. JSON Verdict: delete | resize | ignore"| Guardrails["Deterministic Python Guardrails"]
    Guardrails -->|"Blocked: protected=true / CPU > 10% / IAM"| Audit[("Immutable Audit Log")]
    Guardrails -->|"Passed: Safe Resource"| Fixer["Deterministic HCL Fixer + terraform validate"]
    Fixer -->|"Open Pull Request + Plan Diff"| PR["GitHub Pull Request"]
    PR -->|"CI Runs terraform plan"| Plan["GitHub Actions Plan Comment"]
    Plan -->|"Human Approves & Merges to main"| Apply["GitHub Actions terraform apply"]
    Apply -->|"Terminates Waste in AWS & Syncs DB"| AWS
```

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
| **Web Dashboard** | `dashboard/` | Next.js 14 App Router, Vercel | Multi-tenant FinOps workspace with Google/GitHub/Email auth, Gmail password reset (`/api/auth/send-reset-email`), AWS + Azure DB plugin modal, PR diff inspector, and Well-Architected Redesign Studio (`/architecture`). |

### Defense-in-Depth Security Boundaries

1. **Zero AWS Write Permissions in Runtime Pods**: The Scanner and Agent assume read-only IAM permissions (`ec2:Describe*`, `cloudwatch:GetMetricStatistics`, `pricing:GetProducts`, `bedrock:InvokeModel`). Neither container can terminate EC2 instances or delete EBS volumes directly.
2. **Hardcoded Allow-List**: Only `aws_instance`, `aws_ebs_volume`, and `aws_eip` blocks can ever be edited by code. Identity, secrets, state storage, and network perimeter resources are rejected unconditionally.
3. **Human Merge Gate + Instant Rollback**: No automated change reaches AWS without human approval of the GitHub PR `terraform plan` comment. Any applied remediation rolls back with a single `git revert`.
4. **Data Sanitization Before AI Inference**: `redact_value` masks AWS account numbers (`123456789012` ➔ `********9012`), ARNs, and public IPs prior to prompting Bedrock or Gemini.

---

## 2. Repository Structure (Compact 72-File Layout)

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
├── agent/                             # AI redaction, guardrails, HCL fixer, PR bot & 16 unit tests
├── k8s/
│   ├── manifests.yaml                 # Namespace, ConfigMap, Scanner & Agent CronJobs
│   └── secrets.example.yaml
├── .github/workflows/
│   └── terraform-cicd.yml             # Plan on PR, apply on merge, sync DB status
├── dashboard/
│   ├── app/                           # App Router pages (/, /login, /reset-password, /architecture, /findings, /pull-requests, /audit-log, /how-it-works)
│   ├── components/                    # AuthContext, Onboarding, Cards, Charts, Tables, Badges, Modals
│   └── lib/                           # Postgres pool, types, utilities & fallback dataset
└── scripts/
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
