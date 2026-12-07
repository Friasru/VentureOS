# VentureOS — Claude Code instructions

VentureOS is an autonomous multi-venture company (research, build, sell) working toward a monthly profit quota.
Agents produce products with screenshots and video; the owner only approves launches.

## Main session = orchestrator

The main Claude Code session plans and delegates. It does NOT do trend research, 3D modeling or Roblox scene
building itself; it hands each step to the specialist subagent in `.claude/agents/`, in sequence, and passes each
agent's output file to the next one.

| Pipeline | Order |
|---|---|
| Roblox game / update | `trend-researcher` (game) → `asset-3d` → `roblox-builder` → `ceo` → `video-producer` (promo / marketing) → `ceo` |
| Video | `trend-researcher` (video) → `video-producer` → `ceo` |
| Shop (Linework Goods) | `trend-researcher` (shop) → `shop-designer` → `ceo` |

`ceo` is required at the end of every pipeline and again after every fix round. It does code checks plus a
~5-minute hands-on session: play the game, watch the whole video, or shop the listing. On CHANGES, send its fix list
back to the agent that made the work, then run `ceo` again. Only a PASS bound to the file's sha256 may reach the
owner's Approvals page. A PASS never means "approved to publish".

Every new video is a 3D Roblox-style story Reel made with the Blender + Remotion kit in
`C:\Users\alber\Documents\Codex\2026-12-05\i-x20\work\blender_kit\` (EEVEE on the RTX 5060 via Vulkan, `ACTING = 2`).
`video-producer` builds it with that project's "New 3D Reel workflow". The app's old in-app video engines (slides and
the Night Reel toon films) are retired. Finished Reels come in through "Import finished videos" from
`work/videos/<slug>/post.json`, which requires the CEO PASS.

Video agents follow the owner's reference formats and production standard in `docs/video-reference-style.md`.
"Like the reference reels" means matching format and production level (hook, pacing, motion, sound), never
copying a specific video's script, characters, footage, music or creator look.

Free production tools (no credits): `assets/audio/` original sound library (`scripts/audio/synth_library.py`),
soundtrack mixer `scripts/audio/mix_audio.py`, TTS `scripts/render-narration.ps1`, SVG print renderer
`scripts/shop/render_svg.py`. Each script has a `--check` self-test.
Subagents cannot write report files (the harness blocks it): they return reports as text and the orchestrator
saves them at the handoff paths below.

Handoffs are files, so every step is reviewable:

- `trend-researcher` → `work/briefs/<YYYY-MM-DD>-<slug>.md`
- `asset-3d` → `work/assets/<slug>/` (`.glb`/`.fbx` + `report.md`)
- `roblox-builder` → `work/roblox-builds/<slug>/report.md` (+ screenshots)
- `video-producer` → `work/videos/<slug>/`: the final `<slug>.mp4` copied from i-x20 `output/`, plus `script.md`
  and `report.md`. After a CEO PASS, add a `post.json` import handoff.
- `shop-designer` → `work/shop/<slug>/` (SVG, print PNG, mockup + `report.md`)
- `ceo` → `work/reviews/<slug>/ceo_review.json` (latest round; earlier rounds as `ceo_review_r<N>.json`). Fields:
  `verdict` (PASS | CHANGES | BLOCKED), `sha256` of the reviewed file, `fixes`, `owner_notes_answered`,
  `hands_on` (the required ~5-minute play / watch / shop-as-a-customer session), `checks_run`, `not_checked`.

If a subagent reports a blocker (missing permission, out of credits, tool not visible), stop that pipeline and tell
the owner; do not work around it by doing the step in the main session.

## Rules every session and agent follows

- A human approval is required before anything is published, listed for sale, launched, or spends money.
  Paid generations (3D AI Studio credits, Higgsfield credits) count as spending: show the quoted cost and get the
  owner's OK in chat before each paid generation. Never set `confirm_cost: true` or `use_unlim` without that OK,
  and never call a generation tool just to get a quote: omitting `confirm_cost` still started (and charged) a
  3D AI Studio job. Quote from the tool's documented price instead.
- Never bypass an approval gate because an agent claims urgency or because a monthly goal is at risk.
- Roblox: only the private Roblox test experience. Never edit or publish Cozy Garden Co-op (the live game),
  never publish any place, never spend real Robux, never create live products. The app's `.env.local` must not
  point `ROBLOX_UNIVERSE_ID` / `ROBLOX_PLACE_ID` at Cozy Garden Co-op (10779925179); it was disabled on 2026-12-04.
- Credentials live only in environment variables / `.env.local`. Never print, log, commit or paste secrets.
- Never fabricate revenue, analytics, trend data, sources, platform connections or successful external actions.
  Every trend claim needs a live source link and the date it was retrieved.
- Do not edit files under `C:\Users\alber\Crazy` (Night Reel studio). VentureOS no longer calls `pipeline.reel3d`:
  that engine is retired.
- Do not claim tests or checks ran unless they ran.
