-- Approved YouTube posts upload the reviewed video. Credentials live only in .env.local.
UPDATE integrations
SET name = 'YouTube upload',
    env_var = 'YOUTUBE_REFRESH_TOKEN',
    note = 'Uploads the exact approved video as a private video scheduled to publish at the approved time. Sign in once with npm run youtube:auth.'
WHERE key = 'youtube';
