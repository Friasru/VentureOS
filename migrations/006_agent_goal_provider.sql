-- All registered role schemas now support the configured Anthropic provider.
UPDATE integrations
SET note = 'Available to all agent roles and the company cycle when configured. Per-task cost limits apply.'
WHERE key = 'anthropic';
