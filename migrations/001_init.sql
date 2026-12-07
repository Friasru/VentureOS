-- VentureOS initial schema. Money is stored as integer minor units (e.g. cents).
-- A NULL amount means "unknown" and must never be treated as zero.

CREATE TABLE operators (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Single-row settings table (id is always 1).
CREATE TABLE settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  operator_id TEXT NOT NULL REFERENCES operators(id),
  monthly_target_minor INTEGER NOT NULL CHECK (monthly_target_minor >= 0),
  currency TEXT NOT NULL,
  reporting_month TEXT NOT NULL, -- YYYY-MM
  timezone TEXT NOT NULL,
  global_paused INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE ventures (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('video', 'roblox', 'shop')),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('active', 'paused', 'archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT
);

CREATE TABLE agent_roles (
  id TEXT PRIMARY KEY,
  venture_id TEXT NOT NULL REFERENCES ventures(id),
  role_key TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  paused INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (venture_id, role_key)
);

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  venture_id TEXT NOT NULL REFERENCES ventures(id),
  name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('backlog', 'active', 'shipped', 'archived')),
  ip_review TEXT NOT NULL DEFAULT 'unresolved' CHECK (ip_review IN ('unresolved', 'completed', 'not_applicable')),
  ip_reviewed_by TEXT,
  ip_reviewed_at TEXT,
  details TEXT NOT NULL DEFAULT '{}', -- JSON, venture-specific fields
  source_trend_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE tasks (
  id TEXT PRIMARY KEY,
  venture_id TEXT NOT NULL REFERENCES ventures(id),
  agent_role_id TEXT NOT NULL REFERENCES agent_roles(id),
  project_id TEXT REFERENCES projects(id),
  task_type TEXT NOT NULL,
  brief TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'working', 'awaiting_review', 'completed', 'failed', 'blocked')),
  provider TEXT NOT NULL,
  error TEXT,
  revises_proposal_id TEXT,
  created_at TEXT NOT NULL,
  started_at TEXT,
  finished_at TEXT
);

CREATE TABLE artifacts (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id),
  venture_id TEXT NOT NULL REFERENCES ventures(id),
  project_id TEXT REFERENCES projects(id),
  kind TEXT NOT NULL CHECK (kind IN ('research', 'idea', 'draft', 'review', 'invalid_output')),
  title TEXT NOT NULL,
  content TEXT NOT NULL, -- JSON
  valid INTEGER NOT NULL,
  validation_errors TEXT,
  provenance TEXT NOT NULL CHECK (provenance IN ('demo', 'live')),
  created_at TEXT NOT NULL
);

CREATE TABLE trends (
  id TEXT PRIMARY KEY,
  external_id TEXT NOT NULL UNIQUE,
  venture_kind TEXT NOT NULL CHECK (venture_kind IN ('video', 'roblox', 'shop')),
  topic TEXT NOT NULL,
  source_name TEXT NOT NULL,
  source_url TEXT,
  observed_at TEXT NOT NULL,
  imported_at TEXT NOT NULL,
  venture_fit TEXT NOT NULL,
  confidence TEXT NOT NULL CHECK (confidence IN ('low', 'medium', 'high')),
  confidence_note TEXT NOT NULL,
  interpretation TEXT NOT NULL,
  suggested_experiment TEXT NOT NULL,
  risks TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('new', 'saved', 'dismissed', 'converted')),
  project_id TEXT REFERENCES projects(id),
  adapter TEXT NOT NULL,
  provenance TEXT NOT NULL CHECK (provenance IN ('demo', 'live'))
);

CREATE TABLE proposals (
  id TEXT PRIMARY KEY,
  venture_id TEXT NOT NULL REFERENCES ventures(id),
  agent_role_id TEXT NOT NULL REFERENCES agent_roles(id),
  task_id TEXT NOT NULL REFERENCES tasks(id),
  artifact_id TEXT NOT NULL REFERENCES artifacts(id),
  project_id TEXT REFERENCES projects(id),
  action_type TEXT NOT NULL,
  title TEXT NOT NULL,
  scope TEXT NOT NULL,
  payload TEXT NOT NULL, -- JSON, the exact action
  payload_hash TEXT NOT NULL,
  expected_cost_minor INTEGER, -- NULL = unknown
  currency TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'changes_requested', 'superseded', 'executed')),
  supersedes_id TEXT REFERENCES proposals(id),
  execution_mode TEXT CHECK (execution_mode IN ('simulated', 'live')),
  execution_result TEXT,
  executed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE approvals (
  id TEXT PRIMARY KEY,
  proposal_id TEXT NOT NULL REFERENCES proposals(id),
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected', 'changes_requested')),
  operator_id TEXT NOT NULL REFERENCES operators(id),
  reason TEXT,
  payload_hash TEXT NOT NULL,
  decided_at TEXT NOT NULL,
  used_at TEXT
);

CREATE TABLE integrations (
  id TEXT PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  env_var TEXT,
  status TEXT NOT NULL CHECK (status IN ('not_connected', 'demo', 'connected', 'error')),
  note TEXT NOT NULL,
  last_checked_at TEXT
);

CREATE TABLE metric_snapshots (
  id TEXT PRIMARY KEY,
  venture_id TEXT NOT NULL REFERENCES ventures(id),
  project_id TEXT REFERENCES projects(id),
  platform TEXT NOT NULL,
  metric TEXT NOT NULL,
  value REAL NOT NULL,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  source TEXT NOT NULL,
  provenance TEXT NOT NULL CHECK (provenance IN ('actual', 'estimated', 'demo')),
  captured_at TEXT NOT NULL
);

CREATE TABLE financial_entries (
  id TEXT PRIMARY KEY,
  venture_id TEXT NOT NULL REFERENCES ventures(id),
  project_id TEXT REFERENCES projects(id),
  platform TEXT,
  type TEXT NOT NULL CHECK (type IN ('gross_revenue', 'refund', 'fee', 'direct_cost', 'ad_spend', 'other_expense')),
  amount_minor INTEGER CHECK (amount_minor IS NULL OR amount_minor >= 0), -- NULL = unknown
  currency TEXT NOT NULL,
  entry_date TEXT NOT NULL, -- YYYY-MM-DD
  description TEXT NOT NULL,
  source TEXT NOT NULL,
  provenance TEXT NOT NULL CHECK (provenance IN ('actual', 'estimated', 'demo')),
  created_at TEXT NOT NULL
);

CREATE TABLE spend_caps (
  venture_id TEXT PRIMARY KEY REFERENCES ventures(id),
  monthly_cap_minor INTEGER CHECK (monthly_cap_minor IS NULL OR monthly_cap_minor >= 0),
  currency TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE activity_events (
  id TEXT PRIMARY KEY,
  ts TEXT NOT NULL,
  actor TEXT NOT NULL,
  venture_id TEXT,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  event_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '{}'
);

-- Activity history is append-only.
CREATE TRIGGER activity_no_update BEFORE UPDATE ON activity_events
BEGIN SELECT RAISE(ABORT, 'activity_events is append-only'); END;
CREATE TRIGGER activity_no_delete BEFORE DELETE ON activity_events
BEGIN SELECT RAISE(ABORT, 'activity_events is append-only'); END;

-- Decisions are immutable except for marking an approval as used once.
CREATE TRIGGER approvals_no_delete BEFORE DELETE ON approvals
BEGIN SELECT RAISE(ABORT, 'approvals cannot be deleted'); END;
CREATE TRIGGER approvals_use_once BEFORE UPDATE ON approvals
WHEN OLD.used_at IS NOT NULL
  OR NEW.decision IS NOT OLD.decision OR NEW.payload_hash IS NOT OLD.payload_hash
  OR NEW.operator_id IS NOT OLD.operator_id OR NEW.decided_at IS NOT OLD.decided_at
  OR NEW.reason IS NOT OLD.reason OR NEW.proposal_id IS NOT OLD.proposal_id
BEGIN SELECT RAISE(ABORT, 'approvals are immutable once decided; used_at may be set once'); END;

CREATE INDEX idx_tasks_venture ON tasks(venture_id, created_at);
CREATE INDEX idx_proposals_status ON proposals(status);
CREATE INDEX idx_activity_ts ON activity_events(ts);
CREATE INDEX idx_fin_date ON financial_entries(entry_date);
