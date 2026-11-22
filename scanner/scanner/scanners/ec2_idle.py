"""EC2 Idle Scanner — flags running instances with low average CPU utilization.

Queries CloudWatch for CPUUtilization over the configured look-back window and
reports instances whose average falls below the threshold.
"""

from __future__ import annotations

import logging
import re
from datetime import datetime, timedelta, timezone
from typing import Any

try:
    import boto3
    from botocore.config import Config as BotoConfig
    from botocore.exceptions import ClientError
except ImportError:
    from unittest.mock import MagicMock
    boto3 = MagicMock()  # type: ignore[assignment]
    BotoConfig = MagicMock()  # type: ignore[assignment]
    ClientError = Exception  # type: ignore[assignment]

from scanner.config import Config
from scanner.scanners.base import BaseScanner, Finding

logger = logging.getLogger(__name__)

# us-east-1 on-demand Linux prices (USD/month, 730 h) for common types
_PRICE_TABLE: dict[str, float] = {
    "t3.micro": 7.59,
    "t3.small": 15.18,
    "t3.medium": 30.37,
    "m5.large": 70.08,
}

# Mask account IDs in ARNs / resource descriptions
_ACCOUNT_RE = re.compile(r"\b\d{12}\b")


def _mask_account_id(text: str) -> str:
    """Replace 12-digit AWS account IDs with ``***REDACTED***``."""
    return _ACCOUNT_RE.sub("***REDACTED***", text)


class EC2IdleScanner(BaseScanner):
    """Detect running EC2 instances with average CPU below threshold."""

    scanner_type: str = "ec2_idle"

    def __init__(self, config: Config) -> None:
        super().__init__(config)
        boto_cfg = BotoConfig(
            region_name=config.aws_region,
            retries={"max_attempts": 3, "mode": "adaptive"},
        )
        self._ec2 = boto3.client("ec2", config=boto_cfg)
        self._cw = boto3.client("cloudwatch", config=boto_cfg)

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def scan(self) -> list[Finding]:
        """Scan all running EC2 instances for idleness.

        Returns:
            Findings for every instance whose average CPU is below the
            configured threshold.
        """
        findings: list[Finding] = []
        try:
            instances = self._get_running_instances()
        except ClientError as exc:
            logger.error(
                "Failed to describe EC2 instances: %s",
                _mask_account_id(str(exc)),
            )
            return findings

        for inst in instances:
            instance_id: str = inst["InstanceId"]
            tags = inst.get("Tags")
            name = self._get_tag_value(tags, "Name")
            tf_addr = self._get_tf_address(tags)
            protected = self._is_protected(tags)
            instance_type: str = inst.get("InstanceType", "unknown")

            avg_cpu, max_cpu = self._get_cpu_metrics(instance_id)
            if avg_cpu is None:
                self.logger.warning(
                    "No CloudWatch data for %s — skipping",
                    _mask_account_id(instance_id),
                )
                continue

            is_idle = avg_cpu < self.config.cpu_threshold
            cost = _PRICE_TABLE.get(instance_type, 0.0)

            if is_idle or protected:
                issue = (
                    f"EC2 instance avg CPU {avg_cpu:.1f}% over "
                    f"{self.config.lookback_days} days"
                )
                if protected:
                    issue += " (PROTECTED)"

                findings.append(
                    Finding(
                        resource_id=instance_id,
                        resource_type="ec2_instance",
                        resource_name=name,
                        region=self.config.aws_region,
                        issue=issue,
                        metrics={
                            "avg_cpu": round(avg_cpu, 2),
                            "max_cpu": round(max_cpu, 2) if max_cpu is not None else None,
                            "instance_type": instance_type,
                            "lookback_days": self.config.lookback_days,
                        },
                        tf_address=tf_addr,
                        estimated_monthly_cost=cost,
                        is_protected=protected,
                    )
                )
                self.logger.info(
                    "Found idle instance %s (avg_cpu=%.1f%%, protected=%s)",
                    _mask_account_id(instance_id),
                    avg_cpu,
                    protected,
                )

        return findings

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    def _get_running_instances(self) -> list[dict[str, Any]]:
        """Return all EC2 instances in the ``running`` state.

        Uses pagination to handle accounts with many instances.
        """
        paginator = self._ec2.get_paginator("describe_instances")
        instances: list[dict[str, Any]] = []
        for page in paginator.paginate(
            Filters=[{"Name": "instance-state-name", "Values": ["running"]}]
        ):
            for reservation in page.get("Reservations", []):
                instances.extend(reservation.get("Instances", []))
        self.logger.info("Discovered %d running EC2 instances", len(instances))
        return instances

    def _get_cpu_metrics(
        self, instance_id: str
    ) -> tuple[float | None, float | None]:
        """Fetch avg and max CPUUtilization from CloudWatch.

        Args:
            instance_id: The EC2 instance to query.

        Returns:
            ``(average_cpu, max_cpu)`` as percentages, or ``(None, None)``
            when no data points are available.
        """
        end = datetime.now(timezone.utc)
        start = end - timedelta(days=self.config.lookback_days)
        try:
            resp = self._cw.get_metric_statistics(
                Namespace="AWS/EC2",
                MetricName="CPUUtilization",
                Dimensions=[{"Name": "InstanceId", "Value": instance_id}],
                StartTime=start,
                EndTime=end,
                Period=86400,  # 1-day granularity
                Statistics=["Average", "Maximum"],
            )
        except ClientError as exc:
            self.logger.error(
                "CloudWatch query failed for %s: %s",
                _mask_account_id(instance_id),
                _mask_account_id(str(exc)),
            )
            return None, None

        datapoints = resp.get("Datapoints", [])
        if not datapoints:
            return None, None

        avg = sum(dp["Average"] for dp in datapoints) / len(datapoints)
        mx = max(dp["Maximum"] for dp in datapoints)
        return avg, mx
