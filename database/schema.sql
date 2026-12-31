-- =============================================================================
-- CostPilot Unified Database Schema (PostgreSQL / Neon / Azure Data Studio)
-- Stores encrypted-ready multi-tenant user accounts, AWS connections, scan runs,
-- findings, AI recommendations, Well-Architected reviews, and immutable audit log.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 0. Multi-Tenant Users & Role-Based Access Control (RBAC) --------------------
CREATE TABLE IF NOT EXISTS users (
    id                    UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    email                 VARCHAR(255) NOT NULL UNIQUE,
    name                  VARCHAR(128) NOT NULL,
    -- Stored strictly as salted scrypt$16384$8$1$<salt>$<hash> (never plaintext)
    password_hash         TEXT,
    role                  VARCHAR(32)  NOT NULL DEFAULT 'finops_lead'
                          CHECK (role IN ('admin', 'finops_lead', 'viewer')),
    provider              VARCHAR(32)  NOT NULL DEFAULT 'email',
    failed_login_attempts INT          NOT NULL DEFAULT 0,
    locked_until          TIMESTAMPTZ,
    created_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- 1. Connected AWS Accounts & Integration Config ------------------------------
CREATE TABLE IF NOT EXISTS accounts (
    id                 UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id         VARCHAR(32)  NOT NULL UNIQUE,
    owner_email        VARCHAR(255),
    account_name       VARCHAR(128) NOT NULL,
    -- Masked label for UI display; full ARN stored AES-256-GCM encrypted in role_arn_encrypted
    role_arn           VARCHAR(256),
    role_arn_encrypted TEXT,
    primary_region     VARCHAR(32)  NOT NULL DEFAULT 'us-east-1',
    ai_engine          VARCHAR(32)  NOT NULL DEFAULT 'bedrock',
    azure_db_connected BOOLEAN      DEFAULT TRUE,
    created_at         TIMESTAMPTZ  DEFAULT NOW(),
    updated_at         TIMESTAMPTZ  DEFAULT NOW()
);

-- 2. Scans: Tracks each scanner invocation ------------------------------------
CREATE TABLE IF NOT EXISTS scans (
    id                UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id        VARCHAR(32)  REFERENCES accounts(account_id) ON DELETE SET NULL,
    owner_email       VARCHAR(255),
    started_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    completed_at      TIMESTAMPTZ,
    scanner_type      VARCHAR(50)  NOT NULL,
    resources_scanned INT          DEFAULT 0,
    findings_count    INT          DEFAULT 0,
    status            VARCHAR(20)  DEFAULT 'running'
                      CHECK (status IN ('running', 'completed', 'failed')),
    error_message     TEXT,
    created_at        TIMESTAMPTZ  DEFAULT NOW()
);

-- 3. Findings: Individual wasteful-resource discoveries -----------------------
CREATE TABLE IF NOT EXISTS findings (
    id                     UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    scan_id                UUID          REFERENCES scans(id) ON DELETE CASCADE,
    account_id             VARCHAR(32),
    owner_email            VARCHAR(255),
    resource_id            VARCHAR(255)  NOT NULL,
    resource_type          VARCHAR(50)   NOT NULL,
    resource_name          VARCHAR(255),
    region                 VARCHAR(50)   NOT NULL,
    issue                  TEXT          NOT NULL,
    metrics                JSONB         NOT NULL DEFAULT '{}',
    tf_address             VARCHAR(255),
    estimated_monthly_cost DECIMAL(10,2) DEFAULT 0,
    is_protected           BOOLEAN       DEFAULT FALSE,
    status                 VARCHAR(20)   DEFAULT 'open'
                           CHECK (status IN ('open', 'processing', 'resolved', 'ignored')),
    created_at             TIMESTAMPTZ   DEFAULT NOW(),
    updated_at             TIMESTAMPTZ   DEFAULT NOW()
);

-- 4. Recommendations: AI decisions (Bedrock / Gemini) & GitHub PR tracking ----
CREATE TABLE IF NOT EXISTS recommendations (
    id                UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    finding_id        UUID          REFERENCES findings(id) ON DELETE CASCADE,
    owner_email       VARCHAR(255),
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
    diff_hcl          TEXT,
    plan_output       TEXT,
    created_at        TIMESTAMPTZ   DEFAULT NOW(),
    updated_at        TIMESTAMPTZ   DEFAULT NOW()
);

-- 5. AWS Well-Architected & Trusted Advisor Reviews ---------------------------
CREATE TABLE IF NOT EXISTS well_architected_reviews (
    id                          UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id                  VARCHAR(32),
    owner_email                 VARCHAR(255),
    existing_budget_monthly     NUMERIC(10,2) NOT NULL,
    target_budget_monthly       NUMERIC(10,2) NOT NULL,
    monthly_savings             NUMERIC(10,2) NOT NULL,
    annual_savings              NUMERIC(10,2) NOT NULL,
    budget_reduction_percentage NUMERIC(5,2)  NOT NULL,
    efficiency_gain             VARCHAR(128)  NOT NULL,
    score_before                INTEGER       NOT NULL,
    score_after                 INTEGER       NOT NULL,
    architecture_components     JSONB         NOT NULL,
    target_terraform_hcl        TEXT          NOT NULL,
    reviewed_at                 TIMESTAMPTZ   DEFAULT NOW()
);

-- 6. Audit Log: Immutable ledger of decisions & guardrails --------------------
CREATE TABLE IF NOT EXISTS audit_log (
    id                UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type        VARCHAR(64)  NOT NULL,
    severity          VARCHAR(16)  NOT NULL DEFAULT 'info',
    actor             VARCHAR(255),
    owner_email       VARCHAR(255),
    resource_id       VARCHAR(255),
    finding_id        UUID         REFERENCES findings(id) ON DELETE SET NULL,
    recommendation_id UUID         REFERENCES recommendations(id) ON DELETE SET NULL,
    summary           TEXT,
    details           JSONB        NOT NULL DEFAULT '{}',
    created_at        TIMESTAMPTZ  DEFAULT NOW()
);

-- 7. Single-Use Password Reset Replay Protection ------------------------------
CREATE TABLE IF NOT EXISTS used_reset_tokens (
    token_jti  VARCHAR(64)  PRIMARY KEY,
    email      VARCHAR(255) NOT NULL,
    expires_at TIMESTAMPTZ  NOT NULL,
    used_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Indexes for high-concurrency analytical & multi-tenant queries --------------
CREATE INDEX IF NOT EXISTS idx_users_email                ON users(email);
CREATE INDEX IF NOT EXISTS idx_accounts_owner_email       ON accounts(owner_email);
CREATE INDEX IF NOT EXISTS idx_scans_owner_created        ON scans(owner_email, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_scans_account_created      ON scans(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_findings_owner_created     ON findings(owner_email, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_findings_account_status    ON findings(account_id, status);
CREATE INDEX IF NOT EXISTS idx_findings_status            ON findings(status);
CREATE INDEX IF NOT EXISTS idx_findings_scan_id           ON findings(scan_id);
CREATE INDEX IF NOT EXISTS idx_findings_created_desc      ON findings(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_recommendations_finding_id ON recommendations(finding_id);
CREATE INDEX IF NOT EXISTS idx_recommendations_pr_status  ON recommendations(pr_status);
CREATE INDEX IF NOT EXISTS idx_recommendations_pr_created ON recommendations(created_at DESC) WHERE pr_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_war_owner_reviewed         ON well_architected_reviews(owner_email, reviewed_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_actor_created    ON audit_log(actor, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_event_type       ON audit_log(event_type);
CREATE INDEX IF NOT EXISTS idx_audit_log_created_at       ON audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_used_reset_tokens_exp      ON used_reset_tokens(expires_at);

-- Read-only role for dashboard & Azure Data Studio reporting ------------------
-- NOTE: In production, rotate this role's password immediately via:
--   ALTER ROLE costpilot_dashboard WITH PASSWORD '<strong-random-password>';
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'costpilot_dashboard') THEN
        CREATE ROLE costpilot_dashboard WITH LOGIN PASSWORD 'changeme_dashboard_rotate_in_prod';
    END IF;
END
$$;

GRANT CONNECT ON DATABASE costpilot TO costpilot_dashboard;
GRANT USAGE   ON SCHEMA public      TO costpilot_dashboard;
GRANT SELECT  ON accounts, scans, findings, recommendations, well_architected_reviews, audit_log TO costpilot_dashboard;
-- Note: users.password_hash and used_reset_tokens are intentionally excluded from costpilot_dashboard reporting role.

-- Defense-in-Depth PostgreSQL Row-Level Security (RLS) ----------------------
-- Uses transaction-local GUC `app.tenant_email` (set via `SET LOCAL`) inside
-- connection-pooled transactions, with explicit worker bypass (`app.bypass_rls`)
-- for scheduled scanner/agent background jobs and reporting role access.
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'accounts',
        'scans',
        'findings',
        'recommendations',
        'well_architected_reviews',
        'audit_log'
    ]
    LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
        EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I;', tbl);
        EXECUTE format(
            'CREATE POLICY tenant_isolation_policy ON %I
             USING (
               current_setting(''app.bypass_rls'', true) = ''true''
               OR current_user = ''costpilot_dashboard''
               OR owner_email IS NULL
               OR owner_email = current_setting(''app.tenant_email'', true)
             )
             WITH CHECK (
               current_setting(''app.bypass_rls'', true) = ''true''
               OR owner_email IS NULL
               OR owner_email = current_setting(''app.tenant_email'', true)
             );',
            tbl
        );
    END LOOP;
END
$$;
