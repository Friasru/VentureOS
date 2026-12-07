-- Agent work is accepted only after observable checks pass. Additive only.

-- What the agent was asked to satisfy, what it tried, and what it could not verify.
ALTER TABLE tasks ADD COLUMN acceptance TEXT;        -- JSON [{id, description}] defined before building
ALTER TABLE tasks ADD COLUMN attempts INTEGER NOT NULL DEFAULT 1;
ALTER TABLE tasks ADD COLUMN attempt_log TEXT;       -- JSON [{attempt, results:[{id, pass, detail}], costUsdMicros, note}]
ALTER TABLE tasks ADD COLUMN verification TEXT NOT NULL DEFAULT 'not_run'
  CHECK (verification IN ('not_run', 'passed', 'failed', 'blocked'));
ALTER TABLE tasks ADD COLUMN limitations TEXT;       -- JSON [string]

-- Bounded iteration per task. Paid model spend stays under ai_task_cost_limit_usd_micros across all attempts.
ALTER TABLE settings ADD COLUMN max_task_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_task_attempts BETWEEN 1 AND 10);
ALTER TABLE settings ADD COLUMN max_task_seconds INTEGER NOT NULL DEFAULT 120 CHECK (max_task_seconds BETWEEN 5 AND 1800);

-- After an approved action runs, VentureOS checks the result on the platform where it can.
ALTER TABLE proposals ADD COLUMN outcome_verification TEXT
  CHECK (outcome_verification IS NULL OR outcome_verification IN ('verified', 'unverified', 'failed', 'simulated'));
ALTER TABLE proposals ADD COLUMN outcome_check TEXT;

-- Builds: required checks vs. limitations, and the isolated-experience test run.
ALTER TABLE roblox_builds ADD COLUMN limitations TEXT; -- JSON [string]
ALTER TABLE roblox_builds ADD COLUMN test_run TEXT;    -- JSON: isolated test environment run (version, phases, results)

INSERT OR IGNORE INTO integrations (id, key, name, category, env_var, status, note, last_checked_at)
VALUES ('int_roblox_test', 'roblox_test', 'Roblox isolated test experience', 'Game platform', 'ROBLOX_TEST_API_KEY', 'not_connected',
        'A separate, non-live experience where builds are uploaded as saved (unpublished) versions and self-tests run via Open Cloud Luau Execution.', NULL);
