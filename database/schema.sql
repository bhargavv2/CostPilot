-- =============================================================================
-- CostPilot Database Schema
-- Stores scan results, findings, AI recommendations, and audit trail
-- =============================================================================

-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =============================================================================
-- scans: Tracks each scanner execution run
-- One row per scanner invocation (ec2_idle, ebs_unattached, eip_unused).
-- =============================================================================
CREATE TABLE scans (
    id                UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    started_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    completed_at      TIMESTAMPTZ,
    scanner_type      VARCHAR(50)  NOT NULL,  -- ec2_idle, ebs_unattached, eip_unused
    resources_scanned INT          DEFAULT 0,
    findings_count    INT          DEFAULT 0,
    status            VARCHAR(20)  DEFAULT 'running'
                      CHECK (status IN ('running', 'completed', 'failed')),
    error_message     TEXT,
    created_at        TIMESTAMPTZ  DEFAULT NOW()
);

COMMENT ON TABLE  scans IS 'Each row represents a single scanner run against AWS resources.';
COMMENT ON COLUMN scans.scanner_type IS 'Which scanner ran: ec2_idle, ebs_unattached, or eip_unused.';
COMMENT ON COLUMN scans.status IS 'Lifecycle state: running → completed | failed.';

-- =============================================================================
-- findings: Individual wasteful-resource discoveries
-- Links back to the scan that found it and carries raw metrics as JSONB.
-- =============================================================================
CREATE TABLE findings (
    id                     UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    scan_id                UUID          REFERENCES scans(id) ON DELETE CASCADE,
    resource_id            VARCHAR(255)  NOT NULL,
    resource_type          VARCHAR(50)   NOT NULL,
    resource_name          VARCHAR(255),
    region                 VARCHAR(50)   NOT NULL,
    issue                  VARCHAR(255)  NOT NULL,
    metrics                JSONB         NOT NULL DEFAULT '{}',
    tf_address             VARCHAR(255),
    estimated_monthly_cost DECIMAL(10,2) DEFAULT 0,
    is_protected           BOOLEAN       DEFAULT FALSE,
    status                 VARCHAR(20)   DEFAULT 'open'
                           CHECK (status IN ('open', 'processing', 'resolved', 'ignored')),
    created_at             TIMESTAMPTZ   DEFAULT NOW(),
    updated_at             TIMESTAMPTZ   DEFAULT NOW()
);

COMMENT ON TABLE  findings IS 'Each row is a single wasteful resource found by a scan.';
COMMENT ON COLUMN findings.metrics IS 'Scanner-specific metrics (avg_cpu, volume_type, etc.) stored as JSON.';
COMMENT ON COLUMN findings.tf_address IS 'Terraform resource address extracted from the tf_address tag.';
COMMENT ON COLUMN findings.is_protected IS 'TRUE if the resource carries a protected=true tag and should not be modified.';
COMMENT ON COLUMN findings.estimated_monthly_cost IS 'Estimated monthly AWS spend for this resource in USD.';

-- =============================================================================
-- recommendations: AI-generated actions for each finding
-- Produced by Bedrock analysis. Tracks the resulting GitHub PR lifecycle.
-- =============================================================================
CREATE TABLE recommendations (
    id                UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    finding_id        UUID          REFERENCES findings(id) ON DELETE CASCADE,
    action            VARCHAR(20)   NOT NULL
                      CHECK (action IN ('delete', 'resize', 'ignore')),
    risk_level        VARCHAR(10)   NOT NULL
                      CHECK (risk_level IN ('low', 'medium', 'high')),
    reasoning         TEXT          NOT NULL,
    estimated_savings DECIMAL(10,2) DEFAULT 0,
    pr_url            VARCHAR(500),
    pr_number         INT,
    pr_status         VARCHAR(20)   DEFAULT 'pending'
                      CHECK (pr_status IN ('pending', 'open', 'merged', 'closed', 'failed')),
    model_id          VARCHAR(100),
    created_at        TIMESTAMPTZ   DEFAULT NOW(),
    updated_at        TIMESTAMPTZ   DEFAULT NOW()
);

COMMENT ON TABLE  recommendations IS 'AI-generated recommendation for each finding, with optional PR tracking.';
COMMENT ON COLUMN recommendations.action IS 'Recommended action: delete the resource, resize it, or ignore.';
COMMENT ON COLUMN recommendations.risk_level IS 'Risk assessment: low (safe to act), medium (review first), high (needs approval).';
COMMENT ON COLUMN recommendations.model_id IS 'Bedrock model ID that generated this recommendation.';
COMMENT ON COLUMN recommendations.pr_status IS 'GitHub PR lifecycle: pending → open → merged | closed | failed.';

-- =============================================================================
-- audit_log: Immutable log of every AI decision and system action
-- Used for compliance, debugging, and observability.
-- =============================================================================
CREATE TABLE audit_log (
    id                UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type        VARCHAR(50)  NOT NULL,
    resource_id       VARCHAR(255),
    finding_id        UUID         REFERENCES findings(id) ON DELETE SET NULL,
    recommendation_id UUID         REFERENCES recommendations(id) ON DELETE SET NULL,
    details           JSONB        NOT NULL DEFAULT '{}',
    created_at        TIMESTAMPTZ  DEFAULT NOW()
);

COMMENT ON TABLE  audit_log IS 'Append-only log of every significant system event and AI decision.';
COMMENT ON COLUMN audit_log.event_type IS 'Event category: scan_started, finding_created, recommendation_generated, pr_opened, etc.';
COMMENT ON COLUMN audit_log.details IS 'Structured payload with event-specific information.';

-- =============================================================================
-- Indexes for common query patterns
-- =============================================================================
CREATE INDEX idx_findings_status              ON findings(status);
CREATE INDEX idx_findings_scan_id             ON findings(scan_id);
CREATE INDEX idx_recommendations_finding_id   ON recommendations(finding_id);
CREATE INDEX idx_recommendations_pr_status    ON recommendations(pr_status);
CREATE INDEX idx_audit_log_event_type         ON audit_log(event_type);
CREATE INDEX idx_audit_log_created_at         ON audit_log(created_at);

-- =============================================================================
-- Read-only user for the dashboard / reporting layer
-- The dashboard should NEVER write to the database.
-- =============================================================================
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'costpilot_dashboard') THEN
        CREATE ROLE costpilot_dashboard WITH LOGIN PASSWORD 'changeme_dashboard';
    END IF;
END
$$;

GRANT CONNECT ON DATABASE costpilot TO costpilot_dashboard;
GRANT USAGE   ON SCHEMA public      TO costpilot_dashboard;
GRANT SELECT  ON ALL TABLES IN SCHEMA public TO costpilot_dashboard;

-- Ensure future tables are also readable by the dashboard user
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT ON TABLES TO costpilot_dashboard;
