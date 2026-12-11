"""Deterministic Terraform file edits — the LLM never writes HCL.

All modifications are templated string operations: commenting-out blocks,
swapping ``instance_type`` values, etc.  After every edit the file is
validated with ``terraform fmt``, ``terraform validate``, and ``terraform
plan``.
"""

from __future__ import annotations

import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from agent.config import Config
from agent.db import create_audit_log

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

ALLOWED_RESOURCE_TYPES: list[str] = [
    "aws_instance",
    "aws_ebs_volume",
    "aws_eip",
]

INSTANCE_TYPE_PATTERN = re.compile(r"^[a-z][a-z0-9-]{0,12}\.[a-z0-9]{2,12}$")

# ---------------------------------------------------------------------------
# Block location
# ---------------------------------------------------------------------------


def locate_resource_block(
    tf_dir: str,
    tf_address: str,
) -> tuple[str, int, int] | None:
    """Find the HCL resource block matching *tf_address*.

    Scans every ``.tf`` file in *tf_dir* for a ``resource`` block whose
    type and name match *tf_address* (e.g. ``aws_instance.idle_1``).

    Parameters
    ----------
    tf_dir : str
        Path to the directory containing ``.tf`` files.
    tf_address : str
        Terraform resource address like ``aws_instance.idle_1``.

    Returns
    -------
    tuple[str, int, int] | None
        ``(file_path, start_line, end_line)`` with **0-based** inclusive
        line indices, or ``None`` if not found.
    """
    parts = tf_address.split(".", 1)
    if len(parts) != 2:
        logger.error(
            json.dumps(
                {
                    "event": "invalid_tf_address",
                    "tf_address": tf_address,
                }
            )
        )
        return None

    res_type, res_name = parts

    # Validate resource type against allow list
    if res_type not in ALLOWED_RESOURCE_TYPES:
        logger.warning(
            json.dumps(
                {
                    "event": "disallowed_resource_type",
                    "resource_type": res_type,
                    "tf_address": tf_address,
                }
            )
        )
        return None

    # Pattern: resource "type" "name" {
    pattern = re.compile(
        rf'^resource\s+"({re.escape(res_type)})"\s+"({re.escape(res_name)})"\s*\{{'
    )

    for tf_file in sorted(Path(tf_dir).glob("*.tf")):
        lines = tf_file.read_text().splitlines()
        for idx, line in enumerate(lines):
            if pattern.match(line.strip()):
                # Find the matching closing brace
                brace_depth = 0
                for end_idx in range(idx, len(lines)):
                    brace_depth += lines[end_idx].count("{")
                    brace_depth -= lines[end_idx].count("}")
                    if brace_depth == 0:
                        logger.info(
                            json.dumps(
                                {
                                    "event": "resource_block_found",
                                    "tf_address": tf_address,
                                    "file": str(tf_file),
                                    "start_line": idx,
                                    "end_line": end_idx,
                                }
                            )
                        )
                        return str(tf_file), idx, end_idx
    logger.warning(
        json.dumps(
            {
                "event": "resource_block_not_found",
                "tf_address": tf_address,
                "tf_dir": tf_dir,
            }
        )
    )
    return None


# ---------------------------------------------------------------------------
# Edit operations
# ---------------------------------------------------------------------------


def apply_delete(
    tf_dir: str,
    tf_address: str,
    reason: str = "",
) -> bool:
    """Comment out an entire resource block.

    Each line in the block is prepended with ``# ``.  A header comment is
    added with the reason and UTC timestamp.

    Parameters
    ----------
    tf_dir : str
        Directory containing ``.tf`` files.
    tf_address : str
        Terraform address of the resource to delete.
    reason : str
        Human-readable reason for removal.

    Returns
    -------
    bool
        ``True`` if the edit was applied successfully.
    """
    loc = locate_resource_block(tf_dir, tf_address)
    if loc is None:
        return False

    file_path, start, end = loc
    lines = Path(file_path).read_text().splitlines(keepends=True)
    block_text = "".join(lines[start : end + 1]).lower()

    # Defense-in-depth: block removal if HCL block declares prevent_destroy or protected tag
    if "prevent_destroy" in block_text or re.search(r'protected\s*=\s*"?true"?', block_text):
        logger.warning(
            json.dumps(
                {
                    "event": "terraform_delete_blocked_protected_hcl",
                    "tf_address": tf_address,
                    "file": file_path,
                }
            )
        )
        return False

    # Keep a backup for revert
    backup = list(lines)

    # Strip newlines from reason so untrusted text cannot break out of an HCL comment
    safe_reason = reason.replace("\r", " ").replace("\n", " ").strip()[:200]
    timestamp = datetime.now(timezone.utc).isoformat()
    header = (
        f"# [CostPilot] Removed {tf_address} — {safe_reason} ({timestamp})\n"
    )

    new_lines: list[str] = []
    for i, line in enumerate(lines):
        if i == start:
            new_lines.append(header)
        if start <= i <= end:
            new_lines.append("# " + line)
        else:
            new_lines.append(line)

    Path(file_path).write_text("".join(new_lines))
    logger.info(
        json.dumps(
            {
                "event": "terraform_delete_applied",
                "tf_address": tf_address,
                "file": file_path,
            }
        )
    )
    return True


def apply_resize(
    tf_dir: str,
    tf_address: str,
    new_instance_type: str,
) -> bool:
    """Replace the ``instance_type`` value inside a resource block.

    Parameters
    ----------
    tf_dir : str
        Directory containing ``.tf`` files.
    tf_address : str
        Terraform address of the resource.
    new_instance_type : str
        New instance type string, e.g. ``t3.nano``.

    Returns
    -------
    bool
        ``True`` if the substitution was made.
    """
    if not INSTANCE_TYPE_PATTERN.match(new_instance_type):
        logger.warning(
            json.dumps(
                {
                    "event": "invalid_instance_type_rejected",
                    "tf_address": tf_address,
                    "new_instance_type": new_instance_type[:64],
                }
            )
        )
        return False

    loc = locate_resource_block(tf_dir, tf_address)
    if loc is None:
        return False

    file_path, start, end = loc
    lines = Path(file_path).read_text().splitlines(keepends=True)

    instance_type_re = re.compile(
        r'(\s*instance_type\s*=\s*")([^"]+)(")'
    )

    found = False
    for i in range(start, end + 1):
        m = instance_type_re.search(lines[i])
        if m:
            lines[i] = instance_type_re.sub(
                rf"\g<1>{new_instance_type}\3", lines[i]
            )
            found = True
            break

    if not found:
        logger.warning(
            json.dumps(
                {
                    "event": "instance_type_not_found",
                    "tf_address": tf_address,
                    "file": file_path,
                }
            )
        )
        return False

    Path(file_path).write_text("".join(lines))
    logger.info(
        json.dumps(
            {
                "event": "terraform_resize_applied",
                "tf_address": tf_address,
                "new_instance_type": new_instance_type,
                "file": file_path,
            }
        )
    )
    return True


# ---------------------------------------------------------------------------
# Terraform toolchain
# ---------------------------------------------------------------------------


def run_terraform_fmt(tf_dir: str) -> bool:
    """Run ``terraform fmt`` on *tf_dir*.

    Returns
    -------
    bool
        ``True`` if formatting succeeded.
    """
    try:
        subprocess.run(
            ["terraform", "fmt", tf_dir],
            capture_output=True,
            text=True,
            check=True,
            timeout=60,
        )
        return True
    except subprocess.CalledProcessError as exc:
        logger.error(
            json.dumps(
                {
                    "event": "terraform_fmt_failed",
                    "stderr": exc.stderr[:500],
                }
            )
        )
        return False


def run_terraform_validate(tf_dir: str) -> bool:
    """Run ``terraform validate`` on *tf_dir*.

    Returns
    -------
    bool
        ``True`` if the configuration is valid.
    """
    try:
        subprocess.run(
            ["terraform", "validate"],
            capture_output=True,
            text=True,
            check=True,
            cwd=tf_dir,
            timeout=120,
        )
        return True
    except subprocess.CalledProcessError as exc:
        logger.error(
            json.dumps(
                {
                    "event": "terraform_validate_failed",
                    "stderr": exc.stderr[:500],
                }
            )
        )
        return False


def run_terraform_plan(tf_dir: str) -> str | None:
    """Run ``terraform plan`` and return the stdout output.

    Returns
    -------
    str | None
        Plan output on success, ``None`` on failure.
    """
    try:
        result = subprocess.run(
            ["terraform", "plan", "-no-color"],
            capture_output=True,
            text=True,
            check=True,
            cwd=tf_dir,
            timeout=300,
        )
        return result.stdout
    except subprocess.CalledProcessError as exc:
        logger.error(
            json.dumps(
                {
                    "event": "terraform_plan_failed",
                    "stderr": exc.stderr[:500],
                }
            )
        )
        return None


# ---------------------------------------------------------------------------
# High-level apply & verify
# ---------------------------------------------------------------------------


def apply_and_verify(
    config: Config,
    tf_address: str,
    action: str,
    finding: dict[str, Any],
    recommendation: dict[str, Any],
) -> tuple[bool, str]:
    """Apply a Terraform edit, validate, plan, and return the result.

    If validation fails the change is reverted.

    Parameters
    ----------
    config : Config
        Application configuration.
    tf_address : str
        Terraform resource address.
    action : str
        ``delete`` or ``resize``.
    finding : dict
        Finding row.
    recommendation : dict
        Recommendation data.

    Returns
    -------
    tuple[bool, str]
        ``(success, plan_output_or_error_message)``.
    """
    tf_dir = config.terraform_dir

    # Validate resource type in allow list
    res_type = tf_address.split(".")[0] if "." in tf_address else ""
    if res_type not in ALLOWED_RESOURCE_TYPES:
        msg = f"Resource type '{res_type}' not in ALLOWED_RESOURCE_TYPES"
        logger.warning(json.dumps({"event": "tf_edit_blocked", "reason": msg}))
        return False, msg

    # Backup all .tf files for revert
    tf_path = Path(tf_dir)
    backups: dict[str, str] = {}
    for tf_file in tf_path.glob("*.tf"):
        backups[str(tf_file)] = tf_file.read_text()

    # Apply the edit
    if action == "delete":
        reason = recommendation.get("reasoning", "Cost optimization")
        ok = apply_delete(tf_dir, tf_address, reason=reason)
    elif action == "resize":
        new_type = recommendation.get("new_instance_type", "t3.nano")
        ok = apply_resize(tf_dir, tf_address, new_type)
    else:
        return False, f"Unsupported action: {action}"

    if not ok:
        return False, f"Failed to apply {action} to {tf_address}"

    # Format
    run_terraform_fmt(tf_dir)

    # Validate — revert on failure
    if not run_terraform_validate(tf_dir):
        logger.error(
            json.dumps(
                {
                    "event": "terraform_validation_failed_reverting",
                    "tf_address": tf_address,
                }
            )
        )
        # Revert
        for fpath, content in backups.items():
            Path(fpath).write_text(content)
        create_audit_log(
            config,
            event_type="terraform_edit_reverted",
            resource_id=finding.get("resource_id"),
            finding_id=finding.get("id"),
            details={
                "tf_address": tf_address,
                "action": action,
                "reason": "terraform validate failed",
            },
        )
        return False, "Terraform validation failed — change reverted"

    # Plan
    plan_output = run_terraform_plan(tf_dir)
    if plan_output is None:
        # Revert on plan failure too
        for fpath, content in backups.items():
            Path(fpath).write_text(content)
        create_audit_log(
            config,
            event_type="terraform_edit_reverted",
            resource_id=finding.get("resource_id"),
            finding_id=finding.get("id"),
            details={
                "tf_address": tf_address,
                "action": action,
                "reason": "terraform plan failed",
            },
        )
        return False, "Terraform plan failed — change reverted"

    create_audit_log(
        config,
        event_type="terraform_edit_applied",
        resource_id=finding.get("resource_id"),
        finding_id=finding.get("id"),
        details={
            "tf_address": tf_address,
            "action": action,
            "plan_preview": plan_output[:500],
        },
    )
    return True, plan_output
