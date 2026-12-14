"""Configuration loaded exclusively from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Config:
    """Immutable application configuration sourced from environment variables.

    Raises
    ------
    ValueError
        If a required variable is missing or has an invalid value.
    """

    # Database
    database_url: str = field(default="")

    # AWS / Bedrock
    aws_region: str = field(default="us-east-1")
    bedrock_model_id: str = field(
        default="anthropic.claude-3-haiku-20240307-v1:0"
    )

    # GitHub
    github_token: str = field(default="")
    github_repo: str = field(default="")  # owner/repo
    github_base_branch: str = field(default="main")

    # Terraform & Verification Guardrails
    terraform_dir: str = field(default="")
    hcl_refactor_bin: str = field(default="")
    staging_tf_dir: str = field(default="")
    dependency_lookback_days: int = field(default=90)
    max_p99_degradation_pct: float = field(default=5.0)

    # Agent behaviour
    max_prs_per_run: int = field(default=5)
    dry_run: bool = field(default=False)

    # Logging
    log_level: str = field(default="INFO")

    def __post_init__(self) -> None:
        """Validate required fields after initialisation."""
        missing: list[str] = []
        if not self.database_url:
            missing.append("DATABASE_URL")
        if not self.github_token:
            missing.append("GITHUB_TOKEN")
        if not self.github_repo:
            missing.append("GITHUB_REPO")
        if not self.terraform_dir:
            missing.append("TERRAFORM_DIR")
        if missing:
            raise ValueError(
                f"Missing required environment variables: {', '.join(missing)}"
            )
        if "/" not in self.github_repo:
            raise ValueError(
                "GITHUB_REPO must be in 'owner/repo' format, "
                f"got: {self.github_repo!r}"
            )


def load_config() -> Config:
    """Build a ``Config`` from the current process environment.

    Returns
    -------
    Config
        Validated, frozen configuration dataclass.
    """
    raw_dry_run = os.environ.get("DRY_RUN", "false").lower()
    dry_run = raw_dry_run in ("true", "1", "yes")

    raw_max_prs = os.environ.get("MAX_PRS_PER_RUN", "5")
    try:
        max_prs = int(raw_max_prs)
    except ValueError:
        max_prs = 5

    try:
        lookback_days = max(30, min(90, int(os.environ.get("DEPENDENCY_LOOKBACK_DAYS", "90"))))
    except ValueError:
        lookback_days = 90

    try:
        max_p99_pct = float(os.environ.get("MAX_P99_DEGRADATION_PCT", "5.0"))
    except ValueError:
        max_p99_pct = 5.0

    return Config(
        database_url=os.environ.get("DATABASE_URL", ""),
        aws_region=os.environ.get("AWS_REGION", "us-east-1"),
        bedrock_model_id=os.environ.get(
            "BEDROCK_MODEL_ID",
            "anthropic.claude-3-haiku-20240307-v1:0",
        ),
        github_token=os.environ.get("GITHUB_TOKEN", ""),
        github_repo=os.environ.get("GITHUB_REPO", ""),
        github_base_branch=os.environ.get("GITHUB_BASE_BRANCH", "main"),
        terraform_dir=os.environ.get("TERRAFORM_DIR", ""),
        hcl_refactor_bin=os.environ.get("HCL_REFACTOR_BIN", ""),
        staging_tf_dir=os.environ.get("STAGING_TF_DIR", ""),
        dependency_lookback_days=lookback_days,
        max_p99_degradation_pct=max_p99_pct,
        max_prs_per_run=max_prs,
        dry_run=dry_run,
        log_level=os.environ.get("LOG_LEVEL", "INFO"),
    )
