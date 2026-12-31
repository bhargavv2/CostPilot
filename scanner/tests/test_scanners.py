"""Unit tests for CostPilot scanners with mocked boto3 clients.

All AWS API calls are patched so no real credentials or network access
are needed.
"""

from __future__ import annotations

import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

from scanner.config import Config
from scanner.scanners.base import BaseScanner, Finding
from scanner.scanners.ebs_unattached import EBSUnattachedScanner
from scanner.scanners.ec2_idle import EC2IdleScanner
from scanner.scanners.eip_unused import EIPUnusedScanner


def _make_config(**overrides: object) -> Config:
    """Create a Config with sensible test defaults."""
    defaults = {
        "aws_region": "us-east-1",
        "aws_access_key_id": "AKIAIOSFODNN7EXAMPLE",
        "aws_secret_access_key": "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
        "database_url": "postgresql://test:test@localhost/test",
        "cpu_threshold": 5.0,
        "lookback_days": 7,
        "log_level": "WARNING",
    }
    defaults.update(overrides)
    return Config(**defaults)  # type: ignore[arg-type]


# ==========================================================================
# EC2 Idle Scanner
# ==========================================================================


class TestEC2IdleScanner(unittest.TestCase):
    """Tests for :class:`EC2IdleScanner`."""

    @patch("scanner.scanners.ec2_idle.boto3.client")
    def test_finds_idle_instances(self, mock_client: MagicMock) -> None:
        """Normal case: one idle instance is detected."""
        config = _make_config()

        # Mock EC2 paginator
        ec2 = MagicMock()
        cw = MagicMock()
        mock_client.side_effect = [ec2, cw]

        paginator = MagicMock()
        ec2.get_paginator.return_value = paginator
        paginator.paginate.return_value = [
            {
                "Reservations": [
                    {
                        "Instances": [
                            {
                                "InstanceId": "i-0abc123def456",
                                "InstanceType": "t3.micro",
                                "Tags": [
                                    {"Key": "Name", "Value": "test-idle"},
                                    {"Key": "tf_address", "Value": "aws_instance.idle_1"},
                                ],
                            }
                        ]
                    }
                ]
            }
        ]

        # Mock CloudWatch
        cw.get_metric_statistics.return_value = {
            "Datapoints": [
                {"Average": 2.0, "Maximum": 4.5},
                {"Average": 1.5, "Maximum": 3.0},
            ]
        }

        scanner = EC2IdleScanner(config)
        findings = scanner.scan()

        self.assertEqual(len(findings), 1)
        self.assertEqual(findings[0].resource_id, "i-0abc123def456")
        self.assertEqual(findings[0].resource_type, "ec2_instance")
        self.assertLess(findings[0].metrics["avg_cpu"], 5.0)
        self.assertEqual(findings[0].tf_address, "aws_instance.idle_1")
        self.assertFalse(findings[0].is_protected)

    @patch("scanner.scanners.ec2_idle.boto3.client")
    def test_protected_instances_flagged(self, mock_client: MagicMock) -> None:
        """Protected instances appear with is_protected=True."""
        config = _make_config()
        ec2 = MagicMock()
        cw = MagicMock()
        mock_client.side_effect = [ec2, cw]

        paginator = MagicMock()
        ec2.get_paginator.return_value = paginator
        paginator.paginate.return_value = [
            {
                "Reservations": [
                    {
                        "Instances": [
                            {
                                "InstanceId": "i-0protected",
                                "InstanceType": "t3.micro",
                                "Tags": [
                                    {"Key": "Name", "Value": "do-not-touch"},
                                    {"Key": "protected", "Value": "true"},
                                ],
                            }
                        ]
                    }
                ]
            }
        ]

        cw.get_metric_statistics.return_value = {
            "Datapoints": [{"Average": 0.5, "Maximum": 1.0}]
        }

        scanner = EC2IdleScanner(config)
        findings = scanner.scan()

        self.assertEqual(len(findings), 1)
        self.assertTrue(findings[0].is_protected)
        self.assertIn("PROTECTED", findings[0].issue)

    @patch("scanner.scanners.ec2_idle.boto3.client")
    def test_no_cloudwatch_data_skips_instance(self, mock_client: MagicMock) -> None:
        """When CloudWatch returns no datapoints, instance is skipped."""
        config = _make_config()
        ec2 = MagicMock()
        cw = MagicMock()
        mock_client.side_effect = [ec2, cw]

        paginator = MagicMock()
        ec2.get_paginator.return_value = paginator
        paginator.paginate.return_value = [
            {
                "Reservations": [
                    {
                        "Instances": [
                            {
                                "InstanceId": "i-0nodata",
                                "InstanceType": "t3.micro",
                                "Tags": [],
                            }
                        ]
                    }
                ]
            }
        ]

        cw.get_metric_statistics.return_value = {"Datapoints": []}

        scanner = EC2IdleScanner(config)
        findings = scanner.scan()

        self.assertEqual(len(findings), 0)

    @patch("scanner.scanners.ec2_idle.boto3.client")
    def test_instance_above_threshold_not_reported(self, mock_client: MagicMock) -> None:
        """Instances with CPU above threshold should not be in findings."""
        config = _make_config(cpu_threshold=5.0)
        ec2 = MagicMock()
        cw = MagicMock()
        mock_client.side_effect = [ec2, cw]

        paginator = MagicMock()
        ec2.get_paginator.return_value = paginator
        paginator.paginate.return_value = [
            {
                "Reservations": [
                    {
                        "Instances": [
                            {
                                "InstanceId": "i-0busy",
                                "InstanceType": "m5.large",
                                "Tags": [{"Key": "Name", "Value": "busy-server"}],
                            }
                        ]
                    }
                ]
            }
        ]

        cw.get_metric_statistics.return_value = {
            "Datapoints": [
                {"Average": 65.0, "Maximum": 90.0},
                {"Average": 70.0, "Maximum": 95.0},
            ]
        }

        scanner = EC2IdleScanner(config)
        findings = scanner.scan()

        self.assertEqual(len(findings), 0)

    @patch("scanner.scanners.ec2_idle.boto3.client")
    def test_batched_get_metric_data_avoids_n_plus_1(self, mock_client: MagicMock) -> None:
        """Batched GetMetricData checks multiple instances in one HTTP call without per-instance queries."""
        config = _make_config()
        ec2 = MagicMock()
        cw = MagicMock()
        mock_client.side_effect = [ec2, cw]

        paginator = MagicMock()
        ec2.get_paginator.return_value = paginator
        paginator.paginate.return_value = [
            {
                "Reservations": [
                    {
                        "Instances": [
                            {"InstanceId": "i-batch-1", "InstanceType": "t3.micro", "Tags": []},
                            {"InstanceId": "i-batch-2", "InstanceType": "t3.medium", "Tags": []},
                        ]
                    }
                ]
            }
        ]
        cw.get_metric_data.return_value = {
            "MetricDataResults": [
                {"Id": "cpu_avg_0", "Values": [1.0, 2.0]},
                {"Id": "cpu_max_0", "Values": [3.5]},
                {"Id": "cpu_avg_1", "Values": [45.0]},
                {"Id": "cpu_max_1", "Values": [60.0]},
            ]
        }

        findings = EC2IdleScanner(config).scan()
        self.assertEqual(len(findings), 1)
        self.assertEqual(findings[0].resource_id, "i-batch-1")
        cw.get_metric_data.assert_called_once()
        cw.get_metric_statistics.assert_not_called()


# ==========================================================================
# EBS Unattached Scanner
# ==========================================================================


class TestEBSUnattachedScanner(unittest.TestCase):
    """Tests for :class:`EBSUnattachedScanner`."""

    @patch("scanner.scanners.ebs_unattached.boto3.client")
    def test_finds_available_volumes(self, mock_client: MagicMock) -> None:
        """Normal case: unattached volumes are reported."""
        config = _make_config()
        ec2 = MagicMock()
        mock_client.return_value = ec2

        paginator = MagicMock()
        ec2.get_paginator.return_value = paginator
        paginator.paginate.return_value = [
            {
                "Volumes": [
                    {
                        "VolumeId": "vol-0abc123",
                        "VolumeType": "gp3",
                        "Size": 20,
                        "CreateTime": datetime.now(timezone.utc) - timedelta(days=30),
                        "Tags": [
                            {"Key": "Name", "Value": "orphan-vol"},
                            {"Key": "tf_address", "Value": "aws_ebs_volume.test"},
                        ],
                    },
                    {
                        "VolumeId": "vol-0def456",
                        "VolumeType": "gp2",
                        "Size": 50,
                        "CreateTime": datetime.now(timezone.utc) - timedelta(days=10),
                        "Tags": [],
                    },
                ]
            }
        ]

        scanner = EBSUnattachedScanner(config)
        findings = scanner.scan()

        self.assertEqual(len(findings), 2)
        self.assertEqual(findings[0].resource_id, "vol-0abc123")
        self.assertAlmostEqual(findings[0].estimated_monthly_cost, 1.60)  # 20 * 0.08
        self.assertEqual(findings[0].metrics["volume_type"], "gp3")
        self.assertEqual(findings[0].metrics["size_gb"], 20)
        self.assertAlmostEqual(findings[1].estimated_monthly_cost, 5.00)  # 50 * 0.10

    @patch("scanner.scanners.ebs_unattached.boto3.client")
    def test_no_volumes_returns_empty(self, mock_client: MagicMock) -> None:
        """When no volumes are available, return empty list."""
        config = _make_config()
        ec2 = MagicMock()
        mock_client.return_value = ec2

        paginator = MagicMock()
        ec2.get_paginator.return_value = paginator
        paginator.paginate.return_value = [{"Volumes": []}]

        scanner = EBSUnattachedScanner(config)
        findings = scanner.scan()

        self.assertEqual(len(findings), 0)


# ==========================================================================
# EIP Unused Scanner
# ==========================================================================


class TestEIPUnusedScanner(unittest.TestCase):
    """Tests for :class:`EIPUnusedScanner`."""

    @patch("scanner.scanners.eip_unused.boto3.client")
    def test_finds_unassociated_eips(self, mock_client: MagicMock) -> None:
        """EIPs without AssociationId should be reported."""
        config = _make_config()
        ec2 = MagicMock()
        mock_client.return_value = ec2

        ec2.describe_addresses.return_value = {
            "Addresses": [
                {
                    "AllocationId": "eipalloc-0abc",
                    "PublicIp": "54.100.200.123",
                    "Domain": "vpc",
                    "Tags": [
                        {"Key": "Name", "Value": "unused-eip"},
                        {"Key": "tf_address", "Value": "aws_eip.test"},
                    ],
                    # No AssociationId → unused
                },
            ]
        }

        scanner = EIPUnusedScanner(config)
        findings = scanner.scan()

        self.assertEqual(len(findings), 1)
        self.assertEqual(findings[0].resource_id, "eipalloc-0abc")
        self.assertAlmostEqual(findings[0].estimated_monthly_cost, 3.60)
        # IP should be masked
        self.assertIn("xxx", findings[0].metrics["public_ip"])
        self.assertNotIn("123", findings[0].metrics["public_ip"])

    @patch("scanner.scanners.eip_unused.boto3.client")
    def test_associated_eips_skipped(self, mock_client: MagicMock) -> None:
        """EIPs with an AssociationId should not appear in findings."""
        config = _make_config()
        ec2 = MagicMock()
        mock_client.return_value = ec2

        ec2.describe_addresses.return_value = {
            "Addresses": [
                {
                    "AllocationId": "eipalloc-0used",
                    "PublicIp": "3.100.200.1",
                    "Domain": "vpc",
                    "AssociationId": "eipassoc-0xyz",
                    "Tags": [],
                },
            ]
        }

        scanner = EIPUnusedScanner(config)
        findings = scanner.scan()

        self.assertEqual(len(findings), 0)


# ==========================================================================
# Base Scanner helpers
# ==========================================================================


class TestBaseScannerHelpers(unittest.TestCase):
    """Tests for the tag-inspection helpers on :class:`BaseScanner`."""

    def test_get_tag_value_found(self) -> None:
        tags = [{"Key": "Name", "Value": "hello"}, {"Key": "env", "Value": "prod"}]
        self.assertEqual(BaseScanner._get_tag_value(tags, "Name"), "hello")

    def test_get_tag_value_missing(self) -> None:
        tags = [{"Key": "Name", "Value": "hello"}]
        self.assertIsNone(BaseScanner._get_tag_value(tags, "missing"))

    def test_get_tag_value_none_tags(self) -> None:
        self.assertIsNone(BaseScanner._get_tag_value(None, "any"))

    def test_is_protected_true(self) -> None:
        tags = [{"Key": "protected", "Value": "True"}]
        self.assertTrue(BaseScanner._is_protected(tags))

    def test_is_protected_false(self) -> None:
        tags = [{"Key": "protected", "Value": "false"}]
        self.assertFalse(BaseScanner._is_protected(tags))

    def test_is_protected_missing(self) -> None:
        self.assertFalse(BaseScanner._is_protected(None))

    def test_get_tf_address(self) -> None:
        tags = [{"Key": "tf_address", "Value": "aws_instance.web"}]
        self.assertEqual(BaseScanner._get_tf_address(tags), "aws_instance.web")


class TestFailureBenchmarkAndMultiAccountTraps(unittest.TestCase):
    """Tests Cross-AZ/NAT traps, multi-account read-only audit, and failure benchmark."""

    def test_cross_az_and_nat_gateway_traps_detected(self) -> None:
        from scanner.main import analyze_network_transfer_traps

        traps = analyze_network_transfer_traps(
            [
                {"action": "ACCEPT", "src_az": "us-east-1a", "dst_az": "us-east-1b", "bytes": 10_000 * (1024**3)},
                {"action": "ACCEPT", "via_nat_gateway": True, "dst_service": "s3", "bytes": 5_000 * (1024**3)},
            ]
        )
        types = {t["trap_type"] for t in traps}
        self.assertIn("cross_az_data_transfer", types)
        self.assertIn("nat_gateway_s3_egress_spike", types)

    def test_reproducible_failure_benchmark_catches_all_five_traps(self) -> None:
        from scanner.main import run_benchmark_suite

        report = run_benchmark_suite()
        self.assertEqual(report["total_cases"], 5)
        self.assertEqual(report["costpilot_caught_count"], 5)
        self.assertEqual(report["catch_rate_pct"], 100.0)


if __name__ == "__main__":
    unittest.main()
