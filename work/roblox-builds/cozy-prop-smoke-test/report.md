# Roblox build report: cozy-prop-smoke-test

Date: 2026-12-04
Input: `work/assets/cozy-prop-smoke-test/report.md`, brief `work/briefs/2026-12-04-cozy-prop-smoke-test.md`
Saved by the orchestrator from roblox-builder's text report (the subagent harness blocks report writes).

## Checks (run by roblox-builder)
- Studio instance `b01ab512-5006-459a-b5c1-e1640ddd7bfe` (the earlier id `afd83a8e-...` had disconnected).
- Luau read `GameId=10779994829`, `PlaceId=108814420132722` before any edit; every edit script asserts the GameId. Not Cozy Garden Co-op.
- Placement readback: ground Y=0 (raycast hit `Baseplate`), pivot Y=0, part bottom Y=0.
- Texture matches `work/assets/cozy-prop-smoke-test/preview.png`.

## Asset placed
- `Workspace.SnowcapLantern` (Model, PrimaryPart MeshPart `SnowcapLantern`).
- Mesh `rbxassetid://113508589317931`, texture `rbxassetid://75032836656527` (owner's 3D Importer upload).
- Size 1.7456 x 5.000 x 1.4965 studs (matches asset report; no rescale).
- Pivot (10, 0, 0) bottom-centre, orientation (0, 0, 0), beside the SpawnLocation.
- Anchored true, CanCollide true, CollisionFidelity Box.
- Scripts: none (static prop).

## Bugs found and fixed
1. Lantern was imported twice. Correct-size copy kept; a 3.69x-scale copy moved unchanged to `ServerStorage["SnowcapLantern_DuplicateImport_3.69x"]` (not deleted).
2. Hierarchy flattened (`Scene` wrappers removed, Node renamed `SnowcapLantern`).
3. Was unanchored with Default collision fidelity, far from spawn: fixed.

## Playtest
- Server check after 3 s: `found=true pos=10, 2.5, 0 anchored=true players=1`.
- Console: `ContentId: rbxassetid://203785492 failed due to: Asset type does not match requested type` (x3) and an Atmos plugin `PluginUpdates` callstack. Inferred unrelated to the lantern (plugin source; id not referenced in the DataModel).
- Play stopped; Studio back in Edit mode.

## Screenshots
- `overview.png`, `closeup.png`, `closeup_lowangle_base.png` (+ original `.jpg`) in this folder. Viewport is the top-left 1280x592; rest is black padding.

## Saved
- `save_place` -> `{"location":"TeamCreate","status":"Saved","version":12}` (cloud place version of the test experience). Nothing published, no products, no Robux.

## Follow-up: duplicate deleted (owner approved)
- GameId asserted 10779994829, then destroyed only `ServerStorage["SnowcapLantern_DuplicateImport_3.69x"]`.
- Readback: `dupGone=true`, `lanternExists=true`, pivot `10, 0, 0`, anchored `true`, size `1.7456, 5, 1.4965`.
- `save_place` -> `{"location":"TeamCreate","status":"Saved","version":13}`. Nothing published. No new screenshots or playtest after the delete.

## Still open
- Not checked: triangle count/texture resolution after import, client view in play, character collision walk test, front-pane direction.
- Not compared against Grow a Garden lantern cosmetics.
