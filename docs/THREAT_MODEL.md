# CostPilot Threat Model & Security Controls

## 1. Trust Boundaries & Assets

- **High-Value Assets:** Tenant AWS Role ARNs (`accounts.role_arn_encrypted`), user credentials (`users.password_hash`), NextAuth signing secret, reset token HMACs, Terraform repositories & state locks, multi-tenant financial/inventory telemetry (`findings`, `scans`, `audit_log`).
- **Trust Boundaries:**
  1. Public Internet -> Next.js Edge Middleware (`rate-limit.ts`, security headers).
  2. Client Browser -> Next.js API Route Handlers (`requireApiSession()` NextAuth JWE verification + RBAC).
  3. Next.js Server -> External Upstreams (AWS STS/EC2/RDS/CW/CE/Bedrock, Google Gemini, GitHub REST API, Redis REST).
  4. Next.js / Scanner / Agent -> PostgreSQL (`pg` + TLS + `statement_timeout: 8000ms`).
  5. Agent PR Automation -> Terraform Workspace + `hclwrite` AST Engine.

---

## 2. STRIDE Threat Matrix & Mitigations

| Category | Threat Vector | Mitigation Implemented & Verified |
|---|---|---|
| **Spoofing** | Forged JWT sessions, expired session reuse, or cross-tenant reset links | Signed NextAuth JWE cookies (8h `maxAge`), server-side `getServerSession(authOptions)` check on all APIs; HMAC reset tokens bound to `email`, `exp`, and single-use `jti`. |
| **Tampering** | SQL injection, HCL injection (`local-exec` / interpolation), ciphertext malleability | 100% parameterized queries; regex & AST validation (`verifyTerraformSecurity` + Go `hclwrite`); authenticated AES-256-GCM encryption (`enc:v1:iv:tag:ct`) for stored Role ARNs. |
| **Repudiation** | Unattributed cost changes or silent guardrails bypass | Immutable transactional `audit_log` recording actor (`email + role`), resource ID, dependency graph `proof_sha256`, and guardrail outcome. |
| **Information Disclosure** | Cross-tenant DB reads, PII/credentials sent to LLMs, SSRF via DB URI | `db.ts` filters all live queries by `owner_email`; `redactChatbotText` & `redact_value` strip 12-digit account IDs, ARNs, IPs, `AKIA...` keys; `validatePostgresUrl` blocks link-local `169.254.169.254` SSRF and enforces TLS on managed Postgres. |
| **Denial of Service** | Brute-force login, API flood, Slow/hung upstream cascading failure | Distributed Redis Lua rate limiting (`auth_strict=10/m`, `compute_api=20/m`, `chat_ai=30/m`) with bounded 10k LRU memory fallback; 5-attempt/15m lockout; per-service circuit breakers + timeouts + full jitter backoff. |
| **Elevation of Privilege** | `viewer` proposing Terraform PRs, deleting `protected=true` DBs, reset token replay | `requireApiSession({ requireWrite: true })` enforces HTTP `403` for `viewer`; `protected=true` / `prevent_destroy` + 90-day Dependency Graph proof block destructive plans; single-use `used_reset_tokens` + in-memory `jti` store returns HTTP `409` on replay. |

---

## 3. Dependency Vulnerability, Secret Scan & Dynamic Scanner Status

### Executed Locally
- **Secret Scan (`git ls-files`, 99 tracked files):** **0 real secret hits** (2 synthetic placeholders matched pattern checks in test fixture `agent/tests/test_agent.py` and template `k8s/secrets.example.yaml`).
- **Auth / RBAC / Replay Live HTTP Probes (`scripts/benchmark-audit.sh`):** **8/8 passed** (unauthenticated `401`, expired JWT `401`, tampered JWT `401`, `viewer` RBAC `403`, `finops_lead` `200`, reset replay `409`).
- **Dependency Audit (`npm audit --json` in `dashboard/`):**
  - **Baseline:** `11` vulnerabilities (`2 critical, 7 high, 2 moderate`).
  - **After `npm audit fix` (non-breaking):** `8` vulnerabilities remain (`1 critical, 6 high, 1 moderate`), tied to major-version upstream upgrades (`next@16.5.3`, `nodemailer@11.4.1`, `eslint-config-next@16.5.3`) intentionally deferred to avoid breaking Next 14 / React 18 compatibility without full regression testing. Note that Nodemailer address parser exposure in `/api/auth/send-reset-email` is mitigated at input ingress via strict `isValidEmail()` validation.

### Explicitly Blocked Scanners (Unavailable in Local Environment)
- **OWASP ZAP (`zap` / `zaproxy`):** Binary not installed; Docker daemon not running.
- **Trivy (`trivy`):** Binary not installed; container/IaC CVE scan blocked locally.
- **`pip-audit` & `gitleaks`:** Binaries not installed locally.

---

## 4. Pricing & Recommendation Safeguards (Item 12)

- Pricing rates in [aws-pricing.ts](file:///Users/bhargav_29/Downloads/costpilot/dashboard/lib/aws-pricing.ts) assume **US-East-1 Linux On-Demand** (`730 hrs/month`), baseline `gp2` (`$0.10/GB`) vs `gp3` (`$0.08/GB`), `io2` (`$0.125/GB`), unassociated EIP (`$0.005/hr = $3.65/mo` reported at `$3.60/mo` 720h convention in analyzer), NAT Gateway base `$32.85/mo` (`$0.045/hr`), and RDS `1.45x` EC2 compute multiplier doubled for Multi-AZ.
- **Limitations:** Rates do not auto-discount Reserved Instances, Savings Plans, regional price deltas outside US-East-1, or GP3 provisioned IOPS/throughput add-ons above baseline 3,000 IOPS / 125 MB/s.
- **Live AWS Validation Status:** Read-only validation against configured AWS IAM account `070372662332` (`user/user1`) was **explicitly blocked** by an AWS Organizations Service Control Policy (`arn:aws:organizations::112188881086:policy/o-51bxt3upjo/service_control_policy/p-6xrxdzkf`) returning `UnauthorizedOperation` on `ec2:DescribeInstances`.
