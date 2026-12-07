# Video reference style (owner's example reels)

Status: Format B rewritten 2026-12-05 from full audio+video analyses (Gemini `analyze_video`, which hears the
soundtrack) of reels 2, 3, 4 and 5, end to end. Reel 1 (format A) could not be fetched without an Instagram login
("Instagram sent an empty media response"), so format A is still frame-only (2026-12-04, 5 frames, no audio).
Gemini timings are about +/-1 s and its voice-type calls (AI vs human) are its own judgement, not certain.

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

## Format B: Roblox-avatar narrated story (reels 2-5), heard 2026-12-05
Measured across the four reels (88-167 s each):
- Hook (0-2 s): one-line world rule spoken in the first two seconds, over a wide establishing shot and 1-3 sub-second
  close-ups ("In this world, the color of your eyes...", "On my planet, everyone gets ... and its color decides...",
  "In this town, we all lived..."). Original rules only; never reuse these lines.
- Story: first-person narrator. Rule, then the hero is the exception or outcast, a mystery that stacks a new question
  every 10-20 s, 3-5 escalations (public failure, bully, mentor or villain whisper), a twist reveal in the last
  10-20 s, then a cliffhanger ("Follow for part two") or a fourth-wall-break ending. Two reels end with no CTA.
- Voices (the main thing v5 lacked):
  - Narrator: young male, teen or young adult, natural neural-quality voice, fast and continuous delivery, little
    dead air, expressive (wry at the start, tense at the turns, whisper on scary lines). Never flat or robotic.
  - Character lines: reel 2 has 6 distinct voices (narrator + mom, kid, bully, teacher, classmate), reel 5 has 3,
    reels 3 and 4 have 1 narrator acting the quotes with pitch or tone shifts. Each line is 1-4 s. The heard
    target for our videos: narrator plus 3-5 distinct character voices.
  - Effects on voices: heavy reverb for an inner or telepathic voice; whisper for menace.
- Characters: 4-8 featured characters plus 8-20 background avatars (crowds, classmates, townsfolk). Roblox-style
  blocky avatars with 2D faces; emotion comes from face swaps (shock, smirk, angry, sweat), comic symbols (!, ?,
  lightbulb, shock lines) and simple keyframed poses (walk, point, kneel, fall, arms up). Glowing eyes and
  particle VFX on power moments.
- Editing: average shot about 1.8 s (reels 2-3, about 60 cuts in 115 s) to 2.5 s (reels 4-5); faster, about 1.2-1.4 s,
  in the first 15 s. Hard cuts on narration beats; slow push-ins, gentle pans, low-angle hero shots, high or overhead
  angles, over-the-shoulder POV. Flashbacks get a lighting change; a big moment gets a desaturated freeze.
- Music: continuous cinematic underscore, always ducked under the voice. Mood changes at every act: wondrous or light
  at the start, sad piano and strings in backstory, driving strings and percussion at the conflict, near-silence
  or a drone at the twist, a swell at the payoff.
- SFX: on every visible action: whooshes on throws, flights and some cuts; impacts and bass thuds at freezes and
  reveals, with a sudden cut to silence; risers 2-4 s before the reveal; magic chimes and shimmers on powers; crowd
  chatter, gasps and cheers; ambience beds (rain, wind, birds, fire); foley (door, footsteps, cloth, creaks); comic
  pops on the symbols.
- Captions: 1 word per card (sometimes 2), bold heavy sans with a thick black outline, lower-middle at about 70-80%
  of frame height, tightly word-synced. Two reels are plain white (lowercase); reel 2 colour-codes words by
  speaker or power (red, green, purple, gold, cyan, pink).

## Format A: first-person toon-3D skit (reel 1), frame-only
See the frame notes above; the owner called our toon-3D film "almost the main target", so keep this format alive,
with the same voice standard as format B (natural narrator plus distinct character voices).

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
- Narration: write the script with a narrator plus 3-5 character voices, render each with a natural neural voice (not
  the flat Windows TTS in `scripts/render-narration.ps1`, which the owner rejected), use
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
- Heard 2026-12-05 (format B, see above): natural neural-quality narrator plus distinct character voices, music
  under the voice for the whole video with mood changes per act, SFX on every action. Flat Windows TTS
  (`scripts/render-narration.ps1`) does NOT meet this; the owner rejected it as "robotic". Use a natural neural
  voice per character.
Tools: `assets/audio/` (original synthesised library), `scripts/audio/mix_audio.py` (mix + ducking + loudness),
Higgsfield audio/video only with the owner's OK on a quoted cost.

## Do not copy
No creator handles, watermarks, recurring named characters, catchphrases, logos, or a specific creator's
look or script. No outside copyrighted music. Original stories only.
