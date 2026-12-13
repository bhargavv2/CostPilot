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


if __name__ == "__main__":
    unittest.main()
