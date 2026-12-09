<div align="center">

# CostPilot

### Autonomous AWS Cost Optimization & Well-Architected Cloud Redesign Platform

[![Terraform](https://img.shields.io/badge/Terraform-1.5+-623CE4.svg?logo=terraform&logoColor=white)](https://www.terraform.io/)
[![Kubernetes](https://img.shields.io/badge/Kubernetes-CronJob-326CE5.svg?logo=kubernetes&logoColor=white)](https://kubernetes.io/)
[![AI Engine](https://img.shields.io/badge/AI-Bedrock%20%7C%20Gemini-FF9900.svg?logo=amazonaws&logoColor=white)](https://aws.amazon.com/bedrock/)
[![Next.js](https://img.shields.io/badge/Next.js-14%20App%20Router-black.svg?logo=next.js&logoColor=white)](https://nextjs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

<p align="center">
  <strong>CostPilot scans AWS accounts for wasted resources, stores findings in PostgreSQL / Azure Data Studio, uses Amazon Bedrock or Google Gemini to assess risk, and opens deterministic Terraform pull requests verified by GitHub Actions.</strong>
</p>

</div>

---

## Core Design Rule

> **"The LLM decides and explains; deterministic code makes the edits."**

CostPilot strictly separates probabilistic reasoning from deterministic infrastructure modifications:
1. **AI Advisor (`bedrock_client.py`)**: Redacts sensitive account IDs/ARNs/IPs, evaluates CloudWatch utilization, and outputs validated JSON (`delete`, `resize`, or `ignore`).
2. **Safety Guardrails (`guardrails.py`)**: Enforced purely in Python code — never in prompts. Blocks protected resources (`protected=true`), active workloads (`CPU > 10%`), high-risk edits, and forbidden types (`aws_iam*`, `aws_secretsmanager*`, `aws_s3_bucket*`, `aws_dynamodb_table*`, `aws_security_group*`).
3. **Deterministic Fixer (`terraform_fixer.py`)**: Locates HCL blocks via the `tf_address` tag contract, applies safe edits, runs `terraform fmt` + `terraform validate` + `terraform plan`, and reverts immediately if validation fails.
4. **GitOps CI/CD (`.github/workflows/terraform-cicd.yml`)**: Runs `terraform plan` on PRs, requires human merge approval for `terraform apply`, and syncs merged status to PostgreSQL.

---

## Repository Structure (Clean & Compact)

```
costpilot/
├── terraform/                   # Clean HCL configuration & tfvars template
│   ├── main.tf                  # Provider, backend, variables, resources & outputs
│   └── terraform.tfvars.example
├── database/                    # PostgreSQL & Azure Data Studio DDL + seed
│   ├── schema.sql               # Accounts, scans, findings, recommendations, audit_log
│   └── seed.sql                 # Historical audit & savings dataset
├── scanner/                     # Read-only AWS waste scanner (EC2, EBS, EIP)
├── agent/                       # Bedrock/Gemini verdict parser, guardrails & HCL fixer
├── k8s/                         # Multi-document CronJob manifests & secret template
│   ├── manifests.yaml
│   └── secrets.example.yaml
├── .github/workflows/           # Unified plan, apply & DB sync GitHub Actions workflow
│   └── terraform-cicd.yml
├── dashboard/                   # Production-ready Next.js 14 dashboard (Vercel)
│   ├── app/                     # App Router routes + Gmail reset API handler
│   ├── components/              # Modular UI (Onboarding, Cards, Charts, Tables, Modals)
│   └── lib/                     # DB pool, types, demo fallback & utilities
├── scripts/                     # Cluster bootstrap & automatic GitHub sync script
├── docker-compose.yml           # Local PostgreSQL, scanner, and agent stack
├── .env.example                 # Environment variable template (AWS, DB, Gmail, Vercel)
└── README.md
```

---

## Dashboard Capabilities

- **Production Multi-Tenant Onboarding**: Visitors land on a guest welcome gate (no pre-populated dummy data). After signing in, users connect their own AWS account (`IAM Role` or `Access Keys`), select an AI engine (**Amazon Bedrock** or **Google Gemini API**), and verify their **Azure Data Studio** database connection before data populates (with an optional Sandbox exploration toggle).
- **Direct Social & Email Authentication (`/login` & `/reset-password`)**: Supports **Continue with Google**, **Continue with GitHub**, Work Email Sign In / Sign Up, and a full **Forgot Password** flow that sends password reset links through Google Mail (`/api/auth/send-reset-email`).
- **Well-Architected & Trusted Advisor Studio (`/architecture`)**: Compares legacy anti-patterns against a Graviton3 / Aurora Serverless v2 / CloudFront architecture (**-58.5% monthly budget reduction** with **+240% throughput**) plus copy-ready HCL.
- **Remediation Pipeline (`/pull-requests` & `/audit-log`)**: Inspect CloudWatch telemetry, guardrail checks, HCL diffs, `terraform plan` output, and simulate GitOps merges.

---

## Quick Start

### 1. Configure Environment
```bash
cp .env.example .env
cp .env.example dashboard/.env.local
```

### 2. Run the Next.js Dashboard Locally
```bash
cd dashboard
npm install
npm run dev
# Open http://localhost:3000
```

### 3. Run Python Tests & Verify Terraform
```bash
cd scanner && PYTHONPATH=. python3 -m unittest discover -s tests -p 'test_*.py'
cd ../agent && PYTHONPATH=. python3 -m unittest discover -s tests -p 'test_*.py'
cd ../terraform && terraform fmt -check
```

### 4. Local Kubernetes (`kind`) & Teardown
```bash
./scripts/setup-kind.sh
# Tear down AWS demo resources cleanly anytime ($0 ongoing cost):
cd terraform && terraform destroy -auto-approve
```

---

## Automatic GitHub Sync

CostPilot is configured for frictionless GitHub updates:
- **Automatic Push on Commit (`.git/hooks/post-commit`)**: Every commit on `main` pushes immediately to `origin/main`.
- **One-Command / Live Watch Sync (`scripts/sync-github.sh`)**: Stage, commit, and push saved edits automatically:

```bash
# Watch for saved changes and auto-sync to GitHub every 15s:
./scripts/sync-github.sh --watch

# Or sync pending edits once immediately:
./scripts/sync-github.sh
```

---

## License

Licensed under the MIT License — see [LICENSE](LICENSE).
