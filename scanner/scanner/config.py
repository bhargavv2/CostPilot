"""Configuration loaded from environment variables.

All secrets (AWS keys, DATABASE_URL) come from the environment — nothing is
hard-coded. Use a `.env` file for local development via python-dotenv.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field

try:
    from dotenv import load_dotenv
    # Load .env file if present (no-op in production containers)
    load_dotenv()
except ImportError:
    pass


@dataclass(frozen=True)
class Config:
    """Immutable application configuration sourced from env vars."""

    # AWS -------------------------------------------------------------------
    aws_region: str = field(
        default_factory=lambda: os.environ.get("AWS_REGION", "us-east-1")
    )
    aws_access_key_id: str = field(
        default_factory=lambda: os.environ.get("AWS_ACCESS_KEY_ID", "")
    )
    aws_secret_access_key: str = field(
        default_factory=lambda: os.environ.get("AWS_SECRET_ACCESS_KEY", "")
    )

    # Database --------------------------------------------------------------
    database_url: str = field(
        default_factory=lambda: os.environ.get(
            "DATABASE_URL",
            "postgresql://costpilot:costpilot@localhost:5432/costpilot",
        )
    )

    # Scanner thresholds ----------------------------------------------------
    cpu_threshold: float = field(
        default_factory=lambda: float(os.environ.get("CPU_THRESHOLD", "5.0"))
    )
    lookback_days: int = field(
        default_factory=lambda: int(os.environ.get("LOOKBACK_DAYS", "7"))
    )

    # Logging ---------------------------------------------------------------
    log_level: str = field(
        default_factory=lambda: os.environ.get("LOG_LEVEL", "INFO").upper()
    )

    def __repr__(self) -> str:
        """Mask secrets in repr output."""
        return (
            f"Config(aws_region={self.aws_region!r}, "
            f"database_url='***masked***', "
            f"cpu_threshold={self.cpu_threshold}, "
            f"lookback_days={self.lookback_days}, "
            f"log_level={self.log_level!r})"
        )
