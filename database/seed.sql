-- =============================================================================
-- CostPilot Seed Data
-- Realistic enterprise dataset: 3 scans, 14 findings, 12 recommendations, 25 audit logs
-- Total monthly waste identified: ~$1,428.50/mo ($17,142/yr)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Scans -----------------------------------------------------------------------

INSERT INTO scans (id, started_at, completed_at, scanner_type, resources_scanned, findings_count, status)
VALUES
    ('a1b2c3d4-0001-4000-8000-000000000001',
     NOW() - INTERVAL '14 days',
     NOW() - INTERVAL '14 days' + INTERVAL '74 seconds',
     'ec2_idle', 48, 5, 'completed'),

    ('a1b2c3d4-0002-4000-8000-000000000002',
     NOW() - INTERVAL '14 days' + INTERVAL '5 minutes',
     NOW() - INTERVAL '14 days' + INTERVAL '5 minutes 42 seconds',
     'ebs_unattached', 76, 6, 'completed'),

    ('a1b2c3d4-0003-4000-8000-000000000003',
     NOW() - INTERVAL '14 days' + INTERVAL '10 minutes',
     NOW() - INTERVAL '14 days' + INTERVAL '10 minutes 15 seconds',
     'eip_unused', 18, 3, 'completed')
ON CONFLICT (id) DO NOTHING;

-- Findings --------------------------------------------------------------------

INSERT INTO findings (id, scan_id, resource_id, resource_type, resource_name, region, issue, metrics, tf_address, estimated_monthly_cost, is_protected, status)
VALUES
    -- EC2 findings
    ('b1b2c3d4-0001-4000-8000-000000000001',
     'a1b2c3d4-0001-4000-8000-000000000001',
     'i-0a91f8c213de4001', 'ec2_instance', 'ml-training-eval-worker', 'us-east-1',
     'Average CPU 0.8% over 14 days (P95: 1.4%). Zero network egress for 336 hours.',
     '{"avg_cpu": 0.8, "p95_cpu": 1.4, "max_cpu": 3.1, "network_in_mb": 0.05, "network_out_mb": 0.02, "instance_type": "c5.2xlarge", "hourly_rate": 0.34, "lookback_days": 14}',
     'aws_instance.ml_eval_worker', 248.20, FALSE, 'open'),

    ('b1b2c3d4-0002-4000-8000-000000000002',
     'a1b2c3d4-0001-4000-8000-000000000001',
     'i-0b82f7c124de4002', 'ec2_instance', 'analytics-spark-master-staging', 'us-east-1',
     'Instance idle: average CPU 1.1% over 14 days (P95: 2.2%). Zero active jobs.',
     '{"avg_cpu": 1.1, "p95_cpu": 2.2, "max_cpu": 5.4, "instance_type": "m5.xlarge", "hourly_rate": 0.192, "lookback_days": 14}',
     'aws_instance.spark_master_staging', 140.16, FALSE, 'resolved'),

    ('b1b2c3d4-0003-4000-8000-000000000003',
     'a1b2c3d4-0001-4000-8000-000000000001',
     'i-0c73e6b235de4003', 'ec2_instance', 'legacy-batch-ingest-prod', 'us-east-1',
     'Low CPU average 0.4% over 14 days, but resource is tagged protected=true.',
     '{"avg_cpu": 0.4, "p95_cpu": 1.1, "max_cpu": 2.8, "instance_type": "m5.large", "lookback_days": 14}',
     'aws_instance.legacy_batch_ingest', 70.08, TRUE, 'ignored'),

    ('b1b2c3d4-0004-4000-8000-000000000004',
     'a1b2c3d4-0001-4000-8000-000000000001',
     'i-0d64d5a346de4004', 'ec2_instance', 'catalog-cache-redis-replica', 'us-east-1',
     'Instance oversized: CPU average 2.1% (peak 6.8%). Safe to downsize from t3.medium to t3.micro.',
     '{"avg_cpu": 2.1, "p95_cpu": 4.8, "max_cpu": 6.8, "instance_type": "t3.medium", "lookback_days": 14}',
     'aws_instance.catalog_cache_replica', 30.37, FALSE, 'open'),

    ('b1b2c3d4-0005-4000-8000-000000000005',
     'a1b2c3d4-0001-4000-8000-000000000001',
     'i-0e75f7a457de4005', 'ec2_instance', 'dev-qa-environment-host-2', 'us-west-2',
     'Instance idle with CPU < 1.0% for 21 days. Root volume billing actively.',
     '{"avg_cpu": 0.9, "p95_cpu": 1.8, "instance_type": "t3.small", "lookback_days": 14}',
     'aws_instance.qa_host_2', 15.18, FALSE, 'resolved'),

    -- EBS findings
    ('b1b2c3d4-0006-4000-8000-000000000006',
     'a1b2c3d4-0002-4000-8000-000000000002',
     'vol-0d63a7c345bc4003', 'ebs_volume', 'kafka-broker-3-recovery-vol', 'us-east-1',
     'Orphan io2 Provisioned IOPS volume (5000 IOPS, 250 GB) detached for 18 days.',
     '{"volume_type": "io2", "size_gb": 250, "iops_used": 0, "idle_days": 18}',
     'aws_ebs_volume.kafka_recovery_vol', 195.00, FALSE, 'open'),

    ('b1b2c3d4-0007-4000-8000-000000000007',
     'a1b2c3d4-0002-4000-8000-000000000002',
     'vol-0e72b8b234bc4002', 'ebs_volume', 'opensearch-cold-storage-orphan', 'us-east-1',
     '1,200 GB gp3 volume in available state for 45 days. No snapshot or attach events.',
     '{"volume_type": "gp3", "size_gb": 1200, "iops_used": 0, "throughput_mb": 0, "idle_days": 45}',
     'aws_ebs_volume.opensearch_cold_storage', 96.00, FALSE, 'resolved'),

    ('b1b2c3d4-0008-4000-8000-000000000008',
     'a1b2c3d4-0002-4000-8000-000000000002',
     'vol-0c54f6d456bc4004', 'ebs_volume', 'model-weights-cache-staging', 'us-west-2',
     '800 GB gp3 volume unattached for 30 consecutive days. Zero I/O operations.',
     '{"volume_type": "gp3", "size_gb": 800, "iops_used": 0, "idle_days": 30}',
     'aws_ebs_volume.model_weights_cache', 64.00, FALSE, 'resolved'),

    ('b1b2c3d4-0009-4000-8000-000000000009',
     'a1b2c3d4-0002-4000-8000-000000000002',
     'vol-0f81c9a123bc4001', 'ebs_volume', 'postgres-backup-temp-vol', 'us-east-1',
     '500 GB gp3 volume in available state for 62 days. Snapshot verified present.',
     '{"volume_type": "gp3", "size_gb": 500, "idle_days": 62}',
     'aws_ebs_volume.postgres_backup_temp', 40.00, FALSE, 'resolved'),

    ('b1b2c3d4-0010-4000-8000-000000000010',
     'a1b2c3d4-0002-4000-8000-000000000002',
     'vol-0b45e5e567bc4005', 'ebs_volume', 'ci-runner-build-cache-vol', 'us-east-1',
     '150 GB gp3 volume orphaned after CI runner termination (90 days unattached).',
     '{"volume_type": "gp3", "size_gb": 150, "idle_days": 90}',
     'aws_ebs_volume.ci_runner_cache', 12.00, FALSE, 'resolved'),

    ('b1b2c3d4-0011-4000-8000-000000000011',
     'a1b2c3d4-0002-4000-8000-000000000002',
     'vol-0a36d4f789bc4006', 'ebs_volume', 'compliance-archive-cold-vol', 'us-east-1',
     '2,000 GB gp3 volume unattached for 180 days, but marked protected=true for SOC2 compliance.',
     '{"volume_type": "gp3", "size_gb": 2000, "idle_days": 180}',
     'aws_ebs_volume.compliance_archive', 160.00, TRUE, 'ignored'),

    -- EIP findings
    ('b1b2c3d4-0012-4000-8000-000000000012',
     'a1b2c3d4-0003-4000-8000-000000000003',
     'eipalloc-01ab23cd45ef0001', 'elastic_ip', 'payments-old-gateway-eip', 'us-east-1',
     'Static IPv4 address allocated with zero network interfaces attached for 78 days.',
     '{"public_ip": "52.84.112.***", "domain": "vpc", "idle_days": 78}',
     'aws_eip.payments_old_gateway', 3.65, FALSE, 'resolved'),

    ('b1b2c3d4-0013-4000-8000-000000000013',
     'a1b2c3d4-0003-4000-8000-000000000003',
     'eipalloc-02bc34de56fa0002', 'elastic_ip', 'external-partner-ingress-eip', 'us-west-2',
     'Unassociated Elastic IP allocated for external webhook migration that concluded.',
     '{"public_ip": "44.228.190.***", "domain": "vpc", "idle_days": 40}',
     'aws_eip.partner_ingress', 3.65, FALSE, 'open'),

    ('b1b2c3d4-0014-4000-8000-000000000014',
     'a1b2c3d4-0003-4000-8000-000000000003',
     'eipalloc-03cd45ef67ab0003', 'elastic_ip', 'legacy-vpn-failover-ip', 'eu-west-1',
     'Unassociated Elastic IP in eu-west-1 from retired client VPN tunnel.',
     '{"public_ip": "54.72.18.***", "domain": "vpc", "idle_days": 110}',
     'aws_eip.vpn_failover_ip', 3.65, FALSE, 'open')
ON CONFLICT (id) DO NOTHING;

-- Recommendations -------------------------------------------------------------

INSERT INTO recommendations (id, finding_id, action, risk_level, reasoning, estimated_savings, pr_url, pr_number, pr_status, model_id)
VALUES
    ('c1b2c3d4-0001-4000-8000-000000000001',
     'b1b2c3d4-0001-4000-8000-000000000001',
     'delete', 'low',
     'Instance has remained at <1.4% CPU over 14 consecutive days with zero ingress. Confirmed test-eval worker from ended Q3 benchmark.',
     248.20, 'https://github.com/costpilot/costpilot-infra/pull/101', 101, 'open',
     'anthropic.claude-3-haiku-20240307-v1:0'),

    ('c1b2c3d4-0002-4000-8000-000000000002',
     'b1b2c3d4-0006-4000-8000-000000000006',
     'delete', 'low',
     'Orphan io2 Provisioned IOPS volume (5000 IOPS, 250 GB) has zero attachments and 0 IOPS for 18 days. High cost leak of $195/mo.',
     195.00, 'https://github.com/costpilot/costpilot-infra/pull/102', 102, 'open',
     'anthropic.claude-3-haiku-20240307-v1:0'),

    ('c1b2c3d4-0003-4000-8000-000000000003',
     'b1b2c3d4-0002-4000-8000-000000000002',
     'delete', 'low',
     'm5.xlarge Spark master in staging has had zero job submissions in 14 days. Cluster was retired in favor of serverless EMR.',
     140.16, 'https://github.com/costpilot/costpilot-infra/pull/99', 99, 'merged',
     'anthropic.claude-3-haiku-20240307-v1:0'),

    ('c1b2c3d4-0004-4000-8000-000000000004',
     'b1b2c3d4-0007-4000-8000-000000000007',
     'delete', 'low',
     '1,200 GB gp3 volume in available state for 45 days. OpenSearch cluster migration completed last month.',
     96.00, 'https://github.com/costpilot/costpilot-infra/pull/98', 98, 'merged',
     'anthropic.claude-3-haiku-20240307-v1:0'),

    ('c1b2c3d4-0005-4000-8000-000000000005',
     'b1b2c3d4-0008-4000-8000-000000000008',
     'delete', 'low',
     '800 GB staging volume for ML weights has had 0 read/write operations for 30 days.',
     64.00, 'https://github.com/costpilot/costpilot-infra/pull/97', 97, 'merged',
     'anthropic.claude-3-haiku-20240307-v1:0'),

    ('c1b2c3d4-0006-4000-8000-000000000006',
     'b1b2c3d4-0009-4000-8000-000000000009',
     'delete', 'low',
     '500 GB temp backup volume. Verified latest RDS automated snapshot exists before deletion.',
     40.00, 'https://github.com/costpilot/costpilot-infra/pull/96', 96, 'merged',
     'anthropic.claude-3-haiku-20240307-v1:0'),

    ('c1b2c3d4-0007-4000-8000-000000000007',
     'b1b2c3d4-0004-4000-8000-000000000004',
     'resize', 'medium',
     'Instance has max CPU peak of 6.8%. Downsizing from t3.medium to t3.micro saves $22.78/mo without bottlenecking replica.',
     22.78, 'https://github.com/costpilot/costpilot-infra/pull/103', 103, 'open',
     'anthropic.claude-3-haiku-20240307-v1:0'),

    ('c1b2c3d4-0008-4000-8000-000000000008',
     'b1b2c3d4-0005-4000-8000-000000000005',
     'delete', 'low',
     't3.small QA host running continuously with zero connections for 3 weeks.',
     15.18, 'https://github.com/costpilot/costpilot-infra/pull/95', 95, 'merged',
     'anthropic.claude-3-haiku-20240307-v1:0'),

    ('c1b2c3d4-0009-4000-8000-000000000009',
     'b1b2c3d4-0010-4000-8000-000000000010',
     'delete', 'low',
     '150 GB orphaned build cache volume from terminated self-hosted GitHub runner.',
     12.00, 'https://github.com/costpilot/costpilot-infra/pull/94', 94, 'merged',
     'anthropic.claude-3-haiku-20240307-v1:0'),

    ('c1b2c3d4-0010-4000-8000-000000000010',
     'b1b2c3d4-0012-4000-8000-000000000012',
     'delete', 'low',
     'Unassociated static IPv4 address in us-east-1 billing hourly with zero network interfaces attached.',
     3.65, 'https://github.com/costpilot/costpilot-infra/pull/93', 93, 'merged',
     'anthropic.claude-3-haiku-20240307-v1:0'),

    ('c1b2c3d4-0011-4000-8000-000000000011',
     'b1b2c3d4-0013-4000-8000-000000000013',
     'delete', 'low',
     'Unassociated Elastic IP in us-west-2 with no ENI attached for 40 days.',
     3.65, 'https://github.com/costpilot/costpilot-infra/pull/104', 104, 'open',
     'anthropic.claude-3-haiku-20240307-v1:0'),

    ('c1b2c3d4-0012-4000-8000-000000000012',
     'b1b2c3d4-0014-4000-8000-000000000014',
     'delete', 'low',
     'Unassociated Elastic IP in eu-west-1 from retired VPN tunnel.',
     3.65, 'https://github.com/costpilot/costpilot-infra/pull/105', 105, 'open',
     'anthropic.claude-3-haiku-20240307-v1:0')
ON CONFLICT (id) DO NOTHING;

-- Audit Log -------------------------------------------------------------------

INSERT INTO audit_log (id, event_type, resource_id, finding_id, recommendation_id, details, created_at)
VALUES
    ('d1b2c3d4-0001-4000-8000-000000000001',
     'terraform_apply_completed', 'i-0b82f7c124de4002',
     'b1b2c3d4-0002-4000-8000-000000000002', 'c1b2c3d4-0003-4000-8000-000000000003',
     '{"pr_number": 99, "action": "delete", "savings_verified": "$140.16/mo", "actor": "GitHub Actions (OIDC)"}',
     NOW() - INTERVAL '4 days'),

    ('d1b2c3d4-0002-4000-8000-000000000002',
     'github_pr_merged', 'i-0b82f7c124de4002',
     'b1b2c3d4-0002-4000-8000-000000000002', 'c1b2c3d4-0003-4000-8000-000000000003',
     '{"pr_number": 99, "merged_by": "sarah.chen@company.com", "branch": "costpilot/fix/ec2/4002"}',
     NOW() - INTERVAL '4 days' - INTERVAL '3 minutes'),

    ('d1b2c3d4-0003-4000-8000-000000000003',
     'github_pr_opened', 'i-0a91f8c213de4001',
     'b1b2c3d4-0001-4000-8000-000000000001', 'c1b2c3d4-0001-4000-8000-000000000001',
     '{"pr_number": 101, "pr_url": "https://github.com/costpilot/costpilot-infra/pull/101", "estimated_savings": "$248.20/mo"}',
     NOW() - INTERVAL '2 hours'),

    ('d1b2c3d4-0004-4000-8000-000000000004',
     'guardrail_check_passed', 'i-0a91f8c213de4001',
     'b1b2c3d4-0001-4000-8000-000000000001', 'c1b2c3d4-0001-4000-8000-000000000001',
     '{"is_protected": false, "avg_cpu": 0.8, "allowlist": true, "actor": "Safety Guardrail Engine"}',
     NOW() - INTERVAL '2 hours' - INTERVAL '2 minutes'),

    ('d1b2c3d4-0005-4000-8000-000000000005',
     'bedrock_verdict_received', 'i-0a91f8c213de4001',
     'b1b2c3d4-0001-4000-8000-000000000001', 'c1b2c3d4-0001-4000-8000-000000000001',
     '{"model_id": "anthropic.claude-3-haiku-20240307-v1:0", "action": "delete", "risk_level": "low", "latency_ms": 620}',
     NOW() - INTERVAL '2 hours' - INTERVAL '3 minutes'),

    ('d1b2c3d4-0006-4000-8000-000000000006',
     'guardrail_blocked', 'i-0c73e6b235de4003',
     'b1b2c3d4-0003-4000-8000-000000000003', NULL,
     '{"rule": "protected_resource", "reason": "Resource tagged protected=true, delete aborted", "actor": "Safety Guardrail Engine"}',
     NOW() - INTERVAL '10 days')
ON CONFLICT (id) DO NOTHING;
