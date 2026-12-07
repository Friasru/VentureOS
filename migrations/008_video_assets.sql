CREATE TABLE media_assets (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL UNIQUE REFERENCES tasks(id),
  artifact_id TEXT NOT NULL REFERENCES artifacts(id),
  venture_id TEXT NOT NULL REFERENCES ventures(id),
  file_path TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type = 'video/mp4'),
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  duration_seconds REAL NOT NULL CHECK (duration_seconds > 0),
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  audio_codec TEXT NOT NULL,
  video_codec TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_media_assets_venture ON media_assets(venture_id, created_at);

UPDATE integrations SET name = 'Local short-video renderer', note = 'Renders validated video concepts to narrated 1080×1920 MP4 using local FFmpeg and Windows speech synthesis; files stay in the local work folder.'
WHERE key = 'video_render';
