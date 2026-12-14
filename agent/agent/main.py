"""CostPilot Agent — main orchestrator.

Fetches unprocessed findings, analyses each with Bedrock, applies guardrails,
edits Terraform files, and opens GitHub PRs.
"""

from __future__ import annotations

import json
import logging
import sys
import uuid
from typing import Any

try:
    from dotenv import load_dotenv
except ImportError:
    def load_dotenv() -> None:  # type: ignore[misc]
        pass

from agent.bedrock_client import analyse_finding
from agent.config import Config, load_config
from agent.db import (
    create_audit_log,
    create_recommendation,
    get_unprocessed_findings,
    update_finding_status,
    update_recommendation_pr,
)
from agent.github_pr import check_duplicate_pr, create_pr
from agent.guardrails import validate_recommendation
from agent.load_verifier import run_pre_pr_load_verification
from agent.terraform_fixer import apply_and_verify, restore_tf_tree, snapshot_tf_tree

logger = logging.getLogger("costpilot")


def _setup_logging(level: str) -> None:
    """Configure structured JSON logging to stdout."""
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(
        logging.Formatter(
            '{"ts":"%(asctime)s","level":"%(levelname)s",'
            '"logger":"%(name)s","message":%(message)s}'
        )
    )
    root = logging.getLogger()
    root.setLevel(getattr(logging, level.upper(), logging.INFO))
    root.handlers.clear()
    root.addHandler(handler)


def process_finding(
    config: Config,
    finding: dict[str, Any],
) -> dict[str, Any]:
    """Process a single finding end-to-end.

    Parameters
    ----------
    config : Config
        Application configuration.
    finding : dict
        Row from the ``findings`` table.

    Returns
    -------
    dict
        Summary of what happened: ``status``, ``action``, ``pr_url``, etc.
    """
    finding_id: uuid.UUID = finding["id"]
    resource_id: str = finding.get("resource_id", "")
    tf_address: str = finding.get("tf_address", "")

    result: dict[str, Any] = {
        "finding_id": str(finding_id),
        "resource_id": resource_id,
        "status": "skipped",
    }

    # Mark as processing
    update_finding_status(config, finding_id, "processing")

    # --- Step 1: Bedrock analysis ---
    try:
        recommendation = analyse_finding(config, finding)
    except Exception as exc:
        logger.error(
            json.dumps(
                {
                    "event": "bedrock_analysis_error",
                    "finding_id": str(finding_id),
                    "error": str(exc),
                }
            )
        )
        create_audit_log(
            config,
            event_type="processing_error",
            resource_id=resource_id,
            finding_id=finding_id,
            details={"stage": "bedrock_analysis", "error": str(exc)},
        )
        update_finding_status(config, finding_id, "open")
        result["status"] = "error"
        result["error"] = str(exc)
        return result

    action = recommendation["action"]
    risk_level = recommendation["risk_level"]
    reasoning = recommendation["reasoning"]
    estimated_savings = float(finding.get("estimated_monthly_cost", 0))

    # --- Step 2: Store recommendation ---
    rec_id = create_recommendation(
        config,
        finding_id=finding_id,
        action=action,
        risk_level=risk_level,
        reasoning=reasoning,
        estimated_savings=estimated_savings,
        model_id=config.bedrock_model_id,
    )
    result["action"] = action
    result["risk_level"] = risk_level

    # --- Step 3: Guardrails ---
    is_valid, guardrail_reason = validate_recommendation(
        config, finding, recommendation
    )

    if not is_valid:
        logger.info(
            json.dumps(
                {
                    "event": "guardrail_blocked",
                    "finding_id": str(finding_id),
                    "reason": guardrail_reason,
                }
            )
        )
        update_finding_status(config, finding_id, "ignored")
        result["status"] = "blocked_by_guardrail"
        result["guardrail_reason"] = guardrail_reason
        return result

    if action == "ignore":
        update_finding_status(config, finding_id, "ignored")
        result["status"] = "ignored"
        return result

    # --- Step 4: Terraform AST fix ---
    if not tf_address:
        logger.warning(
            json.dumps(
                {
                    "event": "missing_tf_address",
                    "finding_id": str(finding_id),
                }
            )
        )
        result["status"] = "skipped_no_tf_address"
        return result

    tf_snapshot = snapshot_tf_tree(config.terraform_dir)
    tf_ok, plan_output = apply_and_verify(
        config, tf_address, action, finding, recommendation
    )

    if not tf_ok:
        logger.error(
            json.dumps(
                {
                    "event": "terraform_fix_failed",
                    "finding_id": str(finding_id),
                    "error": plan_output,
                }
            )
        )
        create_audit_log(
            config,
            event_type="terraform_fix_failed",
            resource_id=resource_id,
            finding_id=finding_id,
            recommendation_id=rec_id,
            details={"error": plan_output},
        )
        result["status"] = "terraform_failed"
        result["error"] = plan_output
        return result

    # --- Step 4.5: Pre-PR Ephemeral Staging + k6 P99 Latency Verification Gate ---
    load_cfg = (finding.get("metrics") or {}).get("load_verification") or {}
    staging_dir = load_cfg.get("staging_tf_dir") or getattr(config, "staging_tf_dir", "")
    baseline_url = load_cfg.get("baseline_url")
    candidate_url = load_cfg.get("candidate_url")

    if action == "resize" and (staging_dir or (baseline_url and candidate_url)):
        try:
            load_result = run_pre_pr_load_verification(
                baseline_url=baseline_url,
                candidate_url=candidate_url,
                staging_tf_dir=staging_dir or None,
                staging_tf_vars=load_cfg.get("tf_vars"),
                replay_requests=load_cfg.get("replay_requests"),
                vus=int(load_cfg.get("vus", 6)),
                iterations=int(load_cfg.get("iterations", 60)),
                max_p99_degradation_pct=float(
                    getattr(config, "max_p99_degradation_pct", 5.0)
                ),
            )
        except Exception as exc:
            restore_tf_tree(config.terraform_dir, tf_snapshot)
            create_audit_log(
                config,
                event_type="pr_aborted_load_harness_error",
                resource_id=resource_id,
                finding_id=finding_id,
                recommendation_id=rec_id,
                details={"error": str(exc)},
            )
            update_finding_status(config, finding_id, "ignored")
            result["status"] = "aborted_load_error"
            result["error"] = str(exc)
            return result

        recommendation = {**recommendation, "load_verification": load_result.to_dict()}
        if not load_result.passed:
            restore_tf_tree(config.terraform_dir, tf_snapshot)
            logger.warning(
                json.dumps(
                    {
                        "event": "pr_aborted_p99_regression",
                        "finding_id": str(finding_id),
                        "abort_reason": load_result.abort_reason,
                        "p99_degradation_pct": load_result.p99_degradation_pct,
                        "error_rate_delta": load_result.error_rate_delta,
                    }
                )
            )
            create_audit_log(
                config,
                event_type="pr_aborted_p99_regression",
                resource_id=resource_id,
                finding_id=finding_id,
                recommendation_id=rec_id,
                details=load_result.to_dict(),
            )
            update_finding_status(config, finding_id, "ignored")
            result["status"] = "aborted_p99_regression"
            result["abort_reason"] = load_result.abort_reason
            result["load_verification"] = load_result.to_dict()
            return result

        create_audit_log(
            config,
            event_type="pre_pr_load_verified",
            resource_id=resource_id,
            finding_id=finding_id,
            recommendation_id=rec_id,
            details=load_result.to_dict(),
        )
        result["load_verification"] = load_result.to_dict()

    # --- Step 5: GitHub PR ---
    # Check for duplicate PRs before creating
    dup = check_duplicate_pr(config, resource_id)
    if dup is not None:
        logger.info(
            json.dumps(
                {
                    "event": "duplicate_pr_exists",
                    "finding_id": str(finding_id),
                    "existing_pr": dup,
                }
            )
        )
        result["status"] = "duplicate_pr"
        result["existing_pr"] = dup
        return result

    pr_result = create_pr(config, finding, recommendation, plan_output)

    if "error" in pr_result:
        logger.error(
            json.dumps(
                {
                    "event": "pr_creation_failed",
                    "finding_id": str(finding_id),
                    "error": pr_result["error"],
                }
            )
        )
        result["status"] = "pr_failed"
        result["error"] = pr_result["error"]
        return result

    # --- Step 6: Update DB ---
    update_recommendation_pr(
        config,
        recommendation_id=rec_id,
        pr_url=pr_result["pr_url"],
        pr_number=pr_result["pr_number"],
        pr_status="open",
    )
    update_finding_status(config, finding_id, "resolved")

    result["status"] = "success"
    result["pr_url"] = pr_result["pr_url"]
    result["pr_number"] = pr_result["pr_number"]
    return result


def run(config: Config | None = None) -> None:
    """Main entry point — process all unprocessed findings.

    Parameters
    ----------
    config : Config | None
        If ``None``, configuration is loaded from environment variables.
    """
    if config is None:
        load_dotenv()
        config = load_config()

    _setup_logging(config.log_level)

    logger.info(
        json.dumps(
            {
                "event": "agent_run_started",
                "dry_run": config.dry_run,
                "max_prs_per_run": config.max_prs_per_run,
                "bedrock_model": config.bedrock_model_id,
            }
        )
    )

    create_audit_log(
        config,
        event_type="agent_run_started",
        details={
            "dry_run": config.dry_run,
            "max_prs_per_run": config.max_prs_per_run,
        },
    )

    # Fetch findings
    findings = get_unprocessed_findings(config)
    logger.info(
        json.dumps(
            {
                "event": "findings_fetched",
                "count": len(findings),
            }
        )
    )

    if not findings:
        logger.info(json.dumps({"event": "no_findings_to_process"}))
        return

    prs_opened = 0
    results: list[dict[str, Any]] = []

    for finding in findings:
        if prs_opened >= config.max_prs_per_run:
            logger.info(
                json.dumps(
                    {
                        "event": "max_prs_reached",
                        "limit": config.max_prs_per_run,
                    }
                )
            )
            break

        try:
            result = process_finding(config, finding)
            results.append(result)

            if result.get("status") == "success":
                prs_opened += 1

        except Exception as exc:
            logger.error(
                json.dumps(
                    {
                        "event": "finding_processing_error",
                        "finding_id": str(finding.get("id")),
                        "error": str(exc),
                    }
                )
            )
            results.append(
                {
                    "finding_id": str(finding.get("id")),
                    "status": "error",
                    "error": str(exc),
                }
            )
            # Continue to next finding — one failure doesn't stop the run

    # Summary
    summary = {
        "total_findings": len(findings),
        "processed": len(results),
        "prs_opened": prs_opened,
        "successes": sum(1 for r in results if r["status"] == "success"),
        "blocked": sum(
            1 for r in results if r["status"] == "blocked_by_guardrail"
        ),
        "ignored": sum(1 for r in results if r["status"] == "ignored"),
        "errors": sum(1 for r in results if r["status"] == "error"),
    }
    logger.info(json.dumps({"event": "agent_run_completed", **summary}))

    create_audit_log(
        config,
        event_type="agent_run_completed",
        details=summary,
    )


if __name__ == "__main__":
    run()
