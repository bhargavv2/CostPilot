"""GitHub PR automation for CostPilot using PyGithub."""

from __future__ import annotations

import json
import logging
import re
from typing import Any

try:
    from github import Github, GithubException
except ImportError:
    Github = None  # type: ignore[assignment]
    GithubException = Exception  # type: ignore[assignment]

from agent.config import Config
from agent.db import create_audit_log

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Branch naming
# ---------------------------------------------------------------------------


def create_fix_branch(
    config: Config,
    finding: dict[str, Any],
) -> str:
    """Generate a deterministic branch name for a fix.

    Format: ``costpilot/fix/{resource_type}/{short_id}``

    Parameters
    ----------
    config : Config
        Application configuration.
    finding : dict
        Finding row.

    Returns
    -------
    str
        Branch name.
    """
    resource_type = finding.get("resource_type", "unknown")
    resource_id = finding.get("resource_id", "unknown")
    # Take last 8 chars of the resource ID as short ID
    short_id = re.sub(r"[^a-zA-Z0-9_-]", "-", resource_id[-8:])
    branch = f"costpilot/fix/{resource_type}/{short_id}"
    logger.info(
        json.dumps(
            {
                "event": "branch_name_created",
                "branch": branch,
                "resource_id": resource_id,
            }
        )
    )
    return branch


# ---------------------------------------------------------------------------
# Duplicate check
# ---------------------------------------------------------------------------


def check_duplicate_pr(
    config: Config,
    resource_id: str,
) -> int | None:
    """Check if an open PR already exists for this resource.

    Searches open PRs for the ``costpilot`` label containing the
    resource ID in the title or body.

    Parameters
    ----------
    config : Config
        Application configuration.
    resource_id : str
        AWS resource identifier.

    Returns
    -------
    int | None
        PR number if a duplicate exists, otherwise ``None``.
    """
    try:
        gh = Github(config.github_token, timeout=10)
        repo = gh.get_repo(config.github_repo)
        open_prs = repo.get_pulls(state="open")
        short_id = resource_id[-8:]
        for pr in open_prs:
            labels = [lbl.name for lbl in pr.labels]
            if "costpilot" in labels and short_id in (pr.title + pr.body):
                logger.info(
                    json.dumps(
                        {
                            "event": "duplicate_pr_found",
                            "pr_number": pr.number,
                            "resource_id": resource_id,
                        }
                    )
                )
                return pr.number
    except GithubException as exc:
        logger.error(
            json.dumps(
                {
                    "event": "github_duplicate_check_failed",
                    "error": str(exc),
                }
            )
        )
    return None


# ---------------------------------------------------------------------------
# PR body construction
# ---------------------------------------------------------------------------

_RISK_BADGES: dict[str, str] = {
    "low": "🟢 Low",
    "medium": "🟡 Medium",
    "high": "🔴 High",
}


def _build_pr_body(
    finding: dict[str, Any],
    recommendation: dict[str, Any],
    plan_output: str,
) -> str:
    """Build a rich Markdown PR body.

    Parameters
    ----------
    finding : dict
        Finding row.
    recommendation : dict
        Recommendation data.
    plan_output : str
        Output of ``terraform plan``.

    Returns
    -------
    str
        Markdown body.
    """
    action = recommendation.get("action", "unknown")
    risk = recommendation.get("risk_level", "unknown")
    reasoning = recommendation.get("reasoning", "")
    savings = recommendation.get("estimated_savings", finding.get("estimated_monthly_cost", 0))
    badge = _RISK_BADGES.get(risk, risk)

    body = f"""## Summary

CostPilot has identified a cost-optimization opportunity and automatically
generated this deterministic Terraform change.

**Action:** `{action}` | **Risk:** {badge}

---

## Resource Details

| Field | Value |
|-------|-------|
| **Resource Type** | `{finding.get('resource_type', 'N/A')}` |
| **Resource Name** | `{finding.get('resource_name', 'N/A')}` |
| **Resource ID** | `{finding.get('resource_id', 'N/A')}` |
| **Region** | `{finding.get('region', 'N/A')}` |
| **Issue** | {finding.get('issue', 'N/A')} |
| **Terraform Address** | `{finding.get('tf_address', 'N/A')}` |

---

## AI Analysis

> {reasoning}

**Risk Level:** {badge}"""

    load_ver = recommendation.get("load_verification")
    if isinstance(load_ver, dict) and load_ver.get("baseline") and load_ver.get("candidate"):
        b = load_ver["baseline"]
        c = load_ver["candidate"]
        body += f"""

---

## Pre-PR Ephemeral Staging & Traffic Replay (`{load_ver.get('engine', 'k6')}`)

| Environment | Requests | Error Rate | P50 (ms) | P95 (ms) | P99 (ms) |
|---|---:|---:|---:|---:|---:|
| **Baseline (Original)** | {b['requests']} | {b['error_rate'] * 100:.2f}% | {b['p50_ms']:.2f} | {b['p95_ms']:.2f} | {b['p99_ms']:.2f} |
| **Candidate (Downsized)** | {c['requests']} | {c['error_rate'] * 100:.2f}% | {c['p50_ms']:.2f} | {c['p95_ms']:.2f} | {c['p99_ms']:.2f} |

- **P99 Latency Delta:** `{load_ver['p99_degradation_pct']:+.2f}%` (gate `<= +{load_ver.get('max_p99_degradation_pct', 5.0):.1f}%`)
- **Staging Torn Down:** `{load_ver.get('staging_destroyed', False)}`"""

    body += f"""

---

## Terraform Plan

```hcl
{plan_output[:5000]}
```

---

## Estimated Savings

**~${savings}/mo**

---

## Rollback Instructions

To revert this change:

1. Close this PR without merging.
2. If already merged, run:
   ```bash
   git revert <merge-commit-sha>
   terraform apply
   ```

---

> ⚠️ **Auto-generated by CostPilot** — Edited deterministically via HashiCorp `hclwrite` AST (with `moved {{}}` blocks when refactoring module paths). Please review the Terraform plan carefully before merging.
"""
    return body


# ---------------------------------------------------------------------------
# PR creation
# ---------------------------------------------------------------------------


def create_pr(
    config: Config,
    finding: dict[str, Any],
    recommendation: dict[str, Any],
    plan_output: str,
) -> dict[str, Any]:
    """Create a GitHub pull request with the Terraform fix.

    Parameters
    ----------
    config : Config
        Application configuration.
    finding : dict
        Finding row from the database.
    recommendation : dict
        Recommendation with ``action``, ``risk_level``, ``reasoning``.
    plan_output : str
        Output of ``terraform plan``.

    Returns
    -------
    dict
        ``{"pr_url": str, "pr_number": int}`` on success, or
        ``{"error": str}`` on failure.
    """
    action = recommendation.get("action", "unknown")
    resource_type = finding.get("resource_type", "unknown")
    resource_name = finding.get("resource_name", resource_type)
    risk = recommendation.get("risk_level", "unknown")
    savings = recommendation.get(
        "estimated_savings", finding.get("estimated_monthly_cost", 0)
    )

    title = (
        f"[CostPilot] {action} {resource_type}: "
        f"{resource_name} — Save ~${savings}/mo"
    )
    body = _build_pr_body(finding, recommendation, plan_output)
    branch_name = create_fix_branch(config, finding)
    labels = ["costpilot", f"risk-{risk}", action]

    if config.dry_run:
        logger.info(
            json.dumps(
                {
                    "event": "dry_run_pr_skipped",
                    "title": title,
                    "branch": branch_name,
                }
            )
        )
        return {"pr_url": "dry-run", "pr_number": 0}

    try:
        gh = Github(config.github_token, timeout=10)
        repo = gh.get_repo(config.github_repo)

        # Get the base branch SHA
        base_ref = repo.get_branch(config.github_base_branch)
        base_sha = base_ref.commit.sha

        # Create branch
        repo.create_git_ref(
            ref=f"refs/heads/{branch_name}",
            sha=base_sha,
        )

        # Commit changed .tf files recursively (including nested modules and moves.tf)
        from pathlib import Path

        tf_path = Path(config.terraform_dir)
        tf_root_name = tf_path.name
        for tf_file in sorted(tf_path.rglob("*.tf")):
            if ".terraform" in tf_file.parts:
                continue
            rel_path = tf_file.relative_to(tf_path).as_posix()
            content = tf_file.read_text()
            tf_repo_path = f"{tf_root_name}/{rel_path}"
            try:
                existing = repo.get_contents(tf_repo_path, ref=branch_name)
                repo.update_file(
                    path=tf_repo_path,
                    message=f"[CostPilot] {action} {finding.get('tf_address', '')}",
                    content=content,
                    sha=existing.sha,  # type: ignore[union-attr]
                    branch=branch_name,
                )
            except GithubException:
                repo.create_file(
                    path=tf_repo_path,
                    message=f"[CostPilot] {action} {finding.get('tf_address', '')}",
                    content=content,
                    branch=branch_name,
                )

        # Create pull request
        pr = repo.create_pull(
            title=title,
            body=body,
            head=branch_name,
            base=config.github_base_branch,
        )

        # Add labels (create if missing)
        for label_name in labels:
            try:
                repo.get_label(label_name)
            except GithubException:
                repo.create_label(
                    name=label_name, color="0e8a16"
                )
            pr.add_to_labels(label_name)

        create_audit_log(
            config,
            event_type="pr_created",
            resource_id=finding.get("resource_id"),
            finding_id=finding.get("id"),
            details={
                "pr_number": pr.number,
                "pr_url": pr.html_url,
                "branch": branch_name,
                "title": title,
            },
        )

        logger.info(
            json.dumps(
                {
                    "event": "pr_created",
                    "pr_number": pr.number,
                    "pr_url": pr.html_url,
                }
            )
        )
        return {"pr_url": pr.html_url, "pr_number": pr.number}

    except GithubException as exc:
        logger.error(
            json.dumps(
                {
                    "event": "pr_creation_failed",
                    "error": str(exc),
                    "resource_id": finding.get("resource_id"),
                }
            )
        )
        return {"error": str(exc)}


# ---------------------------------------------------------------------------
# Status update
# ---------------------------------------------------------------------------


def update_pr_status(
    config: Config,
    pr_number: int,
    status: str,
) -> None:
    """Update a PR's state (for webhook / polling integrations).

    Parameters
    ----------
    config : Config
        Application configuration.
    pr_number : int
        GitHub PR number.
    status : str
        New state — ``open``, ``closed``, etc.
    """
    try:
        gh = Github(config.github_token, timeout=10)
        repo = gh.get_repo(config.github_repo)
        pr = repo.get_pull(pr_number)
        if status == "closed":
            pr.edit(state="closed")
        logger.info(
            json.dumps(
                {
                    "event": "pr_status_updated",
                    "pr_number": pr_number,
                    "status": status,
                }
            )
        )
    except GithubException as exc:
        logger.error(
            json.dumps(
                {
                    "event": "pr_status_update_failed",
                    "pr_number": pr_number,
                    "error": str(exc),
                }
            )
        )
