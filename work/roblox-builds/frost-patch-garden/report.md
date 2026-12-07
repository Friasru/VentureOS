# Roblox build report: frost-patch-garden

Date: 2026-12-05. Brief: work/briefs/2026-12-05-frost-patch-garden.md.
Saved by the orchestrator from roblox-builder's text report (subagent report writes are blocked).
Saved as cloud version 24 of the private test place (universe 10779994829, place 108814420132722).
Nothing published; no products, game passes or Robux. No script references 10779925179.

## Scripts
- ReplicatedStorage.FrostPatch.Config (rules), .Remotes (Request RF, State RE, Fx RE)
- ServerScriptService.FrostPatch: Main, DataService (DataStore FrostPatchGarden_v1, key player_<UserId>, 3-retry load,
  UpdateAsync, no save after failed load), PlotService (6 plots, sliding gates), FarmService, EconomyService, SquallService
- StarterPlayerScripts.FrostPatchClient (HUD, hints + guide beam, squall banner, toasts, seed bar keys 1-3, shed panel,
  gate dialog, grow bars, popups, particles, snow, sounds)
- ServerStorage.FrostPatchTests: "FrostPatchTests PASS (12 checks)"
- Studio-only (RunService:IsStudio()): /coins N, ServerStorage.FrostPatchDev, 30 s squall interval (live 180 s)
- Server validates bed ownership, distance, 0.2 s cooldown; client never sends coins or prices.

## Assets (inspected, no scripts)
Small Snowy Pine Tree 76188132698241 (Striatp); Snowy Pine Tree 11590212184 (V1VEX); Snow Rock 1918811187 (GOGMAN159);
Wooden Crates 137577456185908 (moarterstudios); Wooden Crate/Box 66229919 (DJKK); wood basket 10691102318 (Tim0002X).
Rejected (ServerStorage.RejectedAssets): 13974363128, 7935707700. SnowcapLantern reused as Hub.FrostLanternDisplay and
2 EntranceLanterns per plot. Parts: beds, soil, fences, gates, stall, shed, greenhouse, simple crops.
Terrain: snow plateau, hill ring, 9 rock outcrops, ice pond, cobblestone plaza and paths; 120 dressing models.
Audio (all IsLoaded=true): ProSoundEffects 9113286969, 9114057104, 9112832297, 9114826043, 9114083260, 9114083746,
9113728049, 9114059172; APMOfficial 1839997938, 1841887348; built-in electronicpingshort.wav. Groups Ambience 0.6, SFX 0.8.

## Removed (archived in ServerStorage.ArchivedOldTest)
Old Server scripts (Main, Economy, GamePasses, PlayerData, ReceiptHandler, Receipts), ReplicatedStorage.Shared, old
client HUD, VentureOSTests, Baseplate, SpawnLocation, FlurryCloud, FrostChimeServer + RingPrompt.

## Acceptance checks run (console/readback evidence)
1. Fresh save: spawn Plot1 0 coins, hint shown; planted 4 by 5.8 s, ripe 20.6 s, harvested 24.5 s, sold 29.0 s
   ("sold 4 crops (0 frosted) for 16 coins -> 16").
2. Shed nudge at 40 coins with beam.
3. Basket full rejected with "Basket full - sell at the Market Stall", toast + error sound.
4. Not enough coins rejected; coins unchanged.
5. Server rejects far bed, other plot's bed, non-bed, unknown action/upgrade, far upgrade, empty sell, locked seed,
   far unlock, greenhouse before Holly Row, same-frame spam.
6. Upgrades: grow 15 -> 12 s; basket 10/20/40; Market Charm sale 1710 = (16+80+360) x3 x1.25; Frost Lantern frosted all
   8 ripe beds; shed shows MAX on all rows.
7. Gates: Holly Row 750 (opens, Frost Carrot); Greenhouse 3000 ("Grove Keeper", Glowberry).
8. Squall banner + countdown; frost rolls at 50%; Frosted sells x3 (24 = 12+3x4, 104 = 8x12+2x4).
9. Saving: Studio API access ON; restart kept 144 coins, basket 12/20, Holly Row, seed. Beds reset by design.
10. Load guard: "PASS loadAttempts=3 updateCalls=0 saveRefused=true".
11. Final playtest console: no errors from FrostPatch scripts (only rbxassetid://203785492 type mismatch x3, not
    referenced by any instance; Atmos plugin line).

## Screenshots
01_hud_seedbar_hint_squall_UI_only.jpg, 02_garden_shed_panel_UI_only.jpg, 03_gate_unlock_confirm_UI_only.jpg,
04_squall_banner_grove_keeper_UI_only.jpg, 05_garden_shed_all_max_UI_only.jpg, 06_fresh_save_first_sale_16_coins_UI_only.jpg,
07_viewport_black_stock_lighting_ABtest.jpg (viewport renders flat dark).

## Still open (builder)
- 3D viewport drew flat dark in Edit and Play even with stock lighting: no map/plot/squall/greenhouse screenshots, map
  checked only numerically (raycasts, overlap scans).
- No 2-player test; buttons and chat tested via the same remote/parser, not real clicks/typing; character_navigation
  reported success without moving; MoveTo stuck at the back of the stall and at the low fence (unconfirmed).
- Players.MaxPlayers 60 (set server size 6 in Game Settings: owner); owner save key has tutorial done (reset with
  RemoveAsync on player_<UserId>); progression time not measured.

## Round 2 (after CEO review round 1, 2026-12-05)
Saved as cloud version 31 (builder saved v29 interim and v31 final; it did not make v25-28 or v30).
Owner save key player_446465673 removed as the last step (readback afterIsNil=true).
- MUST: shed gables rebuilt flush (r2_00 before, r2_01-04 four sides); shed sign moved to door lintel, fits (r2_01);
  fresh save shows 0 coins + "Plant a Snowpea" hint + guide beam (r2_12, r2_13).
- SHOULD: awning seated, crates 0 overlaps (r2_05, r2_06); 40 sign labels TextScaled, subtitle shows highest section
  (r2_15); 7th player kicked with "This garden is full..." (tested via Studio-only testFull); singular toast; hint and
  squall banner stacked, narrow-screen layout (r2_13, r2_20, r2_21); bed prompts moved to the hub-facing rim (72 beds,
  r2_19; first attempt with colliders blocked the Holly gate and was removed); greenhouse dressed in all 6 plots,
  Glowberry glow + motes (r2_07, r2_08); stall baskets filled (r2_05); 11/11 sounds preloaded, Harvest/Click play on
  first use; 203785492 is "Pop Close Sound" audio, not referenced in the place (plugin/CoreGui); E prompt draws
  (screen_capture omits AlwaysOnTop billboards; r2_10, r2_11, r2_19).
- Upgrades verified by console: basket full rejects at 10/10; Bigger Basket 10 -> 20; Market Charm sale 1440 =
  (4x270 + 6x12) x1.25; Frost Lantern frosts all 10 ripe beds at chance 100%.
- Console: no FrostPatch errors; FrostPatchTests PASS (12 checks).
- Still open: owner sets server size 6; no real multi-player join; Buy/Unlock buttons tested via the same remote;
  audio audibility; live 180 s squall; real progression time; night glow; real phone device.

## Round 3 (polish after CEO round 2, 2026-12-06)
Saved as cloud version 34 (Studio instance fa4c2464..., universe 10779994829). Owner key player_446465673 nil afterwards.
- Market Stall: 3 invisible colliders (vendor area, crate footprints), crates flush; MoveTo walk tests from 6 starts
  never ended inside the stall or on a crate (r3_01, r3_02).
- Narrow/portrait screens: squall banner folds into the HUD line after 3 s; hints above the seed bar; chat moved
  top-right (r3_03).
- Server log singular; shed prompt moved to the door step ("Open Garden Shed" at 4.1 studs).
- 203785492 still documented as not from the place (plugins could not be disabled with the tools).
- Fresh-save chain live, coins earned by play only: plant hint 0 coins (r3_04), growing (r3_05), ripe (r3_06), sell
  hint (r3_07), shed nudge at 48 coins (r3_08). Console: loaded coins=0; planted; harvested; frosted 50%; basket full
  rejected; sold 10 crops (1 frosted) for 48.
- Still open: server size 6 (owner); straight walk from bed 1_1 lane to spawn catches on the entrance sign (walk-around
  works); not tested: 2 players, phone, audio by ear, live 180 s squall.

## Round 4 (after CEO hands-on round 3, 2026-12-06)
Saved as cloud version 38. Owner key player_446465673 nil afterwards.
- Shed panel / gate dialog: on narrow screens panels sit below a 200 px chat area, X at top-left plus a big bottom
  "Close"; close on E again (tested), walk-away >12 studs (tested 12.39), Escape/gamepad B/menu (code only); toasts
  ZIndex 20 above panels (r4_01, r4_02, r4_05).
- Map edge: 64 invisible wall segments, full ring at r=200 (CanQuery off); walk/jump tests in 8 directions max r 199.8.
- CentreTree moved to (11, -, 19); camera keeps 12.5 studs at stall and shed (r4_04, r4_08).
- Bed prompt range 5; beds near a closed gate switch off so the gate prompt wins.
- Persistent next-goal hint (affordable section, affordable upgrade, else cheapest) (r4_06, r4_07).
- Spawn camera faces the beds (dot 0.97); wider guide beam; narrow HUD at 75%.
- Not checked: Escape and real E key path (Studio blocks simulated keys), X/Close not clicked (positions measured at
  350x494), MaxPlayers 60 (owner), 203785492 lines (likely plugin).
- Owner save reset after CEO round 4 PASS: key player_446465673 nil (2026-12-06); place left at cloud version 38.
