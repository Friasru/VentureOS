-- Animated films from the Night Reel studio engine carry review images: a stills sheet (one frame per shot)
-- and the studio's contact sheet. `engine` says which renderer made the video.
ALTER TABLE media_assets ADD COLUMN stills_path TEXT;
ALTER TABLE media_assets ADD COLUMN contact_path TEXT;
ALTER TABLE media_assets ADD COLUMN engine TEXT NOT NULL DEFAULT 'slides' CHECK (engine IN ('slides', 'reel3d'));

UPDATE integrations
SET note = 'Animated 3D films through the Night Reel studio engine when VENTUREOS_REEL3D_STUDIO is set; otherwise narrated slides with local FFmpeg. Files stay in the local work folder.'
WHERE key = 'video_render';
