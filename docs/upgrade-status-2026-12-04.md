# Division upgrade status (2026-12-04)

Goal: each division (Quick Fix Shorts, Garden Grove Studio, Linework Goods) automatically researches, creates and
prepares deliverables for the owner's final QC approval. This file records what changed, what was checked, and what
only the owner can do.

## Safety fix found during the audit
`.env.local` had `ROBLOX_UNIVERSE_ID=10779925179`, which is **Cozy Garden Co-op, the live game**. The game-pass
adapter needs only the API key and universe id, so the already-approved proposal "Enable optional cosmetic ... 50
Robux" could have created a live game pass if it was run (the earlier note that `ROBLOX_PLACE_ID` blocked it was
wrong; that id only blocks place publishing). The line is now commented out with a note, the server was restarted,
and the app reports Roblox Open Cloud as not configured. Autopilot live/paid actions were already off.

## Changes
### Claude Code agents (`.claude/agents/`, load after a Claude Code restart)
- `trend-researcher`: new `shop` mode; video mode adds a per-video production breakdown (hook, beats, cut rate,
  captions, camera, motion, music, ambience, SFX, ending) for 3-5 comparable top videos; "match format and
  production level, never copy" rule.
- `video-producer`: production standard (moving camera every shot, characters act with the rig's own Roblox
  emotes, cut every 1.5-3 s, four-layer soundtrack, -14 LUFS), generic-avatar and lookalike rules, set-piece folder
  rule reconciled with costume parts, crop re-measure on viewport change; adds Higgsfield audio (`estimate_audio_cost`,
  `generate_audio`, paid with owner OK).
- `roblox-builder`: sound and motion pass (interaction sounds + tweens, area ambience, SoundService groups, load check
  in playtest); stop if any config points at the live universe.
- `shop-designer` (new): shop brief to original SVG artwork, 4500x5400 print PNG, mockup, listing draft and trademark
  pre-check; IP review stays human.
- `CLAUDE.md`: shop pipeline, free tool list, live-universe rule. `docs/video-reference-style.md`: production
  standard (audio layers marked as assumed, not observed).

### Free production tools (no credits, original output)
- `scripts/audio/synth_library.py` builds `assets/audio/` (21 sounds: 5 ambience beds, 12 SFX, 4 music loops) +
  `manifest.json`. `--check` passes.
- `scripts/audio/mix_audio.py`: narration + ducked music + ambience + timed SFX, loudness-normalised. `--check`
  passes; a test remix of promo_v4 measured -15.2 LUFS integrated, 54.83 s (scratch file, not a deliverable).
- `scripts/shop/render_svg.py`: SVG to PNG via headless Edge. `--check` passes.

### App (in-app agents and company loop)
- Video renderer (`src/server/videoRenderer.ts`): every automatic video now gets a music bed ducked under the
  narration and a whoosh on each scene change, loudness -14 LUFS target; skips layers if `assets/audio` is missing.
  A real render ran (14 s, H.264 + AAC, -16.0 LUFS on that short clip, music audible in the tail).
- Role prompts (`src/agents/anthropic.ts`): concept writer must open with the payoff, name on-screen motion per shot
  and pay off the hook; trend researcher notes working formats; product designer writes to the trend's buyer.
- New trend source `src/adapters/briefTrends.ts` + migration `016_research_briefs.sql`: Exa briefs in `work/briefs`
  become app trends for all three ventures before each cycle. The shop "Marketplace trend data" blocker clears when
  a shop brief from the last 30 days exists.
- Tests: `npm test` 21 files, 162 passed, 4 skipped; `npm run typecheck` clean.
- Trends page has an "Import Exa research briefs" button. Run on 2026-12-04: 2 briefs imported (shop + Roblox);
  the shop's "Marketplace trend data" blocker is gone from the venture page.
- An extra company cycle could not be started from the in-app browser (its confirm dialog is auto-cancelled
  there, and overriding the dialog was refused). The next automatic cycle (2026-12-05 12:40 UTC) imports briefs itself.

## Pipeline dry-runs (0 credits)
- Shop: trend-researcher (shop) wrote `work/briefs/2026-12-04-linework-winter-to-galentine-line-art.md` (19 sources);
  shop-designer produced `work/shop/feeder-season/` (vector art, transparent print PNGs, mug + tee mockups, listing
  draft, trademark pre-check). It found "Feeder Season" already used on a competing tee, so it is a working name only.
- Video: free audio library + mixer verified on promo_v4 footage; in-app renderer verified with a real render.
- Roblox / 3D readiness (read-only checks, 2026-12-04): Studio connected to the test place (universe 10779994829,
  place 108814420132722, Edit mode). Blender reachable (5.3.0) but its MCP add-on is out of date (protocol 17 vs 18;
  update with `uvx mcp-for-blender install-addon`). 3D AI Studio: 45 credits, free plan. Higgsfield: 10 credits, free
  plan, 3 cameo generations. No Studio build ran this turn, so the builder's sound/motion pass has not run yet.
- Agent definition edits load at the next Claude Code restart (shop-designer already loaded and ran).
- `mix_audio.py` resolves relative cue paths from the repo root (checked from another working directory).

## Audited blockers (6) and pending handoffs
| # | Division | Blocker / handoff | Now |
|---|---|---|---|
| 1 | Linework Goods | Marketplace trend data | Cleared (Exa briefs imported) |
| 2 | Linework Goods | Commerce: no shop platform adapter | Open, human (pick a store) |
| 3 | Linework Goods | IP review "Botanical Line Tote" | Open, human by design |
| 4 | Garden Grove | Roblox Open Cloud "configured but not verified" | Changed on purpose to "not configured": the config pointed at the live game |
| 5 | Garden Grove | ROBLOX_PLACE_ID not set | Open by policy (no live publishing) |
| 6 | Garden Grove | No isolated test experience | Open, human (test-scoped key) |
| - | Quick Fix Shorts | 2 pending YouTube schedule approvals | Owner decision |
| - | Linework Goods | Pending "Botanical Line Tote" listing approval | Owner decision |
| - | Garden Grove | 2 approved, unrun Cozy Garden Co-op proposals | Recommend reject / let expire |

## Instructions changed vs proven by output
- Proven: shop pipeline end to end (brief + product package); audio library/mixer on real footage; in-app renderer real
  render with soundtrack; brief import in the running app; all tests.
- Instructions only, not yet proven by a new deliverable: video-producer's motion and four-layer sound standard (no new
  video made under it); roblox-builder's sound and motion pass; trend-researcher's video production breakdown.
- Unchanged: `asset-3d`.
- Quality caveat: the synthesised library is a free, original baseline, not finished-quality music. Nobody has listened
  to it. Every automatic in-app video uses the same `upbeat_120bpm` loop. Better music/SFX needs Higgsfield or 3D AI
  Studio audio with a quoted cost and the owner's OK.

## Final status
| Division | Upgraded | Blockers cleared | Still open (human-only) |
|---|---|---|---|
| Quick Fix Shorts (video) | video-producer production standard (motion, 4-layer sound, avatar rules); trend-researcher production breakdown; app renderer adds ducked music + cut whooshes; concept-writer prompt | no technical blockers; 2 handoffs are owner decisions | Decide the 2 pending YouTube schedule approvals. Reconnect Chrome or sign in to Instagram (or send the 5 reel files) so the reference reels' audio and full story can be analysed. Optional: monthly AI cap so the loop uses Claude instead of demo output; budget for paid music/SFX. |
| Garden Grove Studio (Roblox) | roblox-builder sound + motion pass; live-universe guard; game briefs feed app trends | none of the 3 cleared; live-game exposure removed | Create an Open Cloud key scoped to the test universe 10779994829 and set `ROBLOX_TEST_API_KEY` / `ROBLOX_TEST_UNIVERSE_ID` / `ROBLOX_TEST_PLACE_ID` (clears the test-experience blocker; pointing `ROBLOX_UNIVERSE_ID` at the test universe with that key would clear the Open Cloud one). Place publishing stays off by policy. Reject or let expire the 2 approved Cozy Garden Co-op proposals. Update the Blender add-on. |
| Linework Goods (shop) | new shop-designer agent + SVG/print renderer; trend-researcher shop mode; product-designer prompt | Marketplace trend data | IP review (incl. the Charles Tyrwhitt bird-on-branch question) for the tote and the bird design; supplier quote; pick and connect a store; decide the pending "Botanical Line Tote" listing approval. |

Other: reporting month is still 2026-11 (Settings). The next automatic cycle (2026-12-05 12:40 UTC) will act on the real
shop brief with the free demo designer (canned output) unless a monthly AI cap is set.
