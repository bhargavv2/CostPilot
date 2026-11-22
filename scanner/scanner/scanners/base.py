"""Abstract base scanner and the Finding dataclass.

Every concrete scanner inherits from :class:`BaseScanner` and implements
:meth:`scan`, returning a list of :class:`Finding` objects.
"""

from __future__ import annotations

import logging
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Optional

from scanner.config import Config

logger = logging.getLogger(__name__)


@dataclass
class Finding:
    """A single wasteful-resource discovery.

    Attributes:
        resource_id: AWS resource identifier (e.g. ``i-0abc123…``).
        resource_type: Logical type — ``ec2_instance``, ``ebs_volume``, ``elastic_ip``.
        resource_name: Value of the ``Name`` tag, if any.
        region: AWS region where the resource lives.
        issue: Human-readable description of the problem.
        metrics: Scanner-specific measurements (avg_cpu, size_gb, …).
        tf_address: Terraform address from the ``tf_address`` tag, if present.
        estimated_monthly_cost: Estimated monthly USD waste.
        is_protected: ``True`` when the ``protected`` tag is ``"true"``.
    """

    resource_id: str
    resource_type: str
    resource_name: Optional[str]
    region: str
    issue: str
    metrics: dict[str, Any] = field(default_factory=dict)
    tf_address: Optional[str] = None
    estimated_monthly_cost: float = 0.0
    is_protected: bool = False


class BaseScanner(ABC):
    """Abstract base class for all CostPilot scanners.

    Sub-classes must set :attr:`scanner_type` and implement :meth:`scan`.
    """

    #: Identifier stored in the ``scans`` table (e.g. ``"ec2_idle"``).
    scanner_type: str = ""

    def __init__(self, config: Config) -> None:
        """Initialise with shared configuration.

        Args:
            config: Application configuration (region, thresholds, …).
        """
        self.config = config
        self.logger = logging.getLogger(f"{__name__}.{self.__class__.__name__}")

    # ------------------------------------------------------------------
    # Abstract interface
    # ------------------------------------------------------------------

    @abstractmethod
    def scan(self) -> list[Finding]:
        """Execute the scan and return all findings.

        Returns:
            List of :class:`Finding` objects discovered during this run.
        """
        ...

    # ------------------------------------------------------------------
    # Shared tag-inspection helpers
    # ------------------------------------------------------------------

    @staticmethod
    def _get_tag_value(tags: Optional[list[dict[str, str]]], key: str) -> Optional[str]:
        """Return the value for *key* from an AWS-style tags list.

        Args:
            tags: List of ``{"Key": …, "Value": …}`` dicts (may be ``None``).
            key: Tag key to look up (case-sensitive).

        Returns:
            The tag value, or ``None`` if not found.
        """
        if not tags:
            return None
        for tag in tags:
            if tag.get("Key") == key:
                return tag.get("Value")
        return None

    @staticmethod
    def _is_protected(tags: Optional[list[dict[str, str]]]) -> bool:
        """Check whether a resource is protected via its tags.

        A resource is protected when it carries a tag ``protected=true``
        (case-insensitive value).

        Args:
            tags: AWS-style tags list.

        Returns:
            ``True`` if the resource should be left alone.
        """
        value = BaseScanner._get_tag_value(tags, "protected")
        return value is not None and value.lower() == "true"

    @staticmethod
    def _get_tf_address(tags: Optional[list[dict[str, str]]]) -> Optional[str]:
        """Extract the Terraform resource address from tags.

        Args:
            tags: AWS-style tags list.

        Returns:
            Terraform address string, or ``None``.
        """
        return BaseScanner._get_tag_value(tags, "tf_address")
