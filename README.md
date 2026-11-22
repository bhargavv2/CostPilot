<div align="center">

# 🛩️ CostPilot

### Autonomous AWS Cost Optimization with Strict Guardrails

[![Terraform](https://img.shields.io/badge/Terraform-1.5+-623CE4.svg?logo=terraform&logoColor=white)](https://www.terraform.io/)
[![Kubernetes](https://img.shields.io/badge/Kubernetes-CronJob-326CE5.svg?logo=kubernetes&logoColor=white)](https://kubernetes.io/)
[![Amazon Bedrock](https://img.shields.io/badge/Amazon%20Bedrock-Claude%203%20Haiku-FF9900.svg?logo=amazonaws&logoColor=white)](https://aws.amazon.com/bedrock/)
[![Next.js](https://img.shields.io/badge/Next.js-14%20App%20Router-black.svg?logo=next.js&logoColor=white)](https://nextjs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![FinOps](https://img.shields.io/badge/FinOps-Automated%20Self--Healing-00d4ff.svg)](#core-design-rule)

<p align="center">
  <strong>CostPilot scans an AWS account for wasted resources, stores findings in PostgreSQL, uses Amazon Bedrock to judge what is safe to remove or resize, and opens a GitHub pull request containing the Terraform fix.</strong><br>
  A human reviews and merges it, GitHub Actions applies it, and a liquid-glass dashboard on Vercel shows the savings.
</p>

</div>

---

## 🎯 Core Design Rule

> **"The LLM decides and explains; deterministic code makes the edits."**

CostPilot separates **probabilistic reasoning** from **deterministic infrastructure modifications**:
1. **The LLM (Amazon Bedrock / Claude 3 Haiku)** acts purely as a cloud financial analyst: it inspects CloudWatch metric statistics, evaluates risk, and outputs strict JSON verdicts (`delete`, `resize`, or `ignore`).
2. **Deterministic Code (Python + AST/Regex)** handles all HCL file edits: locating the exact block via `tf_address`, commenting out resources or modifying `instance_type`, and executing `terraform fmt` + `terraform validate` + `terraform plan`.
3. **Continuous Verification (GitHub Actions)** runs plans on every PR and executes `terraform apply` only when merged to `main` with approval.
4. **Safety Guardrails in Code**: The LLM is never trusted to enforce security boundaries. Code-level rules block deletion of protected resources, active workloads, IAM, secrets, and state backends.

---

## 🏛️ Architecture

```
Terraform ──► AWS Demo Account (wasteful resources, tagged with tf_address)
                     ▲
                     │ read-only scan (Boto3)
Kubernetes CronJob (Scanner Container) ──► Hosted PostgreSQL (Neon / Supabase)
                                                  ▲        │
Kubernetes CronJob (Agent Container) ──► Bedrock ─┘        │ read-only user
      │                               (verdict JSON)       │
      └──► GitHub PR (Terraform edit + plan)               ▼
                  │                               Next.js Dashboard (Vercel)
           human merges ──► GitHub Actions: terraform apply
                                  │
                                  ▼
                     PostgreSQL (status: merged)
```

### Component Breakdown

| Layer | Technology | Role |
|---|---|---|
| **Cloud Infrastructure** | AWS (EC2, EBS, VPC EIP) | Deliberately wasteful demo infrastructure provisioned with `tf_address` tags |
| **Scanner Container** | Python 3.11, Boto3, Docker | Runs every 6h via K8s CronJob. Queries CloudWatch & EC2 read-only, records findings |
| **Database** | PostgreSQL (Neon / Supabase) | Stores scans, findings, recommendations, and an append-only audit log |
| **AI Decision Engine** | Amazon Bedrock (Claude 3) | Generates risk-rated cost remediation recommendations in strict JSON |
| **Remediation Agent** | Python 3.11, PyGithub, Terraform CLI | Deterministic AST fixer, opens branch & PR with plan diff and rollback notes |
| **Orchestration** | Kubernetes (`kind` / EKS) | Declarative CronJobs with memory/CPU limits and init-container git cloning |
| **CI/CD Pipeline** | GitHub Actions + OIDC | Runs `terraform plan` on PR; runs `terraform apply` upon merge |
| **Public Dashboard** | Next.js 14, Tailwind, Recharts | Liquid glass iOS-style UI showing spend reduction; includes demo data fallback |

---

## 💡 Waste Scenarios Detected

| Scanner | Detection Logic | Estimated Waste / Mo | Remediation |
|---|---|---|---|
| **Idle EC2 Instances** | Average CPUUtilization < 5.0% over 7 days in CloudWatch | ~$7.59 – $70.08 / instance | Comment out `aws_instance` block |
| **Unattached EBS Volumes** | Volumes in `available` state (no attachment) | ~$0.08 – $0.125 / GB / mo | Comment out `aws_ebs_volume` block |
| **Unassociated Elastic IPs** | Allocation IDs with no `AssociationId` | ~$3.60 / IP / mo ($0.005/hr) | Comment out `aws_eip` block |
| **Protected Workloads** | Any resource tagged `protected=true` | N/A (Safety Guardrail) | **Ignored** by rule; recorded in audit log |

---

## 🛡️ Safety Guardrails (Enforced in Code, Not Prompts)

```python
# Code snippet from agent/agent/guardrails.py
if is_protected and action == "delete":
    return False, "Protected resource cannot be deleted (is_protected=true)"

if avg_cpu > ACTIVITY_CPU_THRESHOLD and action == "delete":
    return False, f"Resource has recent activity (CPU {avg_cpu}% > 10% threshold)"

if resource_type.startswith(("aws_iam", "aws_secretsmanager", "aws_s3_bucket")):
    return False, f"Resource type '{resource_type}' is forbidden"
```

- **Zero Write Access for Agent in AWS**: The scanner and agent possess only read-only AWS IAM permissions (`ec2:Describe*`, `cloudwatch:GetMetricStatistics`, `pricing:GetProducts`, `bedrock:InvokeModel`). They **cannot** delete anything in AWS directly.
- **Strict Allow-List**: Only `aws_instance`, `aws_ebs_volume`, and `aws_eip` can ever be modified. IAM roles, S3 state buckets, and security groups are completely untouchable.
- **Deduplication**: Never opens duplicate PRs if an open PR already addresses a flagged resource.
- **PR Rate Limiting**: Caps automated PR generation to `MAX_PRS_PER_RUN` (default 5) to prevent overwhelming team review capacity.
- **PII & ARN Redaction**: All 12-digit AWS account IDs, internal ARNs, and public IPv4 addresses are sanitized before sending data to Bedrock.

---

## 📂 Repository Structure

```
costpilot/
├── terraform/                   # Demo wasteful infrastructure
│   ├── main.tf                  # Idle EC2s, unattached EBS, unused EIPs
│   ├── providers.tf             # AWS provider pinned to ~> 5.31
│   ├── variables.tf             # Region, environment, project variables
│   ├── outputs.tf               # Resource ARNs, IDs, and summary map
│   ├── backend.tf               # Local or remote S3 state configuration
│   └── terraform.tfvars.example # Safe template variables
├── database/                    # Relational schema & seed
│   ├── schema.sql               # Scans, findings, recommendations, audit_log
│   └── seed.sql                 # Realistic 30-day demo dataset
├── scanner/                     # Python read-only AWS waste scanner
│   ├── Dockerfile               # Multi-stage container build
│   ├── requirements.txt         # boto3, psycopg2-binary, pydantic
│   ├── scanner/
│   │   ├── config.py            # Environment-driven settings
│   │   ├── db.py                # Connection pool & query helpers
│   │   ├── main.py              # CLI entry point (exit codes 0, 1, 2)
│   │   └── scanners/            # Modular scanners (EC2, EBS, EIP)
│   └── tests/                   # Unit tests with mocked Boto3 clients
├── agent/                       # AI analysis & Terraform remediation agent
│   ├── Dockerfile               # Python 3.11 + Terraform binary + Git
│   ├── requirements.txt         # boto3, PyGithub, psycopg2, jsonschema
│   ├── agent/
│   │   ├── bedrock_client.py    # Redaction + strict Bedrock JSON parser
│   │   ├── guardrails.py        # Code-enforced safety rules
│   │   ├── terraform_fixer.py   # Deterministic AST/text edits + validate
│   │   ├── github_pr.py         # PyGithub PR automation
│   │   └── main.py              # Agent orchestrator
│   └── tests/                   # 11+ unit tests covering fixer & guardrails
├── k8s/                         # Kubernetes manifests
│   ├── namespace.yaml           # costpilot namespace
│   ├── configmap.yaml           # Non-secret threshold configs
│   ├── secrets.example.yaml     # Base64 secret placeholders
│   ├── scanner-cronjob.yaml     # 6h scanner CronJob (256Mi limit)
│   ├── agent-cronjob.yaml       # 6h agent CronJob (512Mi limit + git init)
│   └── kustomization.yaml       # Kustomize manifest bundle
├── .github/workflows/           # CI/CD automation
│   ├── terraform-plan.yml       # Comments terraform plan on PR
│   ├── terraform-apply.yml      # Applies changes on merge to main
│   └── pr-status-update.yml     # Syncs PR merged status back to PostgreSQL
├── dashboard/                   # Next.js 14 liquid-glass dashboard
│   ├── app/                     # App router pages (Overview, Findings, PRs, etc.)
│   ├── components/              # GlassCard, StatCard, Charts, Badges
│   ├── lib/                     # DB client, types, and demo data fallback
│   └── tailwind.config.ts       # iOS frosted glass styling
├── docs/                        # Deep-dive guides
│   ├── architecture.md          # Full architectural specification
│   ├── SETUP.md                 # 0-to-1 deployment guide
│   ├── GUARDRAILS.md            # FinOps security & safety specification
│   └── TEARDOWN.md              # AWS teardown guide ($0 ongoing cost)
├── scripts/
│   └── setup-kind.sh            # Local kind cluster setup script
└── docker-compose.yml           # Full local dev stack (Postgres + services)
```

---

## ⚡ Quick Start (Local Development)

### 1. Prerequisites
- Docker & Docker Compose
- Terraform >= 1.5
- Python 3.11+
- Node.js 20+

### 2. Configure Environment
```bash
cp .env.example .env
# Edit .env with your AWS and database credentials
```

### 3. Start Local PostgreSQL & Inspect Schema
```bash
docker compose up -d postgres
```

### 4. Provision Wasteful Demo Infrastructure
```bash
cd terraform
terraform init
terraform plan
terraform apply
cd ..
```

### 5. Run Scanner & Agent
```bash
# Run scanner
PYTHONPATH=scanner python -m scanner.main

# Run agent
PYTHONPATH=agent python -m agent.main
```

### 6. Launch Liquid Glass Dashboard
```bash
cd dashboard
npm install
npm run dev
# Open http://localhost:3000
```

---

## 🌐 Public Link Resilience (Works Forever After AWS Teardown)

Recruiters need to see your project work, but you shouldn't have to keep AWS resources running and paying bills.

CostPilot is engineered with a **dual-mode data layer**:
1. **Live Mode**: When connected to Neon / PostgreSQL, queries actual scans and findings.
2. **Demo Mode (Automatic Fallback)**: If no database is connected or AWS has been torn down, the dashboard seamlessly serves a realistic, 30-day historical audit trail with full chart visualizations and masked account IDs.

See [docs/TEARDOWN.md](docs/TEARDOWN.md) for how to cleanly tear down AWS while keeping your Vercel URL live.

---

## 🎤 Interview Talking Points

- **Why PRs instead of automated deletion scripts?**  
  *Direct script deletion creates an unauditable single point of failure and causes state drift. CostPilot follows GitOps: Terraform remains the single source of truth, deletions are reviewed by humans, and rollback is a simple `git revert`.*
- **Why is Bedrock better than raw scripts for judgment?**  
  *A simple script sees "CPU < 5%" and immediately deletes. Bedrock synthesizes multiple signals (lookback duration, memory/CPU variance, weekend seasonality) to decide whether to `delete`, `resize`, or `ignore`, providing natural-language reasoning that appears directly in the PR body.*
- **How are hallucinations prevented?**  
  *The LLM never generates code. It outputs an enum (`delete | resize | ignore`). Deterministic Python code maps the `tf_address` tag to the HCL AST, applies templated modifications, and runs `terraform validate`.*

---

## 📄 License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
