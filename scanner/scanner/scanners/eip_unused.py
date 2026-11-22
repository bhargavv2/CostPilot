"""EIP Unused Scanner — finds Elastic IPs with no association.

AWS charges $3.60/month for every EIP that is not associated with a running
network interface, so releasing them is an easy cost win.
"""

from __future__ import annotations

import logging
import re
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

# AWS charges ~$0.005/hour for an idle EIP → ~$3.60/month
_UNUSED_EIP_MONTHLY_COST: float = 3.60

_ACCOUNT_RE = re.compile(r"\b\d{12}\b")
_IP_LAST_OCTET_RE = re.compile(r"(\d+\.\d+\.\d+\.)\d+")


def _mask_account_id(text: str) -> str:
    return _ACCOUNT_RE.sub("***REDACTED***", text)


def _mask_ip(ip: str) -> str:
    """Replace the last octet of an IPv4 address with ``xxx``."""
    return _IP_LAST_OCTET_RE.sub(r"\1xxx", ip)


class EIPUnusedScanner(BaseScanner):
    """Detect Elastic IPs that are not associated with any resource."""

    scanner_type: str = "eip_unused"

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
        """Find all Elastic IPs without an association.

        Returns:
            Findings for unused EIPs with the standard cost estimate.
        """
        findings: list[Finding] = []
        try:
            addresses = self._get_all_addresses()
        except ClientError as exc:
            logger.error(
                "Failed to describe Elastic IPs: %s",
                _mask_account_id(str(exc)),
            )
            return findings

        for addr in addresses:
            # An EIP is "unused" when it has no AssociationId
            if addr.get("AssociationId"):
                continue

            allocation_id: str = addr.get("AllocationId", "unknown")
            public_ip: str = addr.get("PublicIp", "0.0.0.0")
            domain: str = addr.get("Domain", "vpc")
            tags = addr.get("Tags")
            name = self._get_tag_value(tags, "Name")
            tf_addr = self._get_tf_address(tags)

            findings.append(
                Finding(
                    resource_id=allocation_id,
                    resource_type="elastic_ip",
                    resource_name=name,
                    region=self.config.aws_region,
                    issue="Elastic IP not associated with any instance",
                    metrics={
                        "allocation_id": allocation_id,
                        "public_ip": _mask_ip(public_ip),
                        "domain": domain,
                    },
                    tf_address=tf_addr,
                    estimated_monthly_cost=_UNUSED_EIP_MONTHLY_COST,
                    is_protected=self._is_protected(tags),
                )
            )
            self.logger.info(
                "Found unused EIP %s (ip=%s)",
                allocation_id,
                _mask_ip(public_ip),
            )

        return findings

    # ------------------------------------------------------------------
    # Private helpers
    # ------------------------------------------------------------------

    def _get_all_addresses(self) -> list[dict[str, Any]]:
        """Return all Elastic IP addresses in the region."""
        resp = self._ec2.describe_addresses()
        addresses: list[dict[str, Any]] = resp.get("Addresses", [])
        self.logger.info("Discovered %d Elastic IPs", len(addresses))
        return addresses
