"""Database access layer for CostPilot findings and recommendations."""

from __future__ import annotations

from contextlib import contextmanager
import json
import logging
import os
import random
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Generator

try:
    import psycopg2
    import psycopg2.extras
    import psycopg2.pool
    psycopg2.extras.register_uuid()
except ImportError:
    psycopg2 = None  # type: ignore[assignment]

from agent.config import Config

logger = logging.getLogger(__name__)

_pools: dict[str, Any] = {}


def _ssl_kwargs(dsn: str) -> dict[str, Any]:
    """Enforce TLS, connect timeout, and statement timeout on PostgreSQL hosts."""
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


def _get_pool(config: Config) -> Any:
    """Return a bounded ThreadedConnectionPool per DSN."""
    dsn = config.database_url
    pool = _pools.get(dsn)
    if pool is None:
        pool = psycopg2.pool.ThreadedConnectionPool(
            1, 8, dsn=dsn, **_ssl_kwargs(dsn)
        )
        _pools[dsn] = pool
    return pool


def _connect(config: Config) -> psycopg2.extensions.connection:
    """Acquire a database connection from the bounded pool with retry/backoff."""
    last_exc: Exception | None = None
    for attempt in range(3):
        try:
            if hasattr(psycopg2, "pool"):
                return _get_pool(config).getconn()
            return psycopg2.connect(config.database_url, **_ssl_kwargs(config.database_url))
        except Exception as exc:
            last_exc = exc
            if attempt < 2:
                time.sleep((0.15 * (2**attempt)) + random.uniform(0, 0.05))
    raise last_exc  # type: ignore[misc]


@contextmanager
def _managed_conn(config: Config, write: bool = False) -> Generator[Any, None, None]:
    """Borrow a pooled or mocked connection, guarantee rollback on error & pool return."""
    conn = _connect(config)
    pool = _pools.get(config.database_url)
    try:
        yield conn
        if write:
            conn.commit()
    except Exception:
        try:
            conn.rollback()
        except Exception:
            pass
        raise
    finally:
        if pool is not None:
            try:
                pool.putconn(conn)
            except Exception:
                conn.close()
        else:
            conn.close()


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


def get_unprocessed_findings(config: Config) -> list[dict[str, Any]]:
    """Fetch findings that have no corresponding recommendation yet."""
    query = """
        SELECT f.*
        FROM findings f
        LEFT JOIN recommendations r ON r.finding_id = f.id
        WHERE r.id IS NULL
          AND f.status = 'open'
        ORDER BY f.estimated_monthly_cost DESC
        LIMIT 200;
    """
    with _managed_conn(config) as conn:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(query)
            rows = cur.fetchall()
            logger.info(
                json.dumps(
                    {
                        "event": "fetched_unprocessed_findings",
                        "count": len(rows),
                    }
                )
            )
            return [dict(r) for r in rows]


def create_recommendation(
    config: Config,
    finding_id: uuid.UUID,
    action: str,
    risk_level: str,
    reasoning: str,
    estimated_savings: float,
    model_id: str,
) -> uuid.UUID:
    """Insert a new recommendation and return its UUID."""
    rec_id = uuid.uuid4()
    query = """
        INSERT INTO recommendations
            (id, finding_id, action, risk_level, reasoning,
             estimated_savings, model_id, created_at)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s);
    """
    with _managed_conn(config, write=True) as conn:
        with conn.cursor() as cur:
            cur.execute(
                query,
                (
                    rec_id,
                    finding_id,
                    action,
                    risk_level,
                    reasoning,
                    estimated_savings,
                    model_id,
                    datetime.now(timezone.utc),
                ),
            )
    logger.info(
        json.dumps(
            {
                "event": "recommendation_created",
                "recommendation_id": str(rec_id),
                "finding_id": str(finding_id),
                "action": action,
            }
        )
    )
    return rec_id


def update_recommendation_pr(
    config: Config,
    recommendation_id: uuid.UUID,
    pr_url: str,
    pr_number: int,
    pr_status: str,
) -> None:
    """Update the PR details on a recommendation row."""
    query = """
        UPDATE recommendations
        SET pr_url = %s, pr_number = %s, pr_status = %s, updated_at = NOW()
        WHERE id = %s;
    """
    with _managed_conn(config, write=True) as conn:
        with conn.cursor() as cur:
            cur.execute(query, (pr_url, pr_number, pr_status, recommendation_id))
    logger.info(
        json.dumps(
            {
                "event": "recommendation_pr_updated",
                "recommendation_id": str(recommendation_id),
                "pr_number": pr_number,
                "pr_status": pr_status,
            }
        )
    )


def update_finding_status(
    config: Config,
    finding_id: uuid.UUID,
    status: str,
) -> None:
    """Set the status of a finding."""
    query = """
        UPDATE findings
        SET status = %s, updated_at = %s
        WHERE id = %s;
    """
    with _managed_conn(config, write=True) as conn:
        with conn.cursor() as cur:
            cur.execute(
                query,
                (status, datetime.now(timezone.utc), finding_id),
            )
    logger.info(
        json.dumps(
            {
                "event": "finding_status_updated",
                "finding_id": str(finding_id),
                "status": status,
            }
        )
    )


def create_audit_log(
    config: Config,
    event_type: str,
    resource_id: str | None = None,
    finding_id: uuid.UUID | None = None,
    recommendation_id: uuid.UUID | None = None,
    details: dict[str, Any] | None = None,
) -> uuid.UUID:
    """Insert an audit log entry."""
    log_id = uuid.uuid4()
    query = """
        INSERT INTO audit_log
            (id, event_type, resource_id, finding_id,
             recommendation_id, details, created_at)
        VALUES (%s, %s, %s, %s, %s, %s, %s);
    """
    with _managed_conn(config, write=True) as conn:
        with conn.cursor() as cur:
            cur.execute(
                query,
                (
                    log_id,
                    event_type,
                    resource_id,
                    finding_id,
                    recommendation_id,
                    json.dumps(details or {}),
                    datetime.now(timezone.utc),
                ),
            )
    logger.debug(
        json.dumps(
            {
                "event": "audit_log_created",
                "log_id": str(log_id),
                "event_type": event_type,
            }
        )
    )
    return log_id


def get_open_prs_for_resource(
    config: Config,
    resource_id: str,
) -> list[dict[str, Any]]:
    """Return recommendations with open PRs for a given resource."""
    query = """
        SELECT r.*
        FROM recommendations r
        JOIN findings f ON f.id = r.finding_id
        WHERE f.resource_id = %s
          AND r.pr_status = 'open';
    """
    with _managed_conn(config) as conn:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(query, (resource_id,))
            rows = cur.fetchall()
            return [dict(r) for r in rows]
