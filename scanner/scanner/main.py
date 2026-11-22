"""CostPilot Scanner entry point.

Runs every registered scanner sequentially, records results in PostgreSQL,
and exits with an appropriate code:

- ``0`` — all scanners succeeded
- ``1`` — at least one scanner failed but others succeeded
- ``2`` — every scanner failed
"""

from __future__ import annotations

import json
import logging
import sys
import time
from typing import Any

from scanner import __version__
from scanner.config import Config
from scanner.db import close_pool, create_finding, create_scan, init_pool, update_scan
from scanner.scanners import ALL_SCANNERS
from scanner.scanners.base import BaseScanner, Finding


class _JSONFormatter(logging.Formatter):
    """Emit log records as single-line JSON for structured log collectors."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": self.formatTime(record, self.datefmt),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if record.exc_info and record.exc_info[1]:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, default=str)


def _setup_logging(level: str) -> None:
    """Configure root logger with JSON output."""
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(_JSONFormatter())
    root = logging.getLogger()
    root.setLevel(getattr(logging, level, logging.INFO))
    root.handlers.clear()
    root.addHandler(handler)


def _run_scanner(
    scanner: BaseScanner, config: Config
) -> tuple[bool, int, int]:
    """Execute a single scanner and persist results.

    Returns:
        ``(success, resources_scanned, findings_count)``
    """
    logger = logging.getLogger(__name__)
    scanner_type = scanner.scanner_type
    scan_id = create_scan(scanner_type)
    start = time.monotonic()

    try:
        findings: list[Finding] = scanner.scan()
        elapsed = time.monotonic() - start

        for f in findings:
            create_finding(
                scan_id,
                resource_id=f.resource_id,
                resource_type=f.resource_type,
                resource_name=f.resource_name,
                region=f.region,
                issue=f.issue,
                metrics=f.metrics,
                tf_address=f.tf_address,
                estimated_monthly_cost=f.estimated_monthly_cost,
                is_protected=f.is_protected,
            )

        # We don't have a true "resources_scanned" counter at this level;
        # individual scanners log that. Use findings count as a proxy for
        # the scan record.
        resources_scanned = len(findings)  # best-effort
        update_scan(
            scan_id,
            status="completed",
            resources_scanned=resources_scanned,
            findings_count=len(findings),
        )
        logger.info(
            "Scanner %s completed in %.1fs — %d findings",
            scanner_type,
            elapsed,
            len(findings),
        )
        return True, resources_scanned, len(findings)

    except Exception as exc:
        elapsed = time.monotonic() - start
        update_scan(scan_id, status="failed", error_message=str(exc))
        logger.error(
            "Scanner %s failed after %.1fs: %s",
            scanner_type,
            elapsed,
            exc,
            exc_info=True,
        )
        return False, 0, 0


def main() -> int:
    """Run all scanners and return an exit code."""
    config = Config()
    _setup_logging(config.log_level)
    logger = logging.getLogger(__name__)

    logger.info("CostPilot Scanner v%s starting (region=%s)", __version__, config.aws_region)

    init_pool(config)

    successes = 0
    failures = 0
    total_findings = 0

    try:
        for scanner_cls in ALL_SCANNERS:
            scanner = scanner_cls(config)
            ok, _, found = _run_scanner(scanner, config)
            if ok:
                successes += 1
                total_findings += found
            else:
                failures += 1
    finally:
        close_pool()

    total = successes + failures
    logger.info(
        "Scan run complete: %d/%d scanners succeeded, %d total findings",
        successes,
        total,
        total_findings,
    )

    if failures == 0:
        return 0
    elif successes > 0:
        return 1
    else:
        return 2


if __name__ == "__main__":
    sys.exit(main())
