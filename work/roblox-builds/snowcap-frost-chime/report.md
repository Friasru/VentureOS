# Roblox build report: snowcap-frost-chime

Date: 2026-12-04
Brief: `work/briefs/2026-12-04-snowcap-frost-chime.md`
Saved by the orchestrator from roblox-builder's text report (subagent report writes are blocked).
Note: the builder ran with the agent definition loaded at session start, not the edited file; the new rules
were passed in its prompt and it followed them.

## Summary
No Creator Store bell/chime was usable, so the fallback was used (owner chose no paid mesh):
`Workspace.SnowcapLantern` is the trigger ("Ring" / "Frost Lantern"). Ringing starts a 20 s server-wide
snowfall, then a 45 s rest, then the prompt returns. Saved as cloud version 14 of the test place.
Nothing published, no products, no Robux.

## Place
Studio `b01ab512-5006-459a-b5c1-e1640ddd7bfe`, picked via `list_roblox_studios`; GameId 10779994829,
PlaceId 108814420132722. Every editing script asserted the GameId.

## Creator Store search (rejected)
- 100770188920642 "Wind Chimes" and 136282837072943 "Bell Post" (cube3D): inserted, inspected, rejected
  (13 plain Parts + 3 generator ModuleScripts), deleted.
- Rejected from thumbnails: 14796522113, 107131021709099, 9476645221, 11750171940, 5483840322,
  119405843149353, 188090328 (church bells / ornament bells, wrong style or no post).
- 118336328402340 looks like another game's re-upload; not used.

## Built
- `Workspace.SnowcapLantern.SnowcapLantern.GlowAttachment` (local 0, 1.7, 0) with:
  - `BellLight` PointLight, Color (180,220,255), Range 12, Brightness 0 idle.
  - `RingPrompt` ProximityPrompt: Ring / Frost Lantern, Hold 0.3, Distance 10, RequiresLineOfSight false.
- `Workspace.FlurryCloud`: invisible anchored helper Part 40x1x40 at (10,25,0), no collision/query/touch.
- `Workspace.FlurryCloud.Snow`: ParticleEmitter, built-in `rbxasset://textures/particles/sparkles_main.dds`,
  Rate 0 idle -> 50 during flurry.
- `Workspace.SnowcapLantern.FrostChimeServer` (server Script): debounce locks before any yield, disables the
  prompt, tweens the light, runs snow 20 s, rests 45 s, re-enables. Range check on the triggering player's
  HumanoidRootPart. No RemoteEvents, DataStore, currency, rewards or sound.

## Checks (run, with readbacks)
- Edit: prompt/light/cloud/lantern values read back as specified.
- Collision: MoveTo through the lantern stopped at x=11.33 (surface ~10.87); navigation to centre ends on the cap.
- Ring (client hold): server read rate=50, light=2.00, prompt=false at ~t+6.5 s; rate=0, light=0.30 by t+21.2 s.
- Ring during rest: no trigger. Prompt back at t+67.5 s (light 0). Second cycle works.
- Play stopped; Edit mode confirmed.
- Console: only `ContentId: rbxassetid://203785492 failed due to: Asset type does not match requested type`
  (x3) and an Atmos plugin callstack; no errors from FrostChimeServer.

## Screenshots
- `edit_closeup_lantern_trigger.png`
- `play_snowfall_during_flurry.png` (snow clearly visible)
- `play_glow_closeup_during_flurry.png`
- `play_beside_lantern_before_ring.png`

## Still open
- The pale-blue glow is not visible in daylight (Brightness 2). Needs higher brightness, dusk lighting or a neon accent.
- Prompt UI does not appear in screen_capture (CoreGui); confirmed only via PromptShown event.
- No bell swing (single mesh), no sound; snow texture reads as sparkles, not flakes.
- Particle lifetime 7-9 s longer than needed; players can stand on the lantern cap.
- Not run: 2-player server check; mobile performance at Rate 50.
- Pre-existing test HUD (coins/upgrade) appears in play footage; crop or hide for marketing.
