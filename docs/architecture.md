# 🏛️ CostPilot: Technical Architecture & System Design

This document details the architectural decisions, component interactions, threat model, and state transitions of CostPilot.

---

## 1. System Overview

CostPilot is an autonomous cloud financial operations (FinOps) system designed to reconcile cloud waste with Infrastructure-as-Code (IaC) definitions.

Most cloud optimization tools either:
- Merely generate alerts (which engineering teams often ignore), or
- Execute direct destructive API calls (`aws ec2 terminate-instances`), causing state drift against Terraform and risking catastrophic production downtime.

CostPilot solves this through **GitOps-native Remediation**:

```
[AWS Infrastructure] ──(read-only)──► [K8s Scanner Pod] ──► [PostgreSQL]
                                                                  ▲
                                                                  │
[GitHub Pull Request] ◄── [Deterministic Fixer] ◄── [Bedrock LLM] ─┘
         │
    (human review)
         ▼
[GitHub Actions Apply] ──► [AWS Cleaned Up] & [DB Updated to Merged]
```

---

## 2. Component Design

### 2.1 Demo Cloud Infrastructure (`terraform/`)
- Provisioned in a dedicated sandbox AWS account or isolated region.
- Contains 3 categories of deliberate waste:
  1. **Idle EC2 Instances** (`t3.micro`): Run continuously with <5% CPU usage.
  2. **Unattached EBS Volumes** (`gp3`): 10GB, 20GB, and 50GB storage volumes in `available` state.
  3. **Unused Elastic IPs**: Allocated static public IPs with no associated ENI or instance.
- **The Bridge (`tf_address` Tag)**: Every resource is tagged with its Terraform address (e.g. `tf_address = "aws_instance.idle_1"`). This enables the remediation engine to deterministically map runtime AWS ARNs back to the exact `.tf` configuration block.
- **Protected Guardrail (`protected=true` Tag)**: To prove guardrail safety, an instance is tagged `protected = "true"` and configured with `lifecycle { prevent_destroy = true }`.

### 2.2 Scanner Subsystem (`scanner/`)
- Implemented in Python 3.11 with Boto3.
- Runs on a scheduled Kubernetes CronJob (`0 */6 * * *`).
- Uses read-only IAM permissions:
  - `ec2:DescribeInstances`
  - `ec2:DescribeVolumes`
  - `ec2:DescribeAddresses`
  - `cloudwatch:GetMetricStatistics`
  - `pricing:GetProducts`
- Emits structured JSON logs. Masking filters sanitize 12-digit AWS account IDs before persistence.
- Writes to PostgreSQL tables `scans` and `findings`.

### 2.3 PostgreSQL State Store (`database/`)
Four relational tables:
- **`scans`**: Records each execution run, start/end timestamps, scanner type, resources scanned, and findings count.
- **`findings`**: Records detected waste items, JSONB metrics (e.g. `{"avg_cpu": 1.2, "max_cpu": 4.8}`), estimated monthly cost, and `is_protected` status.
- **`recommendations`**: Stores the AI evaluation (`delete`, `resize`, `ignore`), risk level (`low`, `medium`, `high`), human-readable reasoning, and GitHub PR tracking.
- **`audit_log`**: Append-only log recording every automated decision and guardrail check.
- **Security**: The database configures two roles:
  - `costpilot`: Read/write access for scanner and agent jobs.
  - `costpilot_dashboard`: Read-only `SELECT` access for the public Vercel frontend.

### 2.4 AI Decision & Risk Engine (`agent/agent/bedrock_client.py`)
- Invokes Amazon Bedrock using `anthropic.claude-3-haiku-20240307-v1:0` via the AWS SDK.
- **Data Sanitization**: Before any payload is submitted to Bedrock, account IDs (`\d{12}`), internal ARNs, and IP addresses are masked.
- **Schema Validation**: Enforces strict JSON response:
  ```json
  {
    "action": "delete | resize | ignore",
    "risk_level": "low | medium | high",
    "reasoning": "string"
  }
  ```
- **Fallback Circuit Breaker**: If the LLM produces invalid JSON or deviates from the schema, a retry is attempted with a strict corrective system prompt. If the second attempt fails, it defaults safely to `{"action": "ignore", "risk_level": "high"}`.

### 2.5 Deterministic Terraform Fixer (`agent/agent/terraform_fixer.py`)
- **No Free-Form Code Generation**: The LLM is never allowed to generate Terraform code.
- Locates the block in `.tf` files using `re.compile(rf'^resource\s+"({res_type})"\s+"({res_name})"\s*\{{')`.
- For `delete`: Comments out the entire block with `# [CostPilot] Removed <address>` and UTC timestamps.
- For `resize`: Replaces the `instance_type` line with the target size.
- Runs `terraform fmt` to ensure standard HCL styling.
- Runs `terraform validate` in a subprocess. If validation fails, the modification is immediately reverted and an audit log error is created.
- Runs `terraform plan -no-color` to capture the diff.

### 2.6 Pull Request Automation (`agent/agent/github_pr.py`)
- Uses PyGithub to create an atomic branch: `costpilot/fix/{resource_type}/{short_id}`.
- Opens a PR against `main` with:
  - Issue summary & estimated monthly savings.
  - Bedrock risk assessment & reasoning.
  - Exact `terraform plan` stdout output.
  - Rollback instructions (`git revert`).
- **Deduplication**: Checks for existing open PRs labeled `costpilot` to prevent redundant PR storms.

### 2.7 CI/CD Apply Pipeline (`.github/workflows/`)
- **Plan Workflow**: Triggers on PR changes touching `terraform/**`. Runs `terraform validate` and `terraform plan`, posting the diff as an automated PR comment.
- **Apply Workflow**: Triggers on push to `main` (i.e. when a human merges the PR). Assumes a dedicated write role via GitHub OIDC and runs `terraform apply -auto-approve`.
- **Sync Workflow**: Automatically updates the `recommendations` table row to `pr_status = 'merged'`.

### 2.8 Public Liquid-Glass Dashboard (`dashboard/`)
- Built with Next.js 14 (App Router), Tailwind CSS, Lucide icons, and Recharts.
- Uses frosted glass UI with backdrop blur (`backdrop-filter: blur(24px)`), gradient lighting, and responsive tables.
- **Zero-AWS Mode**: Employs an intelligent fallback layer in `dashboard/lib/db.ts`. If the database is unreachable or AWS has been torn down, realistic historical demo data is displayed with all IDs masked.

---

## 3. Threat Model & Security Boundaries

| Threat | Mitigation |
|---|---|
| **Accidental deletion of production database or VPC** | Strict allow-list (`aws_instance`, `aws_ebs_volume`, `aws_eip`). All other resources are rejected by deterministic code. |
| **LLM prompt injection or hallucinated commands** | The LLM does not execute commands and does not write code. It returns an enum (`delete | resize | ignore`). |
| **AWS credential compromise via scanner/agent** | Containers are granted **read-only** IAM permissions. They have zero permission to delete AWS resources. Write access is restricted exclusively to GitHub Actions via OIDC. |
| **Secret leakage in public dashboard** | Dashboard runs on read-only PostgreSQL role. All resource IDs and ARNs are masked before rendering. |
| **Runaway PR spam** | `MAX_PRS_PER_RUN` caps PR creations (default 5). Deduplication skips resources with existing open PRs. |
