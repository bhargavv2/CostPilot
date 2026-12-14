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
    "aws_db_instance",
    "aws_rds_cluster_instance",
    "aws_ebs_volume",
    "aws_eip",
    "aws_launch_template",
]

INSTANCE_TYPE_PATTERN = re.compile(r"^(?:db\.)?[a-z][a-z0-9-]{0,12}\.[a-z0-9]{2,14}$")

_GO_MODULE_DIR = Path(__file__).resolve().parent.parent / "hclrefactor"


def _resolve_go_hcl_command(explicit_bin: str = "") -> list[str] | None:
    """Resolve the Go hclwrite refactoring executable or `go run` command."""
    candidates = [
        explicit_bin.strip(),
        os.environ.get("HCL_REFACTOR_BIN", "").strip(),
        str(_GO_MODULE_DIR / "costpilot-hcl-refactor"),
        shutil.which("costpilot-hcl-refactor") or "",
    ]
    for c in candidates:
        if c and os.path.isfile(c) and os.access(c, os.X_OK):
            return [c]
    return None


def invoke_go_hcl_refactor(
    tf_dir: str,
    action: str,
    tf_address: str,
    *,
    attribute: str = "",
    new_value: str = "",
    new_address: str = "",
    dry_run: bool = False,
    explicit_bin: str = "",
    use_go_run_fallback: bool = True,
) -> dict[str, Any] | None:
    """Invoke CostPilot's HashiCorp hclwrite AST refactoring engine (in Go).

    Returns parsed JSON result dict when the Go engine ran, or ``None`` if no
    Go binary/toolchain is available in this runtime environment.
    """
    cmd_prefix = _resolve_go_hcl_command(explicit_bin)
    cwd_arg: str | None = None
    if cmd_prefix is None and use_go_run_fallback and _GO_MODULE_DIR.is_dir():
        go_bin = shutil.which("go")
        if go_bin:
            cmd_prefix = [go_bin, "run", "."]
            cwd_arg = str(_GO_MODULE_DIR)

    if cmd_prefix is None:
        return None

    args = [
        *cmd_prefix,
        "-dir", str(Path(tf_dir).resolve()),
        "-action", action,
        "-address", tf_address,
    ]
    if attribute:
        args.extend(["-attr", attribute])
    if new_value:
        args.extend(["-value", new_value])
    if new_address:
        args.extend(["-new-address", new_address])
    if dry_run:
        args.append("-dry-run")

    proc = subprocess.run(
        args,
        cwd=cwd_arg,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    try:
        parsed = json.loads(proc.stdout)
    except json.JSONDecodeError:
        parsed = {"ok": False, "error": proc.stderr.strip() or proc.stdout.strip() or f"exit {proc.returncode}"}
    return parsed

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


def _extract_resource_type(tf_address: str) -> str:
    """Return Terraform resource type from either `type.name` or `module.X.type.name`."""
    parts = [p for p in tf_address.strip().split(".") if p]
    if len(parts) < 2:
        return ""
    if parts[0] == "module" and len(parts) >= 4:
        return parts[-2]
    return parts[0]


def snapshot_tf_tree(tf_dir: str) -> dict[str, str]:
    """Read all recursive ``.tf`` files under *tf_dir* for atomic rollback."""
    tf_path = Path(tf_dir)
    if not tf_path.is_dir():
        return {}
    return {
        str(p): p.read_text()
        for p in sorted(tf_path.rglob("*.tf"))
        if ".terraform" not in p.parts
    }


def restore_tf_tree(tf_dir: str, snapshot: dict[str, str]) -> None:
    """Restore *.tf files to *snapshot* and delete any newly added *.tf files (e.g. moves.tf)."""
    tf_path = Path(tf_dir)
    if tf_path.is_dir():
        for existing in tf_path.rglob("*.tf"):
            if ".terraform" in existing.parts:
                continue
            if str(existing) not in snapshot:
                existing.unlink(missing_ok=True)
    for fpath, content in snapshot.items():
        Path(fpath).write_text(content)


def apply_resize(
    tf_dir: str,
    tf_address: str,
    new_instance_type: str,
    *,
    attribute: str = "",
    new_address: str = "",
    hcl_refactor_bin: str = "",
) -> bool:
    """Replace resource spec in place via Go ``hclwrite`` AST engine (or safe fallback).

    Automatically supports nested Terraform modules and ``moved {}`` generation
    when *new_address* differs from *tf_address*.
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

    res_type = _extract_resource_type(tf_address)
    target_attr = attribute or (
        "instance_class"
        if res_type in ("aws_db_instance", "aws_rds_cluster_instance")
        else "type"
        if res_type == "aws_ebs_volume"
        else "instance_type"
    )

    go_result = invoke_go_hcl_refactor(
        tf_dir,
        "move" if new_address else "resize",
        tf_address,
        attribute=target_attr,
        new_value=new_instance_type,
        new_address=new_address,
        explicit_bin=hcl_refactor_bin,
    )
    if go_result is not None:
        if go_result.get("ok"):
            logger.info(
                json.dumps(
                    {
                        "event": "terraform_ast_resize_applied",
                        "engine": "go-hclwrite",
                        "tf_address": tf_address,
                        "new_address": go_result.get("new_address", tf_address),
                        "moved_generated": bool(go_result.get("moved_generated")),
                        "attribute": target_attr,
                        "new_value": new_instance_type,
                        "file": go_result.get("file_path", ""),
                    }
                )
            )
            return True
        logger.warning(
            json.dumps(
                {
                    "event": "terraform_ast_resize_rejected",
                    "engine": "go-hclwrite",
                    "tf_address": tf_address,
                    "error": go_result.get("error", "unknown"),
                }
            )
        )
        return False

    # Lightweight Python fallback when Go CLI is unavailable
    loc = locate_resource_block(tf_dir, tf_address)
    if loc is None:
        return False

    file_path, start, end = loc
    lines = Path(file_path).read_text().splitlines(keepends=True)

    attr_re = re.compile(rf'(\s*{re.escape(target_attr)}\s*=\s*")([^"]+)(")')

    found = False
    for i in range(start, end + 1):
        m = attr_re.search(lines[i])
        if m:
            lines[i] = attr_re.sub(rf"\g<1>{new_instance_type}\3", lines[i])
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
                "engine": "python-fallback",
                "tf_address": tf_address,
                "new_instance_type": new_instance_type,
                "file": file_path,
            }
        )
    )
    return True


def apply_move_with_ast(
    tf_dir: str,
    from_address: str,
    to_address: str,
    *,
    new_instance_type: str = "",
    attribute: str = "",
    hcl_refactor_bin: str = "",
) -> dict[str, Any]:
    """Refactor a Terraform address across or within modules and generate ``moved {}`` blocks."""
    go_result = invoke_go_hcl_refactor(
        tf_dir,
        "move",
        from_address,
        attribute=attribute,
        new_value=new_instance_type,
        new_address=to_address,
        explicit_bin=hcl_refactor_bin,
    )
    if go_result is None:
        return {
            "ok": False,
            "error": "Go hclwrite binary/toolchain required for multi-module moved{} AST generation",
        }
    return go_result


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

    # Validate resource type in allow list (supports nested module.X prefixes)
    res_type = _extract_resource_type(tf_address)
    if res_type not in ALLOWED_RESOURCE_TYPES:
        msg = f"Resource type '{res_type}' not in ALLOWED_RESOURCE_TYPES"
        logger.warning(json.dumps({"event": "tf_edit_blocked", "reason": msg}))
        return False, msg

    # Backup all .tf files recursively for atomic revert
    backups = snapshot_tf_tree(tf_dir)

    # Apply the edit
    if action == "delete":
        reason = recommendation.get("reasoning", "Cost optimization")
        ok = apply_delete(tf_dir, tf_address, reason=reason)
    elif action == "resize":
        new_type = recommendation.get("new_instance_type", "t3.nano")
        ok = apply_resize(
            tf_dir,
            tf_address,
            new_type,
            attribute=recommendation.get("attribute", ""),
            new_address=recommendation.get("new_address", ""),
            hcl_refactor_bin=getattr(config, "hcl_refactor_bin", ""),
        )
    else:
        return False, f"Unsupported action: {action}"

    if not ok:
        restore_tf_tree(tf_dir, backups)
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
        restore_tf_tree(tf_dir, backups)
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
        restore_tf_tree(tf_dir, backups)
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
