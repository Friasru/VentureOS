-- Company operating loop, approval expiry, global spend cap, verified connection checks,
-- structured external outcomes and Roblox project builds. Additive only: no table rebuilds.

ALTER TABLE settings ADD COLUMN approval_ttl_hours INTEGER NOT NULL DEFAULT 72 CHECK (approval_ttl_hours BETWEEN 1 AND 720);
-- NULL = no company-wide cap (per-venture caps still apply).
ALTER TABLE settings ADD COLUMN global_monthly_spend_cap_minor INTEGER CHECK (global_monthly_spend_cap_minor IS NULL OR global_monthly_spend_cap_minor >= 0);
-- Maximum agent tasks + builds a single company cycle may start. 0 = plan only, run nothing.
ALTER TABLE settings ADD COLUMN cycle_task_limit INTEGER NOT NULL DEFAULT 6 CHECK (cycle_task_limit BETWEEN 0 AND 30);

-- Structured reference returned by a live adapter (e.g. Roblox product ID, place version).
ALTER TABLE proposals ADD COLUMN external_ref TEXT;

-- Result of the last operator-triggered, read-only connection check. Never contains credentials.
ALTER TABLE integrations ADD COLUMN check_message TEXT;

CREATE TABLE cycles (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'stopped', 'failed')),
  trigger TEXT NOT NULL,
  inputs TEXT NOT NULL DEFAULT '{}', -- JSON snapshot of what the planner read
  summary TEXT NOT NULL DEFAULT '',
  stop_reason TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT
);
-- At most one running cycle at a time.
CREATE UNIQUE INDEX one_running_cycle ON cycles(status) WHERE status = 'running';

CREATE TABLE plan_items (
  id TEXT PRIMARY KEY,
  cycle_id TEXT NOT NULL REFERENCES cycles(id),
  venture_id TEXT NOT NULL REFERENCES ventures(id),
  agent_role_id TEXT REFERENCES agent_roles(id),
  project_id TEXT REFERENCES projects(id),
  step TEXT NOT NULL CHECK (step IN ('task', 'build', 'start_project', 'wait', 'blocker')),
  title TEXT NOT NULL,
  rationale TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('planned', 'in_progress', 'awaiting_approval', 'executing', 'completed', 'failed', 'needs_attention', 'skipped')),
  expected TEXT NOT NULL DEFAULT '{}', -- JSON: revenue estimate (or null + basis), cost, uncertainty, risk
  actual TEXT,
  blocker TEXT,
  task_id TEXT REFERENCES tasks(id),
  proposal_id TEXT REFERENCES proposals(id),
  seq INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_plan_items_cycle ON plan_items(cycle_id, seq);
CREATE INDEX idx_plan_items_proposal ON plan_items(proposal_id);

CREATE TABLE roblox_builds (
  id TEXT PRIMARY KEY,
  venture_id TEXT NOT NULL REFERENCES ventures(id),
  project_id TEXT NOT NULL REFERENCES projects(id),
  dir TEXT NOT NULL,
  files TEXT NOT NULL, -- JSON [{path, sha256}]
  checks TEXT NOT NULL, -- JSON [{name, result: pass|fail|unavailable, detail}]
  status TEXT NOT NULL CHECK (status IN ('passed', 'failed', 'unverified')),
  output_path TEXT,
  output_sha256 TEXT,
  commit_sha TEXT,
  product_count INTEGER NOT NULL DEFAULT 0,
  missing_product_ids INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_roblox_builds_venture ON roblox_builds(venture_id, created_at);

-- Missing capabilities are listed as integrations so they show as explicit blockers.
INSERT OR IGNORE INTO integrations (id, key, name, category, env_var, status, note, last_checked_at)
VALUES ('int_video_render', 'video_render', 'Video rendering / media generation', 'Media', NULL, 'not_connected',
        'No rendering or media-generation service is connected. Video work stops at a reviewable script and storyboard.', NULL);

UPDATE integrations SET note = 'Creates approved developer products (and publishes approved place builds when ROBLOX_PLACE_ID is set). Status reflects the last read-only connection check.'
WHERE key = 'roblox';
UPDATE integrations SET note = 'Used only by the video Concept writer, when selected per task. Status reflects the last call or read-only connection check.'
WHERE key = 'anthropic';
