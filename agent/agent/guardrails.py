"""Deterministic safety guardrails — no LLM involvement.

Every check is pure Python logic.  The LLM decides what *should* happen;
guardrails decide what *may* happen.
"""

from __future__ import annotations

import json
import logging
from typing import Any

from agent.config import Config
from agent.db import create_audit_log, get_open_prs_for_resource
from agent.dependency_graph import evaluate_finding_dependency_proof

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

ALLOWED_RESOURCE_TYPES: list[str] = [
    "aws_instance",
    "aws_db_instance",
    "aws_rds_cluster_instance",
    "aws_ebs_volume",
    "aws_eip",
    "ec2_instance",
    "rds_instance",
    "ebs_volume",
    "elastic_ip",
]

FORBIDDEN_RESOURCE_PREFIXES: list[str] = [
    "aws_iam",
    "aws_secretsmanager",
    "aws_s3_bucket",        # state backends
    "aws_dynamodb_table",   # state lock tables
    "aws_security_group",
]

#: CPU-utilisation threshold (percent).  Resources above this in their
#: metrics are considered active and must not be deleted.
ACTIVITY_CPU_THRESHOLD: float = 10.0


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


def validate_recommendation(
    config: Config,
    finding: dict[str, Any],
    recommendation: dict[str, Any],
) -> tuple[bool, str]:
    """Run all guardrail rules against a finding/recommendation pair.

    Parameters
    ----------
    config : Config
        Application configuration.
    finding : dict
        Row from the ``findings`` table.
    recommendation : dict
        Parsed Bedrock response (``action``, ``risk_level``, ``reasoning``).

    Returns
    -------
    tuple[bool, str]
        ``(True, "passed")`` when the recommendation is allowed, otherwise
        ``(False, "<reason>")`` explaining which rule blocked it.
    """
    finding_id = finding.get("id")
    resource_id = finding.get("resource_id", "")
    resource_type = finding.get("resource_type", "")
    is_protected = finding.get("is_protected", False)
    metrics: dict[str, Any] = finding.get("metrics") or {}

    action = recommendation.get("action", "ignore")
    risk_level = recommendation.get("risk_level", "high")

    def _log_rule(rule: str, passed: bool, detail: str) -> None:
        create_audit_log(
            config,
            event_type="guardrail_check",
            resource_id=resource_id,
            finding_id=finding_id,
            details={
                "rule": rule,
                "passed": passed,
                "detail": detail,
                "action": action,
                "risk_level": risk_level,
            },
        )
        level = logging.INFO if passed else logging.WARNING
        logger.log(
            level,
            json.dumps(
                {
                    "event": "guardrail_check",
                    "rule": rule,
                    "passed": passed,
                    "finding_id": str(finding_id),
                    "detail": detail,
                }
            ),
        )

    # Rule 1: NEVER delete protected resources
    if is_protected and action == "delete":
        reason = "Protected resource cannot be deleted (is_protected=true)"
        _log_rule("protected_resource", False, reason)
        return False, reason

    # Rule 2: NEVER delete resources with recent activity
    avg_cpu = metrics.get("avg_cpu")
    if avg_cpu is None:
        avg_cpu = metrics.get("avg_cpu_percent")
    if avg_cpu is not None:
        try:
            cpu_val = float(avg_cpu)
        except (TypeError, ValueError):
            cpu_val = 0.0
        if cpu_val > ACTIVITY_CPU_THRESHOLD and action == "delete":
            reason = (
                f"Resource has recent activity (CPU {cpu_val}% > "
                f"{ACTIVITY_CPU_THRESHOLD}% threshold)"
            )
            _log_rule("recent_activity", False, reason)
            return False, reason

    # Rule 3: NEVER modify IAM, secrets, state backends, or security groups
    for prefix in FORBIDDEN_RESOURCE_PREFIXES:
        if resource_type.startswith(prefix):
            reason = (
                f"Resource type '{resource_type}' is forbidden "
                f"(matches prefix '{prefix}')"
            )
            _log_rule("forbidden_resource_type", False, reason)
            return False, reason

    # Rule 4: Only allow actions on explicitly allowed resource types
    if resource_type not in ALLOWED_RESOURCE_TYPES:
        reason = (
            f"Resource type '{resource_type}' is not in the allowed list: "
            f"{ALLOWED_RESOURCE_TYPES}"
        )
        _log_rule("allowed_resource_types", False, reason)
        return False, reason

    # Rule 5: (MAX_PRS_PER_RUN is enforced by the orchestrator, not here)

    # Rule 6: If risk_level is high, downgrade to ignore
    if risk_level == "high":
        reason = (
            "High-risk recommendation downgraded to ignore by guardrail"
        )
        _log_rule("high_risk_downgrade", False, reason)
        return False, reason

    # Rule 7: Skip if an open PR already exists for this resource
    open_prs = get_open_prs_for_resource(config, resource_id)
    if open_prs:
        reason = (
            f"Open PR already exists for resource '{resource_id}' "
            f"(PR #{open_prs[0].get('pr_number')})"
        )
        _log_rule("duplicate_pr", False, reason)
        return False, reason

    # Rule 8: Correlated VPC Flow Log + CloudTrail + Route53 Dependency Graph Proof
    if action == "delete":
        proof = evaluate_finding_dependency_proof(
            finding,
            window_days=getattr(config, "dependency_lookback_days", 90),
        )
        if not proof.safe_to_delete:
            reason = (
                "Dependency graph proof blocked deletion: "
                + "; ".join(proof.blocked_reasons)
            )
            _log_rule(
                "dependency_graph_proof",
                False,
                f"{reason} (proof_sha256={proof.proof_sha256[:12]})",
            )
            return False, reason

    # All rules passed
    _log_rule("all_rules", True, "All guardrail checks passed")
    return True, "passed"
