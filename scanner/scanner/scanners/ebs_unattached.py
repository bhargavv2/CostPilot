"""EBS Unattached Scanner — finds volumes in 'available' state.

Unattached EBS volumes incur storage charges but serve no workload.
"""

from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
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

# Monthly per-GB pricing (us-east-1) by volume type
_PRICE_PER_GB: dict[str, float] = {
    "gp3": 0.08,
    "gp2": 0.10,
    "io1": 0.125,
    "io2": 0.125,
    "st1": 0.045,
    "sc1": 0.015,
    "standard": 0.05,
}

_ACCOUNT_RE = re.compile(r"\b\d{12}\b")


def _mask_account_id(text: str) -> str:
    return _ACCOUNT_RE.sub("***REDACTED***", text)


class EBSUnattachedScanner(BaseScanner):
    """Detect EBS volumes that are not attached to any instance."""

    scanner_type: str = "ebs_unattached"

    def __init__(self, config: Config) -> None:
        super().__init__(config)
        boto_cfg = BotoConfig(
            region_name=config.aws_region,
            retries={"max_attempts": 3, "mode": "adaptive"},
        )
        self._ec2 = boto3.client("ec2", config=boto_cfg)

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    def scan(self) -> list[Finding]:
        """Find all EBS volumes in ``available`` state.

        Returns:
            Findings for unattached volumes with cost estimates.
        """
        findings: list[Finding] = []
        try:
            volumes = self._get_available_volumes()
        except ClientError as exc:
            logger.error(
                "Failed to describe EBS volumes: %s",
                _mask_account_id(str(exc)),
            )
            return findings

        now = datetime.now(timezone.utc)

        for vol in volumes:
            volume_id: str = vol["VolumeId"]
            tags = vol.get("Tags")
            name = self._get_tag_value(tags, "Name")
            tf_addr = self._get_tf_address(tags)
            vol_type: str = vol.get("VolumeType", "gp3")
            size_gb: int = vol.get("Size", 0)

            create_time = vol.get("CreateTime")
            created_days_ago = 0
            if create_time:
                # create_time is already offset-aware from boto3
                created_days_ago = (now - create_time).days

            price = _PRICE_PER_GB.get(vol_type, 0.08)
            monthly_cost = round(price * size_gb, 2)

            findings.append(
                Finding(
                    resource_id=volume_id,
                    resource_type="ebs_volume",
                    resource_name=name,
                    region=self.config.aws_region,
                    issue="EBS volume in available state (unattached)",
                    metrics={
                        "volume_type": vol_type,
                        "size_gb": size_gb,
                        "created_days_ago": created_days_ago,
                    },
                    tf_address=tf_addr,
                    estimated_monthly_cost=monthly_cost,
                    is_protected=self._is_protected(tags),
                )
            )
            self.logger.info(
                "Found unattached volume %s (%s, %d GB, %d days old)",
                volume_id,
                vol_type,
                size_gb,
                created_days_ago,
            )

        return findings

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    def _get_available_volumes(self) -> list[dict[str, Any]]:
        """Return all EBS volumes in ``available`` state using pagination."""
        paginator = self._ec2.get_paginator("describe_volumes")
        volumes: list[dict[str, Any]] = []
        for page in paginator.paginate(
            Filters=[{"Name": "status", "Values": ["available"]}]
        ):
            volumes.extend(page.get("Volumes", []))
        self.logger.info("Discovered %d available EBS volumes", len(volumes))
        return volumes
