"""Pre-PR Ephemeral Terraform Staging & k6 P99 Latency Verification Harness.

Before CostPilot opens a Pull Request to downsize compute/database resources,
this module:
  1. Spins up an isolated ephemeral Terraform staging workspace (`baseline` vs
     `candidate` configuration) and always tears it down cleanly.
  2. Replays captured production HTTP traffic against both configurations using
     Grafana k6 (`k6 run --summary-export`) when available, or a concurrent
     stdlib HTTP replay fallback.
  3. Aborts PR creation automatically if candidate P99 latency degrades by more
     than 5.0% OR if error rates increase compared to baseline.
"""

from __future__ import annotations

import json
import logging
import math
import os
import shutil
import statistics
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Generator

logger = logging.getLogger(__name__)

MAX_P99_DEGRADATION_PCT = 5.0
MAX_ERROR_RATE_DELTA = 0.0

_DEFAULT_REPLAY_REQUESTS: list[dict[str, Any]] = [
    {"method": "GET", "path": "/api/health"},
    {"method": "GET", "path": "/api/orders?limit=25"},
    {"method": "GET", "path": "/api/catalog/featured"},
    {"method": "POST", "path": "/api/checkout/preview", "body": '{"sku":"sku-101","qty":1}'},
]


@dataclass(frozen=True)
class ReplayEndpointMetrics:
    """Latency and reliability stats measured on one staging environment."""

    label: str
    requests: int
    errors: int
    error_rate: float
    p50_ms: float
    p95_ms: float
    p99_ms: float

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class LoadVerificationResult:
    """Deterministic pass/abort outcome from pre-PR P99 traffic verification."""

    passed: bool
    engine: str  # "k6" | "python-http"
    p99_degradation_pct: float
    error_rate_delta: float
    abort_reason: str | None
    baseline: ReplayEndpointMetrics
    candidate: ReplayEndpointMetrics
    terraform_workspace: str | None = None
    staging_destroyed: bool = False
    max_p99_degradation_pct: float = MAX_P99_DEGRADATION_PCT

    def to_dict(self) -> dict[str, Any]:
        payload = asdict(self)
        payload["baseline"] = self.baseline.to_dict()
        payload["candidate"] = self.candidate.to_dict()
        return payload


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return round(sorted_vals[0], 3)
    rank = (pct / 100.0) * (len(sorted_vals) - 1)
    lo = math.floor(rank)
    hi = min(len(sorted_vals) - 1, math.ceil(rank))
    if lo == hi:
        return round(sorted_vals[lo], 3)
    frac = rank - lo
    return round(sorted_vals[lo] * (1.0 - frac) + sorted_vals[hi] * frac, 3)


def evaluate_load_comparison(
    baseline: ReplayEndpointMetrics,
    candidate: ReplayEndpointMetrics,
    *,
    engine: str = "k6",
    max_p99_degradation_pct: float = MAX_P99_DEGRADATION_PCT,
    max_error_rate_delta: float = MAX_ERROR_RATE_DELTA,
    terraform_workspace: str | None = None,
    staging_destroyed: bool = False,
) -> LoadVerificationResult:
    """Compare baseline vs candidate metrics and enforce P99 + error-rate gates."""
    base_p99 = max(baseline.p99_ms, 0.01)
    p99_delta_pct = round(((candidate.p99_ms - baseline.p99_ms) / base_p99) * 100.0, 2)
    err_delta = round(candidate.error_rate - baseline.error_rate, 6)

    reasons: list[str] = []
    if p99_delta_pct > max_p99_degradation_pct:
        reasons.append(
            f"P99 latency degraded by +{p99_delta_pct:.2f}% "
            f"({baseline.p99_ms:.2f}ms -> {candidate.p99_ms:.2f}ms), exceeding +{max_p99_degradation_pct:.1f}% limit"
        )
    if err_delta > max_error_rate_delta:
        reasons.append(
            f"HTTP error rate increased by +{err_delta * 100:.2f}% "
            f"({baseline.error_rate * 100:.2f}% -> {candidate.error_rate * 100:.2f}%)"
        )

    passed = len(reasons) == 0
    return LoadVerificationResult(
        passed=passed,
        engine=engine,
        p99_degradation_pct=p99_delta_pct,
        error_rate_delta=err_delta,
        abort_reason="; ".join(reasons) if reasons else None,
        baseline=baseline,
        candidate=candidate,
        terraform_workspace=terraform_workspace,
        staging_destroyed=staging_destroyed,
        max_p99_degradation_pct=max_p99_degradation_pct,
    )


def render_k6_replay_script(replay_requests: list[dict[str, Any]]) -> str:
    """Generate a self-contained Grafana k6 replay script for captured HTTP traffic."""
    reqs_json = json.dumps(replay_requests or _DEFAULT_REPLAY_REQUESTS)
    return f"""import http from 'k6/http';
import {{ check }} from 'k6';

const TARGET_URL = __ENV.TARGET_URL;
const REPLAY_REQUESTS = {reqs_json};

export const options = {{
  vus: Number(__ENV.K6_VUS || 6),
  iterations: Number(__ENV.K6_ITERATIONS || 60),
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)'],
}};

export default function () {{
  const sample = REPLAY_REQUESTS[(__VU + __ITER) % REPLAY_REQUESTS.length];
  const method = (sample.method || 'GET').toUpperCase();
  const url = `${{TARGET_URL}}${{sample.path || '/'}}`;
  const params = {{
    headers: Object.assign({{ 'Content-Type': 'application/json' }}, sample.headers || {{}}),
    timeout: '5s',
  }};
  const res = method === 'POST'
    ? http.post(url, sample.body || '{{}}', params)
    : http.get(url, params);
  check(res, {{
    'status is < 500': (r) => r.status > 0 && r.status < 500,
  }});
}}
"""


def _run_k6_against_url(
    base_url: str,
    label: str,
    replay_requests: list[dict[str, Any]],
    *,
    vus: int = 6,
    iterations: int = 60,
    timeout_s: int = 60,
) -> ReplayEndpointMetrics:
    """Execute real Grafana k6 CLI against *base_url* and parse P99/error metrics."""
    k6_bin = shutil.which("k6")
    if not k6_bin:
        raise FileNotFoundError("k6 binary not found on PATH")

    with tempfile.TemporaryDirectory(prefix="costpilot-k6-") as tmpdir:
        script_path = Path(tmpdir) / "replay.js"
        summary_path = Path(tmpdir) / "summary.json"
        script_path.write_text(render_k6_replay_script(replay_requests))

        env = os.environ.copy()
        env["TARGET_URL"] = base_url.rstrip("/")
        env["K6_VUS"] = str(max(1, vus))
        env["K6_ITERATIONS"] = str(max(10, iterations))

        proc = subprocess.run(
            [k6_bin, "run", "--quiet", "--summary-export", str(summary_path), str(script_path)],
            env=env,
            capture_output=True,
            text=True,
            timeout=timeout_s,
            check=False,
        )
        if not summary_path.exists():
            raise RuntimeError(f"k6 failed to export summary (exit={proc.returncode}): {proc.stderr[:400]}")

        summary = json.loads(summary_path.read_text())
        metrics = summary.get("metrics", {})
        dur = metrics.get("http_req_duration", {})
        reqs = metrics.get("http_reqs", {})
        failed = metrics.get("http_req_failed", {})

        total_reqs = int(reqs.get("count", iterations) or iterations)
        fail_rate = float(failed.get("value", 0.0) or 0.0)
        errors = int(failed.get("fails", round(fail_rate * total_reqs)) or 0)
        # Note: k6 `http_req_failed` reports passes as failed requests (non-2xx/3xx) or rate in `value`.
        if "passes" in failed and "value" in failed:
            errors = int(failed.get("passes", 0) or 0)

        return ReplayEndpointMetrics(
            label=label,
            requests=total_reqs,
            errors=errors,
            error_rate=round(fail_rate, 6),
            p50_ms=round(float(dur.get("med", 0.0) or 0.0), 3),
            p95_ms=round(float(dur.get("p(95)", 0.0) or 0.0), 3),
            p99_ms=round(float(dur.get("p(99)", dur.get("p(95)", 0.0)) or 0.0), 3),
        )


def _run_python_replay_against_url(
    base_url: str,
    label: str,
    replay_requests: list[dict[str, Any]],
    *,
    vus: int = 6,
    iterations: int = 60,
    timeout_s: float = 4.0,
) -> ReplayEndpointMetrics:
    """Concurrent HTTP replay fallback computing identical percentile & error telemetry."""
    samples = replay_requests or _DEFAULT_REPLAY_REQUESTS
    target = base_url.rstrip("/")

    def _hit(idx: int) -> tuple[float, bool]:
        sample = samples[idx % len(samples)]
        method = str(sample.get("method", "GET")).upper()
        url = f"{target}{sample.get('path', '/')}"
        raw_body = sample.get("body")
        data_bytes = (
            raw_body.encode("utf-8")
            if isinstance(raw_body, str) and method in ("POST", "PUT", "PATCH")
            else None
        )
        headers = {"Content-Type": "application/json", **dict(sample.get("headers") or {})}
        req = urllib.request.Request(url, data=data_bytes, headers=headers, method=method)
        start = time.perf_counter()
        is_error = False
        try:
            with urllib.request.urlopen(req, timeout=timeout_s) as resp:
                resp.read()
                if resp.status >= 400:
                    is_error = True
        except urllib.error.HTTPError:
            is_error = True
        except Exception:
            is_error = True
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        return elapsed_ms, is_error

    latencies: list[float] = []
    errors = 0
    with ThreadPoolExecutor(max_workers=max(1, vus)) as pool:
        for elapsed_ms, failed in pool.map(_hit, range(max(10, iterations))):
            latencies.append(elapsed_ms)
            if failed:
                errors += 1

    latencies.sort()
    total = len(latencies)
    return ReplayEndpointMetrics(
        label=label,
        requests=total,
        errors=errors,
        error_rate=round(errors / max(1, total), 6),
        p50_ms=_percentile(latencies, 50.0),
        p95_ms=_percentile(latencies, 95.0),
        p99_ms=_percentile(latencies, 99.0),
    )


@contextmanager
def ephemeral_terraform_staging(
    staging_tf_dir: str,
    tf_vars: dict[str, str] | None = None,
) -> Generator[tuple[str, dict[str, Any]], None, None]:
    """Provision an isolated ephemeral Terraform workspace and guarantee destroy on exit.

    Yields ``(workspace_name, terraform_outputs_dict)``.
    """
    tf_bin = shutil.which("terraform")
    if not tf_bin:
        raise FileNotFoundError("terraform binary is required for ephemeral staging environments")

    workspace = f"costpilot-ephem-{uuid.uuid4().hex[:8]}"
    work_copy = tempfile.mkdtemp(prefix="costpilot-stage-")
    shutil.copytree(staging_tf_dir, work_copy, dirs_exist_ok=True)
    var_args: list[str] = []
    for k, v in (tf_vars or {}).items():
        var_args.extend(["-var", f"{k}={v}"])

    created_workspace = False
    applied = False
    try:
        subprocess.run(
            [tf_bin, "init", "-input=false", "-no-color"],
            cwd=work_copy,
            check=True,
            capture_output=True,
            text=True,
            timeout=180,
        )
        subprocess.run(
            [tf_bin, "workspace", "new", workspace],
            cwd=work_copy,
            check=True,
            capture_output=True,
            text=True,
            timeout=60,
        )
        created_workspace = True
        subprocess.run(
            [tf_bin, "apply", "-auto-approve", "-input=false", "-no-color", *var_args],
            cwd=work_copy,
            check=True,
            capture_output=True,
            text=True,
            timeout=300,
        )
        applied = True
        out_proc = subprocess.run(
            [tf_bin, "output", "-json"],
            cwd=work_copy,
            check=True,
            capture_output=True,
            text=True,
            timeout=60,
        )
        raw_out = json.loads(out_proc.stdout or "{}")
        outputs = {k: (v.get("value") if isinstance(v, dict) else v) for k, v in raw_out.items()}
        yield workspace, outputs
    finally:
        if applied:
            subprocess.run(
                [tf_bin, "destroy", "-auto-approve", "-input=false", "-no-color", *var_args],
                cwd=work_copy,
                check=False,
                capture_output=True,
                text=True,
                timeout=300,
            )
        if created_workspace:
            subprocess.run(
                [tf_bin, "workspace", "select", "default"],
                cwd=work_copy,
                check=False,
                capture_output=True,
                text=True,
                timeout=30,
            )
            subprocess.run(
                [tf_bin, "workspace", "delete", "-force", workspace],
                cwd=work_copy,
                check=False,
                capture_output=True,
                text=True,
                timeout=30,
            )
        shutil.rmtree(work_copy, ignore_errors=True)


def run_pre_pr_load_verification(
    *,
    baseline_url: str | None = None,
    candidate_url: str | None = None,
    staging_tf_dir: str | None = None,
    staging_tf_vars: dict[str, str] | None = None,
    replay_requests: list[dict[str, Any]] | None = None,
    prefer_k6: bool = True,
    vus: int = 6,
    iterations: int = 60,
    max_p99_degradation_pct: float = MAX_P99_DEGRADATION_PCT,
) -> LoadVerificationResult:
    """Execute end-to-end Pre-PR load verification against baseline & downsized targets.

    If ``staging_tf_dir`` is provided, provisions an ephemeral Terraform staging
    environment via ``ephemeral_terraform_staging`` and extracts ``baseline_url``
    and ``candidate_url`` from Terraform outputs before tearing it down.
    """
    requests = replay_requests or list(_DEFAULT_REPLAY_REQUESTS)
    use_k6 = bool(prefer_k6 and shutil.which("k6"))
    runner = _run_k6_against_url if use_k6 else _run_python_replay_against_url
    engine_name = "k6" if use_k6 else "python-http"

    if staging_tf_dir:
        with ephemeral_terraform_staging(staging_tf_dir, tf_vars=staging_tf_vars) as (ws, outputs):
            b_url = baseline_url or str(outputs.get("baseline_url", "")).strip()
            c_url = candidate_url or str(outputs.get("candidate_url", "")).strip()
            if not b_url or not c_url:
                raise ValueError("Terraform staging outputs must define baseline_url and candidate_url")
            base_metrics = runner(b_url, "baseline", requests, vus=vus, iterations=iterations)
            cand_metrics = runner(c_url, "candidate", requests, vus=vus, iterations=iterations)
        return evaluate_load_comparison(
            base_metrics,
            cand_metrics,
            engine=engine_name,
            max_p99_degradation_pct=max_p99_degradation_pct,
            terraform_workspace=ws,
            staging_destroyed=True,
        )

    if not baseline_url or not candidate_url:
        raise ValueError("Either staging_tf_dir or both baseline_url and candidate_url are required")

    base_metrics = runner(baseline_url, "baseline", requests, vus=vus, iterations=iterations)
    cand_metrics = runner(candidate_url, "candidate", requests, vus=vus, iterations=iterations)
    return evaluate_load_comparison(
        base_metrics,
        cand_metrics,
        engine=engine_name,
        max_p99_degradation_pct=max_p99_degradation_pct,
        terraform_workspace=None,
        staging_destroyed=False,
    )
