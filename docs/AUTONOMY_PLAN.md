# VentureOS autonomy plan (Nov 2026)

Based on an audit of the code as it is today, not on the product brief.

## Progress toward the worker-company goal (2026-11-30)

The operator's intended product is a company of agents that independently finds opportunities, analyzes them, creates and checks deliverables, and prioritizes work toward the monthly net-profit quota. The operator should only need to handle the final platform upload. This goal is broader than the current MVP.

- Anthropic structured output is now generated from every registered agent role's Zod schema, rather than being limited to the video Concept writer.
- The company cycle uses Anthropic automatically when the key is configured; otherwise it labels and uses the demo provider.
- Agent prompts receive the monthly target and reporting month, but not the actual financial entries. Those remain local to the planner.
- Planner cost estimates distinguish free demo work from metered Anthropic work. The UI shows a conservative cycle-wide maximum derived from the per-task cap and step limit.
- The one-time seed store note is updated by migration 006.
- Video research can import the read-only YouTube `mostPopular` chart, preserve source links and rank evidence, and refresh it automatically before a company cycle when `YOUTUBE_API_KEY` is configured. Shop and Roblox trend sources remain missing.
- Roblox game-design artifacts now require a supported theme palette and short names for the collectible, currency and upgrade. Project generation carries those along with the progression and zone names into the world colors, collectible labels and HUD; a required build check fails if this wiring is missing.
- When no Roblox project exists, the company asks the game-research agent for three concepts supported by the current generator, accepts a ranked recommendation, creates one active project from it, and schedules the build as a separate plan item in the same cycle. This removes the previous operator-pick dead end. The generator still supports only collect → upgrade → unlock zones.

The app now starts a company cycle when opened and repeats at most once every 24 hours in a long-lived Node process; a global pause stops it. The last start is persisted in SQLite. The cycle can execute allowlisted non-publishing actions itself (game-pass creation; spending only under explicit company and venture caps with known cost), but only after the operator turns on **Autopilot may run live and paid actions** (Settings, off by default, migration 012). While it is off, any allowlisted action that would reach a live platform or cost money waits in Approvals, which keeps the standing rule that a human approves anything listed for sale or that spends money. The company loop uses the paid AI model only while a **monthly AI spend cap** is set and has room for one more task at the per-task limit; otherwise it uses the demo provider and the cycle summary says why. Every paid task's model cost is recorded as an estimated `other_expense`, so it lowers monthly profit (unknown costs are recorded as unknown, never zero). Post, game-release, update, and listing actions remain at the upload handoff. Automatic decisions are separately identified in the audit trail. Failed task roles now receive corrective feedback and up to three consecutive failed task runs before they need attention; provider blocks do not trigger repeated calls. If `YOUTUBE_API_KEY` is configured, each unpaused cycle refreshes one read-only chart before planning. This is not a serverless-safe durable job queue, so a stopped server cannot run its schedule. Still required for the stated goal: a durable background work queue; Roblox and marketplace trend sources; commerce artwork and store adapters; richer Roblox editing/playtesting; the actual final upload handoff; and automatic recovery for uncertain external actions. Do not describe the app as fully autonomous until these workflows are implemented and verified.

Validated video concepts now trigger local narration and 1080×1920 captioned MP4 rendering with FFmpeg. The output is probed for dimensions/codecs, hashed, stored in the local media table, streamed by an ID-only route, and downloadable from the task page. A render failure becomes a failed task so the company loop can retry it with the error as feedback. A real local render and sampled frame review passed on the development machine; review caught and fixed oversized/off-screen captions and a missing sentence break between the hook and first instruction. The full company task has not yet been exercised with a real Anthropic-generated script or in the browser.

## Launch approval: review the product, then approve (2026-11-30)

Target workflow: agents research, build and check; the operator reviews the finished product and only approves the launch.

- **Review the product** on every approval page shows the exact deliverable: the rendered video for a post, the artwork and mockup for a listing, the bound build and its required checks for a game update.
- Each launch proposal carries a fingerprint of that file (`mediaSha256`, `artworkSha256`, `buildSha256`), set by VentureOS only. Execution refuses if the file is missing or changed since review.
- Video text is accepted only if it fits the rendered cards (hook: 4 lines of 22 characters; shots: 5 lines of 23) and narration fits 58 seconds, so the video reviewed is never cut off.
- Agents are told their exact limits: the acceptance checks are listed in the system prompt, and dropped schema constraints are stated in field descriptions.

Status per venture:

| Venture | Evidence shown | What Approve does today | Missing |
| --- | --- | --- | --- |
| Video | Rendered MP4 (verified in the browser) | YouTube posts: uploads the reviewed MP4 as private, scheduled for the approved time (live once signed in; tested with a fake YouTube only). TikTok/Instagram: simulated | TikTok/Instagram adapters; a paid model (monthly AI cap) for real scripts; one real upload to confirm |
| Shop | Print artwork + labelled mockup | Recorded as simulated; nothing is listed | Store adapter, supplier cost, human IP review |
| Roblox | Build fingerprint and required checks; no screenshots or video | Live publish only with `ROBLOX_PLACE_ID` and a passed build | `ROBLOX_TEST_*` key for the isolated tests (operator), and a way to capture gameplay (the server cannot) |

Reliability fixes in the same pass: running cycles and tasks keep a heartbeat (migration 013), so recovery never fails slow work and closes abandoned work, including manual tasks; a missing ffmpeg or PowerShell marks a task blocked instead of triggering paid retries; migrations take the write lock before checking, so two processes cannot apply one file twice; without verified revenue the planner works first on the venture closest to a launch-ready product.

## What exists

- Three venture types (video, roblox, shop). Each has three agent roles that produce typed, validated outputs.
  - The demo provider is deterministic and offline.
- Anthropic structured output supports every registered agent role, behind a per-task cost limit.
- Proposals are bound to an exact action hash; approvals are single-use and immutable (enforced by DB triggers). Activity is append-only.
- Execution checks, all server-side:
  - pauses (global, venture, agent)
  - human IP review for listings
  - per-venture spend caps; unknown cost blocks
  - one active Roblox build per venture
- One live adapter: Roblox Open Cloud developer-product creation. It works, and one product was created on 2026-11-29. Everything else is a labeled demo adapter.

## What was missing or misleading (trace results)

| Step | Finding |
| --- | --- |
| Company level | No operating loop. Nothing reads the goal, budget or connections, or decides what to work on. Every task is started by hand. |
| Task states | Tasks have queued / working / awaiting_review / completed / failed / blocked. There are no planned / executing / needs-attention states and no "why" for a task. |
| After approval | Approval did not execute. The operator had to come back and press Execute. Nothing continued the work afterwards (for example, wiring a created product into the game). |
| Approval validity | Approvals never expired. |
| Spend limits | No global spend limit; only per-venture caps. |
| Connection status | "Connected" was derived from env variables being present. No verified check existed. |
| Roblox | Only `enable_purchase` was live. There was no Roblox project, no gameplay code and no `ProcessReceipt`, and the created product ID was buried in a text message. The UI told the operator to write the receipt handler in Studio. |
| Roblox timeouts | An "outcome unknown" timeout had no way to check whether the product was actually created. |
| Video | Rendering and publishing do not exist. Approval of `schedule_post` is simulated, and the missing connection was not shown as a blocker. |
| Shop | No commerce, image or cost integration. Listings are simulated, and the missing connection was not shown as a blocker. |

## Implemented in this pass (vertical slices)

1. **Company operating loop.** `src/domain/planner.ts` is a pure planner; `src/server/company.ts` runs it.
   - **Reads:** goal, month results with their provenance, venture and role state, pending approvals, spend caps, the global cap, and verified connections.
   - **Plans:** each item states its rationale, expected value with basis (or "no basis"), cost, risk and blockers.
   - **Runs:** internal agent work within limits, with at most one cycle at a time.
   - **Stops:** on a pause, the task limit or a failure.
   - **Learns:** rejection and change-request reasons feed the next brief, and failed items are not retried blindly.
   - **Records:** cycles and plan items carry the states planned → in_progress → awaiting_approval → executing → completed / failed / needs_attention / skipped.
2. **Approve continues the work.** Approving runs the exact approved action through the same server gates. If a gate blocks, the item becomes "needs attention" and the approval stays unused. After a live Roblox product is created, the agent links its ID into the generated game code and rebuilds.
3. **Approval expiry and a global spend cap.** Both are settings and are enforced on the server.
4. **Verified connection checks.** These are operator-triggered and use GET only.
   - Roblox: `GET /cloud/v2/universes/{id}` and the developer-product list.
   - Anthropic: model lookup, which is free.
   - The status shows "configured, not verified", "verified at …" or "check failed".
5. **Roblox project generation.**
   - Generates a source-controlled Rojo project under `work/roblox/<venture>/`:
     - a collect/upgrade loop
     - server-side `ProcessReceipt`, idempotent per `PurchaseId` through DataStore `UpdateAsync`
     - game pass ownership checks
     - a client purchase prompt that never grants
   - Checks: `rojo build` plus static safety checks.
   - Every build is recorded. Structured product IDs are stored on proposals.
   - Place publishing is a live adapter only when `ROBLOX_PLACE_ID` is set (verified endpoint `POST /universes/v1/{u}/places/{p}/versions`). Otherwise it is a simulated outcome with a visible blocker.
   - A timed-out product creation can be reconciled by listing products by name.
6. **UI.**
   - A Company page with plan, expected vs actual, and history.
   - Overview: a cycle panel and room blockers.
   - Venture page: build panel and missing-connection blockers.
   - Settings: limits and connection checks.
   - Approval page: expiry, plus "approve and run" warnings.

## Not implemented (shown as blockers)

- Roblox and marketplace trend sources, social publishing, commerce supplier integration, realistic product mockups and payments. Shop design tasks generate constrained vector print art and an illustrative preview locally. YouTube's general mostPopular chart is implemented for video topic signals; it does not provide short-form growth metrics.
- Game pass creation through the API: done on 2026-11-30 (see below).
- Luau linting: selene and stylua are not set up in a project manifest, so `rojo build` is the only toolchain check.

## Autonomous finishing (2026-11-30, second pass)

- **Agents.** Agents have acceptance criteria per role and a bounded fix-and-retry loop (attempts, time, and model spend). Every attempt is recorded, and work that fails its criteria is never sent for approval.
- **Builds.** Builds have required checks. An *unverified* build (a check could not run) can never be published live.
- **Isolated testing.** There is an isolated Roblox test runner: a Saved place version in a separate universe plus Open Cloud Luau Execution. It is tested against a fake HTTP client only, because no test experience or key exists yet.
- **After execution.** Outcomes are verified after execution. Roblox products are checked by listing the universe's products.
- **Seed-idling exploit fixed.**
  - Seeds respawn away from players.
  - Each player has a 60 s cooldown per spot.
  - Collection is rate-limited.

### Studio play test, 2026-11-30 (unpublished Baseplate, no DataStore)

| Check | Result |
| --- | --- |
| All 10 generated scripts compile | pass |
| Self-tests (economy, anti-idle simulation, upgrades, save merge, receipts with in-memory store) | 9 pass, 1 skipped (real DataStore unavailable) |
| Idle 30 s on a collected spot, with a real character | +0 coins; the seed never respawned on that spot |
| Walk to another seed | +1 coin |
| Upgrade with too few coins, through the real remote | refused |

### Isolated test experience, Studio play test, 2026-11-30 (universe 10779994829, real DataStore)

Private test experience, separate from the live universe 10779925179 (checked before anything ran). The generated project was installed into its place in Studio with no live product IDs. Nothing was published, and nothing touched universe 10779925179. The test place now holds the game and test scripts (whether Studio auto-saved them to the cloud was not checked). The test DataStore holds one player document: coins 6, after the purchase tests also the test cosmetic and 2 purchase IDs. The cosmetic was reset by hand once, to re-test the purchase.

| Check | Result |
| --- | --- |
| `PlayerData.persistent` (real DataStore reachable) | true |
| Self-tests, first run | 9 pass, 1 **fail**: real-DataStore receipts. The test key was 64 characters; Roblox rejects keys over 50 (`KeyNameLimit`). The in-memory store had hidden this. |
| Fix | Test key shortened to 47 characters in `templates/tests/Run.lua`; regression test added in `robloxTest.test.ts`. The same limit applies to DataStore names: the generator could produce 53, so it now caps them at 50 (`dataStoreName`; the current game's 50-character name is unchanged). |
| Self-tests after the fix | 10/10 pass, including receipts against the real DataStore |
| Persistence marker: write, stop play, start play, verify | pass (marker read back, then removed) |
| Real character, moved onto 6 seeds by a server script (+6 coins); stop play, start play | coins 6 in server `leaderstats` and in the stored document |

"Across servers" here means two separate Studio play sessions against the experience's real DataStore. It does not cover two live Roblox game servers running at the same time, or session locking between them.

### Purchase checks: simulated vs. verified against Roblox

**Simulated** (synthetic receipts, no Roblox purchase pipeline):
- unknown product → NotProcessedYet
- absent player → NotProcessedYet
- repeated PurchaseId granted once
- two purchases logged
- save failure → NotProcessedYet

These ran twice: against an in-memory store, and against the test experience's real DataStore.

**Verified against Roblox:**
- Creation of developer product 3737722043 (live, 2026-11-29). This is the only real (non-test) purchase check verified against Roblox.

**Saving, verified in the test experience (not a purchase check):**
- Receipt grant documents written to and read back from the real DataStore.
- Player progress saved and reloaded across two play sessions.

**Studio test purchases, 2026-11-30 (Roblox's test purchase flow in the test experience; no Robux charged):**

Test-only developer product 3737807909 ("VOS Test Seed Pack", 1 Robux) was created in test universe 10779994829 through Open Cloud. The live product 3737722043 was not used.

| Check | Result |
| --- | --- |
| HUD button opens Roblox's prompt, marked "This is a test purchase. Your account will not be charged." | pass |
| Roblox delivers the receipt to `ProcessReceipt`; the grant and PurchaseId are saved to the real DataStore | pass |
| *Simulated:* the same receipt (real PurchaseId) replayed twice from the command context. This used a separate copy of the handler module against the real DataStore. | pass: acknowledged, still one purchase entry. Roblox's own redelivery could not be triggered. |
| Owned item survives stop and restart; the HUD shows it as owned on join | pass |
| **Bug found:** after a purchase, the HUD did not update until the player rejoined | fixed: `PlayerData.onSessionChanged`, which `Main` sets to `syncPlayer` |
| **Bug found:** an owned cosmetic could be bought again for nothing, because developer products are repeatable | first mitigated in the HUD, then fixed by moving one-time items to game passes (next section) |
| After the fixes: a second test purchase (cosmetic reset in test data) | pass: the HUD changed to "owned" immediately; 2 distinct PurchaseIds were saved |
| Self-tests after the fixes | 10/10 pass |

**Not verified (Roblox or the setup prevents it):**
- Roblox-initiated receipt redelivery (after a crash or a NotProcessedYet). Studio offers no way to trigger it.
- Real purchases (would spend Robux).
- Purchases on live Roblox game servers; Studio play sessions are not live servers.
- The Open Cloud test runner. `ROBLOX_TEST_*` is not configured, so VentureOS builds still record the isolated-experience checks as unverified.
- The owned-item guard is client-side only. A modified client could still prompt a repeat purchase, which the server grants idempotently (no new item). Roblox gives no way to refuse a paid receipt.

## One-time items are game passes (2026-11-30)

Decision (operator): one-time cosmetics are sold as game passes, not developer products.

- **Proposals.** `enable_purchase` payloads now carry `purchaseType: "game_pass"`, which is part of the approval hash. The adapter calls `POST /game-passes/v1/universes/{u}/game-passes` (`game-pass:write`).
- **Legacy approvals.** A proposal without `purchaseType` was a developer product. The adapter refuses it and asks for a new game pass proposal; it is never run as something else.
- **Outcome checks.** Outcome checks, reconciliation and the connection check list game passes (`game-pass:read`). Older developer-product proposals are still checked against the developer product list, and IDs are only compared with IDs of the same kind.
- **Company loop.** Only game passes count as an existing purchase, so the loop proposes a game pass to replace a legacy product.
- **Generated game.**
  - Game passes are offered in the HUD. Ownership is read from Roblox on join and re-read after `PromptGamePassPurchaseFinished`, then pushed to the HUD.
  - Live legacy developer products stay in the receipt handler, so a paid receipt is still granted, but the game never offers them.
  - New required build check: "Client sells one-time items only as game passes".
- **Live experience.** Nothing changed. The live developer product 3737722043 ("Watering Can, Optional") is still for sale on Roblox, and the live universe has no game pass until a new proposal is approved. Taking the old product off sale is the operator's decision.

### Studio test, test experience 10779994829

Test-only game pass 2098316457 ("VOS Test Sun Hat", 1 Robux) was created through Open Cloud. The first request returned HTTP 500 and created nothing (listed before retrying); the retry created exactly one pass.

| Check | Result |
| --- | --- |
| All 10 scripts in the test place match the generator output (length and content checksum); `rojo build` succeeds | pass |
| Ownership read from Roblox on join; the HUD shows the pass as owned | pass (owned, because the test account created the pass) |
| Legacy developer product not offered in the HUD | pass |
| Clicking an owned pass opens no prompt | pass |
| A modified client prompts the owned pass anyway | Roblox refused: "You already own this item. Your account has not been charged." |
| Legacy developer product bought through Studio's test purchase flow after the switch | pass: receipt granted, a 3rd PurchaseId saved |
| Self-tests, including a new *simulated* game pass check (stub player and stubbed ownership read: cancelled, unknown pass, owned after purchase with one HUD push, ownership read failing after a paid purchase) | 11/11 pass |

**Not verified:**
- A first-time game pass purchase by a player who does not own it, through Roblox: the purchase prompt and Roblox firing `PromptGamePassPurchaseFinished`. Roblox treats the creator's account as owning its own pass, and solo Studio play uses that account. The handler itself is covered by the simulated self-test above.
- The live game pass adapter against Roblox (API key, no icon). Only a fake HTTP client has run it.
- Whether a pass bought through a Studio test purchase stays owned across sessions.
- Real purchases, and purchases on live servers.
