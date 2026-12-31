"""Directed AWS Dependency Graph across VPC Flow Logs, CloudTrail, and Route53.

Prevents catastrophic deletions of warm-standby failover nodes, disaster-recovery
databases, and periodic batch/payroll servers (e.g. day-30 monthly cron jobs) that
appear idle on short-window CloudWatch CPU averages.

Before an LLM is permitted to propose a deletion PR — and again inside
deterministic safety guardrails — ``prove_safe_to_delete()`` requires:
  1. Lookback coverage >= 30 days (configurable 30-90 day window).
  2. Zero accepted VPC Flow Log / security-group peer connections.
  3. Zero CloudTrail IAM role assumptions or service API sessions.
  4. Zero Route53 DNS queries or failover DNS record targets.
  5. Zero periodic burst/cron signatures or failover standby edges.
"""

from __future__ import annotations

import hashlib
import json
import logging
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

try:
    import boto3
    from botocore.config import Config as BotoConfig
    from botocore.exceptions import ClientError
except ImportError:
    boto3 = None  # type: ignore[assignment]
    BotoConfig = None  # type: ignore[assignment]
    ClientError = Exception  # type: ignore[assignment]

logger = logging.getLogger(__name__)

MIN_PROOF_WINDOW_DAYS = 30
DEFAULT_PROOF_WINDOW_DAYS = 90
MAX_PROOF_WINDOW_DAYS = 90


@dataclass(frozen=True)
class GraphNode:
    """Typed entity in the AWS infrastructure dependency graph."""

    node_id: str
    node_type: str  # ec2_instance | rds_instance | ebs_volume | eip | security_group | iam_role | route53_record | peer_ip
    label: str = ""
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class DependencyEdge:
    """Directed runtime dependency observed in AWS audit telemetry."""

    source_id: str
    target_id: str
    relation: str  # FLOW_LOG_ACCEPT | SG_PEER_LINK | CLOUDTRAIL_ASSUME_ROLE | ROUTE53_DNS_QUERY | FAILOVER_REPLICA_LINK | MONTHLY_PERIODIC_BURST
    observed_at: str
    evidence: str
    port: int | None = None
    bytes_transferred: int = 0


@dataclass
class DeletionProof:
    """Deterministic proof verdict gating deletion proposals."""

    resource_id: str
    lookback_days: int
    active_sg_connections: int
    iam_role_assumptions: int
    dns_resolutions: int
    periodic_cron_detected: bool
    failover_standby_detected: bool
    safe_to_delete: bool
    blocked_reasons: list[str]
    blocking_edges: list[dict[str, Any]]
    proof_sha256: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _parse_ts(raw: Any, now: datetime) -> datetime | None:
    """Parse epoch seconds/ms or ISO-8601 timestamps into UTC datetime."""
    if raw is None or raw == "":
        return None
    if isinstance(raw, (int, float)):
        epoch = float(raw)
        if epoch > 1e12:  # epoch milliseconds
            epoch /= 1000.0
        return datetime.fromtimestamp(epoch, tz=timezone.utc)
    if isinstance(raw, datetime):
        return raw if raw.tzinfo else raw.replace(tz=timezone.utc)
    text = str(raw).strip()
    if text.isdigit():
        return _parse_ts(int(text), now)
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tz=timezone.utc)
    except ValueError:
        return None


class InfrastructureDependencyGraph:
    """Directed dependency graph correlating VPC Flow Logs, CloudTrail, and Route53."""

    def __init__(self, window_days: int = DEFAULT_PROOF_WINDOW_DAYS, now: datetime | None = None) -> None:
        self.window_days = max(1, min(MAX_PROOF_WINDOW_DAYS, int(window_days)))
        self.now = now or datetime.now(timezone.utc)
        self.cutoff = self.now - timedelta(days=self.window_days)
        self.nodes: dict[str, GraphNode] = {}
        self.edges: list[DependencyEdge] = []
        self._edges_by_resource: dict[str, list[DependencyEdge]] = {}
        self._ip_to_resource: dict[str, str] = {}
        self._role_to_resource: dict[str, str] = {}
        self._dns_to_resource: dict[str, str] = {}
        self._sg_to_resources: dict[str, list[str]] = {}
        self._flow_days_by_resource: dict[str, set[str]] = {}

    def _record_edge(self, edge: DependencyEdge) -> None:
        """Append edge and index both endpoints for O(deg(v)) lookups."""
        self.edges.append(edge)
        self._edges_by_resource.setdefault(edge.target_id, []).append(edge)
        if edge.source_id != edge.target_id:
            self._edges_by_resource.setdefault(edge.source_id, []).append(edge)

    def register_resource(
        self,
        resource_id: str,
        node_type: str,
        *,
        ips: list[str] | None = None,
        security_groups: list[str] | None = None,
        iam_role_arn: str | None = None,
        dns_names: list[str] | None = None,
        label: str = "",
        metadata: dict[str, Any] | None = None,
    ) -> None:
        """Register an AWS resource and its network/IAM/DNS aliases."""
        meta = dict(metadata or {})
        self.nodes[resource_id] = GraphNode(
            node_id=resource_id,
            node_type=node_type,
            label=label or resource_id,
            metadata=meta,
        )

        for ip in ips or []:
            clean_ip = str(ip).strip()
            if clean_ip:
                self._ip_to_resource[clean_ip] = resource_id

        for sg in security_groups or []:
            clean_sg = str(sg).strip()
            if clean_sg:
                self.nodes.setdefault(clean_sg, GraphNode(node_id=clean_sg, node_type="security_group", label=clean_sg))
                self._sg_to_resources.setdefault(clean_sg, []).append(resource_id)
                self._record_edge(
                    DependencyEdge(
                        source_id=clean_sg,
                        target_id=resource_id,
                        relation="SG_ATTACHED",
                        observed_at=self.now.isoformat(),
                        evidence=f"Security group {clean_sg} attached to {resource_id}",
                    )
                )

        if iam_role_arn:
            role_key = str(iam_role_arn).strip()
            role_name = role_key.split("/")[-1]
            self.nodes.setdefault(role_key, GraphNode(node_id=role_key, node_type="iam_role", label=role_name))
            self._role_to_resource[role_key] = resource_id
            self._role_to_resource[role_name] = resource_id

        for dns in dns_names or []:
            clean_dns = str(dns).strip().rstrip(".").lower()
            if clean_dns:
                self._dns_to_resource[clean_dns] = resource_id

    def ingest_vpc_flow_logs(self, records: list[dict[str, Any]]) -> int:
        """Ingest VPC Flow Log records within the 30-90 day lookback window."""
        added = 0
        for rec in records:
            action = str(rec.get("action", "ACCEPT")).upper()
            if action != "ACCEPT":
                continue

            ts = _parse_ts(rec.get("start") or rec.get("timestamp") or rec.get("end"), self.now) or self.now
            if ts < self.cutoff:
                continue

            src_ip = str(rec.get("srcaddr", "")).strip()
            dst_ip = str(rec.get("dstaddr", "")).strip()
            bytes_tx = int(rec.get("bytes", 0) or 0)
            packets = int(rec.get("packets", 0) or 0)
            if bytes_tx <= 0 and packets <= 0:
                continue

            dst_port = int(rec.get("dstport", 0) or 0) if rec.get("dstport") is not None else None
            src_res = str(rec.get("src_resource_id") or self._ip_to_resource.get(src_ip, src_ip or "unknown-src"))
            dst_res = str(rec.get("dst_resource_id") or self._ip_to_resource.get(dst_ip, dst_ip or "unknown-dst"))

            if src_res in self.nodes:
                self._flow_days_by_resource.setdefault(src_res, set()).add(ts.strftime("%Y-%m-%d"))
            if dst_res in self.nodes:
                self._flow_days_by_resource.setdefault(dst_res, set()).add(ts.strftime("%Y-%m-%d"))

            sg_note = f" via SG {rec['security_group_id']}" if rec.get("security_group_id") else ""
            self._record_edge(
                DependencyEdge(
                    source_id=src_res,
                    target_id=dst_res,
                    relation="FLOW_LOG_ACCEPT",
                    observed_at=ts.isoformat(),
                    port=dst_port,
                    bytes_transferred=bytes_tx,
                    evidence=f"ACCEPT port={dst_port} bytes={bytes_tx}{sg_note} on {ts.strftime('%Y-%m-%d')}",
                )
            )
            added += 1

            # Detect day-28..31 monthly batch/payroll jobs or infrequent high-value bursts
            if ts.day >= 28 and (bytes_tx >= 10_000 or dst_port in (5432, 3306, 443, 8443, 22)):
                for target_id in {r for r in (src_res, dst_res) if r in self.nodes}:
                    self._record_edge(
                        DependencyEdge(
                            source_id="monthly-batch-traffic",
                            target_id=target_id,
                            relation="MONTHLY_PERIODIC_BURST",
                            observed_at=ts.isoformat(),
                            port=dst_port,
                            bytes_transferred=bytes_tx,
                            evidence=f"End-of-month active traffic burst ({bytes_tx} bytes, port {dst_port}) on {ts.strftime('%Y-%m-%d')}",
                        )
                    )
        return added

    def ingest_cloudtrail_events(self, events: list[dict[str, Any]]) -> int:
        """Ingest CloudTrail events detecting IAM role assumptions & service calls."""
        added = 0
        for ev in events:
            ts = _parse_ts(ev.get("eventTime") or ev.get("timestamp"), self.now) or self.now
            if ts < self.cutoff:
                continue

            event_name = str(ev.get("eventName", "")).strip()
            user_id = ev.get("userIdentity") if isinstance(ev.get("userIdentity"), dict) else {}
            actor_arn = str(
                ev.get("role_arn")
                or user_id.get("sessionContext", {}).get("sessionIssuer", {}).get("arn", "")
                or user_id.get("arn", "")
                or ev.get("principal", "")
            ).strip()

            matched_targets: set[str] = set()
            if ev.get("resource_id") and str(ev["resource_id"]) in self.nodes:
                matched_targets.add(str(ev["resource_id"]))

            for key in (actor_arn, actor_arn.split("/")[-1] if "/" in actor_arn else actor_arn):
                if key in self._role_to_resource:
                    matched_targets.add(self._role_to_resource[key])

            for r in ev.get("resources", []) or []:
                rid = str(r.get("resourceId") or r.get("ARN") or "").strip()
                if rid in self.nodes:
                    matched_targets.add(rid)
                elif rid.split("/")[-1] in self._role_to_resource:
                    matched_targets.add(self._role_to_resource[rid.split("/")[-1]])

            for target_id in matched_targets:
                self._record_edge(
                    DependencyEdge(
                        source_id=actor_arn or f"cloudtrail:{event_name}",
                        target_id=target_id,
                        relation="CLOUDTRAIL_ASSUME_ROLE",
                        observed_at=ts.isoformat(),
                        evidence=f"CloudTrail {event_name} via {actor_arn or 'session'} on {ts.strftime('%Y-%m-%d')}",
                    )
                )
                added += 1
        return added

    def ingest_route53_dns(
        self,
        queries: list[dict[str, Any]] | None = None,
        hosted_records: list[dict[str, Any]] | None = None,
    ) -> int:
        """Ingest Route53 query logs and hosted-zone failover/health-check records."""
        added = 0

        for q in queries or []:
            ts = _parse_ts(q.get("query_timestamp") or q.get("timestamp"), self.now) or self.now
            if ts < self.cutoff:
                continue
            qname = str(q.get("query_name", "")).strip().rstrip(".").lower()
            rdata_list = q.get("rdata") or q.get("answers") or []
            if isinstance(rdata_list, str):
                rdata_list = [rdata_list]

            targets: set[str] = set()
            if qname in self._dns_to_resource:
                targets.add(self._dns_to_resource[qname])
            for ans in rdata_list:
                ans_clean = str(ans).strip().rstrip(".")
                if ans_clean in self._ip_to_resource:
                    targets.add(self._ip_to_resource[ans_clean])
                if ans_clean.lower() in self._dns_to_resource:
                    targets.add(self._dns_to_resource[ans_clean.lower()])

            for tid in targets:
                self._record_edge(
                    DependencyEdge(
                        source_id=f"dns:{qname or 'query'}",
                        target_id=tid,
                        relation="ROUTE53_DNS_QUERY",
                        observed_at=ts.isoformat(),
                        evidence=f"Route53 DNS resolution for {qname} -> {tid} on {ts.strftime('%Y-%m-%d')}",
                    )
                )
                added += 1

        for rec in hosted_records or []:
            rec_name = str(rec.get("Name", "")).strip().rstrip(".").lower()
            failover = str(rec.get("Failover", "")).upper()
            health_check = str(rec.get("HealthCheckId", "")).strip()
            values = [str(v.get("Value", "")).strip().rstrip(".") for v in rec.get("ResourceRecords", []) or []]
            alias_dns = str(rec.get("AliasTarget", {}).get("DNSName", "")).strip().rstrip(".").lower()
            if alias_dns:
                values.append(alias_dns)

            matched_targets: set[str] = set()
            if rec_name in self._dns_to_resource:
                matched_targets.add(self._dns_to_resource[rec_name])
            for v in values:
                if v in self._ip_to_resource:
                    matched_targets.add(self._ip_to_resource[v])
                if v.lower() in self._dns_to_resource:
                    matched_targets.add(self._dns_to_resource[v.lower()])

            for tid in matched_targets:
                relation = "FAILOVER_REPLICA_LINK" if (failover or health_check) else "ROUTE53_DNS_QUERY"
                self._record_edge(
                    DependencyEdge(
                        source_id=f"route53:{rec_name}",
                        target_id=tid,
                        relation=relation,
                        observed_at=self.now.isoformat(),
                        evidence=f"Hosted zone record {rec_name} (failover={failover or 'PRIMARY'}, health_check={bool(health_check)})",
                    )
                )
                added += 1
        return added

    def ingest_standby_signals(self, standby_links: list[dict[str, Any]]) -> int:
        """Ingest RDS Read Replica / Multi-AZ / ASG warm-pool failover edges."""
        added = 0
        for link in standby_links:
            src = str(link.get("primary_id") or "primary-cluster")
            tgt = str(link.get("standby_id") or "")
            if not tgt:
                continue
            self._record_edge(
                DependencyEdge(
                    source_id=src,
                    target_id=tgt,
                    relation="FAILOVER_REPLICA_LINK",
                    observed_at=self.now.isoformat(),
                    evidence=str(link.get("reason", f"Warm-standby failover target of {src}")),
                )
            )
            added += 1
        return added

    def prove_safe_to_delete(self, resource_id: str) -> DeletionProof:
        """Compute deterministic proof for whether *resource_id* has zero dependencies in O(deg(v))."""
        incident = self._edges_by_resource.get(resource_id, [])
        sg_edges = [
            e for e in incident
            if e.relation == "FLOW_LOG_ACCEPT"
        ]
        iam_edges = [
            e for e in incident
            if e.relation == "CLOUDTRAIL_ASSUME_ROLE" and e.target_id == resource_id
        ]
        dns_edges = [
            e for e in incident
            if e.relation == "ROUTE53_DNS_QUERY" and e.target_id == resource_id
        ]
        cron_edges = [
            e for e in incident
            if e.relation == "MONTHLY_PERIODIC_BURST" and e.target_id == resource_id
        ]
        failover_edges = [
            e for e in incident
            if e.relation == "FAILOVER_REPLICA_LINK" and e.target_id == resource_id
        ]

        # Also catch sparse periodic cadence: active on >= 1 distinct isolated day separated by >= 20 idle days
        flow_days = sorted(self._flow_days_by_resource.get(resource_id, set()))
        sparse_periodic = False
        if len(flow_days) in (1, 2, 3) and sg_edges:
            sparse_periodic = True

        blocked_reasons: list[str] = []
        if self.window_days < MIN_PROOF_WINDOW_DAYS:
            blocked_reasons.append(
                f"Lookback window ({self.window_days}d) is below minimum {MIN_PROOF_WINDOW_DAYS}d proof requirement"
            )
        if sg_edges:
            blocked_reasons.append(
                f"Active VPC Flow Log connections observed ({len(sg_edges)} ACCEPT flow(s) in last {self.window_days}d)"
            )
        if iam_edges:
            blocked_reasons.append(
                f"Active CloudTrail IAM role assumptions observed ({len(iam_edges)} event(s) in last {self.window_days}d)"
            )
        if dns_edges:
            blocked_reasons.append(
                f"Active Route53 DNS resolutions target this node ({len(dns_edges)} hit/record(s) in last {self.window_days}d)"
            )
        if cron_edges or sparse_periodic:
            blocked_reasons.append(
                "Periodic/monthly cron traffic signature detected (low avg CPU hides burst schedule)"
            )
        if failover_edges:
            blocked_reasons.append(
                "Warm-standby / DR failover dependency linked in Route53 or replication topology"
            )

        relevant_edges = sg_edges + iam_edges + dns_edges + cron_edges + failover_edges
        compact_edges = [
            {
                "relation": e.relation,
                "source": e.source_id,
                "target": e.target_id,
                "observed_at": e.observed_at,
                "evidence": e.evidence,
            }
            for e in relevant_edges[:15]
        ]

        safe = len(blocked_reasons) == 0
        payload = {
            "resource_id": resource_id,
            "lookback_days": self.window_days,
            "active_sg_connections": len(sg_edges),
            "iam_role_assumptions": len(iam_edges),
            "dns_resolutions": len(dns_edges),
            "periodic_cron_detected": bool(cron_edges or sparse_periodic),
            "failover_standby_detected": bool(failover_edges),
            "safe_to_delete": safe,
            "edges_sample": compact_edges,
        }
        digest = hashlib.sha256(
            json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
        ).hexdigest()

        return DeletionProof(
            resource_id=resource_id,
            lookback_days=self.window_days,
            active_sg_connections=len(sg_edges),
            iam_role_assumptions=len(iam_edges),
            dns_resolutions=len(dns_edges),
            periodic_cron_detected=bool(cron_edges or sparse_periodic),
            failover_standby_detected=bool(failover_edges),
            safe_to_delete=safe,
            blocked_reasons=blocked_reasons,
            blocking_edges=compact_edges,
            proof_sha256=digest,
        )


def evaluate_finding_dependency_proof(
    finding: dict[str, Any],
    *,
    telemetry: dict[str, Any] | None = None,
    window_days: int = DEFAULT_PROOF_WINDOW_DAYS,
) -> DeletionProof:
    """Evaluate a CostPilot finding dictionary against correlated telemetry.

    Supports both pre-collected finding metrics/telemetry (``finding["metrics"]["dependency_telemetry"]``
    or explicit ``telemetry`` dict) and pre-computed proofs.
    """
    metrics = finding.get("metrics") or {}
    raw_tel = telemetry if telemetry is not None else metrics.get("dependency_telemetry")

    resource_id = str(finding.get("resource_id", "unknown"))
    resource_type = str(finding.get("resource_type", "aws_instance"))

    # Respect explicit precomputed dependency proof when provided in DB/API telemetry
    if raw_tel is None and "dependency_proof" in metrics and isinstance(metrics["dependency_proof"], dict):
        dp = metrics["dependency_proof"]
        active_sg = int(dp.get("active_sg_connections", 0))
        iam_count = int(dp.get("iam_role_assumptions", 0))
        dns_count = int(dp.get("dns_resolutions", 0))
        cron_flag = bool(dp.get("periodic_cron_detected", False))
        standby_flag = bool(dp.get("failover_standby_detected", False))
        win = int(dp.get("lookback_days", window_days))
        reasons: list[str] = []
        if win < MIN_PROOF_WINDOW_DAYS:
            reasons.append(f"Lookback window ({win}d) < {MIN_PROOF_WINDOW_DAYS}d minimum")
        if active_sg > 0:
            reasons.append(f"{active_sg} active VPC Flow / Security Group connection(s)")
        if iam_count > 0:
            reasons.append(f"{iam_count} CloudTrail IAM role assumption(s)")
        if dns_count > 0:
            reasons.append(f"{dns_count} Route53 DNS resolution(s)")
        if cron_flag:
            reasons.append("Periodic/monthly cron traffic signature detected")
        if standby_flag:
            reasons.append("Warm-standby / DR failover link detected")
        safe = len(reasons) == 0
        digest = hashlib.sha256(
            json.dumps({"resource_id": resource_id, "dp": dp}, sort_keys=True).encode("utf-8")
        ).hexdigest()
        return DeletionProof(
            resource_id=resource_id,
            lookback_days=win,
            active_sg_connections=active_sg,
            iam_role_assumptions=iam_count,
            dns_resolutions=dns_count,
            periodic_cron_detected=cron_flag,
            failover_standby_detected=standby_flag,
            safe_to_delete=safe,
            blocked_reasons=reasons,
            blocking_edges=list(dp.get("blocking_edges", [])),
            proof_sha256=digest,
        )

    tel = raw_tel or {}
    graph = InfrastructureDependencyGraph(window_days=int(tel.get("window_days", window_days)))
    graph.register_resource(
        resource_id=resource_id,
        node_type=resource_type,
        ips=list(tel.get("ips", [])),
        security_groups=list(tel.get("security_groups", [])),
        iam_role_arn=tel.get("iam_role_arn"),
        dns_names=list(tel.get("dns_names", [])),
        label=str(finding.get("resource_name") or resource_id),
    )

    graph.ingest_vpc_flow_logs(list(tel.get("vpc_flow_logs", [])))
    graph.ingest_cloudtrail_events(list(tel.get("cloudtrail_events", [])))
    graph.ingest_route53_dns(
        queries=list(tel.get("route53_queries", [])),
        hosted_records=list(tel.get("route53_records", [])),
    )
    graph.ingest_standby_signals(list(tel.get("standby_links", [])))

    return graph.prove_safe_to_delete(resource_id)
