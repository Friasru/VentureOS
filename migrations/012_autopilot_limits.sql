-- The operator's standing rule: a human approves anything that is listed for sale, launched or spends money.
-- The company loop may approve and run such actions itself only after the operator opts in here.
ALTER TABLE settings ADD COLUMN autopilot_live_actions INTEGER NOT NULL DEFAULT 0 CHECK (autopilot_live_actions IN (0, 1));

-- Monthly ceiling (micro-USD) for paid model calls that the company loop starts on its own.
-- NULL = the company loop uses the demo provider; tasks the operator starts still use the per-task limit.
ALTER TABLE settings ADD COLUMN ai_monthly_cap_usd_micros INTEGER CHECK (ai_monthly_cap_usd_micros IS NULL OR ai_monthly_cap_usd_micros >= 0);
