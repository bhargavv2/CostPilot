"""Database access layer for CostPilot findings and recommendations."""

from __future__ import annotations

import json
import logging
import os
import uuid
from datetime import datetime, timezone
from typing import Any

try:
    import psycopg2
    import psycopg2.extras
    psycopg2.extras.register_uuid()
except ImportError:
    psycopg2 = None  # type: ignore[assignment]

from agent.config import Config

logger = logging.getLogger(__name__)


def _ssl_kwargs(dsn: str) -> dict[str, str]:
    """Enforce TLS when connecting to remote managed PostgreSQL hosts."""
    lower = dsn.lower()
    kwargs: dict[str, str] = {}
    root_cert = os.environ.get("DB_SSL_ROOT_CERT", "").strip()
    if root_cert:
        kwargs["sslmode"] = "verify-full"
        kwargs["sslrootcert"] = root_cert
    elif "sslmode=" not in lower and any(
        h in lower for h in ("azure.com", "neon.tech", "rds.amazonaws.com", "supabase")
    ):
        kwargs["sslmode"] = "require"
    return kwargs


def _connect(config: Config) -> psycopg2.extensions.connection:
    """Return a new database connection from *config*."""
    return psycopg2.connect(config.database_url, **_ssl_kwargs(config.database_url))


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


def get_unprocessed_findings(config: Config) -> list[dict[str, Any]]:
    """Fetch findings that have no corresponding recommendation yet.

    Returns
    -------
    list[dict]
        Each dict mirrors the ``findings`` row with an extra boolean
        ``has_recommendation`` that is always ``False``.
    """
    query = """
        SELECT f.*
        FROM findings f
        LEFT JOIN recommendations r ON r.finding_id = f.id
        WHERE r.id IS NULL
          AND f.status = 'open'
        ORDER BY f.estimated_monthly_cost DESC;
    """
    conn = _connect(config)
    try:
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
    finally:
        conn.close()


def create_recommendation(
    config: Config,
    finding_id: uuid.UUID,
    action: str,
    risk_level: str,
    reasoning: str,
    estimated_savings: float,
    model_id: str,
) -> uuid.UUID:
    """Insert a new recommendation and return its UUID.

    Parameters
    ----------
    config : Config
        Application configuration (provides DB URL).
    finding_id : uuid.UUID
        Foreign key into the ``findings`` table.
    action : str
        One of ``delete``, ``resize``, ``ignore``.
    risk_level : str
        One of ``low``, ``medium``, ``high``.
    reasoning : str
        AI-generated reasoning text.
    estimated_savings : float
        Projected monthly savings in USD.
    model_id : str
        Bedrock model ID used for the analysis.

    Returns
    -------
    uuid.UUID
        Primary key of the new recommendation.
    """
    rec_id = uuid.uuid4()
    query = """
        INSERT INTO recommendations
            (id, finding_id, action, risk_level, reasoning,
             estimated_savings, model_id, created_at)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s);
    """
    conn = _connect(config)
    try:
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
        conn.commit()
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
    finally:
        conn.close()


def update_recommendation_pr(
    config: Config,
    recommendation_id: uuid.UUID,
    pr_url: str,
    pr_number: int,
    pr_status: str,
) -> None:
    """Update the PR details on a recommendation row.

    Parameters
    ----------
    config : Config
        Application configuration.
    recommendation_id : uuid.UUID
        Primary key of the recommendation to update.
    pr_url : str
        Full URL of the GitHub pull request.
    pr_number : int
        PR number in the repository.
    pr_status : str
        One of ``pending``, ``open``, ``merged``, ``closed``, ``failed``.
    """
    query = """
        UPDATE recommendations
        SET pr_url = %s, pr_number = %s, pr_status = %s
        WHERE id = %s;
    """
    conn = _connect(config)
    try:
        with conn.cursor() as cur:
            cur.execute(query, (pr_url, pr_number, pr_status, recommendation_id))
        conn.commit()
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
    finally:
        conn.close()


def update_finding_status(
    config: Config,
    finding_id: uuid.UUID,
    status: str,
) -> None:
    """Set the status of a finding.

    Parameters
    ----------
    config : Config
        Application configuration.
    finding_id : uuid.UUID
        Primary key of the finding.
    status : str
        New status — one of ``open``, ``processing``, ``resolved``,
        ``ignored``.
    """
    query = """
        UPDATE findings
        SET status = %s, updated_at = %s
        WHERE id = %s;
    """
    conn = _connect(config)
    try:
        with conn.cursor() as cur:
            cur.execute(
                query,
                (status, datetime.now(timezone.utc), finding_id),
            )
        conn.commit()
        logger.info(
            json.dumps(
                {
                    "event": "finding_status_updated",
                    "finding_id": str(finding_id),
                    "status": status,
                }
            )
        )
    finally:
        conn.close()


def create_audit_log(
    config: Config,
    event_type: str,
    resource_id: str | None = None,
    finding_id: uuid.UUID | None = None,
    recommendation_id: uuid.UUID | None = None,
    details: dict[str, Any] | None = None,
) -> uuid.UUID:
    """Insert an audit log entry.

    Parameters
    ----------
    config : Config
        Application configuration.
    event_type : str
        Descriptive event name, e.g. ``guardrail_check``.
    resource_id : str | None
        AWS resource ID, if applicable.
    finding_id : uuid.UUID | None
        Related finding, if applicable.
    recommendation_id : uuid.UUID | None
        Related recommendation, if applicable.
    details : dict | None
        Arbitrary JSON-serialisable details.

    Returns
    -------
    uuid.UUID
        Primary key of the new audit log row.
    """
    log_id = uuid.uuid4()
    query = """
        INSERT INTO audit_log
            (id, event_type, resource_id, finding_id,
             recommendation_id, details, created_at)
        VALUES (%s, %s, %s, %s, %s, %s, %s);
    """
    conn = _connect(config)
    try:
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
        conn.commit()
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
    finally:
        conn.close()


def get_open_prs_for_resource(
    config: Config,
    resource_id: str,
) -> list[dict[str, Any]]:
    """Return recommendations with open PRs for a given resource.

    Used to avoid opening duplicate PRs.

    Parameters
    ----------
    config : Config
        Application configuration.
    resource_id : str
        AWS resource identifier.

    Returns
    -------
    list[dict]
        Rows from ``recommendations`` joined with ``findings`` where the
        PR is still open.
    """
    query = """
        SELECT r.*
        FROM recommendations r
        JOIN findings f ON f.id = r.finding_id
        WHERE f.resource_id = %s
          AND r.pr_status = 'open';
    """
    conn = _connect(config)
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(query, (resource_id,))
            rows = cur.fetchall()
            return [dict(r) for r in rows]
    finally:
        conn.close()
