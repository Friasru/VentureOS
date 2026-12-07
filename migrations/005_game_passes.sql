-- One-time items are sold as Roblox game passes; developer products are no longer created.
UPDATE integrations SET note = 'Creates approved game passes (and publishes approved place builds when ROBLOX_PLACE_ID is set). Status reflects the last read-only connection check.'
WHERE key = 'roblox';
