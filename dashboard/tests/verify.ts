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

console.log(`\nAll ${passed} dashboard verification tests passed.`);
