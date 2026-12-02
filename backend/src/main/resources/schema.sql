CREATE TABLE IF NOT EXISTS issues (
    id BIGSERIAL PRIMARY KEY,
    project_id VARCHAR(120) NOT NULL,
    issue_id VARCHAR(120) NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    url TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_issues_project_issue UNIQUE (project_id, issue_id)
);

CREATE INDEX IF NOT EXISTS idx_issues_project_id ON issues (project_id);

CREATE INDEX IF NOT EXISTS idx_issues_fts
    ON issues USING GIN (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, '')));

CREATE TABLE IF NOT EXISTS user_daily_quotas (
    user_id VARCHAR(255) NOT NULL,
    quota_date DATE NOT NULL,
    request_count INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, quota_date)
);

CREATE TABLE IF NOT EXISTS ai_request_events (
    id BIGSERIAL PRIMARY KEY,
    user_id VARCHAR(255) NOT NULL,
    endpoint VARCHAR(64) NOT NULL,
    outcome VARCHAR(32) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
