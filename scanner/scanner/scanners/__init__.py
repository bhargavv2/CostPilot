"""Scanners sub-package — exports the registry of all available scanners."""

from __future__ import annotations

from scanner.scanners.base import BaseScanner
from scanner.scanners.ebs_unattached import EBSUnattachedScanner
from scanner.scanners.ec2_idle import EC2IdleScanner
from scanner.scanners.eip_unused import EIPUnusedScanner

# Ordered list of scanners to execute; add new scanners here.
ALL_SCANNERS: list[type[BaseScanner]] = [
    EC2IdleScanner,
    EBSUnattachedScanner,
    EIPUnusedScanner,
]

__all__ = [
    "ALL_SCANNERS",
    "BaseScanner",
    "EC2IdleScanner",
    "EBSUnattachedScanner",
    "EIPUnusedScanner",
]
