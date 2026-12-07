# Asset report: cozy-prop-smoke-test

Brief: `C:\Users\alber\VentureOS\work\briefs\2026-12-04-cozy-prop-smoke-test.md`
Date: 2026-12-04
Next agent: `roblox-builder`

| Asset | File | Triangles | Dimensions (studs, X x Y x Z) | Orientation / transform fixes | Generation task id | Credits spent | Look render |
|---|---|---|---|---|---|---|---|
| Snowcap Garden Path Lantern | `C:\Users\alber\VentureOS\work\assets\cozy-prop-smoke-test\snowcap_lantern.glb` (copy: `C:\Users\alber\VentureOS\work\roblox-test-assets\snowcap_lantern.glb`, same SHA-256) | 9,199 | 1.746 x 1.497 x 5.000 | Imported upright (Z-up in Blender), exported +Y up; symmetric four-sided lantern, one pane faces -Y as front; uniform scale x5.0 (raw height 1.0); origin bottom-centre (foot centre within 0.02 of axis); location (0,0,0); transforms applied. | `eb8905b7-1a34-4b1c-8e95-83eb6e17006e` (Prism 3.1, text-to-3D) | 35 | `C:\Users\alber\VentureOS\work\assets\cozy-prop-smoke-test\preview.png` (front + 3/4, material shading) |

## Details (read back from Blender, not estimated)
- Raw generation: 1 mesh, 1,410,730 triangles, 1 material, 1 base-colour texture (2048x2048). Source: `work\assets\cozy-prop-smoke-test\source\snowcap_lantern_raw.glb` (40.5 MB).
- Reduction: one Decimate (Collapse) pass, ratio 9200/1410730 -> 9,199 triangles, 8,211 vertices; re-scaled to exactly 5.0 tall and re-centred. `low_poly_model` not used (free plan).
- Footprint: foot block 1.380 x 1.346 studs; overall X 1.746 comes from roof/snow overhang.
- Materials: 1 material, base-colour texture linked to Principled BSDF, `UVMap` kept, alpha 1.0 (opaque panes).
- Export: glTF binary, +Y up, modifiers applied, texture embedded as JPEG, no extensions, 825,912 bytes.
- Export check: re-import gives 9,199 triangles, 1.7456 x 1.4965 x 5.0, 1 material with 2048x2048 texture, location (0,0,0).
- Visual check (`look`: front, 3/4, back, top): post, foot block, lit panes, green roof, knob and snow cap survive decimation; no holes; no ground plane.

## Credits / approvals
- 35 credits were spent on this generation WITHOUT the owner's approval (a quote attempt started the job). Owner was told; the agent rules now forbid calling a generator to get a quote.
- Download, Blender processing and export spent no credits.

## Notes / risks
- Roblox may downscale the 2048x2048 texture on import.
- Not compared against existing lantern cosmetics (e.g. Grow a Garden's) yet.
- Roblox Studio import not tested yet (`roblox-builder` step).
- The subagent harness blocks subagents from writing report files; the orchestrator saved this report from the agent's text.
