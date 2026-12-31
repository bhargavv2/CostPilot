"""Database access layer using psycopg2 connection pooling.

Provides CRUD helpers for scans, findings, and unprocessed-finding queries.
All functions acquire and release connections from a shared pool.
"""

from __future__ import annotations

import json
import logging
import os
import uuid
from contextlib import contextmanager
from decimal import Decimal
from typing import Any, Generator, Optional

try:
    import psycopg2
    import psycopg2.extras
    import psycopg2.pool
    psycopg2.extras.register_uuid()
except ImportError:
    psycopg2 = None  # type: ignore[assignment]

from scanner.config import Config

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Connection pool
# ---------------------------------------------------------------------------

_pool: Optional[psycopg2.pool.ThreadedConnectionPool] = None


def _ssl_kwargs(dsn: str) -> dict[str, Any]:
    """Enforce TLS, connect timeout, and statement timeout on remote PostgreSQL hosts."""
    lower = dsn.lower()
    kwargs: dict[str, Any] = {
        "connect_timeout": 5,
        "options": "-c statement_timeout=8000",
    }
    root_cert = os.environ.get("DB_SSL_ROOT_CERT", "").strip()
    if root_cert:
        kwargs["sslmode"] = "verify-full"
        kwargs["sslrootcert"] = root_cert
    elif "sslmode=" not in lower and any(
        h in lower for h in ("azure.com", "neon.tech", "rds.amazonaws.com", "supabase")
    ):
        kwargs["sslmode"] = "require"
    return kwargs


def init_pool(config: Config, minconn: int = 1, maxconn: int = 5) -> None:
    """Initialise the global connection pool.

    Args:
        config: Application configuration containing ``database_url``.
        minconn: Minimum number of connections to keep open.
        maxconn: Maximum number of connections allowed.
    """
    global _pool
    if _pool is not None:
        return
    _pool = psycopg2.pool.ThreadedConnectionPool(
        minconn, maxconn, dsn=config.database_url, **_ssl_kwargs(config.database_url)
    )
    logger.info("Database connection pool initialised (min=%d, max=%d)", minconn, maxconn)


def close_pool() -> None:
    """Close all connections in the pool."""
    global _pool
    if _pool is not None:
        _pool.closeall()
        _pool = None
        logger.info("Database connection pool closed")


@contextmanager
def _get_conn() -> Generator[Any, None, None]:
    """Context manager that borrows a connection from the pool.

    Commits on clean exit, rolls back on exception, and always returns the
    connection to the pool.
    """
    if _pool is None:
        raise RuntimeError("Connection pool not initialised — call init_pool() first")
    conn = _pool.getconn()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        _pool.putconn(conn)


# ---------------------------------------------------------------------------
# Scan helpers
# ---------------------------------------------------------------------------


def create_scan(scanner_type: str) -> uuid.UUID:
    """Insert a new scan record in ``running`` state.

    Args:
        scanner_type: One of ``ec2_idle``, ``ebs_unattached``, ``eip_unused``.

    Returns:
        UUID of the newly created scan row.
    """
    scan_id = uuid.uuid4()
    with _get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO scans (id, scanner_type, status)
                VALUES (%s, %s, 'running')
                """,
                (scan_id, scanner_type),
            )
    logger.info("Created scan %s for scanner_type=%s", scan_id, scanner_type)
    return scan_id


def update_scan(
    scan_id: uuid.UUID,
    *,
    status: str,
    resources_scanned: int = 0,
    findings_count: int = 0,
    error_message: Optional[str] = None,
) -> None:
    """Update a scan record when it completes or fails.

    Args:
        scan_id: The scan to update.
        status: New status (``completed`` or ``failed``).
        resources_scanned: Total number of resources examined.
        findings_count: Number of wasteful resources found.
        error_message: Error details when ``status`` is ``failed``.
    """
    with _get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE scans
                   SET completed_at      = NOW(),
                       status            = %s,
                       resources_scanned = %s,
                       findings_count    = %s,
                       error_message     = %s
                 WHERE id = %s
                """,
                (status, resources_scanned, findings_count, error_message, scan_id),
            )
    logger.info(
        "Updated scan %s → status=%s, scanned=%d, findings=%d",
        scan_id,
        status,
        resources_scanned,
        findings_count,
    )


# ---------------------------------------------------------------------------
# Finding helpers
# ---------------------------------------------------------------------------


def create_finding(
    scan_id: uuid.UUID,
    *,
    resource_id: str,
    resource_type: str,
    resource_name: Optional[str],
    region: str,
    issue: str,
    metrics: dict[str, Any],
    tf_address: Optional[str] = None,
    estimated_monthly_cost: float = 0.0,
    is_protected: bool = False,
    status: str = "open",
) -> uuid.UUID:
    """Insert a single finding row.

    Args:
        scan_id: Parent scan.
        resource_id: AWS resource identifier (e.g. ``i-0abc...``).
        resource_type: ``ec2_instance``, ``ebs_volume``, ``elastic_ip``.
        resource_name: Human-readable name from the ``Name`` tag.
        region: AWS region where the resource lives.
        issue: Short description of the waste detected.
        metrics: Scanner-specific measurements stored as JSONB.
        tf_address: Terraform resource address if tagged.
        estimated_monthly_cost: Monthly USD cost estimate.
        is_protected: Whether the resource carries a ``protected=true`` tag.
        status: Initial finding status (default ``open``; protected → ``ignored``).

    Returns:
        UUID of the new finding.
    """
    finding_id = uuid.uuid4()
    if is_protected:
        status = "ignored"
    with _get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO findings
                       (id, scan_id, resource_id, resource_type, resource_name,
                        region, issue, metrics, tf_address,
                        estimated_monthly_cost, is_protected, status)
                VALUES (%s, %s, %s, %s, %s,
                        %s, %s, %s, %s,
                        %s, %s, %s)
                """,
                (
                    finding_id,
                    scan_id,
                    resource_id,
                    resource_type,
                    resource_name,
                    region,
                    issue,
                    json.dumps(metrics),
                    tf_address,
                    Decimal(str(estimated_monthly_cost)),
                    is_protected,
                    status,
                ),
            )
    logger.info(
        "Created finding %s for resource %s (protected=%s)",
        finding_id,
        resource_id,
        is_protected,
    )
    return finding_id


def create_findings_batch(
    scan_id: uuid.UUID,
    items: list[dict[str, Any]],
) -> list[uuid.UUID]:
    """Insert multiple findings inside one transactional multi-row batch (avoids N+1 writes)."""
    if not items:
        return []
    rows = []
    ids: list[uuid.UUID] = []
    for item in items:
        finding_id = uuid.uuid4()
        is_protected = bool(item.get("is_protected", False))
        status = "ignored" if is_protected else str(item.get("status", "open"))
        ids.append(finding_id)
        rows.append(
            (
                finding_id,
                scan_id,
                item["resource_id"],
                item["resource_type"],
                item.get("resource_name"),
                item["region"],
                item["issue"],
                json.dumps(item.get("metrics", {})),
                item.get("tf_address"),
                Decimal(str(item.get("estimated_monthly_cost", 0.0))),
                is_protected,
                status,
            )
        )

    with _get_conn() as conn:
        with conn.cursor() as cur:
            psycopg2.extras.execute_values(
                cur,
                """
                INSERT INTO findings
                       (id, scan_id, resource_id, resource_type, resource_name,
                        region, issue, metrics, tf_address,
                        estimated_monthly_cost, is_protected, status)
                VALUES %s
                """,
                rows,
            )
    logger.info("Batch inserted %d findings for scan %s", len(ids), scan_id)
    return ids


def get_unprocessed_findings(limit: int = 100) -> list[dict[str, Any]]:
    """Retrieve findings in ``open`` status awaiting AI analysis.

    Args:
        limit: Maximum number of rows to return.

    Returns:
        List of finding dicts with all columns.
    """
    with _get_conn() as conn:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(
                """
                SELECT id, scan_id, resource_id, resource_type, resource_name,
                       region, issue, metrics, tf_address,
                       estimated_monthly_cost, is_protected, status,
                       created_at, updated_at
                  FROM findings
                 WHERE status = 'open'
                 ORDER BY estimated_monthly_cost DESC
                 LIMIT %s
                """,
                (limit,),
            )
            rows = cur.fetchall()
    logger.info("Fetched %d unprocessed findings", len(rows))
    return [dict(r) for r in rows]
