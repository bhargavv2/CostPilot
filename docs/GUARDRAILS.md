# 🛡️ CostPilot Safety Guardrails Specification

This document provides a comprehensive breakdown of the safety rules, boundary enforcement mechanisms, and risk mitigations embedded in CostPilot.

---

## 1. Safety Philosophy

> **"Never trust an LLM prompt to protect production infrastructure."**

In CostPilot, system prompts are used solely to guide the LLM's analytical tone. **All safety enforcement occurs in deterministic Python code** that executes after the LLM responds and before any file is touched.

```
                    ┌───────────────────────────┐
                    │  Bedrock AI Analysis      │
                    │  (Produces Recommendation)│
                    └─────────────┬─────────────┘
                                  │
                                  ▼
                    ┌───────────────────────────┐
                    │  Deterministic Guardrails │ ──► Violations rejected
                    │  (agent/guardrails.py)    │     Logged to audit_log
                    └─────────────┬─────────────┘     Status: ignored
                                  │
                                  ▼ Passed
                    ┌───────────────────────────┐
                    │  Deterministic Fixer      │
                    │  (HCL Regex + Format)     │
                    └─────────────┬─────────────┘
                                  │
                                  ▼
                    ┌───────────────────────────┐
                    │  Terraform Validate & Plan│ ──► Syntax / Ref errors
                    └─────────────┬─────────────┘     immediately reverted
                                  │
                                  ▼ Passed
                    ┌───────────────────────────┐
                    │  Open GitHub Pull Request │
                    │  (Requires Human Merge)   │
                    └───────────────────────────┘
```

---

## 2. Guardrail Rules Matrix

| Rule Name | Implementation File | Logic | Failure Action |
|---|---|---|---|
| **Protected Resource Gate** | `agent/agent/guardrails.py` | If `finding['is_protected'] == True` and action is `delete` | **Block action**; log to `audit_log`; mark finding as `ignored`. |
| **Active Workload Gate** | `agent/agent/guardrails.py` | If average CPU > `ACTIVITY_CPU_THRESHOLD` (10.0%) and action is `delete` | **Block action**; prevent terminating active instances. |
| **Resource Allow-List** | `agent/agent/guardrails.py` | Only `aws_instance`, `aws_ebs_volume`, and `aws_eip` are permitted | **Block action**; any other resource is rejected immediately. |
| **Forbidden Infrastructure Gate** | `agent/agent/guardrails.py` | Rejects prefixes: `aws_iam`, `aws_secretsmanager`, `aws_s3_bucket`, `aws_dynamodb_table`, `aws_security_group` | **Block action**; prevents touching IAM, secrets, or state backends. |
| **High-Risk Downgrade** | `agent/agent/guardrails.py` | If Bedrock flags `risk_level == "high"` | Downgrade action to `ignore`. |
| **Duplicate PR Gate** | `agent/agent/github_pr.py` | Queries GitHub for open PRs labeled `costpilot` matching resource ID | Skip PR creation; prevents duplicate spam. |
| **Rate Limit Gate** | `agent/agent/main.py` | Tracks `prs_opened`; stops processing when reaching `MAX_PRS_PER_RUN` (default 5) | Halts further PR generation for that run. |
| **Syntax Validation Gate** | `agent/agent/terraform_fixer.py` | Executes `terraform validate`. If return code != 0, reverts file edit | Rollback edit; log syntax error. |

---

## 3. What CostPilot Will NEVER Do

To ensure zero risk when running in any cloud environment:
1. **Never writes to AWS directly**: The agent container has no `ec2:TerminateInstances`, `ec2:DeleteVolume`, or `ec2:ReleaseAddress` IAM permissions.
2. **Never modifies IAM roles or policies**: Identity management is excluded by hardcoded prefix checks.
3. **Never touches S3 buckets or DynamoDB tables**: State storage backends and locking tables are immune.
4. **Never alters Security Groups or VPC Routing**: Network isolation and perimeter controls are untouched.
5. **Never merges its own pull requests**: Only a human with repository write permissions can merge changes.

---

## 4. Sensitive Data Sanitization (Redaction)

Before findings are submitted to Amazon Bedrock, `agent/agent/bedrock_client.py` strips all sensitive identifiers:

```python
# AWS Account IDs (12 digits) -> Mask first 8 digits
"123456789012" -> "********9012"

# ARNs -> Retain service and resource type only
"arn:aws:ec2:us-east-1:123456789012:instance/i-0abc123" -> "arn:aws:ec2:***:***:[instance-type]"

# IPv4 Addresses -> Completely masked
"54.210.12.34" -> "***.***.***.***"
```

---

## 5. Rollback Mechanisms

Because every change is governed by Git and Terraform:
- **Prior to PR Merge**: The reviewer can simply close the PR or push a commit to the branch.
- **After PR Merge**: Rolling back is as simple as running:
  ```bash
  git revert <merge-commit-hash>
  git push origin main
  ```
  GitHub Actions will automatically run `terraform apply`, reprovisioning the resource with its original configuration.
