# stopwatch: video-producer report, round 2 (fixes for CEO round 1)

Final: `work/videos/stopwatch/stopwatch.mp4`, a byte copy of i-x20 `output/stopwatch.mp4`.
- sha256 `e32ac64f350d4157b8a23de5e62932032fb9c434555f76b43dc9d820331ba236`
- h264 1080x1920, 30 fps, 58.70 s; AAC 48 kHz; 41.3 MB
- -14.3 LUFS integrated, sample peak -2.7 dBFS, LRA 4.6 LU

## Must-fixes (all done)
1. **Character voices:** 5 ElevenLabs v3 lines in distinct premade voices.
   - Boss (Adam): "You're late AGAIN! Do you—", cut off by the click.
   - Kid (Jessica): "Whoa! How did I not fall?"
   - Lady (Matilda): "Hey! My purse!", cut off by the click.
   - Girl (Sarah): "Who... wrote this?"
   - Whisper (Callum): "Turn the crown... backwards."
   - The narrator is silent under each line; music ducks about -7.5 dB.
   - Each line has its own caption colour and a talking close-up (`boss_cu`, `kid_cu`, `lady_cu`, `girl_cu`) or a macro (`engrave`).
2. **Narrator:** 11 per-act v3 takes with emotion tags, joined by `assemble_vo.py`.
   - About 0.45 s of air before "Then the girl", "My hair" and "So I did".
   - The hook now matches the rule: "60 seconds from now, I'll be 85" (freezes add up to 60 s).
   - The loop ends on "Now look at me." over the hook framing.
   - Pace is 2.33 words/s overall, but about 3.3 words/s inside the takes.
3. **Ambience:** street bed, office room tone with typing, crowd and sprint footsteps, crown ratchet.
   - Every bed hard-cuts to silence on each click and returns on each unfreeze.
4. **Music:** 5 generated sections cut onto the act turns (`assemble_music.py`, `score.mp3`).
   - Order: light, driving caper, sad piano (39.0-49.2 s), drone and rise, bright swell, light theme again for the loop.
5. **Purse shot:** re-blocked as lady left, hero middle, thief right.
   - The purse is large hot magenta and travels thief to hero (held high, push-in) to lady.

## Should-fixes
- **Done:**
  - Tracker: 85 YRS shown in red in the hook, the delta badge lower, the roll-back synced to the face swap.
  - Crown-turn macro with arrow and ratchet.
  - Punch-in close-ups.
  - Caption `min_scale` 0.82, opt-in.
  - Bench framing and cane tremble.
  - Donut at 3/4 angle.
- **Partly done:**
  - Window pane: glass tint, rail and glare, but no mirrored offset.
  - Catch: the hero's face is clear, but in `kid_cu` the kid's face is partly covered.
- **Two shots still just over 3 s:** `kid_cu` 3.27 s and `girl` 3.1 s.

## Checks
- **Run:**
  - Full render `PROBLEMS: none` (1842 frames), plus re-renders of the changed clips.
  - Remotion, postmix and qa_frames: durations agree. The contact sheet and about 25 full frames were viewed.
  - Motion-blur ghosting on talking face swaps fixed.
  - `build_timeline.py` asserts; `tsc` passes.
  - Audio section profiles measured.
  - sha256 of original and copy match.
- **Not run:**
  - Nobody listened by ear, and Gemini was not available to the agent.
  - No real-time playback.
  - Kit selftest and the blink re-render, after opt-in changes to the shared `make_voice.py`, `make_music.py` and `Composition.tsx`.

## Credits and sources
- **ElevenLabs:** 3,160 credits used (3,493 to 6,653). That covers 16 TTS takes, 5 SFX and 7 music generations; 4 music calls failed with no file.
- **Exa sources, retrieved 2026-12-06:**
  - starbelo.com "Time Freeze" series (Sep-Oct 2026).
  - Two Snapchat Spotlight Roblox storytimes, Oct 9 and Oct 27 2026. The Oct 27 one is similar: bought hours, ending on an old man in a shop-window reflection.
  - aivideo.day "Alex can stop time" (Nov 15 2026).
- **Disclosure:** all voices, music and ambience are AI-generated (ElevenLabs); the animation is procedural Blender.

## Open
- No human listening.
- The narrator is the configured `ELEVENLABS_VOICE_ID`, a clone named "Rblx" of unknown origin.
- Originality against the Oct 27 story.
- `kid_cu` face partly covered.
- The crown arrow head may sit just outside the frame.
- A possible one-frame face ghost on non-talking swaps.

# Round 3 (fixes for CEO round 2)
- Final sha256 `3dcd37e10e4fd8c17fe866ec51679797d850317729742bbc9d16716087950199`; 58.70 s; 42.1 MB; -14.1 LUFS, sample peak -2.8 dBFS.
- **Ambience:** new mid and high beds in `amb2/`.
  - Street: tire hiss, a passing car, voices, birds, a bell (50% of the energy at 1-4 kHz).
  - Office: typing, phone, AC hiss.
  - Footsteps: heel clicks.
  - The beds sit about 9.3 dB under the narrator. `bed_check.py` PASS: the bed track goes to silence on every click and returns on every unfreeze.
  - In the full mix the ±0.4 s drop is masked by the "Click" word and the SFX. The bed sits 16-18 dB under the mix during the bus, office and kid stretches.
- **Engraving hold:** split into `words` (old hand turns the watch, 1.53 s), `engrave` (dolly plus glint, 1.53 s) and `eyes` (85-year-old eyes widen, 2.30 s), then the crown macro.
- **kid_cu:** 2.97 s, the kid's mouth now visible. **Crown:** lens 50 to 40, so the arrow head stays in frame.
- **ElevenLabs:** 350 credits used (6,653 to 7,003).
- **Not run:** listening by ear, Gemini.

# Round 4 (fixes for CEO round 3)
- Final sha256 `769d619cdb8f4e29fc4a81b3320bc2d8f936f000e079b8276ba420b342fedacb`; 58.71 s; 42.1 MB; -14.1 LUFS, peak -2.4 dBFS. Audio-only change; no Blender re-render.
- **Beds vs ducked music:** street 0.62, office 0.7, steps 0.8; in 1-4 kHz the beds sit about 15-20 dB above the ducked music (`mix_sim.py`). Stem `bed_check.py` PASS (>15 dB drop/return).
- **Spot events (`amb3/`):** car pass 8.74, horn 16.84, phone ring ~19.6 (cut at the click), typing burst 21-22 (cut at the click), bike bell 25.34, crowd chatter 29.19 / 38.98 / 44.50, horn 44.70; an unfreeze whoosh on every unfreeze.
- **Music on freezes:** `score_fx.wav` = score with -10 dB inside every frozen window (20 ms in, 120 ms out). Frozen-time SFX turned down.
- **Acceptance (1-4 kHz, 1 s before vs after, final mix):** 3/14 events pass. With the narrator muted (diagnostic render, same ducking) 12/14 pass. The narrator sits about 13-19 dB in that band on both sides of most clicks, so ambience/music changes cannot make a 6 dB step in the full mix.
- **ElevenLabs:** 120 credits (7,003 to 7,123).
- **Not run:** Gemini read, listening by ear, selftest.

# Round 5 (CEO round 4 should-fixes, sound only)
- Final sha256 `ba560636e0316c90db8786bb3d806b032727965a23cab240dd3e08da7b1e83a1`; 58.71 s; 42.1 MB; -13.8 LUFS, peak -1.9 dBFS. Picture identical to round 4 (PSNR inf on every frame).
- Phone ring 0.3 to 0.9 (+9.5 dB), plus a second ring at 20.62-21.10 s in the voice gap.
- Bike bell: new brighter two-ring bell (`amb4/bell_loud.wav`, +12 dB, limited), world layer +6.6 dB at 25.34 s.
- Crowd chatter replaced (`amb4/crowd.wav`: adults chatting and laughing; 31% of energy in 1-4 kHz vs 8% before).
- Narrator dips 3.5 dB for 0.5 s after each unfreeze (`voiceover_dip.wav`); takes and script unchanged. Horn at 16.84 s 0.12 to 0.2.
- Acceptance (1-4 kHz, 1 s before vs after): narrator-muted render 14/14; full mix 4/14 (narrator talks through most clicks).
- ElevenLabs: 72 credits (7,123 to 7,195).
- Not run: Gemini listen (tools not available to the agent), listening by ear, selftest.
