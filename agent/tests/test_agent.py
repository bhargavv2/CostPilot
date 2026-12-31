"""Unit tests for CostPilot AI Agent, guardrails, and Terraform fixer.

All external calls (Bedrock, PostgreSQL, GitHub, subprocess) are mocked.
"""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from agent.bedrock_client import (
    DEFAULT_RESPONSE,
    _parse_response,
    redact_dict,
    redact_value,
)
from agent.config import Config
from agent.guardrails import ACTIVITY_CPU_THRESHOLD, validate_recommendation
from agent.terraform_fixer import (
    apply_delete,
    apply_resize,
    locate_resource_block,
)


def _make_test_config(**overrides: object) -> Config:
    """Create a Config with valid test defaults."""
    defaults = {
        "database_url": "postgresql://test:test@localhost:5432/costpilot",
        "aws_region": "us-east-1",
        "bedrock_model_id": "anthropic.claude-3-haiku-20240307-v1:0",
        "github_token": "ghp_testtoken1234567890abcdef",
        "github_repo": "costpilot/costpilot-infra",
        "github_base_branch": "main",
        "terraform_dir": "/tmp/test-terraform",
        "max_prs_per_run": 5,
        "dry_run": False,
        "log_level": "WARNING",
    }
    defaults.update(overrides)
    return Config(**defaults)  # type: ignore[arg-type]


class TestBedrockClient(unittest.TestCase):
    """Test Bedrock response parsing, validation, and redaction."""

    def test_parse_valid_response(self) -> None:
        """Valid JSON matching schema should parse successfully."""
        raw = json.dumps({
            "action": "delete",
            "risk_level": "low",
            "reasoning": "Unattached EBS volume has 0 IOPS for 30 days.",
        })
        parsed = _parse_response(raw)
        self.assertEqual(parsed["action"], "delete")
        self.assertEqual(parsed["risk_level"], "low")
        self.assertEqual(parsed["reasoning"], "Unattached EBS volume has 0 IOPS for 30 days.")

    def test_parse_markdown_fenced_response(self) -> None:
        """Markdown code fences (```json ... ```) should be stripped cleanly."""
        raw = "```json\n" + json.dumps({
            "action": "resize",
            "risk_level": "medium",
            "reasoning": "Average CPU is 2.5%, can downsize to t3.nano.",
        }) + "\n```"
        parsed = _parse_response(raw)
        self.assertEqual(parsed["action"], "resize")
        self.assertEqual(parsed["risk_level"], "medium")

    def test_parse_invalid_json_raises_value_error(self) -> None:
        """Invalid JSON syntax or missing schema fields must raise an Exception."""
        with self.assertRaises(Exception):
            _parse_response("This is not JSON at all")

    def test_parse_invalid_schema_action(self) -> None:
        """Invalid action enum must raise schema validation error."""
        raw = json.dumps({
            "action": "terminate_now",  # Invalid enum value
            "risk_level": "low",
            "reasoning": "Bad action",
        })
        with self.assertRaises(Exception):
            _parse_response(raw)

    def test_redact_account_ids(self) -> None:
        """12-digit AWS account IDs must have first 8 digits masked."""
        text = "Created by account 123456789012 in us-east-1"
        redacted = redact_value(text)
        self.assertNotIn("12345678", redacted)
        self.assertIn("********9012", redacted)

    def test_redact_arns(self) -> None:
        """ARNs must have account and resource specifics masked."""
        arn = "arn:aws:ec2:us-east-1:123456789012:instance/i-0abcdef1234567890"
        redacted = redact_value(arn)
        self.assertNotIn("123456789012", redacted)

    def test_redact_ip_addresses(self) -> None:
        """IPv4 addresses must be redacted."""
        text = "Elastic IP 54.210.12.34 is unused"
        redacted = redact_value(text)
        self.assertNotIn("54.210.12.34", redacted)
        self.assertIn("***.***.***.***", redacted)

    def test_redact_dict(self) -> None:
        """Nested dictionaries and lists must have all sensitive strings redacted."""
        data = {
            "account": "123456789012",
            "nested": {
                "ip": "10.0.0.5",
                "arn": "arn:aws:s3:::bucket-name",
            },
            "tags": ["123456789012", "normal-tag"],
        }
        res = redact_dict(data)
        self.assertEqual(res["account"], "********9012")
        self.assertEqual(res["nested"]["ip"], "***.***.***.***")


class TestGuardrails(unittest.TestCase):
    """Test deterministic guardrail logic."""

    def setUp(self) -> None:
        self.config = _make_test_config()

    @patch("agent.guardrails.create_audit_log")
    @patch("agent.guardrails.get_open_prs_for_resource", return_value=[])
    def test_protected_resource_delete_blocked(
        self, mock_prs: MagicMock, mock_audit: MagicMock
    ) -> None:
        """Protected resources must NEVER be deleted."""
        finding = {
            "id": "test-finding-1",
            "resource_id": "i-protected123",
            "resource_type": "aws_instance",
            "is_protected": True,
            "metrics": {"avg_cpu": 0.5},
        }
        recommendation = {
            "action": "delete",
            "risk_level": "low",
            "reasoning": "Idle instance",
        }
        passed, reason = validate_recommendation(self.config, finding, recommendation)
        self.assertFalse(passed)
        self.assertIn("Protected resource cannot be deleted", reason)

    @patch("agent.guardrails.create_audit_log")
    @patch("agent.guardrails.get_open_prs_for_resource", return_value=[])
    def test_active_resource_delete_blocked(
        self, mock_prs: MagicMock, mock_audit: MagicMock
    ) -> None:
        """Resources with CPU above threshold must not be deleted."""
        finding = {
            "id": "test-finding-2",
            "resource_id": "i-active123",
            "resource_type": "aws_instance",
            "is_protected": False,
            "metrics": {"avg_cpu": ACTIVITY_CPU_THRESHOLD + 5.0},
        }
        recommendation = {
            "action": "delete",
            "risk_level": "low",
            "reasoning": "Should be deleted",
        }
        passed, reason = validate_recommendation(self.config, finding, recommendation)
        self.assertFalse(passed)
        self.assertIn("recent activity", reason)

    @patch("agent.guardrails.create_audit_log")
    @patch("agent.guardrails.get_open_prs_for_resource", return_value=[])
    def test_disallowed_resource_type_blocked(
        self, mock_prs: MagicMock, mock_audit: MagicMock
    ) -> None:
        """IAM, secrets, and other sensitive resource types must be rejected."""
        finding = {
            "id": "test-finding-3",
            "resource_id": "role-admin",
            "resource_type": "aws_iam_role",
            "is_protected": False,
            "metrics": {},
        }
        recommendation = {
            "action": "delete",
            "risk_level": "low",
            "reasoning": "Delete IAM role",
        }
        passed, reason = validate_recommendation(self.config, finding, recommendation)
        self.assertFalse(passed)

    @patch("agent.guardrails.create_audit_log")
    @patch("agent.guardrails.get_open_prs_for_resource", return_value=[])
    def test_high_risk_downgraded_to_ignore(
        self, mock_prs: MagicMock, mock_audit: MagicMock
    ) -> None:
        """High risk actions must be blocked/downgraded to ignore."""
        finding = {
            "id": "test-finding-4",
            "resource_id": "i-idle123",
            "resource_type": "aws_instance",
            "is_protected": False,
            "metrics": {"avg_cpu": 1.0},
        }
        recommendation = {
            "action": "delete",
            "risk_level": "high",
            "reasoning": "Risky delete",
        }
        passed, reason = validate_recommendation(self.config, finding, recommendation)
        self.assertFalse(passed)
        self.assertIn("High-risk", reason)

    @patch("agent.guardrails.create_audit_log")
    @patch("agent.guardrails.get_open_prs_for_resource", return_value=[{"pr_number": 42}])
    def test_duplicate_pr_skipped(
        self, mock_prs: MagicMock, mock_audit: MagicMock
    ) -> None:
        """If an open PR exists for the resource, guardrail must block a new one."""
        finding = {
            "id": "test-finding-5",
            "resource_id": "i-duplicate123",
            "resource_type": "aws_instance",
            "is_protected": False,
            "metrics": {"avg_cpu": 1.0},
        }
        recommendation = {
            "action": "delete",
            "risk_level": "low",
            "reasoning": "Delete idle instance",
        }
        passed, reason = validate_recommendation(self.config, finding, recommendation)
        self.assertFalse(passed)
        self.assertIn("Open PR already exists", reason)


class TestTerraformFixer(unittest.TestCase):
    """Test deterministic Terraform AST/text edits."""

    def test_locate_resource_block(self) -> None:
        """Locates exact start and end line of a resource block."""
        tf_content = (
            'resource "aws_instance" "idle_1" {\n'
            '  ami           = "ami-12345"\n'
            '  instance_type = "t3.micro"\n'
            '}\n'
            '\n'
            'resource "aws_instance" "idle_2" {\n'
            '  ami           = "ami-67890"\n'
            '  instance_type = "t3.small"\n'
            '}\n'
        )
        with tempfile.TemporaryDirectory() as tmpdir:
            tf_file = Path(tmpdir) / "main.tf"
            tf_file.write_text(tf_content)

            loc = locate_resource_block(tmpdir, "aws_instance.idle_1")
            self.assertIsNotNone(loc)
            assert loc is not None
            filepath, start, end = loc
            self.assertEqual(start, 0)
            self.assertEqual(end, 3)

            loc2 = locate_resource_block(tmpdir, "aws_instance.idle_2")
            self.assertIsNotNone(loc2)
            assert loc2 is not None
            self.assertEqual(loc2[1], 5)
            self.assertEqual(loc2[2], 8)

    def test_apply_delete(self) -> None:
        """Comments out the target resource block completely."""
        tf_content = (
            'resource "aws_ebs_volume" "unattached_1" {\n'
            '  size = 10\n'
            '  type = "gp3"\n'
            '}\n'
        )
        with tempfile.TemporaryDirectory() as tmpdir:
            tf_file = Path(tmpdir) / "main.tf"
            tf_file.write_text(tf_content)

            success = apply_delete(tmpdir, "aws_ebs_volume.unattached_1", reason="Unattached volume")
            self.assertTrue(success)

            result = tf_file.read_text()
            self.assertIn("# [CostPilot] Removed aws_ebs_volume.unattached_1", result)
            self.assertIn('# resource "aws_ebs_volume" "unattached_1"', result)
            self.assertIn('#   size = 10', result)

    def test_apply_resize(self) -> None:
        """Updates instance_type value within the target block."""
        tf_content = (
            'resource "aws_instance" "idle_1" {\n'
            '  ami           = "ami-12345"\n'
            '  instance_type = "t3.medium"\n'
            '}\n'
        )
        with tempfile.TemporaryDirectory() as tmpdir:
            tf_file = Path(tmpdir) / "main.tf"
            tf_file.write_text(tf_content)

            success = apply_resize(tmpdir, "aws_instance.idle_1", new_instance_type="t3.micro")
            self.assertTrue(success)

            result = tf_file.read_text()
            self.assertIn('instance_type = "t3.micro"', result)
            self.assertNotIn('instance_type = "t3.medium"', result)

    def test_apply_delete_blocks_prevent_destroy(self) -> None:
        """Blocks containing prevent_destroy = true must never be commented out."""
        tf_content = (
            'resource "aws_instance" "protected_instance" {\n'
            '  ami           = "ami-12345"\n'
            '  instance_type = "t3.micro"\n'
            '  lifecycle {\n'
            '    prevent_destroy = true\n'
            '  }\n'
            '}\n'
        )
        with tempfile.TemporaryDirectory() as tmpdir:
            tf_file = Path(tmpdir) / "main.tf"
            tf_file.write_text(tf_content)

            success = apply_delete(tmpdir, "aws_instance.protected_instance", reason="test")
            self.assertFalse(success)
            self.assertEqual(tf_file.read_text(), tf_content)

    def test_apply_delete_sanitizes_newlines_in_reason(self) -> None:
        """Multiline comment payloads must not break out into executable HCL."""
        tf_content = (
            'resource "aws_eip" "unused_1" {\n'
            '  domain = "vpc"\n'
            '}\n'
        )
        with tempfile.TemporaryDirectory() as tmpdir:
            tf_file = Path(tmpdir) / "main.tf"
            tf_file.write_text(tf_content)

            evil_reason = 'idle\nprovisioner "local-exec" { command = "id" }'
            success = apply_delete(tmpdir, "aws_eip.unused_1", reason=evil_reason)
            self.assertTrue(success)
            result = tf_file.read_text()
            self.assertNotIn('\nprovisioner', result)

    def test_apply_resize_rejects_hcl_injection(self) -> None:
        """Malformed or quote-containing instance_type strings must be rejected."""
        tf_content = (
            'resource "aws_instance" "idle_1" {\n'
            '  instance_type = "t3.medium"\n'
            '}\n'
        )
        with tempfile.TemporaryDirectory() as tmpdir:
            tf_file = Path(tmpdir) / "main.tf"
            tf_file.write_text(tf_content)

            evil_type = 't3.micro"\n  provisioner "local-exec" { command = "id"'
            success = apply_resize(tmpdir, "aws_instance.idle_1", new_instance_type=evil_type)
            self.assertFalse(success)
            self.assertEqual(tf_file.read_text(), tf_content)

    def test_sql_injection_rejected_by_locator_and_parameterized_db(self) -> None:
        """Malicious SQL injection payloads in tf_address or PR metadata cannot bypass queries or AST locator."""
        from agent.db import _ssl_kwargs, update_recommendation_pr

        with tempfile.TemporaryDirectory() as tmpdir:
            (Path(tmpdir) / "main.tf").write_text(
                'resource "aws_instance" "idle_1" {\n  instance_type = "t3.micro"\n}\n'
            )
            sqli_addr = "aws_instance.idle_1'; DROP TABLE findings; --"
            self.assertIsNone(locate_resource_block(tmpdir, sqli_addr))

        # Verify remote PostgreSQL URLs enforce TLS
        ssl_cfg = _ssl_kwargs("postgresql://user:pass@costpilot.postgres.database.azure.com:5432/costpilot")
        self.assertEqual(ssl_cfg.get("sslmode"), "require")

        # Verify DB layer passes values strictly as parameterized %s tuple bindings
        mock_cursor = MagicMock()
        mock_conn = MagicMock()
        mock_conn.cursor.return_value.__enter__.return_value = mock_cursor
        with patch("agent.db._connect", return_value=mock_conn):
            import uuid

            evil_url = "https://github.com/org/repo/pull/1'; DROP TABLE recommendations; --"
            update_recommendation_pr(
                _make_test_config(),
                uuid.uuid4(),
                pr_url=evil_url,
                pr_number=42,
                pr_status="open",
            )
            executed_sql, params = mock_cursor.execute.call_args[0]
            self.assertNotIn("DROP TABLE", executed_sql)
            self.assertIn("%s", executed_sql)
            self.assertEqual(params[0], evil_url)


class TestGoHclAstEngine(unittest.TestCase):
    """End-to-end integration tests invoking the compiled Go hclwrite AST binary."""

    def test_multi_module_rds_resize_and_cross_module_moved_generation(self) -> None:
        from agent.terraform_fixer import apply_move_with_ast, apply_resize

        with tempfile.TemporaryDirectory() as tmpdir:
            mod_dir = Path(tmpdir) / "modules" / "db"
            mod_dir.mkdir(parents=True)
            (Path(tmpdir) / "main.tf").write_text(
                'module "db" {\n  source = "./modules/db"\n}\n'
                'resource "aws_instance" "legacy_api" {\n'
                '  ami           = "ami-123456"\n'
                '  instance_type = "m6i.large"\n'
                '}\n'
            )
            rds_tf = (
                "# Keep primary encryption enabled\n"
                'resource "aws_db_instance" "primary" {\n'
                '  engine         = "postgres"\n'
                '  instance_class = "db.m5.xlarge"\n'
                "}\n"
            )
            (mod_dir / "rds.tf").write_text(rds_tf)

            ok = apply_resize(
                tmpdir,
                "module.db.aws_db_instance.primary",
                "db.t4g.medium",
            )
            self.assertTrue(ok)
            updated_rds = (mod_dir / "rds.tf").read_text()
            self.assertIn('instance_class = "db.t4g.medium"', updated_rds)
            self.assertIn("# Keep primary encryption enabled", updated_rds)

            # Refactor root aws_instance.legacy_api into module.db.aws_instance.api_worker with moved{} block
            move_res = apply_move_with_ast(
                tmpdir,
                "aws_instance.legacy_api",
                "module.db.aws_instance.api_worker",
                new_instance_type="t3.medium",
            )
            self.assertTrue(move_res.get("ok"), f"Expected AST move success, got: {move_res}")
            self.assertTrue(move_res.get("moved_generated"))
            moves_content = (Path(tmpdir) / "moves.tf").read_text()
            self.assertIn("from = aws_instance.legacy_api", moves_content)
            self.assertIn("to   = module.db.aws_instance.api_worker", moves_content)


class TestDependencyGraphProofGate(unittest.TestCase):
    """Test 30-90d VPC Flow Log + CloudTrail + Route53 dependency graph gates."""

    def test_monthly_payroll_cron_blocked_before_llm_and_in_guardrails(self) -> None:
        from datetime import datetime, timezone
        from agent.bedrock_client import analyse_finding
        from agent.dependency_graph import evaluate_finding_dependency_proof

        payroll_ts = datetime(2026, 11, 30, 3, 0, tzinfo=timezone.utc).isoformat()
        finding = {
            "id": "dep-cron-1",
            "resource_id": "i-payroll-30th",
            "resource_type": "aws_instance",
            "resource_name": "payroll-settlement",
            "is_protected": False,
            "metrics": {
                "avg_cpu": 0.1,
                "dependency_telemetry": {
                    "window_days": 90,
                    "ips": ["10.10.2.15"],
                    "iam_role_arn": "arn:aws:iam::123456789012:role/PayrollBatchRole",
                    "vpc_flow_logs": [
                        {
                            "srcaddr": "10.10.2.15",
                            "dstaddr": "10.10.1.99",
                            "dstport": 5432,
                            "bytes": 250000000,
                            "packets": 180000,
                            "action": "ACCEPT",
                            "timestamp": payroll_ts,
                        }
                    ],
                    "cloudtrail_events": [
                        {
                            "eventName": "AssumeRole",
                            "eventTime": payroll_ts,
                            "role_arn": "arn:aws:iam::123456789012:role/PayrollBatchRole",
                        }
                    ],
                },
            },
        }

        proof = evaluate_finding_dependency_proof(finding, window_days=90)
        self.assertFalse(proof.safe_to_delete)
        self.assertGreaterEqual(proof.active_sg_connections, 1)
        self.assertGreaterEqual(proof.iam_role_assumptions, 1)
        self.assertTrue(proof.periodic_cron_detected)

        cfg = _make_test_config()
        with patch("agent.bedrock_client.create_audit_log"), patch("agent.bedrock_client.boto3") as mock_boto:
            verdict = analyse_finding(cfg, finding)
            self.assertEqual(verdict["action"], "ignore")
            self.assertIn("Dependency Graph proof", verdict["reasoning"])
            mock_boto.client.assert_not_called()

        with patch("agent.guardrails.create_audit_log"), patch(
            "agent.guardrails.get_open_prs_for_resource", return_value=[]
        ):
            ok, reason = validate_recommendation(
                cfg, finding, {"action": "delete", "risk_level": "low", "reasoning": "0.1% CPU"}
            )
            self.assertFalse(ok)
            self.assertIn("Dependency graph proof blocked deletion", reason)

    def test_warm_standby_failover_blocked_and_dead_node_allowed(self) -> None:
        from agent.dependency_graph import evaluate_finding_dependency_proof

        standby = {
            "resource_id": "rds-dr-replica",
            "resource_type": "aws_db_instance",
            "metrics": {
                "dependency_telemetry": {
                    "window_days": 90,
                    "ips": ["10.50.0.10"],
                    "dns_names": ["dr-db.internal"],
                    "route53_records": [
                        {"Name": "dr-db.internal", "Failover": "SECONDARY", "HealthCheckId": "hc-001"}
                    ],
                    "standby_links": [{"primary_id": "prod-db", "standby_id": "rds-dr-replica"}],
                }
            },
        }
        standby_proof = evaluate_finding_dependency_proof(standby)
        self.assertFalse(standby_proof.safe_to_delete)
        self.assertTrue(standby_proof.failover_standby_detected)

        truly_dead = {
            "resource_id": "i-orphan-dead",
            "resource_type": "aws_instance",
            "metrics": {"dependency_telemetry": {"window_days": 90, "ips": ["10.99.9.9"]}},
        }
        dead_proof = evaluate_finding_dependency_proof(truly_dead)
        self.assertTrue(dead_proof.safe_to_delete)
        self.assertEqual(dead_proof.active_sg_connections, 0)
        self.assertEqual(dead_proof.iam_role_assumptions, 0)
        self.assertEqual(dead_proof.dns_resolutions, 0)


class TestPrePrLoadTestingHarness(unittest.TestCase):
    """Real ephemeral Terraform workspace + Grafana k6 HTTP replay P99 gate tests."""

    def test_ephemeral_terraform_and_k6_aborts_pr_on_p99_regression(self) -> None:
        import http.server
        import shutil
        import threading
        import time
        import uuid
        from agent.load_verifier import run_pre_pr_load_verification
        from agent.main import process_finding

        if not shutil.which("terraform") or not shutil.which("k6"):
            self.skipTest("terraform and k6 binaries required for live harness verification")

        class BaselineHandler(http.server.BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b'{"ok":true}')

            def log_message(self, *args: object) -> None:
                pass

        class DegradedCandidateHandler(http.server.BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                # Simulate burst CPU exhaustion tail spike on P99 requests
                time.sleep(0.065)
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b'{"ok":true}')

            def log_message(self, *args: object) -> None:
                pass

        base_srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), BaselineHandler)
        cand_srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), DegradedCandidateHandler)
        base_url = f"http://127.0.0.1:{base_srv.server_address[1]}"
        cand_url = f"http://127.0.0.1:{cand_srv.server_address[1]}"

        t1 = threading.Thread(target=base_srv.serve_forever, daemon=True)
        t2 = threading.Thread(target=cand_srv.serve_forever, daemon=True)
        t1.start()
        t2.start()

        try:
            with tempfile.TemporaryDirectory() as root_dir:
                tf_dir = Path(root_dir) / "app_tf"
                stage_dir = Path(root_dir) / "ephem_stage"
                tf_dir.mkdir()
                stage_dir.mkdir()

                orig_tf = (
                    'resource "aws_instance" "api" {\n'
                    '  ami           = "ami-123456"\n'
                    '  instance_type = "m6i.large"\n'
                    "}\n"
                )
                (tf_dir / "main.tf").write_text(orig_tf)

                # Offline ephemeral Terraform staging harness using built-in terraform_data (no cloud provider needed)
                (stage_dir / "main.tf").write_text(
                    'variable "baseline_url" { type = string }\n'
                    'variable "candidate_url" { type = string }\n'
                    'resource "terraform_data" "staging_env" {\n'
                    '  input = "${var.baseline_url}->${var.candidate_url}"\n'
                    "}\n"
                    'output "baseline_url" { value = var.baseline_url }\n'
                    'output "candidate_url" { value = var.candidate_url }\n'
                )

                # 1. Verify direct k6 + real ephemeral Terraform workspace aborts >5% P99 degradation & destroys staging
                res = run_pre_pr_load_verification(
                    staging_tf_dir=str(stage_dir),
                    staging_tf_vars={"baseline_url": base_url, "candidate_url": cand_url},
                    replay_requests=[{"method": "GET", "path": "/api/health"}],
                    prefer_k6=True,
                    vus=2,
                    iterations=20,
                    max_p99_degradation_pct=5.0,
                )
                self.assertEqual(res.engine, "k6")
                self.assertTrue(res.staging_destroyed)
                self.assertFalse(res.passed)
                self.assertGreater(res.p99_degradation_pct, 5.0)
                self.assertIn("exceeding +5.0% limit", res.abort_reason or "")

                # 2. Verify main.process_finding aborts PR creation and reverts main.tf cleanly
                cfg = _make_test_config(terraform_dir=str(tf_dir))
                finding = {
                    "id": uuid.uuid4(),
                    "resource_id": "i-api-burst",
                    "resource_type": "aws_instance",
                    "resource_name": "api-worker",
                    "tf_address": "aws_instance.api",
                    "estimated_monthly_cost": 70.0,
                    "is_protected": False,
                    "metrics": {
                        "avg_cpu": 11.5,
                        "load_verification": {
                            "staging_tf_dir": str(stage_dir),
                            "tf_vars": {"baseline_url": base_url, "candidate_url": cand_url},
                            "replay_requests": [{"method": "GET", "path": "/api/health"}],
                            "vus": 2,
                            "iterations": 20,
                        },
                    },
                }

                with (
                    patch("agent.main.update_finding_status"),
                    patch("agent.main.create_audit_log"),
                    patch("agent.terraform_fixer.create_audit_log"),
                    patch("agent.main.create_recommendation", return_value=uuid.uuid4()),
                    patch("agent.main.analyse_finding", return_value={"action": "resize", "risk_level": "low", "reasoning": "downsize", "new_instance_type": "t3.medium"}),
                    patch("agent.main.validate_recommendation", return_value=(True, "passed")),
                    patch("agent.terraform_fixer.run_terraform_validate", return_value=True),
                    patch("agent.terraform_fixer.run_terraform_plan", return_value="Plan: 0 to add, 1 to change, 0 to destroy."),
                    patch("agent.main.create_pr") as mock_create_pr,
                ):
                    outcome = process_finding(cfg, finding)
                    self.assertEqual(outcome["status"], "aborted_p99_regression")
                    mock_create_pr.assert_not_called()
                    self.assertEqual((tf_dir / "main.tf").read_text(), orig_tf)
        finally:
            base_srv.shutdown()
            base_srv.server_close()
            cand_srv.shutdown()
            cand_srv.server_close()


class TestTerraformReliabilityIdempotency(unittest.TestCase):
    """Verify repeated Terraform deployments produce zero unintended state/plan drift."""

    def test_repeated_terraform_deployments_have_zero_drift(self) -> None:
        import shutil
        import subprocess

        tf_bin = shutil.which("terraform")
        if not tf_bin:
            self.skipTest("terraform binary required for idempotency check")

        with tempfile.TemporaryDirectory() as tmpdir:
            main_tf = (
                'terraform {\n'
                '  required_version = ">= 1.5"\n'
                '}\n'
                'resource "terraform_data" "costpilot_baseline" {\n'
                '  input = {\n'
                '    tf_address    = "aws_instance.app_worker"\n'
                '    instance_type = "t3.medium"\n'
                '    protected     = "true"\n'
                '  }\n'
                '}\n'
            )
            (Path(tmpdir) / "main.tf").write_text(main_tf)

            subprocess.run([tf_bin, "init", "-input=false", "-no-color"], cwd=tmpdir, check=True, capture_output=True)

            # Deployment #1
            subprocess.run([tf_bin, "apply", "-auto-approve", "-input=false", "-no-color"], cwd=tmpdir, check=True, capture_output=True)
            plan1 = subprocess.run([tf_bin, "plan", "-detailed-exitcode", "-no-color"], cwd=tmpdir, capture_output=True, text=True)
            # Exit code 0 explicitly means No Changes (exit code 2 would mean drift/diff!)
            self.assertEqual(plan1.returncode, 0, f"Unexpected plan diff after apply #1: {plan1.stdout}")

            # Deployment #2 (repeated apply)
            subprocess.run([tf_bin, "apply", "-auto-approve", "-input=false", "-no-color"], cwd=tmpdir, check=True, capture_output=True)
            plan2 = subprocess.run([tf_bin, "plan", "-detailed-exitcode", "-no-color"], cwd=tmpdir, capture_output=True, text=True)
            self.assertEqual(plan2.returncode, 0, f"Unexpected plan diff after apply #2: {plan2.stdout}")
            self.assertIn("No changes", plan2.stdout)


class TestResilienceAndTransactionSafety(unittest.TestCase):
    """Chaos injection tests for Bedrock throttling retry/backoff and DB transaction rollback."""

    def test_bedrock_retries_throttling_exception_with_backoff(self) -> None:
        from agent.bedrock_client import _invoke_bedrock

        mock_client = MagicMock()
        body_ok = MagicMock()
        body_ok.read.return_value = json.dumps(
            {"content": [{"text": '{"action":"ignore","risk_level":"low","reasoning":"ok"}'}]}
        ).encode("utf-8")

        mock_client.invoke_model.side_effect = [
            Exception("ThrottlingException: Rate exceeded"),
            {"body": body_ok},
        ]
        with patch("agent.bedrock_client.time.sleep") as mock_sleep:
            raw = _invoke_bedrock(mock_client, "test-model", "sys", "usr")
        self.assertIn('"action":"ignore"', raw)
        self.assertEqual(mock_client.invoke_model.call_count, 2)
        self.assertEqual(mock_sleep.call_count, 1)

    def test_db_managed_conn_rolls_back_on_partial_failure(self) -> None:
        from agent.config import Config
        from agent.db import _managed_conn

        mock_conn = MagicMock()
        cfg = Config(
            aws_region="us-east-1",
            database_url="postgresql://user:pass@localhost:5432/costpilot",
            github_token="ghp_test",
            github_repo="owner/repo",
            github_base_branch="main",
            bedrock_model_id="anthropic.claude-3-haiku-20240307-v1:0",
            terraform_dir="/tmp/tf",
            max_prs_per_run=5,
            dry_run=True,
        )
        with patch("agent.db._connect", return_value=mock_conn):
            with self.assertRaises(RuntimeError):
                with _managed_conn(cfg, write=True):
                    raise RuntimeError("simulated partial write failure")
        mock_conn.rollback.assert_called_once()
        mock_conn.commit.assert_not_called()
        mock_conn.close.assert_called_once()


if __name__ == "__main__":
    unittest.main()
