UPDATE integrations
SET name = 'YouTube publishing', env_var = NULL,
    note = 'Upload adapter not implemented; read-only popularity research uses the separate YouTube trend connection.'
WHERE key = 'youtube';

INSERT OR IGNORE INTO integrations (id, key, name, category, env_var, status, note, last_checked_at)
VALUES (
  'int_youtube_trends',
  'youtube_trends',
  'YouTube trend research',
  'Trends',
  'YOUTUBE_API_KEY',
  'not_connected',
  'Read-only mostPopular chart for video topic research. This key cannot upload or publish videos.',
  NULL
);
