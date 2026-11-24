-- =============================================================================
-- CostPilot Database Schema for Azure Data Studio
-- Compatible with Azure Database for PostgreSQL and PostgreSQL clients
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Connected AWS Accounts & Integration Config ------------------------------
CREATE TABLE IF NOT EXISTS accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id VARCHAR(32) NOT NULL UNIQUE,
    account_name VARCHAR(128) NOT NULL,
    role_arn VARCHAR(256),
    primary_region VARCHAR(32) NOT NULL DEFAULT 'us-east-1',
    ai_engine VARCHAR(32) NOT NULL DEFAULT 'bedrock', -- 'bedrock' or 'gemini'
    azure_db_connected BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Scans --------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS scans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id VARCHAR(32) REFERENCES accounts(account_id) ON DELETE CASCADE,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    scanner_type VARCHAR(64) NOT NULL,
    resources_scanned INTEGER NOT NULL DEFAULT 0,
    findings_count INTEGER NOT NULL DEFAULT 0,
    status VARCHAR(32) NOT NULL DEFAULT 'completed',
    error_message TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Findings -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS findings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scan_id UUID REFERENCES scans(id) ON DELETE CASCADE,
    account_id VARCHAR(32),
    resource_id VARCHAR(128) NOT NULL,
    resource_type VARCHAR(64) NOT NULL,
    resource_name VARCHAR(128),
    region VARCHAR(32) NOT NULL,
    issue TEXT NOT NULL,
    metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
    tf_address VARCHAR(256) NOT NULL,
    estimated_monthly_cost NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    is_protected BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(32) NOT NULL DEFAULT 'open',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. AI Recommendations (Amazon Bedrock & Google Gemini) ---------------------
CREATE TABLE IF NOT EXISTS recommendations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    finding_id UUID REFERENCES findings(id) ON DELETE CASCADE,
    ai_model VARCHAR(64) NOT NULL, -- 'claude-3-haiku' or 'gemini-1.5-pro'
    action VARCHAR(32) NOT NULL,    -- 'delete', 'resize', 'ignore'
    risk_level VARCHAR(16) NOT NULL, -- 'low', 'medium', 'high'
    reasoning TEXT NOT NULL,
    estimated_savings NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    pr_url VARCHAR(512),
    pr_number INTEGER,
    pr_status VARCHAR(32) NOT NULL DEFAULT 'open', -- 'open', 'merged', 'closed'
    diff_hcl TEXT,
    plan_output TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. AWS Well-Architected & Trusted Advisor Reviews ---------------------------
CREATE TABLE IF NOT EXISTS well_architected_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id VARCHAR(32),
    existing_budget_monthly NUMERIC(10, 2) NOT NULL,
    target_budget_monthly NUMERIC(10, 2) NOT NULL,
    monthly_savings NUMERIC(10, 2) NOT NULL,
    annual_savings NUMERIC(10, 2) NOT NULL,
    budget_reduction_percentage NUMERIC(5, 2) NOT NULL,
    efficiency_gain VARCHAR(128) NOT NULL,
    score_before INTEGER NOT NULL,
    score_after INTEGER NOT NULL,
    architecture_components JSONB NOT NULL,
    target_terraform_hcl TEXT NOT NULL,
    reviewed_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Immutable Audit Log ------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type VARCHAR(64) NOT NULL,
    severity VARCHAR(16) NOT NULL DEFAULT 'info',
    actor VARCHAR(64) NOT NULL,
    resource_id VARCHAR(128),
    summary TEXT NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =============================================================================
-- SAMPLE DATA INSERTION (For Azure Data Studio Evaluation)
-- =============================================================================

INSERT INTO accounts (account_id, account_name, role_arn, primary_region, ai_engine)
VALUES ('128949014901', 'Production-FinOps-Hub', 'arn:aws:iam::128949014901:role/CostPilotReadOnlyScanner', 'us-east-1', 'bedrock')
ON CONFLICT (account_id) DO NOTHING;

INSERT INTO well_architected_reviews (
    account_id,
    existing_budget_monthly,
    target_budget_monthly,
    monthly_savings,
    annual_savings,
    budget_reduction_percentage,
    efficiency_gain,
    score_before,
    score_after,
    architecture_components,
    target_terraform_hcl
) VALUES (
    '128949014901',
    2840.00,
    1180.00,
    1660.00,
    19920.00,
    58.45,
    '+240% Throughput, -45ms P99 Latency',
    42,
    96,
    '[
        {"layer": "Compute", "legacy": "4x c5.2xlarge ($992/mo)", "target": "ECS Graviton3 c7g ($348/mo)", "saving": 644.80},
        {"layer": "Storage", "legacy": "gp2 & io2 5000 IOPS ($580/mo)", "target": "Standard gp3 + Glacier ($165/mo)", "saving": 415.00},
        {"layer": "Database", "legacy": "Standalone EC2 Postgres ($480/mo)", "target": "Aurora Serverless v2 ($220/mo)", "saving": 260.00},
        {"layer": "CDN & Cache", "legacy": "Direct EC2 Origin ($460/mo)", "target": "CloudFront + ElastiCache ($185/mo)", "saving": 275.00}
    ]'::jsonb,
    '# Target Well-Architected Blueprint in terraform/well_architected_target.tf'
);

-- =============================================================================
-- HANDY ANALYTICAL QUERIES FOR AZURE DATA STUDIO
-- =============================================================================

-- Query 1: Total waste identified by cloud resource family
-- SELECT resource_type, COUNT(*) as count, SUM(estimated_monthly_cost) as monthly_waste
-- FROM findings
-- GROUP BY resource_type
-- ORDER BY monthly_waste DESC;

-- Query 2: Review Well-Architected budget reduction
-- SELECT account_id, existing_budget_monthly, target_budget_monthly, monthly_savings, budget_reduction_percentage || '%' as reduction
-- FROM well_architected_reviews;

-- Query 3: Approved & merged PR savings ledger
-- SELECT pr_number, ai_model, action, estimated_savings, pr_status
-- FROM recommendations
-- WHERE pr_status = 'merged';
