# Video report: snowcap-frost-chime (DRAFT promo from stills)

Date: 2026-12-04. Saved by the orchestrator from video-producer's text report.
Status: draft for owner review. Not published or scheduled. Credits spent: 0.

## Result
`promo.mp4`: 54.83 s, 1080x1920, H.264 30 fps + AAC (verified with ffprobe by the orchestrator).
Format B (Roblox-avatar narrated rule story, one-word captions). Narration only, no music.

## Trend re-check (Exa, retrieved 2026-12-04)
"In this town / In this world" rule story still active but saturating:
- https://trari.com/en/story/ryexrblx-58041/ (published 2026-12-04): a Dec 3 "In This Town" Short at ~1.68M views in under a day.
- https://lunarcrush.ai/creator/tiktok/bellhollow.stories/posts: fresh Dec 2-3 "In this town..." Roblox TikToks.
- https://www.youtube.com/watch?v=8cBzmimTLKw: claims ~83,000 videos from 28,000 channels and an AI-template backlash (the video's own claims).
- https://maketrends.ai/trends/in-this-town (unchanged since Dec 2 check).
- https://www.myquicktrippers.com/blog/in-this-town-roblox-storytime-trend-explained (published 2026-11-25).
Implication: post soon; keep the story specific and original.

## Concept and script
Off-screen first-person narrator; a friend who has never seen the snow arrives right after someone rang the
lantern, waits out the rest, rings it, looks up. Hook at 0-2 s with snow visible:
"In this garden, it only snows when someone rings the lantern." Full script: `narration.txt` (148 words).

## Shots
15 shots from the builder's screenshots (`play_snowfall_during_flurry`, `edit_closeup_lantern_trigger`,
`play_beside_lantern_before_ring`, `play_glow_closeup_during_flurry`), cropped to 9:16 away from the test HUD,
animated with zoompan. Table and timings: `clips/timeline.json`; rebuild: `clips/build_promo.py`.

## Narration and captions
Windows TTS per sentence (`scripts/render-narration.ps1`), trimmed at -60 dB, fixed gaps. 148 one-word ASS
caption cards, Arial Black 112, white with black outline, centred at ~62% height. Disclosure note from 45.7 s:
"Made in Roblox. Synthetic (TTS) voice."

## Checks run (by video-producer)
ffprobe; blackdetect (0 black segments); volumedetect (mean -21.6 dB, max -1.5 dB); contact sheet + 4 stills
reviewed (no HUD, no black frames, captions on screen). Orchestrator viewed the hook and payoff stills.
Not checked: audio by ear; caption sync is estimated, not aligned to audio.

## Files
promo.mp4, narration.wav, narration.txt, captions.ass, still_hook_1s.png, still_middle_27s.png,
still_payoff_39s.png, still_end.png, clips/, narration_parts/.

## AI disclosure
Synthetic TTS voice. Visuals are real Roblox Studio screenshots from the private test place, cropped and
animated. No AI-generated imagery/video, no outside music.

## Draft limits / owner decisions
- Stills, not recordings: snow does not actually fall. Re-record with `video_capture` once video-producer's
  Studio tools load (needs a Claude Code restart).
- Shots 2, 3, 9 show the grey edit-mode baseplate; shots 8, 10 are soft (~3x upscale).
- Shows the test account's avatar: owner should confirm it is fine for a promo.
- "On everyone in the garden" not verified (no 2-player check).
- No place name in the closing (private test place only). 55 s cut; full format B is 90-170 s.

## v2: recorded Studio footage (2026-12-04)
`promo_v2.mp4`: 54.83 s, 1080x1920, H.264 + AAC (ffprobe re-checked by the orchestrator). `promo.mp4` (v1) unchanged.
- video-producer's updated tool list loaded after the restart; all shots recorded with `video_capture` in playtests of the
  test place (GameId 10779994829 asserted). Recordings in `rec/`; shots and crops in `clips_v2/shots_v2.json`,
  rebuild with `clips_v2/build_promo_v2.py`.
- Play-time only changes (gone after stop): HUD and CoreGui hidden, ClockTime 17.9 (dusk), Scriptable camera,
  seed pickups hidden on client. No edit-mode changes, no VideoSet folder left; Studio back in Edit mode; place not saved.
- Same narration and caption timings as v1; caption cards moved to y=1400 (`captions_v2.ass`) so they don't cover
  the avatar's face. Disclosure note kept. Credits spent: 0.
- Exa re-check (2026-12-04): trend still active (trari.com Dec 3 Short 1.68M views/day; veedio.co #1 horror Short
  "In This Town..." 1.8M views/day, updated 2026-12-03; makeviral.ai #inthistown 195,696 videos, read 2026-12-01).
- Checks: ffprobe, blackdetect (0), volumedetect (mean -21.7 dB, max -1.5 dB), scene detection, contact sheet,
  4 stills viewed. Not checked: audio by ear, caption-to-audio alignment.
- Still open: capture ran ~10 fps (motion slightly steppy), crops ~1.64x upscaled (soft), sparse snow at moments,
  a few frames cut the avatar's side, spawn-pad decal at edge of wide shots. Test avatar on screen needs owner OK.

## v3: generic avatar re-record (2026-12-04)
`promo_v3.mp4`: 54.83 s, 1080x1920, H.264 30 fps + AAC (ffprobe re-checked by the orchestrator). v1 and v2 unchanged (SHA-256 checked by video-producer).
- Owner asked not to show the test account's avatar. Play-time only swap via `player:LoadCharacterWithHumanoidDescription`: default blocky R15, no catalog items, body colors head/arms (160,110,80), torso (30,120,125), legs (40,45,80), plus an original 3-Part knit beanie (red/white) welded to the head. Nameplate hidden. Gone after play stopped; no VideoSet folder left; Studio in Edit mode; place not saved.
- Recordings `rec_v3/` wob-48156000165/166/168/169 at ~30 fps (v2 was ~10 fps). 163/164 are unused framing tests. Shots and crops: `clips_v3/shots_v3.json`; rebuild `clips_v3/build_promo_v3.py`.
- Same narration and `captions_v2.ass`; disclosure note kept. Credits spent: 0.
- Fixed from v2: spawn-pad decal out of every crop; avatar side no longer cut (lantern edge cropped instead in shots 1, 5-8). Shots 9, 11, 15b show only the lantern.
- Exa re-check (2026-12-04): https://trari.com/en/story/ryexrblx-58041/ (Dec 3 "In This Town" Short ~1.7M views in under a day).
- Checks: ffprobe, blackdetect (0), volumedetect (mean -21.7 dB, max -1.5 dB), 75-frame per-shot sheet (no test-account avatar), stills viewed. Orchestrator viewed hook and payoff stills. Not checked: audio by ear, caption alignment, 2-player check.
- OPEN, blocks approval: the teal torso + navy legs + tan skin reads close to Minecraft's default character (orchestrator agrees from the hook still). Conflicts with the original-work rule; recolor and re-record before any posting. Minor: raised idle arm touches the frame edge at ~27 s and end of shot 12; shot 13 face mostly in profile; 1.64x upscale softness; 55 s cut vs 90-170 s full format B.

## v4: recolored generic avatar (2026-12-04)
`promo_v4.mp4`: 54.83 s, 1080x1920, H.264 30 fps + AAC (ffprobe re-checked by the orchestrator). v1-v3 unchanged (SHA-256 checked by video-producer).
- Owner approved a recolor after v3 read as Minecraft's default character. Play-time only `LoadCharacterWithHumanoidDescription`, all asset IDs 0; `GetAppliedDescription()` read back after the swap and at session end: head/arms 235,190,150, torso 45,95,60 (forest green), legs 65,65,70 (charcoal). Same original 3-Part beanie, nameplate hidden. Neither lookalike combination (Minecraft default, Roblox "noob"). Orchestrator viewed hook and payoff stills and agrees.
- Fixes: idle look-around variant removed at play time (`Animate.idle.Animation2` on this character only), so no raised arm at the frame edge (shots 8, 12, edge strips checked) and shot 13 face is frontal.
- Recordings `rec_v4/` wob-48156000175/176/177/178, ~30 fps. Shots/crops `clips_v4/shots_v4.json`; rebuild `clips_v4/build_promo_v4.py`. Unused v3 framing tests 163/164 deleted.
- Same narration, `captions_v2.ass`, disclosure note. No VideoSet folder; no edit-mode changes; not saved; Studio in Edit mode. Credits spent: 0. Trend source unchanged (trari.com, retrieved 2026-12-04).
- Checks: ffprobe, blackdetect (0), volumedetect (mean -21.7 dB, max -1.5 dB), 75-frame per-shot sheet, edge strips, 4 stills. Not checked: audio by ear, caption alignment, 2-player check.
- Still open: skin washes near-white and legs look slate-blue under the lantern light; lantern mostly out of crop in shots 6-7; "He rang it" shows the lantern only; 1.64x upscale softness; 55 s cut vs 90-170 s full format B.

## v5 (2026-12-04/05): first video under the new production standard
Saved by the orchestrator from video-producer's reports. Draft for owner review; nothing published or scheduled. 0 credits.

- File: `promo_v5.mp4`, 51.27 s, 1080x1920 H.264 30 fps + AAC 48 kHz stereo. Orchestrator re-measured: -14.5 LUFS integrated, true peak -1.7 dBFS, 0 black segments.
- First cut kept as `promo_v5a.mp4`. Fix round re-shot shots 8/10/14 (take R, recording 236) so the pointing arm no longer covers the face; ring shot shows face, lantern pop and first snow. Per-take ffmpeg grade (`clips_v5/grade_v5.json`) matches skin and torso colour across takes. Caption cards >= 0.15 s, no overlaps.
- Story: format B, tightened narration (`narration_v5.txt`, 129 words, Windows TTS), hook with payoff on screen in 2 s, closing question. Disclosure "Made in Roblox. Synthetic (TTS) voice." from 41.8 s.
- Motion: 23 shots, cut every 1.7-3.2 s, Scriptable camera moving in every shot (rolled-camera trick: 1.08x crop vs 1.64x in v4), rig's own emotes (cheer, wave, point, laugh), Neck.Transform look-up/nod/shake, MoveTo walking.
- Sound (`cues_v5.json`, `scripts/audio/mix_audio.py`): cozy_lofi_80bpm -9 dB ducked; snow_hush -17 dB + wind_soft -19 dB; 61 SFX (impact hook, whooshes on cuts, chime/impact/swell on the light pop at 30.73 s, riser, ding, clock ticks, snow_step footsteps, caption pops). Voice ~9 LU above the bed (meter). Nobody listened by ear.
- Avatar: generic v4 avatar (ids 0; 235,190,150 / 45,95,60 / 65,65,70; red/white beanie), read back after every swap; test-account avatar never on screen.
- Trend re-check (Exa, 2026-12-04): https://trari.com/en/story/ryexrblx-58041/ ; https://www.veedio.co/trending/youtube-shorts/horror-stories ; https://lunarcrush.ai/creator/tiktok/bellhollow.stories/posts
- Studio: test place only (GameId 10779994829), play-time changes only, ring staged client-side (ProximityPrompt not fired), ended in Edit mode, Workspace unchanged, no save, no publish.
- Shared change: `mix_audio.py` now measures, applies linear gain, limits at -2 dBFS and re-measures (old copy `clips_v5/mix_audio_before_v5.py.bak`); `--check` passes (orchestrator re-ran).
- Still open: legs read grey at dusk vs purple-navy under the lantern; lantern dark for the first 0.43 s of shot 3; snow texture reads as sparkles, not flakes; caption-pop SFX at pre-fix times (ms off); 51 s cut vs 90-170 s full format B; no ear check, no mobile check.

- Owner QC: v5 approved in chat on 2026-12-05. Not published or scheduled; publishing needs its own approval (platform, title, time).
