# Video reference style (owner's example reels)

Status: PROVISIONAL. Built from 11 frames actually viewed on 2026-12-04 (reel 1: 5 frames across 96 s;
reels 2-5: 2 frames each, both from the first second). Audio was muted in every frame, so narration
voice, music and SFX were NOT observed. Story structure past the first second of reels 2-5 was NOT
observed. A full pass (8+ frames per reel, captions read end to end) is still needed; Instagram needs the
owner's signed-in browser for that.

Sources (owner-provided, 2026-12-04):
1. https://www.instagram.com/reel/Df-3h4QA-y9/ (95.9 s)
2. https://www.instagram.com/reel/DgRDd4UzR3Z/ (116.8 s)
3. https://www.instagram.com/reel/DgEYx0moxd1/ (115.1 s)
4. https://www.instagram.com/reel/Df6RhcVN4qq/ (88 s)
5. https://www.instagram.com/reel/DfoCgMrTZtu/ (166.5 s)

All five: vertical 1080x1920, 88-167 s long.

## Format A: first-person toon-3D comedy skit (reel 1)
Observed:
- Stylized cel-shaded 3D (not Roblox avatars), first-person POV: viewer's own hands/arms in frame
  (holding a phone, holding a banknote, peeking from behind a box through a fence).
- Escalating everyday-to-absurd story: bedroom ("Mom caught me at the worst possible moment"),
  street at night ("That's not money."), hiding from a cop ("Anyone back there?").
- Captions: bold white sans with dark outline, centred in the upper third, one short sentence per card.
  Hook card at 0-1 s has the key phrase highlighted in yellow plus an emoji (skull).
- Spoken lines in quotes ("Mmmh...", "Anyone back there?"); a small dark name tag above the speaker
  ("COP").
- Visual gags: a CENSORED blur card over a phone screen; posters on the wall as set dressing.
Not observed: voice, music, cut rate, ending/CTA.

## Format B: Roblox-avatar narrated story (reels 2-5)
Observed:
- Real Roblox R15/blocky avatars in built Roblox scenes: school library with uniformed students, a
  white-robed elder on a red-and-gold throne, a black crow on a window ledge, a player beside a pile of
  sticks and leaves (survival crafting).
- Cinematic camera, not gameplay UI: low angle on the throne, close-up on a character, shallow depth of
  field, no Roblox HUD visible.
- Captions: ONE word per card ("UP", "The", "on", "materials"), bold white sans with dark outline,
  centred in the lower-middle of the frame. Implies word-by-word sync to a narration track.
Not observed: narrator voice, music, story beats after 1 s, ending/CTA.
Live research (trend-researcher brief 2026-12-04-snowcap-frost-chime) links this look to the current
"In this town / In this world" rule-story trend: one-line rule, first-person story, payoff, deadpan
voiceover, 1-2.5 min.

## How the video researcher uses this
- Look for topics that work as a rule story ("In this town, ..."), a POV escalation skit, Roblox
  drama/lore, or a storytime with a twist. Search Exa for the current versions of these formats on
  TikTok/Reels/Shorts in the last 7-30 days, plus hooks and audio trends, with dates.
- A topic fits if it can be told in one opening line, escalates 3+ times, and pays off in the last 10 s.
- Record which format (A or B) fits and why.

## How the video producer makes them (free path)
- Format B (preferred for Roblox ventures): build a temporary set in the private Roblox test experience,
  script avatars and camera with Luau, record shots with `video_capture` during a playtest, then cut in
  post with ffmpeg.
- Narration: write the script, render it with `scripts/render-narration.ps1` (Windows TTS, free), use
  ffprobe for its length, and time the captions to it.
- Captions: format B = one word per card, white bold with black outline, lower-middle; format A =
  one sentence per card, upper third, key words yellow. Burn in with ffmpeg (ASS subtitles).
- Length: 90-170 s for full format B; a 45-60 s cut is allowed when the owner or brief asks.
- Hook in the first 2 s with the payoff visible; payoff in the last 10 s; optional "part 2" ending.

## Production standard (added 2026-12-04)
The owner's verdict on the first promos: they lacked animation, sound, ambience and music. Every video now needs:
- Motion: a moving camera on every shot, characters that walk/react/gesture (Roblox `Animate` emotes on story
  beats), prop tweens, a cut every 1.5-3 s.
- Sound, four layers: narration, a mood music bed ducked under the voice, a location ambience bed, and SFX on
  beats (whoosh on cuts, pop on caption punches, chime/sparkle on reveals, impact on the hook/twist, riser before
  the payoff, footsteps). Loudness about -14 LUFS.
- ASSUMED, not observed: the reference reels' actual music, voice and SFX were never heard (frames were muted).
  These layers follow common practice for the format until a full pass with audio is done.
Tools: `assets/audio/` (original synthesised library), `scripts/audio/mix_audio.py` (mix + ducking + loudness),
Higgsfield audio/video only with the owner's OK on a quoted cost.

## Do not copy
No creator handles, watermarks, recurring named characters, catchphrases, logos, or a specific creator's
look or script. No outside copyrighted music. Original stories only.
