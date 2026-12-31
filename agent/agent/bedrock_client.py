"""Amazon Bedrock client for cost-optimization analysis.

All sensitive AWS data is redacted before being sent to the model.
"""

from __future__ import annotations

import json
import logging
import random
import re
import time
import uuid
from typing import Any

try:
    import boto3
    from botocore.config import Config as BotoConfig
except ImportError:
    boto3 = None  # type: ignore[assignment]
    BotoConfig = None  # type: ignore[assignment]

try:
    import jsonschema
except ImportError:
    jsonschema = None  # type: ignore[assignment]

from agent.config import Config
from agent.db import create_audit_log
from agent.dependency_graph import evaluate_finding_dependency_proof

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Response schema
# ---------------------------------------------------------------------------

RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "action": {"type": "string", "enum": ["delete", "resize", "ignore"]},
        "risk_level": {"type": "string", "enum": ["low", "medium", "high"]},
        "reasoning": {"type": "string", "minLength": 1},
    },
    "required": ["action", "risk_level", "reasoning"],
    "additionalProperties": False,
}

DEFAULT_RESPONSE: dict[str, str] = {
    "action": "ignore",
    "risk_level": "high",
    "reasoning": "Failed to parse AI response",
}

# ---------------------------------------------------------------------------
# Redaction helpers
# ---------------------------------------------------------------------------

_AWS_ACCOUNT_RE = re.compile(r"\b(\d{8})(\d{4})\b")
_ARN_RE = re.compile(
    r"arn:aws:([a-zA-Z0-9-]+):[a-z0-9-]*:\d{12}:([a-zA-Z0-9_/.-]+)"
)
_IP_RE = re.compile(
    r"\b(?:\d{1,3}\.){3}\d{1,3}\b"
)


def redact_value(value: str) -> str:
    """Redact sensitive information from a string.

    - AWS account IDs (12 digits): keep last 4, mask rest.
    - ARNs: show service and resource type only.
    - IPv4 addresses: replace with ``***.***.***.***``.

    Parameters
    ----------
    value : str
        Raw string potentially containing sensitive data.

    Returns
    -------
    str
        Redacted copy.
    """
    result = value

    # Redact ARNs first (they contain account IDs we don't want double-masked)
    result = _ARN_RE.sub(r"arn:aws:\1:***:***:[\2-type]", result)

    # Redact 12-digit AWS account IDs (keep last 4)
    result = _AWS_ACCOUNT_RE.sub(r"********\2", result)

    # Redact IP addresses
    result = _IP_RE.sub("***.***.***.***", result)

    return result


def redact_dict(data: dict[str, Any]) -> dict[str, Any]:
    """Recursively redact all string values in a dictionary.

    Parameters
    ----------
    data : dict
        Input mapping.

    Returns
    -------
    dict
        Deep copy with every leaf string passed through :func:`redact_value`.
    """
    redacted: dict[str, Any] = {}
    for key, val in data.items():
        if isinstance(val, str):
            redacted[key] = redact_value(val)
        elif isinstance(val, dict):
            redacted[key] = redact_dict(val)
        elif isinstance(val, list):
            redacted[key] = [
                redact_dict(v) if isinstance(v, dict) else
                redact_value(v) if isinstance(v, str) else v
                for v in val
            ]
        else:
            redacted[key] = val
    return redacted


# ---------------------------------------------------------------------------
# Prompt construction
# ---------------------------------------------------------------------------

SYSTEM_PROMPT = (
    "You are a cloud cost analyst for CostPilot.  Your job is to evaluate "
    "whether an AWS resource is safe to remove or resize based on the data "
    "provided.  Respond ONLY with a JSON object matching this schema:\n"
    '{"action": "delete"|"resize"|"ignore", '
    '"risk_level": "low"|"medium"|"high", '
    '"reasoning": "<explanation>"}\n'
    "Rules:\n"
    "- If the resource is marked protected, action MUST be ignore.\n"
    "- If recent metrics show significant activity, action MUST be ignore.\n"
    "- For idle/unattached resources with no activity, prefer delete.\n"
    "- For oversized resources, prefer resize.\n"
    "- Provide clear reasoning for your decision.\n"
    "- Output ONLY valid JSON, no markdown fences, no extra text."
)

STRICT_SYSTEM_PROMPT = (
    SYSTEM_PROMPT
    + "\n\nIMPORTANT: Your previous response was not valid JSON. "
    "Output ONLY the JSON object, nothing else. No markdown, no code fences, "
    "no explanation outside the JSON."
)


def _build_user_prompt(
    finding: dict[str, Any],
    dependency_proof: dict[str, Any] | None = None,
) -> str:
    """Build the user prompt from a finding, redacting sensitive data."""
    safe = redact_dict(
        {
            "resource_type": str(finding.get("resource_type", "")),
            "resource_id": str(finding.get("resource_id", "")),
            "issue": str(finding.get("issue", "")),
            "metrics": finding.get("metrics", {}),
            "tf_address": str(finding.get("tf_address", "")),
            "estimated_monthly_cost": str(
                finding.get("estimated_monthly_cost", 0)
            ),
            "is_protected": str(finding.get("is_protected", False)),
            "dependency_graph_proof": dependency_proof or {},
        }
    )
    return json.dumps(safe, indent=2)


# ---------------------------------------------------------------------------
# Bedrock invocation
# ---------------------------------------------------------------------------


def _invoke_bedrock(
    client: Any,
    model_id: str,
    system_prompt: str,
    user_prompt: str,
) -> str:
    """Call Bedrock ``invoke_model`` with bounded exponential backoff + jitter on throttling."""
    body = json.dumps(
        {
            "anthropic_version": "bedrock-2023-05-31",
            "max_tokens": 1024,
            "system": system_prompt,
            "messages": [{"role": "user", "content": user_prompt}],
        }
    )
    last_exc: Exception | None = None
    for attempt in range(3):
        try:
            response = client.invoke_model(
                modelId=model_id,
                contentType="application/json",
                accept="application/json",
                body=body,
            )
            response_body = json.loads(response["body"].read())
            return response_body["content"][0]["text"]
        except Exception as exc:
            last_exc = exc
            msg = str(exc).lower()
            transient = any(
                tok in msg for tok in ("throttl", "rate", "timeout", "503", "serviceunavailable")
            )
            if not transient or attempt == 2:
                raise
            delay = min(2.0, (0.2 * (2**attempt)) + random.uniform(0.0, 0.15))
            time.sleep(delay)
    raise last_exc  # type: ignore[misc]


def _parse_response(raw: str) -> dict[str, Any]:
    """Parse and validate the model response JSON.

    Raises
    ------
    ValueError
        If the string is not valid JSON or fails schema validation.
    """
    # Strip markdown code fences if present
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        lines = cleaned.split("\n")
        # Remove first and last line (fences)
        lines = [l for l in lines if not l.strip().startswith("```")]
        cleaned = "\n".join(lines).strip()

    parsed = json.loads(cleaned)
    if jsonschema is not None:
        jsonschema.validate(instance=parsed, schema=RESPONSE_SCHEMA)
    else:
        if not isinstance(parsed, dict):
            raise ValueError("Response is not a JSON object")
        for req in ("action", "risk_level", "reasoning"):
            if req not in parsed:
                raise ValueError(f"Missing required field: {req}")
        if parsed.get("action") not in ("delete", "resize", "ignore"):
            raise ValueError(f"Invalid action: {parsed.get('action')}")
        if parsed.get("risk_level") not in ("low", "medium", "high"):
            raise ValueError(f"Invalid risk_level: {parsed.get('risk_level')}")
        if not isinstance(parsed.get("reasoning"), str) or not parsed.get("reasoning"):
            raise ValueError("Reasoning must be a non-empty string")
    return parsed  # type: ignore[return-value]


def analyse_finding(
    config: Config,
    finding: dict[str, Any],
) -> dict[str, Any]:
    """Send a finding to Bedrock after enforcing deterministic dependency graph proof.

    Implements two safeguards:
      1. If 30-90 day correlated telemetry shows active VPC Flow Logs, CloudTrail
         IAM role assumptions, Route53 DNS hits, failover links, or periodic bursts,
         Bedrock is NOT permitted to emit a ``delete`` recommendation.
      2. Retry-once-with-strict-prompt logic with ``DEFAULT_RESPONSE`` fallback.
    """
    finding_id = finding.get("id")
    proof = evaluate_finding_dependency_proof(
        finding,
        window_days=getattr(config, "dependency_lookback_days", 90),
    )
    if not proof.safe_to_delete and finding.get("metrics", {}).get("dependency_telemetry") is not None:
        # Graph proves active runtime dependencies — block LLM deletion before inference
        blocked = {
            "action": "ignore",
            "risk_level": "high",
            "reasoning": (
                "Blocked before LLM evaluation by 30-90d Dependency Graph proof "
                f"(sha={proof.proof_sha256[:12]}): " + "; ".join(proof.blocked_reasons)
            ),
        }
        create_audit_log(
            config,
            event_type="dependency_graph_blocked_llm",
            resource_id=finding.get("resource_id"),
            finding_id=finding_id,
            details=proof.to_dict(),
        )
        return blocked

    if BotoConfig is not None and not hasattr(boto3, "_mock_name"):
        client = boto3.client(
            "bedrock-runtime",
            region_name=config.aws_region,
            config=BotoConfig(
                connect_timeout=5,
                read_timeout=15,
                retries={"max_attempts": 3, "mode": "adaptive"},
            ),
        )
    else:
        client = boto3.client("bedrock-runtime", region_name=config.aws_region)
    user_prompt = _build_user_prompt(finding, proof.to_dict())

    # --- First attempt ---
    try:
        raw = _invoke_bedrock(
            client, config.bedrock_model_id, SYSTEM_PROMPT, user_prompt
        )
        result = _parse_response(raw)
        create_audit_log(
            config,
            event_type="bedrock_request",
            resource_id=finding.get("resource_id"),
            finding_id=finding_id,
            details={
                "model_id": config.bedrock_model_id,
                "prompt_preview": user_prompt[:200],
                "response": result,
                "attempt": 1,
            },
        )
        logger.info(
            json.dumps(
                {
                    "event": "bedrock_analysis_success",
                    "finding_id": str(finding_id),
                    "action": result["action"],
                    "attempt": 1,
                }
            )
        )
        return result
    except (json.JSONDecodeError, jsonschema.ValidationError) as exc:
        logger.warning(
            json.dumps(
                {
                    "event": "bedrock_parse_failure",
                    "finding_id": str(finding_id),
                    "error": str(exc),
                    "attempt": 1,
                }
            )
        )

    # --- Retry with stricter prompt ---
    try:
        raw = _invoke_bedrock(
            client, config.bedrock_model_id, STRICT_SYSTEM_PROMPT, user_prompt
        )
        result = _parse_response(raw)
        create_audit_log(
            config,
            event_type="bedrock_request",
            resource_id=finding.get("resource_id"),
            finding_id=finding_id,
            details={
                "model_id": config.bedrock_model_id,
                "prompt_preview": user_prompt[:200],
                "response": result,
                "attempt": 2,
            },
        )
        logger.info(
            json.dumps(
                {
                    "event": "bedrock_analysis_success",
                    "finding_id": str(finding_id),
                    "action": result["action"],
                    "attempt": 2,
                }
            )
        )
        return result
    except (json.JSONDecodeError, jsonschema.ValidationError, Exception) as exc:
        logger.error(
            json.dumps(
                {
                    "event": "bedrock_analysis_fallback",
                    "finding_id": str(finding_id),
                    "error": str(exc),
                    "attempt": 2,
                }
            )
        )
        create_audit_log(
            config,
            event_type="bedrock_request_failed",
            resource_id=finding.get("resource_id"),
            finding_id=finding_id,
            details={
                "model_id": config.bedrock_model_id,
                "error": str(exc),
                "default_applied": True,
            },
        )
        return dict(DEFAULT_RESPONSE)
