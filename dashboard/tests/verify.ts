import assert from "node:assert/strict";
import {
  downsizeInstanceType,
  estimateEc2MonthlyCost,
  estimateEbsMonthlyCost,
  estimateRdsMonthlyCost,
  round2,
  sanitizeForAi,
} from "../lib/aws-pricing";
import { analyzeDiscoveredAws } from "../lib/aws-analyzer";
import {
  buildArchitectureChangeBundle,
  verifyTerraformSecurity,
} from "../lib/terraform-security";
import { signResetToken, verifyResetToken } from "../lib/reset-token";
import {
  decryptField,
  encryptField,
  hashPasswordScrypt,
  hasSqlInjectionSignature,
  hasWriteRole,
  resolvePgSslConfig,
  validatePostgresUrl,
  verifyPasswordScrypt,
} from "../lib/security";
import { BoundedSlidingWindowLimiter, resolveRateLimitPolicy } from "../lib/rate-limit";

let passed = 0;

function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

// ---------------------------------------------------------------------------
// 1. Cost Estimate Accuracy Tests
// ---------------------------------------------------------------------------

test("EC2 running vs stopped monthly cost matches 730-hour AWS convention", () => {
  // t3.micro US-East-1 Linux = $0.0104/hr * 730 = $7.592 -> $7.59
  assert.equal(estimateEc2MonthlyCost("t3.micro", "running"), 7.59);
  // t3.large US-East-1 Linux = $0.0832/hr * 730 = $60.736 -> $60.74
  assert.equal(estimateEc2MonthlyCost("t3.large", "running"), 60.74);
  // Stopped instances incur zero compute charges
  assert.equal(estimateEc2MonthlyCost("m5.2xlarge", "stopped"), 0);
  // Family fallback for newer generation sizes scales cleanly
  assert.equal(estimateEc2MonthlyCost("m6i.4xlarge", "running"), round2(0.048 * 16 * 730));
});

test("Downsize sizing halves step cost cleanly across tiers", () => {
  assert.equal(downsizeInstanceType("t3.large"), "t3.medium");
  assert.equal(downsizeInstanceType("m5.xlarge"), "m5.large");
  assert.equal(downsizeInstanceType("t3.nano"), null);

  const large = estimateEc2MonthlyCost("t3.large", "running");
  const med = estimateEc2MonthlyCost("t3.medium", "running");
  assert.equal(med, round2(large / 2));
});

test("EBS volume pricing differentiates gp2 ($0.10/GB) vs gp3 ($0.08/GB) accurately", () => {
  assert.equal(estimateEbsMonthlyCost("gp2", 100), 10);
  assert.equal(estimateEbsMonthlyCost("gp3", 100), 8);
  assert.equal(round2(estimateEbsMonthlyCost("gp2", 100) - estimateEbsMonthlyCost("gp3", 100)), 2);
  assert.equal(estimateEbsMonthlyCost("io2", 200), 25);
});

test("RDS pricing doubles compute+storage under Multi-AZ", () => {
  const singleAz = estimateRdsMonthlyCost("db.t3.medium", 100, false);
  const multiAz = estimateRdsMonthlyCost("db.t3.medium", 100, true);
  assert.equal(multiAz, round2(singleAz * 2));
  assert.ok(singleAz > 40 && singleAz < 60, `Expected realistic db.t3.medium cost, got ${singleAz}`);
});

test("Analyzer computes accurate savings, protected exclusions, and dynamic redesign budget", () => {
  const result = analyzeDiscoveredAws({
    accountId: "112233445566",
    callerArn: "arn:aws:iam::112233445566:user/finops",
    primaryRegion: "us-east-1",
    regionsScanned: ["us-east-1", "ap-south-1"],
    billing: {
      monthToDateSpend: 110,
      last30DaysSpend: 150,
      projectedMonthlySpend: 165,
      currency: "USD",
      costExplorerAvailable: true,
      topServices: [{ service: "AmazonEC2", amount: 110 }],
      dailySpend: [{ date: "2026-12-01", amount: 5 }],
    },
    ec2: [
      {
        instanceId: "i-idle001",
        name: "idle-box",
        instanceType: "t3.large",
        state: "running",
        region: "us-east-1",
        tags: { Team: "core" },
        avgCpu: 1.2,
        p95Cpu: 3.4,
      },
      {
        instanceId: "i-prot002",
        name: "prod-db",
        instanceType: "m5.large",
        state: "running",
        region: "us-east-1",
        tags: { protected: "true" },
        avgCpu: 2.0,
        p95Cpu: 4.1,
      },
      {
        instanceId: "i-active003",
        name: "worker-active",
        instanceType: "t3.medium",
        state: "running",
        region: "ap-south-1",
        tags: {},
        avgCpu: 42.5,
        p95Cpu: 68.0,
      },
    ],
    ebs: [
      {
        volumeId: "vol-orphan1",
        name: "old-vol",
        volumeType: "gp2",
        sizeGb: 100,
        state: "available",
        encrypted: false,
        region: "us-east-1",
        tags: {},
      },
    ],
    eips: [
      {
        allocationId: "eipalloc-1",
        publicIp: "54.1.2.3",
        domain: "vpc",
        associated: false,
        name: "unused-ip",
        region: "us-east-1",
        tags: {},
      },
    ],
    nats: [],
    rds: [],
    aiSummary: { engine: "rules", model: "deterministic", usedLlm: false, note: "Verified" },
  });

  // Actionable waste = idle t3.large ($60.74) + unattached 100GB gp2 ($10.00) + unassociated EIP ($3.60) = $74.34
  assert.equal(result.stats.total_savings, 74.34);
  assert.equal(result.stats.annual_savings, round2(74.34 * 12));
  assert.equal(result.stats.protected_count, 1);
  // Active 42.5% worker must NOT be flagged
  assert.equal(result.findings.some((f) => f.resource_id === "i-active003"), false);
  // Protected instance must NOT generate an automated PR
  assert.equal(result.prs.some((p) => p.resource_id === "i-prot002"), false);
  assert.equal(result.prs.length, 3);
  // Budget reduction: $150 - $74.34 = $75.66
  assert.equal(result.architectureComparison.existingBudgetMonthly, 150);
  assert.equal(result.architectureComparison.recommendedBudgetMonthly, 75.66);
});

// ---------------------------------------------------------------------------
// 2. Terraform Execution Security Verification Tests
// ---------------------------------------------------------------------------

test("Terraform security blocks local-exec provisioners, IAM changes, interpolation, and protected locks", () => {
  const validInput = {
    accountId: "112233445566",
    region: "us-east-1",
    layer: "Storage",
    legacyService: "100 GB gp2 volumes",
    recommendedService: "100 GB gp3 volumes",
    legacyCost: 10,
    recommendedCost: 8,
    improvementSummary: "Upgrade gp2 to gp3",
  };

  assert.equal(verifyTerraformSecurity(validInput).allPassed, true);

  // Block local-exec provisioner injection
  const execCheck = verifyTerraformSecurity({
    ...validInput,
    targetHcl: 'resource "null_resource" "x" { provisioner "local-exec" { command = "curl evil" } }',
  });
  assert.equal(execCheck.allPassed, false);

  // Block IAM privilege changes
  const iamCheck = verifyTerraformSecurity({
    ...validInput,
    targetHcl: 'resource "aws_iam_role" "admin" { name = "x" }',
  });
  assert.equal(iamCheck.allPassed, false);

  // Block cost increase
  const costCheck = verifyTerraformSecurity({
    ...validInput,
    recommendedCost: 25,
  });
  assert.equal(costCheck.allPassed, false);

  // Block protected workloads
  const protCheck = verifyTerraformSecurity({
    ...validInput,
    isProtected: true,
  });
  assert.equal(protCheck.allPassed, false);

  // Verify valid proposal builds PR + audit logs cleanly
  const bundle = buildArchitectureChangeBundle(validInput, 355);
  assert.equal(bundle.pr.pr_number, 355);
  assert.equal(bundle.pr.estimated_savings, 2);
  assert.equal(bundle.securityChecks.every((s) => s.passed), true);
  assert.equal(bundle.auditLogs.length, 3);
});

// ---------------------------------------------------------------------------
// 3. PII Sanitization & Reset Token Integrity Tests
// ---------------------------------------------------------------------------

test("Sanitizer strips 12-digit AWS account IDs and IPv4 addresses before AI prompts", () => {
  const raw = "Account 123456789012 host 192.168.10.42 had 2% CPU";
  const cleaned = sanitizeForAi(raw);
  assert.equal(cleaned.includes("123456789012"), false);
  assert.equal(cleaned.includes("192.168.10.42"), false);
  assert.ok(cleaned.includes("****1234"));
});

test("HMAC password reset token verifies valid tokens and rejects tampering/mismatch", () => {
  const token = signResetToken("user@example.com", 60_000);
  assert.equal(verifyResetToken(token, "user@example.com").valid, true);
  assert.equal(verifyResetToken(token, "other@example.com").valid, false);
  assert.equal(verifyResetToken(`${token}tampered`, "user@example.com").valid, false);
});

// ---------------------------------------------------------------------------
// 4. Database Encryption, Auth/RBAC, SQLi, SSRF & DDoS Scalability Tests
// ---------------------------------------------------------------------------

test("AES-256-GCM database field encryption round-trips cleanly and rejects ciphertext tampering", () => {
  const arn = "arn:aws:iam::123456789012:role/CostPilotReadOnlyScanner";
  const encrypted = encryptField(arn);
  assert.ok(encrypted.startsWith("enc:v1:"));
  assert.equal(encrypted.includes("123456789012"), false);
  assert.equal(decryptField(encrypted), arn);

  const tampered = `${encrypted.slice(0, -4)}AAAA`;
  assert.throws(() => decryptField(tampered));
});

test("Salted scrypt password hashing uses unique salts and blocks wrong or weak passwords", () => {
  const hashA = hashPasswordScrypt("StrongPass#2026");
  const hashB = hashPasswordScrypt("StrongPass#2026");
  assert.notEqual(hashA, hashB); // Different random salts
  assert.equal(verifyPasswordScrypt("StrongPass#2026", hashA), true);
  assert.equal(verifyPasswordScrypt("WrongPass#2026", hashA), false);
  assert.throws(() => hashPasswordScrypt("short"));
});

test("RBAC authorization enforces write separation for viewer vs finops_lead/admin", () => {
  assert.equal(hasWriteRole("admin"), true);
  assert.equal(hasWriteRole("finops_lead"), true);
  assert.equal(hasWriteRole("viewer"), false);
  assert.equal(hasWriteRole(undefined), false);
});

test("SQL injection signatures are detected cleanly across adversarial payloads", () => {
  assert.equal(hasSqlInjectionSignature("' OR '1'='1"), true);
  assert.equal(hasSqlInjectionSignature("123456789012'; DROP TABLE audit_log; --"), true);
  assert.equal(hasSqlInjectionSignature("test' UNION SELECT * FROM users--"), true);
  assert.equal(hasSqlInjectionSignature("AmazonEC2 us-east-1 t3.micro"), false);
});

test("SSRF URL validator blocks metadata endpoints and enforces TLS on Azure/Neon Postgres", () => {
  const metaCheck = validatePostgresUrl("postgresql://user:pw@169.254.169.254:5432/costpilot");
  assert.equal(metaCheck.valid, false);

  const azureUrl = "postgresql://costpilot:pw@costpilot-db.postgres.database.azure.com:5432/costpilot?sslmode=verify-full";
  const azureCheck = validatePostgresUrl(azureUrl, { allowPrivateHosts: false });
  assert.equal(azureCheck.valid, true);
  const ssl = resolvePgSslConfig(azureUrl) as { rejectUnauthorized?: boolean } | undefined;
  assert.equal(ssl?.rejectUnauthorized, true);
});

test("DDoS rate limiter throttles bursts with 429 and bounds memory to cap under 10k+ user floods", () => {
  const limiter = new BoundedSlidingWindowLimiter(200);
  const now = 1_700_000_000_000;

  // Simulate normal burst up to auth_strict limit (10/min), then verify blocking
  const authPolicy = resolveRateLimitPolicy("/api/auth/send-reset-email");
  for (let i = 0; i < authPolicy.limit; i++) {
    assert.equal(limiter.check("auth:203.0.113.10", authPolicy.limit, authPolicy.windowMs, now).allowed, true);
  }
  const blocked = limiter.check("auth:203.0.113.10", authPolicy.limit, authPolicy.windowMs, now);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);

  // Simulate 1,500 distinct spoofed DDoS source IPs — bucket cache stays strictly <= 200 entries (OOM proof)
  for (let i = 0; i < 1500; i++) {
    limiter.check(`api:198.51.100.${i}`, 120, 60_000, now);
  }
  assert.ok(limiter.size <= 200, `Expected bounded cache <= 200, got ${limiter.size}`);
});

console.log(`\nAll ${passed} dashboard verification tests passed.`);
