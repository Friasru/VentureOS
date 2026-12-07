# VentureOS

A single-operator autonomous venture company for short-form video, Roblox games, and a trend-led shop. Agents should find opportunities, analyze them, create complete work, check it, and prepare upload-ready deliverables around the monthly profit target.

Agents research, draft, build, and check. The company loop can run bounded non-publishing actions under its policy, including creating an optional Roblox game pass. **Posts, game releases, updates, and store listings stay at the final upload handoff.** Paid actions only run when company and venture monthly caps are set and the cost is known. The monthly target is a planning metric only; it never raises budgets or relaxes checks.

> **Demo mode by default.** The app runs offline with deterministic demo agent output and seeded trends. Actions are simulated unless a supported live integration is configured. Anthropic can run every registered agent role when its API key is configured. Company cycles can create a Roblox game pass automatically under the recorded policy; publishing still waits for the upload handoff.

## How it is managed

The whole pipeline is run by Claude Code agents (`.claude/agents/`): trend research, 3D assets, Roblox building, video production, shop design and a CEO reviewer that checks every output hands-on before it can reach the Approvals page. The main session orchestrates them; handoffs are files under `work/` so every step is reviewable. See `CLAUDE.md` for the pipelines and rules.

New videos are 3D story Reels made by the `video-producer` agent with a Blender + Remotion kit, passed by the CEO reviewer, then brought in with **Import finished videos** on the Approvals page. The older in-app video renderers (slides and toon films) are retired. Video files themselves are not stored in this repository.

## Run it

Requires Node.js 22+ (tested on Node 24).

```bash
npm install
npm run dev        # http://localhost:3000
```

The SQLite database (`data/ventureos.db`) is created, migrated and seeded with demo data on first request.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build && npm start` | Production build and server |
| `npm test` | Domain rule and workflow tests (Vitest, in-memory DB) |
| `npm run typecheck` | TypeScript check |
| `npm run db:reset` | Delete the local DB (stop the server first); it re-seeds on next start |

No environment variables are needed. See `.env.example` for optional overrides and placeholder names for future integrations.

## Pixel-art agency interface

The whole app uses a crisp pixel-art interface: square framed panels, pixel-inspired status colors, hard-edged controls, and a compact agency navigation. The overview is the playable-feeling top-down office floor, drawn with inline SVG and CSS. It uses no image files and no external assets. Detail screens keep their normal forms, tables and financial data, styled to match the same visual system.

- **Goal board.** The board at the top shows the monthly net profit, the target and progress, and labels the figures as demo, estimated, actual or mixed. It uses the same `summarize()` and `targetProgress()` as the rest of the app, so an unknown amount still shows **Incomplete data**. Click it to open Performance for that month.
- **Work areas.** Each venture is a room. Click the room sign or footer to open the venture. The tray shows that venture's pending approvals and opens the filtered inbox. The mailbox under the board opens all pending approvals.
- **Agents.** Each agent role sits at a desk. Its state appears as a colored badge with its own icon and text: working, queued, idle, awaiting approval, paused, blocked or failed. Click the agent to open its latest task, or its task history if it has none.
- **Motion.** Animations are few and stepped. They turn off when the operating system's "reduce motion" setting is on, or with the **Reduce motion** button, which is remembered per browser. Status never depends on animation.
- **Small screens.** On phones, the legend moves below the board and the rooms stack into compact cards.

Sprites are text maps in `src/components/office/pixel.tsx`, where one character is one pixel. The palette, status meta and link targets are in `src/components/office/model.ts`. The financial detail panel, chart, pending list and activity feed still appear below the scene.

## Anthropic API for all agent roles

Every registered agent role can use Claude through the Anthropic API instead of the deterministic demo provider. The company cycle chooses the configured Anthropic model automatically; manual tasks can still select the demo provider. Social publishing, commerce, and unsupported external actions remain unavailable until their platform integrations exist.

The local MP4 renderer needs FFmpeg (both `ffmpeg` and `ffprobe`) on `PATH`. On Windows it uses the built-in System.Speech voice; `FFMPEG_PATH`, `FFPROBE_PATH` and `VENTUREOS_POWERSHELL_PATH` can override executable names. Rendered files stay under `work/videos/`.

**Setup**

1. Create an API key in the Anthropic Console.
2. Create `.env.local` in the project root (it is git-ignored) with this line, using your real key:
   ```
   ANTHROPIC_API_KEY=your-key-here
   ```
   `ANTHROPIC_MODEL` (default `claude-opus-5-5`) and `ANTHROPIC_TIMEOUT_MS` (default `120000`) are optional; see `.env.example`.
3. Restart the dev server.
4. In **Settings → Anthropic API**, check the per-task cost limit. The default is $0.50 USD.
5. On any venture, choose an agent role and the **Anthropic API** provider, enter a brief and click **Run task**. Paid calls are bounded by the per-task limit and checked before each attempt.

**What happens on each run**

- **Cost pre-check.** The app counts the request's input tokens with the token-counting endpoint. It adds a 10% margin, then the full 8,000-token output ceiling (which includes thinking), priced at list price. If that worst case exceeds the per-task limit, the task is recorded as **blocked** and no call is made. The same happens if the cost cannot be checked: the token count fails, the model is not in the price table, or no limit is set. A limit of 0 blocks every call.
- **One request.** Each task makes one request: SDK retries are off, so a timeout cannot cause hidden repeat billing. Refusal fallbacks to other models are off as well, because they could switch to a model whose price the pre-check did not cover. A refusal ends the task as failed.
- **Validation.** The model is asked for the existing typed output, via structured output with a JSON schema that mirrors the zod schemas; a test keeps the two in sync. Every response then goes through the same `validateAgentOutput()` as the demo provider. Invalid, truncated or non-JSON output becomes a failed task. The raw output and the validation errors are shown, and nothing is accepted.
- **Company objective.** Agent prompts include the monthly net-profit target and reporting month so each role can make its work relevant to the quota without promising earnings. Financial actuals remain local to the planner and are not included in these prompts.
- **Errors.** Timeouts, network, authentication, rate-limit and other API errors mark the task as failed, with a clear message. Task history and the activity log are kept. The cost of an errored request is recorded as **Unknown**, because it may have been billed; it is never shown as zero.
- **What is recorded.** On the task: provider, model, token usage, the pre-check amount and the estimated cost. The estimate is reported usage × list price, in USD. It is not an invoice, and it is not included in venture financials.
- **External action boundary.** A company cycle may run its allowlisted, bounded non-publishing actions after validation. Publishing and listing actions stay in the upload handoff. Manual tasks still use the approval inbox.
- **Labels.** Tasks, the work list, approval previews and the retry and revise buttons all show whether output came from the **Demo provider** or the **Anthropic API** (with the model). Retry and revise reuse the task's provider and ask for confirmation when it is paid.
- **Key handling.** The key is read only from `ANTHROPIC_API_KEY` and passed explicitly to the SDK. It is never stored in the database, shown in the UI or written to activity. A test dumps every table after error paths to check this.

## Optional: animated 3D films (Night Reel studio engine)

Set `VENTUREOS_REEL3D_STUDIO` to the Night Reel studio folder. The video concept writer then writes a complete 3D film spec (the studio's `slate3d/AUTHORING.md` format), and VentureOS renders it with the studio's own engine (`python -m pipeline.reel3d`: Blender, local voices, no cost):
- **Each attempt** renders one still per shot; a Blender error goes back to the agent as feedback.
- **After the checks pass** the full film renders (about 10 minutes). The MP4, the stills sheet and the contact sheet are copied into `work/videos/<task>/` and shown on the approval page as the video and its screenshots.
- **Fiction only**, original premises (no real people, brands or franchises); trending videos may inspire a theme only. Films are disclosed to YouTube as AI-generated.
- **Isolation from Night Reel:** VentureOS calls only `pipeline.reel3d`, with film ids starting `vos_` (they render to `output/vos/`, which Night Reel's reports and publish queue do not read). It never runs `run_daily`, QC approval, packaging or the publish queue, never edits studio files, and waits while a studio render is running.
- **Agents need the paid model** (a monthly AI cap) to write films. The free demo agent re-uses the studio's example film as a *pipeline test*, which can never be uploaded.
- **Trend research** uses the YouTube sign-in's read-only scope when no `YOUTUBE_API_KEY` is set.

## Optional: YouTube upload (approved posts go live)

An approved `schedule_post` for platform `youtube` uploads the exact video you reviewed on the approval page:
- The upload is the MP4 whose fingerprint (`mediaSha256`) is in the approval; a missing or changed file is refused.
- It is uploaded as **private** with `publishAt` = the approved time, so YouTube publishes it then. You can still edit or delete it in YouTube Studio before that.
- After the upload, VentureOS reads the video back and checks the title, privacy and scheduled time (outcome *verified* or *failed*).
- Autopilot never launches a post; every post waits for your approval.
- When the upload is connected, the company loop asks the concept writer for YouTube posts. TikTok and Instagram stay simulated.

Setup (once):
1. In Google Cloud, enable **YouTube Data API v3** and create an OAuth client of type **Desktop app**. On the OAuth consent screen, set the publishing status to **In production** if Google allows it (it needs a public home page and privacy policy). Otherwise keep **Testing**, add your account as a test user, and re-run `npm run youtube:auth` when Google expires the sign-in after 7 days; VentureOS reports the expired sign-in before an approval is used. Google may show an "unverified app" warning when you sign in to your own app; that is expected.
2. Put `YOUTUBE_CLIENT_ID` and `YOUTUBE_CLIENT_SECRET` in `.env.local`.
3. Run `npm run youtube:auth`. It opens Google's consent page (scopes `youtube.upload` and `youtube.readonly`) and writes `YOUTUBE_REFRESH_TOKEN` into `.env.local` without printing it.
4. Restart the server, then **Settings → Connections → YouTube upload → Check now** (reads your channel name; uploads nothing).

Not yet verified against YouTube: the adapter has run only against a fake YouTube (including one test over real HTTP to a local server), and `npm run youtube:auth` has not been run. The first real approval is the first real upload; it stays private until its publish time, so it can be deleted. A sign-in problem or a passed publish time is caught before the approval is used. If the connection drops mid-upload, check YouTube Studio before approving a new proposal, or the video may be uploaded twice. "Verified" means uploaded and scheduled; confirm the first post is public after its time.

## Optional: live video trend research

With `YOUTUBE_API_KEY` set, every company cycle refreshes the public YouTube `mostPopular` chart before planning. The Trends page can refresh it on demand too. Each result is stored with its YouTube link, region, observation date and chart rank. VentureOS treats it as one popularity snapshot, not a growth rate or forecast; the agent is instructed to make an original interpretation and not reuse the source video's footage, script, branding or music. This read-only key does not upload or publish.

1. In Google Cloud, enable **YouTube Data API v3** for a project and create an API key.
2. Add `YOUTUBE_API_KEY=...` to `.env.local`, optionally set `YOUTUBE_TRENDS_REGION=US` (two-letter region; default `US`), and restart VentureOS.
3. Open **Trends & ideas** and refresh the chart once. Settings will show whether the import succeeded; after that, the daily company cycle refreshes it automatically.

The API uses a daily quota. VentureOS makes one `videos.list` chart request per cycle and does not crawl YouTube pages or call search.

## Optional: Roblox Open Cloud (game passes, place publishing)

The Roblox integration is limited to one configured experience. A company cycle can create a game pass automatically under its exact-action audit and server checks; publishing a place or update stays at the upload handoff:

- **Create a game pass.** In company autopilot, a validated `enable_purchase` proposal can be created automatically, but only after you turn on **Autopilot may run live and paid actions** in Settings (off by default; until then it waits in Approvals). One-time items are sold as game passes, because developer products can be bought repeatedly. This calls the beta `POST /game-passes/v1/universes/{universeId}/game-passes` endpoint and needs `game-pass:write`. A manually started task still waits for an operator decision.
  - Proposals made before this change have no `purchaseType` and were developer products. VentureOS refuses to execute them; propose the item again as a game pass.
  - Developer products that already exist stay in the generated receipt handler, so a paid receipt is still granted. The game never offers them.
- **Publish a game update.** Approve a `publish_game_update` proposal that is bound to a passed build. This calls `POST /universes/v1/{universeId}/places/{placeId}/versions?versionType=Published` with the generated `.rbxlx`. It needs `universe-places` write access and `ROBLOX_PLACE_ID`. Without `ROBLOX_PLACE_ID`, approved updates are recorded as **simulated**. **A publish replaces the whole place with the generated project.** Anything built only in Studio (terrain, models, other scripts) is not in it, so point `ROBLOX_PLACE_ID` only at a place that VentureOS fully owns.

Setup:

1. In Creator Hub, create an Open Cloud API key restricted to the experience's universe.
   - Grant `game-pass:write`.
   - Grant `game-pass:read` (used for connection and outcome checks).
   - Optional: grant `developer-product:read` to check older developer-product proposals.
   - To publish, also grant `universe-places` write.
2. Add these to `.env.local`, never commit them, and restart the server:
   ```
   ROBLOX_OPEN_CLOUD_API_KEY=your-key-here
   ROBLOX_UNIVERSE_ID=123456789
   ROBLOX_PLACE_ID=987654321   # optional: enables live publishing of approved builds
   ```
3. In **Settings → Connections**, click **Check now**.
   - The check makes read-only GET requests: the universe, then one page of game passes. It records "Verified", or "Check failed" with the reason.
   - "Configured · not verified" means the variables are present but nothing has proven they work.
   - Write permissions are proven only by an approved action.

**Game project.** The Roblox team owns the game source:
- On a company cycle, or with **Generate project and check** on the venture page, VentureOS writes a Rojo project to `work/roblox/<venture>-<project>/` (`VENTUREOS_WORK_DIR` overrides the base).
- The project contains:
  - a collect → upgrade gameplay loop with server-validated upgrades. All rules live in a pure `Economy` module.
  - the accepted game design's theme palette, collectible name, currency, upgrade name, progression text and level names wired into the generated world and HUD (rather than stored only in the idea document)
  - anti-idle rules:
    - a collected seed respawns only on a free spot at least 12 studs from every player
    - a player cannot re-collect the same spot within 60 s
    - collection is rate-limited
  - headless self-tests in `ServerStorage.VentureOSTests.Run`
  - DataStore-saved progress
  - one server `ProcessReceipt` handler: grants are idempotent per `PurchaseId` through `UpdateAsync` and saved before `PurchaseGranted`; unknown products and absent players return `NotProcessedYet`
  - one-time items as game passes: ownership is read from Roblox on join and re-read after a purchase, and a failed check means unknown, not "not owned"
  - a client HUD that only shows game pass prompts and never grants; legacy developer products are never offered
- Each build:
  - runs the static safety checks and `rojo build`
  - commits the source to the project's own git repository
  - records the place file's sha256

**Linking purchases.** A created game pass's ID is stored as a structured reference. VentureOS then regenerates the project so the HUD offers it. Items whose execution was simulated are listed as "not purchasable".

**Binding updates to builds.** A game update proposal is bound to the newest passed build's sha256. Live publishing refuses a proposal that is unbound or whose build file has changed since approval.

**Unknown outcomes.** If a live request times out, the approval stays consumed and nothing is retried. **Check outcome on Roblox (read-only)** lists the universe's game passes (developer products, for older proposals) by name and records the verified result.

**Not done by the API.**
- Developer products are no longer created.
- Game pass icons are not uploaded.
- DataStore access for Studio testing must be enabled in Game Settings.
- No Luau analyzer is installed (selene/stylua are not configured), so Luau syntax is first checked when the place loads in Roblox.

## How agents finish work

Every agent task follows the same loop (`src/agents/acceptance.ts`, `startTask` in `src/server/workflow.ts`):

1. **Criteria first.** Before the agent runs, VentureOS records the role's observable acceptance criteria on the task. Examples:
   - schema-valid output
   - hook of at most 150 characters
   - 3–6 storyboard shots
   - post scheduled at least 24 h ahead
   - no promises of results
   - a short, unique product name
   - margin of at least 20% when the unit cost is known
   - IP review left to a human
2. **Build and check.** The agent produces the complete deliverable, then every criterion is checked.
3. **Fix and retry.** If a check fails, the agent runs again with exactly the failed checks as feedback. This repeats up to **Attempts per agent task** (default 3) and **Time per agent task** (default 120 s). Paid model spend for all attempts together stays under the per-task cost limit. A call whose cost is unknown stops further paid attempts.
4. **Record.** The task page shows the criteria, each attempt's results, and what could not be verified.

Work that never passes is marked failed and **not** sent for upload. The scheduler starts a corrective cycle within about a minute, includes the failure details, and retries up to three consecutive failed task runs per role. It then marks the role as needing attention instead of looping forever. A task blocked before a paid call is not retried until its limit or connection is fixed.

**Builds** follow the same rule. A build is *passed* only when all its required checks pass:
- static safety checks
- `rojo build`
- self-tests in the isolated test experience
- persistence across two separate servers

A failed check makes the build *failed*. A check that could not run makes it *unverified*. Live publishing is refused unless the bound build *passed*.

**After approval**, VentureOS runs the exact action, then checks the result on the platform where a read API exists. For a Roblox product, it lists the universe's products and compares the name, price and for-sale flag. The outcome is recorded as *verified*, *failed*, *unverified* or *simulated*. Only *verified* or *simulated* outcomes mark the work done.

### Isolated Roblox test experience

Configure a **separate, non-live** experience:

```
ROBLOX_TEST_API_KEY=...        # key scoped to the TEST universe only
ROBLOX_TEST_UNIVERSE_ID=...    # must differ from ROBLOX_UNIVERSE_ID (enforced)
ROBLOX_TEST_PLACE_ID=...
```

The key needs `universe-places:write` and `universe.place.luau-execution-session:write`/`:read`.

On every build, VentureOS:
1. Uploads the place file to the test place as a **Saved** (unpublished) version.
2. Runs `ServerStorage.VentureOSTests.Run` through Open Cloud Luau Execution in three separate sessions:
   - all self-tests
   - write a persistence marker
   - read the marker back in a new server
3. Retries once on transport errors only.

The self-tests cover:
- the economy and anti-idle rules, including a 10-minute idle simulation
- upgrades
- save merging
- receipts against both an in-memory store and the test experience's real DataStore

Luau Execution sessions have no players or physics, so touch collection and the HUD need a play test.

## Company operating loop

**Company loop** starts when the Node server starts, without waiting for the app page to be opened, then runs at most once every 24 hours after a clean cycle while that server stays running. The last automatic start is stored in SQLite, so a normal restart does not restart the daily clock. Failed agent tasks trigger bounded repair cycles within about a minute, up to three consecutive failures per role. If a cycle was left running for over 30 minutes, VentureOS records interrupted steps for reassessment and starts a replacement cycle automatically; it does not replay an approval-gated platform action. A global pause stops new cycles; resuming allows the next due cycle to run. **Run cycle now** remains available to request an extra cycle. The maximum Anthropic spend at the seeded limits is $3 per cycle (6 steps × $0.50 per task), or $90 in a 30-day month if every daily cycle uses its full allowance. Actual spend is usually lower. There is no separate monthly AI budget yet. A cycle does the following:

1. **Reads** the target, this month's results with their provenance, venture and role status, pending and approved proposals, spend caps and verified connections.
2. **Plans** each venture's next steps (`src/domain/planner.ts`, deterministic rules, no model calls).
   - Each item states why it was chosen, the expected revenue (or "not estimated" with the reason), cost, uncertainty and risk.
   - Revenue estimates use only *actual* entries from the last 3 months. Demo and estimated figures are never a basis, so with the seeded data every estimate says so.
   - Ventures with a verified run-rate are served first; the rest share the remaining steps.
3. **Runs** the internal steps, up to **Steps per company cycle** (Settings).
   - A Roblox research result ranks three concepts that the current generator can build, selects one automatically, creates the active project and queues its build as the next company step. It does not ask you to pick an idea.
   - Other steps include trend research, drafts and generating and checking the Roblox project.
   - When `ANTHROPIC_API_KEY` is configured, agent steps use the connected model under the per-task cost limit. Otherwise they use the clearly labeled demo provider.
   - Anything external becomes a proposal in your inbox.
4. **Stops or skips** when:
   - a global pause is on, or the venture or agent is paused
   - the step limit is reached
   - a role has a publish/upload proposal waiting for you
   - a paid task is blocked by its spend limit or has unknown cost
   - an earlier failure is being retried in the next cycle, up to three failed task runs
   - an earlier step in the same venture failed
5. **Learns.** Your last rejection or change-request reason for a role is passed into that role's next brief.
6. **Reports** every item with state *planned / in progress / awaiting approval / executing / completed / failed / needs attention / skipped*. It also reports blockers for missing connections and human-only steps. Only one cycle can run at a time.

**Automatic actions and upload handoff.** In a company cycle, VentureOS may automatically execute its allowlisted non-publishing actions (currently game-pass creation, and spending only with explicit company + venture caps and known cost). Anything that would reach a live platform or cost money runs automatically only after you turn on **Autopilot may run live and paid actions** in Settings; it is off by default, and such proposals then wait in Approvals.

**Paid AI in the company loop.** The loop uses the Anthropic model only while **Monthly AI spend cap** (Settings) is set and still has room for one more task at the per-task limit; otherwise it uses the demo provider and says so in the cycle summary. Each paid task's model cost is recorded as an estimated expense, so it lowers monthly profit. Each is recorded as an autopilot decision against the exact payload hash. Upload actions remain pending for the operator. Both paths use the same server checks:
- approval fingerprint and expiry
- pauses
- human IP review for listings
- venture and company-wide spend caps

If a check blocks an automatic action, the company loop records the blocker and does not retry an external request blindly. Upload handoffs still need a single-use decision. An expired, unused operator approval can be renewed. Nothing an agent says can skip these checks.

## Demo walkthrough (core workflow)

1. **Ventures → Quick Fix Shorts.**
2. In **Start a demo task**, pick *Concept writer*, enter a brief (e.g. "fixing a wobbly chair leg"), click **Run task**.
3. The task page shows the validated draft (hook, script, storyboard, caption, platform adaptations, source evidence, originality notes). The draft also appears in the venture's work and activity history.
4. The draft proposes one external action (schedule one post). It is now in **Approvals** with status *pending approval*.
5. Open it. The **Approval scope** box shows the exact action, its payload, expected cost and fingerprint. Then do one of these:
   - **Approve and run**. This authorizes only this exact action, once, and runs it immediately (simulated unless a live adapter is configured).
   - **Reject** or **Request changes**. A reason is required. After you request changes, **Ask agent to revise** creates a new proposal, and the old one is marked superseded.
6. At execution time the adapter looks for a matching, unused, unexpired approval, then records the outcome as **SIMULATED — no live action**. The approval is marked used, and a second execution is refused. If a check blocked it (for example a pause), the approval stays unused; resume, then press **Execute**. With Roblox Open Cloud configured, an approved `enable_purchase` runs as a live game pass creation.
7. Every step appears in **Activity** (search for "simulated").

Other things to try:
- Tick **Simulate invalid agent output** to see a failed task. The validation errors are shown and the output is not accepted.
- **Pause all** (top bar), or pause a venture or an agent, then run a task. The task is recorded as *blocked*. Resume, then use **Retry**.
- **Garden Grove Studio**: add a backlog project, then click **Start build** on it. The app refuses, because only one active build is allowed.
- **Linework Goods**: run *Product designer*, then approve its listing proposal. Execution stays blocked until you record a human IP review on the project.
- **Trends & ideas**: search, filter, save, dismiss, **Turn into project**, refresh the live YouTube chart when configured, or import demo examples offline.
- **Performance**: record an *actual* or *estimated* entry. Leave the amount blank for an unknown amount. Totals then show *Mixed* or *Incomplete data*.

## What is demo / estimated

- **All seeded financial entries and platform metrics have provenance `demo`.** Every view labels them "Demo data". None of them are real revenue.
- The current month includes one **Unknown** payment fee for the shop. Net profit therefore shows **Incomplete data**, never a number that treats the unknown fee as zero.
- Entries you record are labeled `actual` or `estimated`. If a total combines different provenances, it is labeled **Mixed**.
- Seeded items from the "Demo trend source" are examples. With `YOUTUBE_API_KEY`, live video signals come from YouTube's general mostPopular chart and carry direct source links; chart rank is not growth or a prediction. Shop and Roblox market signals still use demo examples.
- Agent output comes from `demo-deterministic-v1`, unless a Concept writer task is run with the Anthropic API. The demo provider is template-based: the same input gives the same output, and it does not really apply revision notes.
- Anthropic API costs are **estimates** from reported usage at list price, in USD. A blocked task shows $0, because no call was made. An errored call shows *Unknown*.

## Architecture

Next.js 16 (App Router, server actions) · TypeScript · SQLite via `better-sqlite3` · zod. Plain CSS. The charts are inline SVG.

```
migrations/            numbered SQL migrations (append-only activity enforced by triggers)
src/domain/            pure rules: finance (net profit, provenance), approval hashing, pauses, caps, freshness
src/agents/            role registry, typed output schemas, provider interface + DemoProvider
src/domain/planner.ts  company planner (pure): facts in, explained plan out
src/adapters/          action adapters (demo + Roblox live), YouTube read-only trend source, approval guard
src/roblox/project.ts  Rojo project generator and static safety checks (pure)
src/server/company.ts  company cycle runner, approve-and-run, continuation after approval
src/server/robloxBuild.ts writes the project, runs rojo + git, records builds
src/server/health.ts   read-only connection checks, truthful connection states
src/server/db.ts       connection, migration runner, first-run seed
src/server/workflow.ts task orchestration, decisions, execution, all writes + activity logging
src/server/repo.ts     read queries
src/server/actions.ts  server actions: validate form input, call workflow, redirect with feedback
app/                   screens: overview, ventures, work, trends, approvals, performance, activity, settings
```

Key rules and where they live:
- **Approval scope.** `actionHash()` fingerprints the proposal id, venture, action type, cost, currency and payload. `executeWithApproval()` refuses to run unless it finds an approved, unused approval with that exact hash. A DB trigger lets `approvals.used_at` be set only once and blocks every other change to a decision.
- **Agent output.** `validateAgentOutput()` checks the result envelope, the role-specific body and the action payload. It also enforces that each role can propose only its allowed actions. Purchase payloads must be `optional: true`, `randomizedReward: false` and `pricingShownBeforePurchase: true`.
- **Pauses.** The global, venture and agent pauses are checked at task start and again at execution. A pause never cancels or deletes anything.
- **Money.** Amounts are stored as integer minor units. `NULL` means unknown. Entries in a different currency are excluded from totals and flagged; they are never converted.

### Connecting real services later

- **AI model:** `AnthropicProvider` (`src/agents/anthropic.ts`) serves every registered role. It derives structured output JSON Schema from the same Zod definitions used by the application validator. All outputs still pass role-specific acceptance checks before they can be used.
- **Publishing / shop / payments:** implement `ExternalActionAdapter` (`src/adapters/index.ts`). Preserve exact-payload authorization and atomic reservation for both operator approvals and policy-recorded autopilot decisions. Roblox game pass creation is implemented in `src/adapters/roblox.ts`.
- **Trends:** `YouTubeTrendSource` reads the documented public mostPopular chart for video research. Do not scrape. Roblox discovery and marketplace demand still need permitted, relevant sources.
- Credentials come from environment variables only. They are never stored in the DB, never shown in the UI and never written to activity; `scrub()` drops secret-looking keys from log details.

## Known limitations

- There is no authentication. The app assumes a single local operator, whose name comes from `VENTUREOS_OPERATOR_NAME` (default "Operator"). Do not expose it publicly until authentication is added.
- Railway volume support is wired: if `RAILWAY_VOLUME_MOUNT_PATH` is set and explicit paths are not, SQLite uses `<mount>/ventureos.db` and generated files use `<mount>/work`. Keep the service to one replica because SQLite and the in-process worker are single-instance. `/api/health` verifies both the database and scheduler. No cloud resources have been created and VentureOS is not deployed.
- Tasks run in the Node server's background scheduler and can remain *working* for the duration of a model call. Task-to-plan links are saved before the provider call so a stopped cycle can mark stranded tasks failed and replan them within the bounded repair limit. This is still not a distributed job queue: a model call interrupted mid-request may have incurred provider cost, so its retry can make another capped call. Trend freshness (fresh, aging, stale) is shown.
- Live trend research currently reads YouTube's general mostPopular chart for video ideas. It does not measure short-form growth and is only an indirect signal for Roblox and shop ventures. Shop design tasks now create local vector print art and an illustrative preview, but supplier mockups, live social publishing, commerce, analytics and payments still have no adapter. Cycles report the remaining gaps, and those platform actions are not completed.
- Roblox research now selects and starts a project automatically, but the generated game currently supports one mechanic family: collect, earn currency, upgrade and unlock zones. Ideas using other mechanics are rejected by the prompt/schema rather than passed off as playable. A missing isolated test connection still leaves a build unverified.
- The video venture can now render local narrated MP4s, but that path has only been exercised on the development machine so far. The company cycle starts itself daily in a long-lived Node server, but the worker system is not yet fully autonomous end to end. Shop listings still need a human IP review and supplier cost. Game-pass icons and Studio-only settings need the Creator Dashboard or Studio. This scheduler does not run reliably in serverless hosting that stops the Node process between requests.
- The live Roblox paths (product creation, place publishing, read-only checks and outcome reconciliation) are covered by tests with a fake HTTP client. Product creation was used live once, on 2026-11-29. Place publishing and the read-only checks have not been run against Roblox.
- The live game pass adapter has been tested only with a fake HTTP client. Roblox's docs and two real test creations (through Studio, with an icon) confirmed the endpoint and the response fields it reads, but VentureOS's own API-key request (no icon) has not run against Roblox. In testing, the first create request returned HTTP 5xx twice and created nothing; an autopilot request that times out is never retried, so the outcome must be reconciled before a new proposal is made.
- The isolated-experience runner has been tested only with a fake HTTP client; it has never run against Roblox. That includes the assumption that the `versionNumber` from a Saved upload is accepted as the Luau Execution `version_id`, which the docs do not state.
- No build is marked finished without the isolated-experience tests. Until `ROBLOX_TEST_*` is configured, every build stays **unverified** and cannot be published live.
- Character and physics behaviour (touch collection, the HUD) and real-money purchase prompts are not covered by the automated tests. Touch collection and saving were exercised in Studio play tests on 2026-11-30. One of those tests ran in a private test experience with a real DataStore: progress survived a restart, and receipt grants were saved and read back (results in `docs/AUTONOMY_PLAN.md`). Studio test purchases (no Robux charged) of a test-only product were also run there: grant, save, restart, and the owned state in the HUD. Real purchases and Roblox's own receipt redelivery have not been exercised.
- A company cycle runs in the long-lived Node process, not in a durable distributed queue. A stale cycle is recovered after 30 minutes and interrupted tasks are replanned; an interrupted model call's charge may be unknown. Serverless hosting that stops the Node process between requests will not run the schedule reliably.
- The Anthropic model price table in `src/agents/anthropic.ts` is hard-coded and must be updated when prices change. Automated tests use a fake client, with no network. One real call was verified manually on `claude-opus-5-5` (2026-11-30): the output passed validation, and usage was about 2K input / 1.6K output tokens, roughly $0.04 against a $0.17 worst-case pre-check. Error paths against the real API (timeouts, rate limits, refusals) have been tested only with the fake client.
- API cost estimates are kept on tasks in USD and are not added to venture financial entries or net profit.
- No currency conversion. Changing the reporting currency excludes entries recorded in other currencies.
- Timestamps are displayed in UTC. The timezone setting is stored and validated, but it is not yet applied to display.
- Changing credentials or external settings is modeled as an action type, but there is no UI for it, because no adapters exist yet.
- IP review is recorded per project. A later design on a project that already passed review can be listed, even though that design's draft still says "unresolved". Re-review the project when its design changes materially.
- Financial entries cannot yet be edited or voided. If you record a wrong entry, reset the demo DB or correct it in SQLite.
- The spend-cap check uses month-to-date spend for the *reporting month*. No seeded proposal has a cost above zero, so the spend-cap block is covered only by unit tests.
- If you retry a blocked revision task, the retried task loses its link to the proposal it was revising.
- If seeding fails partway through, the database is left half-seeded. Run `npm run db:reset` and start the app again.
