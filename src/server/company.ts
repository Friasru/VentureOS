// Company operating loop: gather facts, plan (src/domain/planner.ts), run internal steps within limits,
// and continue approved work. External actions still go only through executeProposal's server gates.
import { getDb, newId } from "./db";
import { now, nowIso } from "./clock";
import { logEvent } from "./activity";
import * as repo from "./repo";
import * as wf from "./workflow";
import { monthSummary } from "./views";
import { buildRobloxProject, productSpecs, workDir, type CommandRunner } from "./robloxBuild";
import { connectionState } from "./health";
import { planCycle, type PlanInput, type PlannedItem, type VentureFacts } from "@/domain/planner";
import { freshness, pauseBlock, UPLOAD_ACTIONS, ACTION_TYPES } from "@/domain/rules";
import { shiftMonth, summarize } from "@/domain/finance";
import { purchaseKind, robloxConfig } from "@/adapters/roblox";
import { youtubeConfig } from "@/adapters/youtube";
import { youtubeTrendsAvailable } from "@/adapters/youtubeTrends";
import { robloxTestConfig } from "@/adapters/robloxTest";
import { anthropicStatus } from "@/agents/registry";
import { YouTubeTrendSource } from "@/adapters";
import { BriefTrendSource } from "@/adapters/briefTrends";
import path from "node:path";
import { keepAlive, liveCycles, liveTasks, staleCutoff } from "./liveWork";

const PLANNER = "Company planner";
const DAY = 86_400_000;
export const ABANDONED_CYCLE_REASON = "Abandoned: the server stopped during this cycle";

/** Verified run-rate from actual entries in the last 3 full months. Demo and estimated figures are never a basis. */
function runRate(ventureId: string, month: string, currency: string): VentureFacts["runRate"] {
  const months = [1, 2, 3].map((i) => shiftMonth(month, -i));
  const entries = months.flatMap((m) => repo.listEntries({ month: m, ventureId })).filter((e) => e.provenance === "actual");
  if (!entries.some((e) => e.type === "gross_revenue")) return { minor: null, basis: "no actual (verified) revenue recorded in the last 3 months; demo and estimated figures are not used" };
  const s = summarize(entries, currency);
  if (s.net === null) return { minor: null, basis: "actual entries in the last 3 months include unknown amounts" };
  return { minor: Math.round(s.net / 3), basis: `actual entries, ${months[2]} to ${months[0]}` };
}

export function blockersFor(v: repo.Venture): string[] {
  const out: string[] = [];
  const integ = (k: string) => repo.getIntegration(k);
  const notLive = (k: string) => integ(k)?.status !== "connected";
  if (v.kind === "video") {
    const trend = integ("youtube_trends");
    if (!youtubeTrendsAvailable()) out.push("Live video trend research: no YOUTUBE_API_KEY and YouTube is not signed in; research uses seeded examples");
    else if (trend?.status !== "connected") out.push(trend?.status === "error"
      ? `Live video trend refresh failed: ${trend.check_message ?? "see Settings"}`
      : "Live video trend research is configured but has not completed a successful chart import yet");
  }
  if (v.kind === "shop") {
    const cutoff = now().getTime() - 30 * DAY;
    const researched = repo.listTrends({ kind: "shop" }).some((t) => t.adapter === "research_briefs" && Date.parse(t.observed_at) >= cutoff);
    if (!researched) out.push("Marketplace trend data: no Exa shop brief from the last 30 days in work/briefs; run the trend-researcher agent in shop mode");
  }
  if (v.kind === "video") {
    if (notLive("video_render")) out.push("The local renderer is available, but this company has not yet completed a full concept-to-MP4 task; every video must pass that render check before the upload handoff");
    if (!youtubeConfig().configured) out.push(`Publishing: YouTube upload is not set up (${youtubeConfig().problem}); approved posts are recorded as simulated. TikTok and Instagram have no adapter.`);
  }
  if (v.kind === "roblox") {
    const cfg = robloxConfig();
    const st = connectionState(cfg.configured, integ("roblox"));
    if (!cfg.configured) out.push("Roblox Open Cloud: not configured; product creation and publishing are simulated");
    else if (st.state === "unverified") out.push("Roblox Open Cloud: configured but not verified; run the connection check in Settings");
    else if (st.state === "failed") out.push("Roblox Open Cloud: last connection check failed; see Settings");
    if (!cfg.placeConfigured) out.push("Roblox place publishing: ROBLOX_PLACE_ID not set; approved game updates are simulated and the generated build is not published");
    const test = robloxTestConfig();
    if (!test.configured) out.push(`Roblox test experience: ${test.problem} Builds stay unverified and cannot be published live`);
  }
  if (v.kind === "shop") {
    if (notLive("shop")) out.push("Commerce: no shop platform adapter; approved listings are recorded as simulated");
    if (!repo.listProductAssets(v.id, 1).length) out.push("No generated print artwork yet; the first accepted product design task creates an SVG print file and illustrative preview");
    const proj = repo.listProjects(v.id).find((p) => p.status === "active" || p.status === "backlog");
    if (proj?.ip_review === "unresolved") out.push(`IP review: "${proj.name}" needs a human trademark/copyright review before any listing can run`);
  }
  return out;
}

export function gatherFacts(): PlanInput {
  const s = repo.getSettings();
  const provider = companyProvider();
  const total = monthSummary({ month: s.reporting_month });
  const latest = repo.latestTaskByRole();
  const t = now().getTime();
  const ventures: VentureFacts[] = repo.listVentures().map((v) => {
    const proposals = repo.listProposals({ ventureId: v.id });
    const projects = repo.listProjects(v.id);
    const active = projects.find((p) => p.status === "active") ?? null;
    const backlog = projects.find((p) => p.status === "backlog") ?? null;
    const trend = repo
      .listTrends({ kind: v.kind })
      .find((x) => (x.status === "new" || x.status === "saved") && freshness(x.observed_at, now()) !== "stale");
    const roles = repo.listRoles(v.id).map((r) => {
      const roleTasks = repo.listTasks({ roleId: r.id, limit: 50 });
      const last = roleTasks[0] ?? latest.get(r.id);
      let consecutiveFailures = 0;
      for (const task of roleTasks) {
        if (task.status !== "failed") break;
        consecutiveFailures++;
      }
      const waiting = proposals.find(
        (p) => p.agent_role_id === r.id && (p.status === "pending" || (p.status === "approved" && p.execution_mode === null)),
      );
      const fb = proposals
        .filter((p) => p.agent_role_id === r.id && (p.status === "rejected" || p.status === "changes_requested" || p.status === "superseded"))
        .flatMap((p) => repo.approvalsFor(p.id).filter((a) => a.decision !== "approved" && a.reason && t - new Date(a.decided_at).getTime() < 30 * DAY))
        .sort((a, b) => b.decided_at.localeCompare(a.decided_at))[0];
      const done = repo
        .listTasks({ roleId: r.id, limit: 5 })
        .find((x) => (x.status === "completed" || x.status === "awaiting_review") && x.finished_at && t - new Date(x.finished_at).getTime() < 7 * DAY);
      return {
        id: r.id,
        key: r.role_key,
        name: r.name,
        paused: !!r.paused,
        waiting: waiting ? { proposalId: waiting.id, title: waiting.title, status: waiting.status } : null,
        lastFailure:
          last?.status === "failed" || last?.status === "blocked"
            ? { taskId: last.id, error: last.error ?? last.status, status: last.status, consecutiveFailures: last.status === "failed" ? consecutiveFailures : 0 }
            : null,
        feedback: fb?.reason ?? null,
        recentlyDone: !!done,
      };
    });
    let buildNeeded: string | null = null;
    if (v.kind === "roblox" && active) {
      const build = repo.listRobloxBuilds(v.id).find((b) => b.project_id === active.id);
      const products = productSpecs(v.id);
      const linked = products.filter((p) => p.productId).length;
      if (!build) buildNeeded = "The active game has no generated project yet.";
      else if (build.status === "failed") buildNeeded = "The last build failed its checks; regenerate after the fix.";
      else if (build.status === "unverified" && robloxTestConfig().configured && (!build.test_run || (JSON.parse(build.test_run) as { notConfigured?: boolean }).notConfigured))
        buildNeeded = "The last build was not tested because no test experience was configured; one is configured now, so rebuild and test it.";
      else if (build.product_count !== products.length || build.product_count - build.missing_product_ids !== linked)
        buildNeeded = "Approved products changed since the last build; regenerate so the receipt handler matches.";
    }
    const live = (type: string) => proposals.some((p) => p.action_type === type && ["pending", "approved", "executed", "changes_requested"].includes(p.status));
    return {
      id: v.id,
      name: v.name,
      kind: v.kind,
      status: v.status,
      runRate: runRate(v.id, s.reporting_month, s.currency),
      roles,
      activeProject: active ? { id: active.id, name: active.name } : null,
      backlogProject: backlog ? { id: backlog.id, name: backlog.name } : null,
      freshTrend: trend ? { id: trend.id, topic: trend.topic } : null,
      // Legacy developer products do not count, so the loop proposes their game pass replacement.
      purchaseExists: proposals.some(
        (p) => p.action_type === "enable_purchase" && purchaseKind(JSON.parse(p.payload)) === "game_pass" && ["pending", "approved", "executed", "changes_requested"].includes(p.status),
      ),
      listingExists: live("create_listing"),
      metricsCount: repo.listMetrics({ ventureId: v.id }).length,
      buildNeeded,
      blockers: v.status === "active" ? blockersFor(v) : [],
    };
  });
  return {
    month: s.reporting_month,
    currency: s.currency,
    targetMinor: s.monthly_target_minor,
    netMinor: total.net,
    netProvenance: total.netProvenance,
    unknownCount: total.unknownCount,
    globalPaused: !!s.global_paused,
    taskLimit: s.cycle_task_limit,
    agentProvider: provider.key,
    agentProviderNote: provider.note,
    aiTaskCostLimitUsdMicros: s.ai_task_cost_limit_usd_micros,
    ventures,
  };
}

/**
 * The company loop uses the paid model only under an explicit monthly AI cap that still has room for one more task
 * at the per-task limit. Otherwise it uses the demo provider and says why.
 */
export function companyProvider(): { key: "anthropic" | "demo"; note: string | null } {
  if (!anthropicStatus().configured) return { key: "demo", note: null };
  const s = repo.getSettings();
  if (s.ai_monthly_cap_usd_micros === null)
    return { key: "demo", note: "Paid AI agents are off for the company loop: set a monthly AI spend cap in Settings to use Anthropic." };
  // Calendar month of spending, not the reporting month (which only changes when the operator edits it).
  const m = wf.monthModelSpend(nowIso().slice(0, 7));
  if (m.spent + s.ai_task_cost_limit_usd_micros > s.ai_monthly_cap_usd_micros)
    return {
      key: "demo",
      note: `Paid AI agents paused: ${(m.spent / 1e6).toFixed(2)} of the ${(s.ai_monthly_cap_usd_micros / 1e6).toFixed(2)} USD monthly AI cap is used, leaving less than one task's limit.`,
    };
  return { key: "anthropic", note: null };
}

function setItem(id: string, fields: Partial<Pick<repo.PlanItem, "state" | "actual" | "blocker" | "task_id" | "proposal_id" | "project_id">>) {
  const keys = Object.keys(fields) as (keyof typeof fields)[];
  if (!keys.length) return;
  getDb()
    .prepare(`UPDATE plan_items SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ?`)
    .run(...keys.map((k) => fields[k] ?? null), nowIso(), id);
}

function currentProject(ventureId: string): repo.Project | undefined {
  const ps = repo.listProjects(ventureId);
  return ps.find((p) => p.status === "active") ?? ps.find((p) => p.status === "backlog");
}

async function runItem(itemId: string, it: PlannedItem, run?: CommandRunner): Promise<repo.PlanState> {
  const v = repo.getVenture(it.ventureId)!;
  if (it.step === "start_project") {
    let projectId = it.projectId;
    if (!projectId && it.trendId) projectId = wf.convertTrend(it.trendId, v.id, "", PLANNER);
    if (!projectId) throw new wf.UserError("No project or trend to start from");
    if (v.kind === "roblox") wf.setProjectStatus(projectId, "active", PLANNER);
    const p = repo.getProject(projectId)!;
    setItem(itemId, { state: "completed", project_id: projectId, actual: `Project "${p.name}" is ${p.status}.` });
    return "completed";
  }
  if (it.step === "build") {
    const b = await buildRobloxProject(v.id, { actor: "Game designer", run });
    const failedChecks = b.checks.filter((c) => c.result === "fail").map((c) => c.name);
    const actual =
      b.status === "passed"
        ? `Build passed: rojo build and static checks. ${b.missingProductIds ? `${b.missingProductIds} product(s) still lack a live Roblox ID.` : ""}`.trim()
        : b.status === "unverified"
          ? "Project generated, but rojo was unavailable, so the build is unverified."
          : `Build failed: ${failedChecks.join("; ") || "rojo build failed"}.`;
    const state: repo.PlanState = b.status === "passed" ? "completed" : b.status === "unverified" ? "needs_attention" : "failed";
    setItem(itemId, { state, actual, blocker: state === "completed" ? null : actual, project_id: repo.listRobloxBuilds(v.id)[0]?.project_id ?? null });
    return state;
  }
  // task
  const projectId = it.projectId ?? (it.roleKey && ["game_designer", "monetization_reviewer", "product_designer", "listing_reviewer"].includes(it.roleKey) ? (currentProject(v.id)?.id ?? null) : null);
  // Re-checked per task, so the monthly AI cap also applies within a cycle.
  const providerKey = companyProvider().key;
  // Only YouTube posts can launch for real today, so ask for YouTube when that upload is connected.
  const targetYouTube = v.kind === "video" && it.roleKey === "concept_writer" && youtubeConfig().configured;
  const brief = `${it.brief ?? it.title}${targetYouTube ? " Target platform: youtube (the connected upload)." : ""}`;
  const out = await wf.startTask({ ventureId: v.id, roleId: it.roleId!, projectId, brief, revisionNote: it.revisionNote ?? null, providerKey, requestedBy: PLANNER, renderRunner: run, companyPlanItemId: itemId });
  let state: repo.PlanState = { completed: "completed", awaiting_review: "awaiting_approval", failed: "failed", blocked: "needs_attention", queued: "in_progress", working: "in_progress" }[out.status] as repo.PlanState;
  setItem(itemId, { state, task_id: out.taskId, proposal_id: out.proposalId ?? null, project_id: projectId, actual: out.message, blocker: state === "failed" || state === "needs_attention" ? out.message : null });

  // The research role must finish the Roblox idea-to-first-build path itself: validate
  // the recommendation, create the one active project, then generate and check it.
  // No operator concept-picking step is needed for this reversible local work.
  if (v.kind === "roblox" && it.roleKey === "game_researcher" && out.status === "completed") {
    let createdProjectId: string | null = null;
    try {
      const artifact = repo.artifactsForTask(out.taskId).find((a) => a.valid && a.kind === "idea");
      if (!artifact) throw new wf.UserError("Game research completed without a valid idea artifact.");
      const parsed = JSON.parse(artifact.content) as { body?: { concepts?: Record<string, unknown>[]; recommendedIndex?: number; selectionRationale?: string } };
      const concepts = parsed.body?.concepts ?? [];
      const index = parsed.body?.recommendedIndex ?? -1;
      const selected = concepts[index];
      if (!selected || typeof selected.title !== "string" || typeof parsed.body?.selectionRationale !== "string")
        throw new wf.UserError("The recommended game concept is incomplete; the agent needs to revise its research.");
      if (currentProject(v.id)) throw new wf.UserError("A game project became active before the recommendation could be started.");

      const details = {
        ...selected,
        ...(it.trendId ? { sourceTrendId: it.trendId } : {}),
        sourceArtifactId: artifact.id,
        selectionRationale: parsed.body.selectionRationale,
      };
      if (it.trendId) {
        createdProjectId = wf.convertTrend(it.trendId, v.id, selected.title, PLANNER);
        getDb().prepare("UPDATE projects SET details = ?, updated_at = ? WHERE id = ?").run(JSON.stringify(details), nowIso(), createdProjectId);
      } else createdProjectId = wf.createProject(v.id, selected.title, details, null, PLANNER);
      wf.setProjectStatus(createdProjectId, "active", PLANNER);
      logEvent(getDb(), {
        actor: PLANNER,
        ventureId: v.id,
        entityType: "project",
        entityId: createdProjectId,
        eventType: "game_concept_auto_selected",
        summary: `Selected and started "${selected.title}" from the game research recommendation`,
        details: { sourceArtifactId: artifact.id, recommendedIndex: index, rationale: parsed.body.selectionRationale },
      });

      const actual = `Agent researched three buildable ideas and selected "${selected.title}". ${parsed.body.selectionRationale} Created and activated the project; its separate build step will now run.`;
      setItem(itemId, { state: "completed", project_id: createdProjectId, actual, blocker: null });
      state = "completed";
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      state = "needs_attention";
      setItem(itemId, { state, project_id: createdProjectId, actual: `Research finished, but the automatic idea-to-build step stopped: ${message}`, blocker: message });
    }
    return state;
  }

  if (out.proposalId && !UPLOAD_ACTIONS.has(repo.getProposal(out.proposalId)!.action_type as keyof typeof ACTION_TYPES)) {
    const result = await autopilotAndRun(out.proposalId, run);
    if (!result.ok && result.message === wf.AUTOPILOT_HELD) {
      // Not a failure: the proposal waits in Approvals for the operator.
      state = "awaiting_approval";
      setItem(itemId, { state, blocker: null, actual: `${out.message} ${result.message}` });
    } else if (!result.ok) {
      state = "needs_attention";
      setItem(itemId, { state, blocker: result.message, actual: `${out.message} Autopilot stopped: ${result.message}` });
    } else {
      const finalItem = repo.planItemsForProposal(out.proposalId).find((x) => x.id === itemId);
      state = finalItem?.state ?? "completed";
      setItem(itemId, { state, actual: result.message, blocker: state === "needs_attention" ? result.message : null });
    }
  }
  return state;
}

export interface CycleResult {
  cycleId: string;
  status: repo.CycleStatus;
  summary: string;
}

/**
 * Release cycles left running by a stopped process. Interrupted work is left
 * visible for review and replanning; in particular, approval-gated actions are
 * never replayed because their external outcome may be unknown.
 */
export function recoverStaleCycles(): number {
  const db = getDb();
  // Abandoned = not running in this process and no heartbeat for several minutes (a slow cycle keeps beating).
  const stale = (db.prepare("SELECT id FROM cycles WHERE status = 'running' AND COALESCE(heartbeat_at, started_at) < ?").all(staleCutoff()) as { id: string }[]).filter(
    (c) => !liveCycles.has(c.id),
  );
  if (!stale.length) {
    recoverInterruptedTasks();
    return 0;
  }
  const recover = db.transaction(() => {
    for (const { id } of stale) {
      const interruptedTasks = db.prepare(
        `SELECT id, venture_id, agent_role_id FROM tasks
         WHERE status = 'working' AND company_plan_item_id IN
           (SELECT id FROM plan_items WHERE cycle_id = ? AND state IN ('in_progress', 'executing'))`,
      ).all(id) as { id: string; venture_id: string; agent_role_id: string }[];
      for (const task of interruptedTasks) {
        const message = "The server stopped while this agent task was working. The provider outcome and any charge are unknown; automatic retry is bounded and may make a new paid call.";
        db.prepare("UPDATE tasks SET status = 'failed', error = ?, finished_at = ? WHERE id = ? AND status = 'working'").run(message, nowIso(), task.id);
        logEvent(db, {
          actor: PLANNER,
          ventureId: task.venture_id,
          entityType: "task",
          entityId: task.id,
          eventType: "task_interrupted_after_restart",
          summary: "Agent task was interrupted by a server restart and queued for bounded reassessment",
          details: { agentRoleId: task.agent_role_id },
        });
      }
      db.prepare(
        `UPDATE plan_items
         SET state = 'needs_attention',
             blocker = 'Interrupted when the server stopped. Outcome may be incomplete; the company will reassess this work in its next cycle.',
             actual = COALESCE(actual, 'The process stopped before this step was recorded as complete.'),
             updated_at = ?
         WHERE cycle_id = ? AND state IN ('in_progress', 'executing')`,
      ).run(nowIso(), id);
      db.prepare(
        "UPDATE cycles SET status = 'failed', stop_reason = ?, finished_at = ? WHERE id = ? AND status = 'running'",
      ).run(ABANDONED_CYCLE_REASON, nowIso(), id);
      logEvent(db, {
        actor: PLANNER,
        entityType: "cycle",
        entityId: id,
        eventType: "cycle_recovered_after_restart",
        summary: "Interrupted company work was recorded for automatic reassessment",
      });
    }
  });
  recover();
  recoverInterruptedTasks();
  return stale.length;
}

/**
 * Any task (company or manual) left "queued"/"working" by a stopped process is closed as failed, so it never stays
 * "working" forever. A task still running anywhere keeps its heartbeat fresh and is left alone.
 */
export function recoverInterruptedTasks(): number {
  const db = getDb();
  const rows = (db
    .prepare("SELECT id, venture_id, agent_role_id FROM tasks WHERE status IN ('queued', 'working') AND COALESCE(heartbeat_at, started_at, created_at) < ?")
    .all(staleCutoff()) as { id: string; venture_id: string; agent_role_id: string }[]).filter((t) => !liveTasks.has(t.id));
  for (const t of rows) {
    const changed = db
      .prepare("UPDATE tasks SET status = 'failed', error = ?, finished_at = ? WHERE id = ? AND status IN ('queued', 'working')")
      .run("The server stopped while this agent task was working. The provider outcome and any charge are unknown; retry it when ready.", nowIso(), t.id).changes;
    if (changed)
      logEvent(db, { actor: PLANNER, ventureId: t.venture_id, entityType: "task", entityId: t.id, eventType: "task_interrupted_after_restart", summary: "Agent task was interrupted by a server stop and closed as failed", details: { agentRoleId: t.agent_role_id } });
  }
  return rows.length;
}

export async function runCycle(opts: { trigger?: string; run?: CommandRunner } = {}): Promise<CycleResult> {
  const db = getDb();
  const s = repo.getSettings();
  // Also recover here so manually requested cycles cannot remain blocked if the
  // background scheduler has not had a chance to tick yet.
  recoverStaleCycles();
  const cycleId = newId("cyc");
  try {
    db.prepare("INSERT INTO cycles (id, status, trigger, started_at) VALUES (?, 'running', ?, ?)").run(cycleId, opts.trigger ?? "operator", nowIso());
  } catch (e) {
    if (String(e).includes("UNIQUE")) throw new wf.UserError("A company cycle is already running. Wait for it to finish.");
    throw e;
  }
  const stopHeartbeat = keepAlive("cycles", cycleId);
  let status: repo.CycleStatus = "completed";
  let stopReason: string | null = null;
  let summary = "";
  try {
    // Refresh a permitted live chart before planning, so a cycle can act on current
    // source material without waiting for an operator to import it manually.
    if (!s.global_paused && youtubeTrendsAvailable()) {
      try {
        await wf.importTrends(new YouTubeTrendSource());
      } catch {
        // importTrends records the failed check; existing trend data can still inform this cycle.
      }
    }
    // Exa research briefs (trend-researcher agent) are local files: import them every unpaused cycle.
    if (!s.global_paused) {
      try {
        await wf.importTrends(new BriefTrendSource(path.join(/*turbopackIgnore: true*/ workDir(), "briefs")));
      } catch {
        // importTrends records the failed check on the integration; planning continues with existing trends.
      }
    }
    const input = gatherFacts();
    const plan = planCycle(input);
    db.prepare("UPDATE cycles SET inputs = ? WHERE id = ?").run(
      JSON.stringify({
        month: input.month,
        targetMinor: input.targetMinor,
        netMinor: input.netMinor,
        netProvenance: input.netProvenance,
        taskLimit: input.taskLimit,
        agentProvider: input.agentProvider,
        aiTaskCostLimitUsdMicros: input.aiTaskCostLimitUsdMicros,
        gap: plan.gapText,
        ventures: input.ventures.map((v) => ({ id: v.id, name: v.name, status: v.status, runRate: v.runRate, blockers: v.blockers.length })),
      }),
      cycleId,
    );
    const ids = plan.items.map((it, seq) => {
      const id = newId("pli");
      db.prepare(
        `INSERT INTO plan_items (id, cycle_id, venture_id, agent_role_id, project_id, step, title, rationale, state, expected, blocker, proposal_id, seq, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(id, cycleId, it.ventureId, it.roleId, it.projectId, it.step, it.title, it.rationale, it.state, JSON.stringify(it.expected), it.blocker ?? null, it.waitingProposalId ?? null, seq, nowIso(), nowIso());
      return id;
    });
    logEvent(db, { actor: PLANNER, entityType: "cycle", entityId: cycleId, eventType: "cycle_planned", summary: plan.summary.slice(0, 300) });
    if (plan.stopReason) {
      status = "stopped";
      stopReason = plan.stopReason;
    }
    const haltedVentures = new Set<string>();
    let executed = 0;
    for (let i = 0; i < plan.items.length && !stopReason; i++) {
      const it = plan.items[i];
      if (it.state !== "planned") continue;
      if (haltedVentures.has(it.ventureId)) {
        setItem(ids[i], { state: "skipped", blocker: "An earlier step for this venture did not complete; replanned next cycle." });
        continue;
      }
      const cur = repo.getSettings();
      const v = repo.getVenture(it.ventureId)!;
      const role = it.roleId ? repo.getRole(it.roleId) : undefined;
      const block = pauseBlock({ globalPaused: !!cur.global_paused, ventureStatus: v.status, agentPaused: !!role?.paused });
      if (cur.global_paused) {
        status = "stopped";
        stopReason = "Global pause turned on during the cycle";
        setItem(ids[i], { state: "skipped", blocker: stopReason });
        break;
      }
      if (block) {
        setItem(ids[i], { state: "skipped", blocker: block });
        continue;
      }
      setItem(ids[i], { state: "in_progress" });
      executed++;
      let state: repo.PlanState;
      try {
        state = await runItem(ids[i], it, opts.run);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setItem(ids[i], { state: "needs_attention", blocker: msg, actual: `Did not run: ${msg}` });
        state = "needs_attention";
      }
      if (state === "failed" || state === "needs_attention") haltedVentures.add(it.ventureId);
    }
    // Anything still "planned" was not reached.
    db.prepare("UPDATE plan_items SET state = 'skipped', blocker = COALESCE(blocker, ?), updated_at = ? WHERE cycle_id = ? AND state = 'planned'").run(stopReason ?? "Not reached", nowIso(), cycleId);
    const rows = repo.planItemsFor(cycleId);
    const count = (st: repo.PlanState) => rows.filter((r) => r.state === st && r.step !== "blocker").length;
    const blockers = rows.filter((r) => r.step === "blocker" && r.state === "needs_attention").length;
    summary = `${plan.gapText} Ran ${executed} internal step(s). Now: ${count("completed")} completed, ${count("awaiting_approval")} waiting on you, ${count("failed")} failed, ${count("needs_attention")} need attention, ${count("skipped")} skipped; ${blockers} connection/human blocker(s).${stopReason ? ` Stopped: ${stopReason}.` : ""}`;
  } catch (e) {
    status = "failed";
    stopReason = e instanceof Error ? e.message.slice(0, 300) : "Unexpected error";
    summary = `Cycle failed: ${stopReason}`;
  } finally {
    stopHeartbeat();
    db.prepare("UPDATE cycles SET status = ?, summary = ?, stop_reason = ?, finished_at = ? WHERE id = ?").run(status, summary, stopReason, nowIso(), cycleId);
    logEvent(db, { actor: PLANNER, entityType: "cycle", entityId: cycleId, eventType: `cycle_${status}`, summary: summary.slice(0, 300), details: { operator: s.operator_name } });
  }
  return { cycleId, status, summary };
}

/**
 * After approval, VentureOS continues: it executes the exact approved action through the same server gates,
 * then performs in-scope follow-up work (e.g. linking a new Roblox product into the game and rebuilding).
 */
export async function executeAndContinue(proposalId: string, run?: CommandRunner, fetchImpl?: typeof fetch): Promise<{ ok: boolean; message: string }> {
  const items = repo.planItemsForProposal(proposalId);
  for (const i of items) setItem(i.id, { state: "executing" });
  let message: string;
  try {
    message = await wf.executeProposal(proposalId);
  } catch (e) {
    if (!(e instanceof wf.UserError)) throw e;
    for (const i of items) setItem(i.id, { state: "needs_attention", blocker: e.message, actual: `Approved, not executed: ${e.message}` });
    return { ok: false, message: e.message };
  }
  // Verify the outcome on the platform before calling the item done.
  const check = await wf.verifyOutcome(proposalId, fetchImpl).catch((e) => ({ state: "unverified" as const, detail: e instanceof Error ? e.message : String(e) }));
  message += ` Outcome ${check.state}: ${check.detail}`;
  const done = check.state === "verified" || check.state === "simulated";
  for (const i of items) setItem(i.id, { state: done ? "completed" : "needs_attention", blocker: done ? null : `Outcome ${check.state}: ${check.detail}`, actual: message });
  const p = repo.getProposal(proposalId)!;
  if (p.action_type === "enable_purchase" && p.execution_mode === "live") {
    const v = repo.getVenture(p.venture_id)!;
    if (repo.listProjects(v.id).some((x) => x.status === "active")) {
      try {
        const b = await buildRobloxProject(v.id, { actor: "Game designer (continuing approved work)", run });
        message += ` Linked into the game project and rebuilt: ${b.status}.`;
      } catch (e) {
        // The live action already succeeded; only the follow-up rebuild failed.
        message += ` The follow-up rebuild failed (${e instanceof Error ? e.message.slice(0, 160) : "unknown error"}); regenerate from the venture page.`;
      }
    } else message += " No active game project to link it into yet.";
  }
  return { ok: true, message };
}

export async function approveAndRun(proposalId: string, run?: CommandRunner, fetchImpl?: typeof fetch): Promise<{ ok: boolean; message: string }> {
  wf.decideProposal(proposalId, "approved", null);
  const r = await executeAndContinue(proposalId, run, fetchImpl);
  if (r.ok) return { ok: true, message: `Approved and executed. ${r.message}` };
  const consumed = repo.approvalsFor(proposalId).some((a) => a.decision === "approved" && a.used_at !== null);
  return {
    ok: false,
    message: consumed
      ? `Approved, but the action did not complete: ${r.message}`
      : `Approved, but it did not run: ${r.message} The approval is still unused; fix the blocker, then press Execute.`,
  };
}

/** Execute only actions admitted by the company loop's explicit autonomous allowlist. */
export async function autopilotAndRun(proposalId: string, run?: CommandRunner, fetchImpl?: typeof fetch): Promise<{ ok: boolean; message: string }> {
  const block = wf.autopilotBlock(proposalId);
  if (block) return { ok: false, message: block };
  wf.decideProposal(proposalId, "approved", "Approved by VentureOS autopilot within its bounded non-publishing action policy.", "autopilot");
  return executeAndContinue(proposalId, run, fetchImpl);
}

/** Rejections and change requests close the plan items that were waiting on them. */
export function settleDecision(proposalId: string, decision: "rejected" | "changes_requested", reason: string | null) {
  for (const i of repo.planItemsForProposal(proposalId))
    setItem(i.id, { state: "completed", actual: `${decision === "rejected" ? "Rejected" : "Changes requested"} by operator${reason ? `: ${reason}` : ""}. The agent uses this feedback next time.` });
}
