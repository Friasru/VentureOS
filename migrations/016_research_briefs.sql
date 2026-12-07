-- Exa research briefs written by the trend-researcher agent (work/briefs/*.md) are a live trend source for all ventures.
INSERT OR IGNORE INTO integrations (id, key, name, category, env_var, status, note, last_checked_at)
VALUES ('int_research_briefs', 'research_briefs', 'Exa research briefs', 'Trends', NULL, 'not_connected',
        'Imports trend briefs from work/briefs (trend-researcher agent, live Exa sources with links and dates) before each company cycle. Read-only, local, free.', NULL);
