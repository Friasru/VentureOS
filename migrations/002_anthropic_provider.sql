-- Agent provider tracking and per-task API cost limit.
-- Costs are stored in micro-USD (1 USD = 1,000,000). NULL cost = unknown, never zero.

ALTER TABLE tasks ADD COLUMN provider_kind TEXT NOT NULL DEFAULT 'demo' CHECK (provider_kind IN ('demo', 'anthropic'));
ALTER TABLE tasks ADD COLUMN model TEXT;
ALTER TABLE tasks ADD COLUMN usage TEXT; -- JSON token usage reported by the API
ALTER TABLE tasks ADD COLUMN cost_precheck_usd_micros INTEGER; -- worst-case estimate checked before the call
ALTER TABLE tasks ADD COLUMN api_cost_usd_micros INTEGER; -- estimate from reported usage x list price
ALTER TABLE tasks ADD COLUMN cost_note TEXT;

-- Default limit: 0.50 USD per task. 0 blocks every paid call.
ALTER TABLE settings ADD COLUMN ai_task_cost_limit_usd_micros INTEGER NOT NULL DEFAULT 500000 CHECK (ai_task_cost_limit_usd_micros >= 0);

-- Existing databases: describe the real AI provider row honestly.
UPDATE integrations
SET key = 'anthropic', name = 'Anthropic API', category = 'AI provider', env_var = 'ANTHROPIC_API_KEY', status = 'not_connected',
    note = 'Used only by the video Concept writer, when selected per task. Status reflects the last call.'
WHERE key = 'ai_provider';
