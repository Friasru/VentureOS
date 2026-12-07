// Task orchestration, approvals and external-action execution. All writes go through here
// and every state change is recorded in the append-only activity log.
import { getDb, newId } from "./db";
import { now, nowIso } from "./clock";
import { logEvent } from "./activity";
import * as repo from "./repo";
import { roleDef, validateAgentOutput, ROLES } from "@/agents/roles";
import { ProviderError, type AgentProvider, type CallMeta, type ProviderKind, type ProviderResult } from "@/agents/provider";
import { checkOutput, criteriaFor, feedbackFor, type AcceptanceContext, type CheckResult } from "@/agents/acceptance";
import type { AgentEnvelope } from "@/agents/schemas";
import { anthropicEligible, resolveProvider } from "@/agents/registry";
import { adapterFor, executeWithApproval, ApprovalRequiredError, type TrendSource } from "@/adapters";
import { RobloxOpenCloudError, listRobloxPurchases, purchaseKind, robloxConfig } from "@/adapters/roblox";
import { getYouTubeVideo } from "@/adapters/youtube";
import { actionHash, activeBuildBlock, approvalExpired, pauseBlock, retiredVideoEngineBlock, spendCapBlock, ACTION_TYPES, AUTOPILOT_ACTIONS, UPLOAD_ACTIONS, type VentureKind } from "@/domain/rules";
import { renderVerticalVideo, RenderToolMissingError } from "./videoRenderer";
import { filmGuide, filmStills, finalizeFilmSpec, renderFilm, StudioBusyError, type RenderedFilm } from "./reel3dRenderer";
import { keepAlive } from "./liveWork";
import { sha256File } from "@/adapters/roblox";
import fs from "node:fs";
import { renderShopProductAssets } from "./shopProductRenderer";
import type { CommandRunner } from "./robloxBuild";

export class UserError extends Error {}

const operator = () => repo.getSettings();

// ---- Tasks ---------------------------------------------------------------

export interface StartTaskInput {
  ventureId: string;
  roleId: string;
  projectId?: string | null;
  brief: string;
  simulateInvalid?: boolean;
  revisesProposalId?: string | null;
  revisionNote?: string | null;
  /** Which provider runs this task. Defaults to the offline demo provider. */
  providerKey?: ProviderKind;
  /** Who started it (activity actor). Defaults to the operator. */
  requestedBy?: string;
  /** Internal build-tool hook. Never accepted from a public form. */
  renderRunner?: CommandRunner;
  /** Internal company-loop link, committed with the task row before provider work begins. */
  companyPlanItemId?: string;
}

export interface TaskOutcome {
  taskId: string;
  status: repo.TaskStatus;
  message: string;
  proposalId?: string;
}

/** Persist model, usage and cost on the task. Never includes credentials. */
function saveCallMeta(taskId: string, meta: CallMeta | undefined): void {
  if (!meta) return;
  getDb()
    .prepare("UPDATE tasks SET model = ?, usage = ?, cost_precheck_usd_micros = ?, api_cost_usd_micros = ?, cost_note = ? WHERE id = ?")
    .run(meta.model, meta.usage ? JSON.stringify(meta.usage) : null, meta.costPrecheckUsdMicros, meta.apiCostUsdMicros, meta.costNote, taskId);
  if (meta.connection)
    getDb()
      .prepare("UPDATE integrations SET status = ?, last_checked_at = ? WHERE key = 'anthropic'")
      .run(meta.connection === "ok" ? "connected" : "error", nowIso());
}

const usd = (micros: number) => `${(micros / 1e6).toFixed(4)} USD`;

export interface AttemptRecord {
  attempt: number;
  results: CheckResult[];
  /** Model cost of this attempt in micro-USD; 0 for the demo provider; null = unknown. */
  costUsdMicros: number | null;
}

/** Names of game passes that exist or are in flight, so an agent never proposes a duplicate. Legacy developer
 * products do not count: an item sold that way may be proposed again as a game pass. */
function existingProductNames(ventureId: string): string[] {
  return repo
    .listProposals({ ventureId, actionType: "enable_purchase" })
    .filter((p) => ["pending", "approved", "executed"].includes(p.status) && purchaseKind(JSON.parse(p.payload)) === "game_pass")
    .map((p) => String((JSON.parse(p.payload) as { itemName?: unknown }).itemName ?? ""))
    .filter(Boolean);
}

/** `providerOverride` is for tests; normal callers choose with `input.providerKey`. */
/** `providerOverride` is for tests; normal callers choose with `input.providerKey`. Paid model cost is recorded as an expense. */
export async function startTask(input: StartTaskInput, providerOverride?: AgentProvider): Promise<TaskOutcome> {
  const started: { taskId?: string; stop?: () => void } = {};
  let out: TaskOutcome;
  try {
    out = await runTask(input, providerOverride, started);
  } catch (e) {
    started.stop?.();
    // An unexpected error after the task was created must not leave it "working" forever.
    if (started.taskId) {
      getDb()
        .prepare("UPDATE tasks SET status = 'failed', error = ?, finished_at = ? WHERE id = ? AND status IN ('queued', 'working')")
        .run(`Task stopped by an unexpected error: ${(e instanceof Error ? e.message : String(e)).slice(0, 300)}`, nowIso(), started.taskId);
      recordModelExpense(started.taskId);
    }
    throw e;
  }
  started.stop?.();
  recordModelExpense(out.taskId);
  return out;
}

async function runTask(input: StartTaskInput, providerOverride: AgentProvider | undefined, started: { taskId?: string; stop?: () => void }): Promise<TaskOutcome> {
  const provider = providerOverride ?? resolveProvider(input.providerKey ?? "demo");
  const db = getDb();
  const settings = operator();
  const venture = repo.getVenture(input.ventureId);
  if (!venture) throw new UserError("Venture not found");
  const role = repo.getRole(input.roleId);
  if (!role || role.venture_id !== venture.id) throw new UserError("Agent role does not belong to this venture");
  const def = roleDef(venture.kind, role.role_key);
  if (!def) throw new UserError("Unknown role");
  const brief = input.brief.trim();
  if (brief.length < 3) throw new UserError("Brief must be at least 3 characters");
  if (provider.kind === "anthropic" && !anthropicEligible(venture.kind, role.role_key))
    throw new UserError("The Anthropic API provider does not support this agent role.");
  if (provider.kind === "anthropic" && input.simulateInvalid) throw new UserError("Simulated invalid output is a demo-provider option only.");

  let project: repo.Project | undefined;
  if (input.projectId) {
    project = repo.getProject(input.projectId);
    if (!project || project.venture_id !== venture.id) throw new UserError("Project does not belong to this venture");
  }
  if (def.needsProject && !project) {
    if (venture.kind === "roblox") project = repo.listProjects(venture.id).find((p) => p.status === "active");
    if (!project) throw new UserError(`${def.name} needs a project. ${venture.kind === "roblox" ? "Start an active game build first." : "Select a project."}`);
  }

  const taskId = newId("tsk");
  started.taskId = taskId;
  // Heartbeat while the agent works, so recovery can tell a slow task from an abandoned one.
  started.stop = keepAlive("tasks", taskId);
  const insert = (status: repo.TaskStatus, error: string | null) => {
    const create = db.transaction(() => {
      if (input.companyPlanItemId) {
        const item = db.prepare("SELECT venture_id, agent_role_id, state FROM plan_items WHERE id = ?").get(input.companyPlanItemId) as
          | { venture_id: string; agent_role_id: string | null; state: string }
          | undefined;
        if (!item || item.venture_id !== venture.id || item.agent_role_id !== role.id || item.state !== "in_progress")
          throw new UserError("The company plan step is no longer available for this task.");
      }
      db.prepare(
        `INSERT INTO tasks (id, venture_id, agent_role_id, project_id, task_type, brief, status, provider, provider_kind, error, revises_proposal_id, created_at, company_plan_item_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(taskId, venture.id, role.id, project?.id ?? null, def.key, brief, status, provider.id, provider.kind, error, input.revisesProposalId ?? null, nowIso(), input.companyPlanItemId ?? null);
      if (input.companyPlanItemId) {
        db.prepare("UPDATE plan_items SET task_id = ?, updated_at = ? WHERE id = ?").run(taskId, nowIso(), input.companyPlanItemId);
      }
    });
    create();
  };

  // Tests still exercise the retired renderers; everywhere else the video concept writer is blocked before any paid call.
  const blocked =
    pauseBlock({ globalPaused: !!settings.global_paused, ventureStatus: venture.status, agentPaused: !!role.paused }) ??
    (process.env.NODE_ENV === "test" ? null : retiredVideoEngineBlock(venture.kind, role.role_key));
  if (blocked) {
    insert("blocked", blocked);
    logEvent(db, { actor: settings.operator_name, ventureId: venture.id, entityType: "task", entityId: taskId, eventType: "task_blocked", summary: `${role.name}: task blocked — ${blocked}`, details: { brief } });
    return { taskId, status: "blocked", message: `Task recorded as blocked: ${blocked}. Resume, then retry it.` };
  }

  insert("queued", null);
  logEvent(db, { actor: input.requestedBy ?? settings.operator_name, ventureId: venture.id, entityType: "task", entityId: taskId, eventType: "task_queued", summary: `${role.name}: "${def.taskLabel}" queued`, details: { brief, provider: provider.id } });
  db.prepare("UPDATE tasks SET status = 'working', started_at = ? WHERE id = ?").run(nowIso(), taskId);

  // Animated film mode: the video concept writer writes a Night Reel 3D film when the studio is connected.
  const film = venture.kind === "video" && role.role_key === "concept_writer" ? filmGuide() : null;
  const filmMode = !!film;
  // Acceptance criteria are fixed before the agent builds anything.
  const criteria = criteriaFor(venture.kind, role.role_key, filmMode);
  db.prepare("UPDATE tasks SET acceptance = ? WHERE id = ?").run(JSON.stringify(criteria), taskId);
  const ctx: AcceptanceContext = { now: nowIso(), projectName: project?.name ?? null, currency: settings.currency, existingProductNames: existingProductNames(venture.id), filmMode };
  // A film attempt includes a stills render (and its narration), so it gets more time.
  const deadline = Date.now() + (filmMode ? Math.max(settings.max_task_seconds, 1800) : settings.max_task_seconds) * 1000;
  let filmSpecFinal: Record<string, unknown> | null = null;
  let filmBlocked: string | null = null;
  const attemptLog: AttemptRecord[] = [];
  const limitations = new Set<string>();
  let spent = 0;
  let costUnknown = false;
  let lastMeta: CallMeta | undefined;
  let accepted: AgentEnvelope | null = null;
  let lastValid: AgentEnvelope | null = null;
  let lastRaw: unknown = null;
  let lastSchemaErrors: string[] | null = null;
  let feedback = input.revisionNote ?? null;

  const saveRecord = (verification: "passed" | "failed" | "blocked") =>
    db
      .prepare("UPDATE tasks SET attempts = ?, attempt_log = ?, limitations = ?, verification = ? WHERE id = ?")
      .run(Math.max(attemptLog.length, 1), JSON.stringify(attemptLog), JSON.stringify([...limitations]), verification, taskId);

  for (let attempt = 1; attempt <= settings.max_task_attempts; attempt++) {
    if (attempt > 1 && Date.now() > deadline) {
      limitations.add(`Stopped after attempt ${attempt - 1}: the ${settings.max_task_seconds}s time limit was reached.`);
      break;
    }
    const remaining = settings.ai_task_cost_limit_usd_micros - spent;
    if (attempt > 1 && provider.kind !== "demo" && (costUnknown || remaining <= 0)) {
      limitations.add(
        costUnknown
          ? `Stopped after attempt ${attempt - 1}: a previous call's cost is unknown, so no further paid attempt was made.`
          : `Stopped after attempt ${attempt - 1}: the per-task model spend limit was used up.`,
      );
      break;
    }
    let result: ProviderResult;
    try {
      result = await provider.run({
        ventureKind: venture.kind,
        ventureName: venture.name,
        roleKey: role.role_key,
        brief,
        now: nowIso(),
        currency: settings.currency,
        companyGoal: { month: settings.reporting_month, monthlyNetProfitTargetMinor: settings.monthly_target_minor, currency: settings.currency },
        project: project ? { id: project.id, name: project.name, details: JSON.parse(project.details) } : null,
        trends: repo
          .listTrends({ kind: venture.kind })
          .filter((t) => t.status !== "dismissed")
          .map((t) => ({ topic: t.topic, source: t.source_name, url: t.source_url, observedAt: t.observed_at, confidence: t.confidence })),
        metrics: repo.listMetrics({ ventureId: venture.id }).map((m) => ({ platform: m.platform, metric: m.metric, value: m.value, periodEnd: m.period_end, provenance: m.provenance })),
        revisionNote: feedback,
        previousOutput: attempt > 1 ? lastRaw : undefined,
        simulateInvalid: input.simulateInvalid,
        film: film ? { guide: film.guide, example: film.example } : undefined,
        // Later attempts may only use what is left of the per-task limit.
        costLimitUsdMicros: remaining,
      });
    } catch (e) {
      const pe = e instanceof ProviderError ? e : null;
      const msg = pe ? pe.message : `Provider error: ${e instanceof Error ? e.message : String(e)}`;
      if (pe?.meta) {
        if (pe.meta.apiCostUsdMicros === null && pe.kind === "failed") costUnknown = true;
        else spent += pe.meta.apiCostUsdMicros ?? 0;
      }
      if (attempt === 1) {
        // Blocked (no call made, e.g. cost limit) or failed (call errored). History is kept either way.
        const status: repo.TaskStatus = pe?.kind === "blocked" ? "blocked" : "failed";
        db.prepare("UPDATE tasks SET status = ?, error = ?, finished_at = ? WHERE id = ?").run(status, msg, nowIso(), taskId);
        saveCallMeta(taskId, pe?.meta);
        attemptLog.push({ attempt, results: [{ id: "provider", description: "The agent produced an output", pass: false, detail: msg }], costUsdMicros: pe?.meta?.apiCostUsdMicros ?? null });
        saveRecord(status === "blocked" ? "blocked" : "failed");
        logEvent(db, {
          actor: role.name,
          ventureId: venture.id,
          entityType: "task",
          entityId: taskId,
          eventType: status === "blocked" ? "provider_call_blocked" : "task_failed",
          summary: `${role.name}: ${status === "blocked" ? "call blocked" : "provider error"} (${provider.id})`,
          details: { error: msg, model: pe?.meta?.model ?? null, apiCostUsdMicros: pe?.meta?.apiCostUsdMicros ?? null, costNote: pe?.meta?.costNote ?? null },
        });
        return { taskId, status, message: msg };
      }
      // Keep the cumulative cost (or "unknown") and the failed attempt on the record.
      if (pe?.meta) saveCallMeta(taskId, { ...pe.meta, apiCostUsdMicros: costUnknown ? null : spent });
      // A call that was sent and failed is an attempt (it may have been billed); a blocked call is not.
      if (pe?.kind !== "blocked") attemptLog.push({ attempt, results: [{ id: "provider", description: "The agent produced an output", pass: false, detail: msg }], costUsdMicros: pe?.meta?.apiCostUsdMicros ?? null });
      limitations.add(`Attempt ${attempt} did not produce output (${msg}); earlier attempts are kept.`);
      break;
    }

    if (result.meta) {
      if (result.meta.apiCostUsdMicros === null) costUnknown = true;
      else spent += result.meta.apiCostUsdMicros;
      lastMeta = { ...result.meta, apiCostUsdMicros: costUnknown ? null : spent };
      saveCallMeta(taskId, lastMeta);
      logEvent(db, {
        actor: role.name,
        ventureId: venture.id,
        entityType: "task",
        entityId: taskId,
        eventType: "provider_call_completed",
        summary: `${role.name}: ${provider.id} responded, attempt ${attempt} (${result.meta.apiCostUsdMicros === null ? "cost unknown" : `est. ${usd(result.meta.apiCostUsdMicros)}`})`,
        // usage is nested so the activity scrubber (which drops "token"-like top-level keys) keeps it
        details: { model: result.meta.model, usage: result.meta.usage, apiCostUsdMicros: result.meta.apiCostUsdMicros, stopReason: result.meta.stopReason ?? null },
      });
    }

    lastRaw = result.output;
    const v = validateAgentOutput(def, result.output);
    let results: CheckResult[];
    if (!v.ok) {
      lastSchemaErrors = v.errors;
      results = [{ id: "schema", description: "Output matches the role's typed schema and allowed actions", pass: false, detail: `${v.errors.length} issue(s): ${v.errors.slice(0, 3).join("; ")}` }];
    } else {
      lastSchemaErrors = null;
      lastValid = v.result;
      const o = checkOutput(venture.kind, role.role_key, v.result, ctx);
      o.limitations.forEach((l) => limitations.add(l));
      results = o.results;
    }
    // Film mode: the spec must actually render. A quick stills pass runs inside the attempt, so a Blender error
    // becomes the next attempt's feedback. A busy studio or missing tool is a blocker, not the agent's fault.
    if (filmMode && v.ok && results.every((r) => r.pass) && process.env.NODE_ENV !== "test") {
      const check = { id: "film_stills", description: "The film renders: one still per shot (stills sheet)" };
      try {
        const spec = finalizeFilmSpec((v.result.body as { filmSpec?: unknown }).filmSpec, taskId, nowIso().slice(0, 10));
        await filmStills(spec);
        filmSpecFinal = spec;
        results.push({ ...check, pass: true, detail: "every shot rendered a still" });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        results.push({ ...check, pass: false, detail: msg.slice(0, 400) });
        if (e instanceof StudioBusyError || e instanceof RenderToolMissingError) {
          filmBlocked = msg;
          attemptLog.push({ attempt, results, costUsdMicros: result.meta ? result.meta.apiCostUsdMicros : 0 });
          break;
        }
      }
    }
    attemptLog.push({ attempt, results, costUsdMicros: result.meta ? result.meta.apiCostUsdMicros : 0 });
    if (v.ok && results.every((r) => r.pass)) {
      accepted = v.result;
      break;
    }
    feedback = [feedbackFor(results), input.revisionNote ? `Operator note: ${input.revisionNote}` : null].filter(Boolean).join("\n");
  }

  const artifactProvenance = provider.mode === "demo" ? "demo" : "live";
  const failedIds = attemptLog.at(-1)?.results.filter((r) => !r.pass).map((r) => r.id) ?? [];
  const artifactId = newId("art");
  let renderedVideo: Awaited<ReturnType<typeof renderVerticalVideo>> | null = null;
  let renderedShopProduct: ReturnType<typeof renderShopProductAssets> | null = null;
  let renderFailureLabel = "video rendering";
  let renderFailure: string | null = null;
  // A missing tool (ffmpeg, PowerShell) is a setup blocker: retrying would only repeat paid calls.
  let renderBlocked = false;
  let renderedFilm: RenderedFilm | null = null;
  if (filmBlocked) {
    renderFailureLabel = "film rendering";
    renderFailure = filmBlocked;
    renderBlocked = true;
  } else if (accepted && filmMode && filmSpecFinal) {
    renderFailureLabel = "film rendering";
    try {
      renderedFilm = await renderFilm(taskId, filmSpecFinal);
      renderedVideo = renderedFilm;
    } catch (e) {
      renderFailure = e instanceof Error ? e.message : String(e);
      renderBlocked = e instanceof RenderToolMissingError || e instanceof StudioBusyError;
    }
  } else if (accepted && !filmMode && venture.kind === "video" && role.role_key === "concept_writer" && process.env.NODE_ENV !== "test") {
    try {
      renderedVideo = await renderVerticalVideo(taskId, accepted.body as import("./videoRenderer").VideoConcept, { runner: input.renderRunner });
    } catch (e) {
      renderFailure = e instanceof Error ? e.message : String(e);
      renderBlocked = e instanceof RenderToolMissingError;
    }
  }
  if (accepted && venture.kind === "shop" && role.role_key === "product_designer" && process.env.NODE_ENV !== "test") {
    try {
      renderedShopProduct = renderShopProductAssets(taskId, accepted.body as import("./shopProductRenderer").ShopProductConcept);
    } catch (e) {
      renderFailureLabel = "product artwork rendering";
      renderFailure = e instanceof Error ? e.message : String(e);
    }
  }
  return db.transaction((): TaskOutcome => {
    if (!accepted && lastSchemaErrors) {
      db.prepare(
        `INSERT INTO artifacts (id, task_id, venture_id, project_id, kind, title, content, valid, validation_errors, provenance, created_at)
         VALUES (?, ?, ?, ?, 'invalid_output', ?, ?, 0, ?, ?, ?)`,
      ).run(artifactId, taskId, venture.id, project?.id ?? null, `Invalid output from ${role.name}`, JSON.stringify(lastRaw ?? null), JSON.stringify(lastSchemaErrors), artifactProvenance, nowIso());
      db.prepare("UPDATE tasks SET status = 'failed', error = ?, finished_at = ? WHERE id = ?").run(
        `Agent output failed validation (${lastSchemaErrors.length} issue(s)) after ${attemptLog.length} attempt(s); needs review`,
        nowIso(),
        taskId,
      );
      saveRecord("failed");
      logEvent(db, { actor: role.name, ventureId: venture.id, entityType: "task", entityId: taskId, eventType: "task_output_invalid", summary: `${role.name}: output rejected by validation after ${attemptLog.length} attempt(s) — needs review`, details: { errors: lastSchemaErrors.slice(0, 10) } });
      return { taskId, status: "failed", message: "Agent output failed validation. It was not accepted; see the task for details." };
    }
    const r = (accepted ?? lastValid)!;
    db.prepare(
      `INSERT INTO artifacts (id, task_id, venture_id, project_id, kind, title, content, valid, validation_errors, provenance, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, NULL, ?, ?)`,
    ).run(artifactId, taskId, venture.id, project?.id ?? null, r.kind, r.title, JSON.stringify({ summary: r.summary, body: r.body }), artifactProvenance, nowIso());
    logEvent(db, { actor: role.name, ventureId: venture.id, entityType: "artifact", entityId: artifactId, eventType: "artifact_created", summary: `${role.name} produced ${r.kind}: ${r.title}`, details: { taskId } });

    if (renderFailure) {
      const msg = renderBlocked
        ? `The agent output passed checks, but ${renderFailureLabel} cannot run on this machine: ${renderFailure} Install the tool (or set FFMPEG_PATH, FFPROBE_PATH or VENTUREOS_POWERSHELL_PATH), then retry this task.`
        : `The agent output passed checks but ${renderFailureLabel} failed: ${renderFailure}`;
      const failStatus: repo.TaskStatus = renderBlocked ? "blocked" : "failed";
      db.prepare("UPDATE tasks SET status = ?, error = ?, finished_at = ? WHERE id = ?").run(failStatus, msg, nowIso(), taskId);
      saveRecord(renderBlocked ? "blocked" : "failed");
      if (venture.kind === "video") db.prepare("UPDATE integrations SET status = 'error', last_checked_at = ?, check_message = ? WHERE key = 'video_render'").run(nowIso(), renderFailure.slice(0, 500));
      logEvent(db, { actor: venture.kind === "video" ? "Local video renderer" : "Local product art renderer", ventureId: venture.id, entityType: "task", entityId: taskId, eventType: "asset_render_failed", summary: `${role.name}: ${renderFailureLabel} failed; the company loop will retry with this error as feedback`, details: { error: renderFailure.slice(0, 500) } });
      return { taskId, status: failStatus, message: msg };
    }

    if (renderedVideo) {
      const mediaId = newId("med");
      db.prepare(
        `INSERT INTO media_assets (id, task_id, artifact_id, venture_id, file_path, sha256, mime_type, byte_size, duration_seconds, width, height, audio_codec, video_codec, created_at, stills_path, contact_path, engine)
         VALUES (?, ?, ?, ?, ?, ?, 'video/mp4', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(mediaId, taskId, artifactId, venture.id, renderedVideo.filePath, renderedVideo.sha256, renderedVideo.bytes, renderedVideo.durationSeconds, renderedVideo.width, renderedVideo.height, renderedVideo.audioCodec, renderedVideo.videoCodec, nowIso(), renderedFilm?.stillsPath ?? null, renderedFilm?.contactPath ?? null, renderedFilm ? "reel3d" : "slides");
      db.prepare("UPDATE integrations SET status = 'connected', last_checked_at = ?, check_message = ? WHERE key = 'video_render'").run(
        nowIso(),
        `Rendered and verified ${renderedVideo.width}×${renderedVideo.height} MP4 with ${renderedVideo.audioCodec} narration (${renderedVideo.durationSeconds.toFixed(1)}s).`,
      );
      logEvent(db, { actor: "Local video renderer", ventureId: venture.id, entityType: "media", entityId: mediaId, eventType: "video_rendered", summary: `Created narrated vertical MP4: ${r.title}`, details: { taskId, artifactId, sha256: renderedVideo.sha256, bytes: renderedVideo.bytes, durationSeconds: renderedVideo.durationSeconds, width: renderedVideo.width, height: renderedVideo.height } });
    }

    if (renderedShopProduct) {
      const productAssetId = newId("pas");
      db.prepare(
        `INSERT INTO product_assets (id, task_id, artifact_id, venture_id, design_path, preview_path, sha256, byte_size, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(productAssetId, taskId, artifactId, venture.id, renderedShopProduct.designPath, renderedShopProduct.previewPath, renderedShopProduct.sha256, renderedShopProduct.byteSize, nowIso());
      logEvent(db, { actor: "Local product art renderer", ventureId: venture.id, entityType: "product_asset", entityId: productAssetId, eventType: "product_artwork_rendered", summary: `Created vector print art and an illustrative product preview for ${r.title}`, details: { taskId, artifactId, sha256: renderedShopProduct.sha256, byteSize: renderedShopProduct.byteSize } });
    }

    if (!accepted) {
      // Valid shape but the work does not meet its acceptance criteria: never sent for approval.
      const msg = `Acceptance checks failed after ${attemptLog.length} attempt(s): ${failedIds.join(", ")}. Not sent for approval; needs attention.`;
      db.prepare("UPDATE tasks SET status = 'failed', error = ?, finished_at = ? WHERE id = ?").run(msg, nowIso(), taskId);
      saveRecord("failed");
      logEvent(db, { actor: role.name, ventureId: venture.id, entityType: "task", entityId: taskId, eventType: "task_acceptance_failed", summary: `${role.name}: acceptance checks failed (${failedIds.join(", ")})`, details: { attempts: attemptLog.length } });
      return { taskId, status: "failed", message: msg };
    }
    saveRecord("passed");
    const tries = attemptLog.length > 1 ? ` after ${attemptLog.length} attempts` : "";

    if (!r.proposedAction) {
      db.prepare("UPDATE tasks SET status = 'completed', finished_at = ? WHERE id = ?").run(nowIso(), taskId);
      logEvent(db, { actor: role.name, ventureId: venture.id, entityType: "task", entityId: taskId, eventType: "task_completed", summary: `${role.name}: task completed; acceptance checks passed${tries}` });
      return { taskId, status: "completed", message: `${role.name} produced a result (${r.kind}); all acceptance checks passed${tries}.` };
    }

    const a = bindEvidence(bindBuild(r.proposedAction, venture.id), renderedVideo?.sha256 ?? null, renderedShopProduct?.sha256 ?? null, renderedFilm ? { pipelineTest: provider.kind === "demo" } : null);
    const proposalId = newId("prp");
    const hash = actionHash({ proposalId, ventureId: venture.id, actionType: a.actionType, expectedCostMinor: a.expectedCostMinor, currency: settings.currency, payload: a.payload });
    db.prepare(
      `INSERT INTO proposals (id, venture_id, agent_role_id, task_id, artifact_id, project_id, action_type, title, scope, payload, payload_hash,
         expected_cost_minor, currency, status, supersedes_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
    ).run(proposalId, venture.id, role.id, taskId, artifactId, project?.id ?? null, a.actionType, a.title, a.scope, JSON.stringify(a.payload), hash, a.expectedCostMinor, settings.currency, input.revisesProposalId ?? null, nowIso(), nowIso());
    if (input.revisesProposalId) {
      db.prepare("UPDATE proposals SET status = 'superseded', updated_at = ? WHERE id = ? AND status = 'changes_requested'").run(nowIso(), input.revisesProposalId);
      logEvent(db, { actor: role.name, ventureId: venture.id, entityType: "proposal", entityId: input.revisesProposalId, eventType: "proposal_superseded", summary: `Proposal superseded by revised proposal`, details: { newProposalId: proposalId } });
    }
    db.prepare("UPDATE tasks SET status = 'awaiting_review', finished_at = ? WHERE id = ?").run(nowIso(), taskId);
    logEvent(db, { actor: role.name, ventureId: venture.id, entityType: "proposal", entityId: proposalId, eventType: "proposal_created", summary: `Approval requested: ${a.title}`, details: { actionType: a.actionType, expectedCostMinor: a.expectedCostMinor } });
    return { taskId, status: "awaiting_review", proposalId, message: `${role.name} proposed an external action; acceptance checks passed${tries}. It is waiting in the approval inbox.` };
  })();
}

/**
 * A game update proposal is bound to the newest passed build (sha256 in the payload, so it is part of the
 * approval hash). Without a passed build the proposal stays unbound and can only run as a simulation.
 */
function bindBuild<T extends { actionType: string; scope: string; payload: Record<string, unknown> }>(a: T, ventureId: string): T {
  if (a.actionType !== "publish_game_update") return a;
  // Only VentureOS binds a build; a hash supplied by the agent is dropped.
  const { buildSha256: _agentHash, ...payload } = a.payload;
  void _agentHash;
  a = { ...a, payload };
  const build = repo.listRobloxBuilds(ventureId).find((b) => b.status === "passed" && b.output_sha256);
  if (!build) return { ...a, scope: `${a.scope} Not bound to a build: no passed build exists yet, so this cannot be published live.` };
  return {
    ...a,
    scope: `${a.scope} Bound to build ${build.output_sha256!.slice(0, 12)} (${build.created_at.slice(0, 16).replace("T", " ")} UTC).`,
    payload: { ...a.payload, buildSha256: build.output_sha256 },
  };
}

/**
 * Launch proposals carry a fingerprint of the exact video or artwork the operator reviews, so approval covers that
 * file and nothing else. Only VentureOS sets these; values supplied by the agent are dropped.
 */
function bindEvidence<T extends { scope: string; payload: Record<string, unknown> }>(
  a: T,
  videoSha256: string | null,
  artworkSha256: string | null,
  film: { pipelineTest: boolean } | null = null,
): T {
  const { mediaSha256: _m, artworkSha256: _a, syntheticMedia: _s, pipelineTest: _p, ...payload } = a.payload;
  void _m;
  void _a;
  void _s;
  void _p;
  const notes: string[] = [];
  if (film) {
    // Animated films are AI-generated: always disclosed to the platform as altered/synthetic content.
    payload.syntheticMedia = true;
    notes.push("Disclosed as AI-generated (altered or synthetic content).");
    if (film.pipelineTest) {
      payload.pipelineTest = true;
      notes.push("PIPELINE TEST: the free demo agent re-used the studio's example film, so this can never be uploaded.");
    }
  }
  if (videoSha256) {
    payload.mediaSha256 = videoSha256;
    notes.push(`Bound to video ${videoSha256.slice(0, 12)}.`);
  }
  if (artworkSha256) {
    payload.artworkSha256 = artworkSha256;
    notes.push(`Bound to artwork ${artworkSha256.slice(0, 12)}.`);
  }
  return { ...a, payload, scope: notes.length ? `${a.scope} ${notes.join(" ")}` : a.scope };
}

/** Why the reviewed file no longer matches the approval, or null when it still does. */
export function evidenceProblem(taskId: string, payload: Record<string, unknown>): string | null {
  if (typeof payload.mediaSha256 === "string") {
    const m = repo.mediaForTask(taskId).find((x) => x.sha256 === payload.mediaSha256);
    if (!m || !fs.existsSync(m.file_path) || sha256File(m.file_path) !== m.sha256)
      return "The video you approved is missing or has changed since you reviewed it. Render it again and approve the new version.";
  }
  if (typeof payload.artworkSha256 === "string") {
    const asset = repo.productAssetForTask(taskId);
    if (!asset || asset.sha256 !== payload.artworkSha256 || !fs.existsSync(asset.design_path))
      return "The artwork you approved is missing or has changed since you reviewed it. Render it again and approve the new version.";
  }
  return null;
}

/** Re-run a blocked or failed task as a new task (history is kept). */
export async function retryTask(taskId: string): Promise<TaskOutcome> {
  const t = repo.getTask(taskId);
  if (!t) throw new UserError("Task not found");
  if (t.status !== "blocked" && t.status !== "failed") throw new UserError("Only blocked or failed tasks can be retried");
  logEvent(getDb(), { actor: operator().operator_name, ventureId: t.venture_id, entityType: "task", entityId: t.id, eventType: "task_retry_requested", summary: "Operator retried task" });
  return startTask({ ventureId: t.venture_id, roleId: t.agent_role_id, projectId: t.project_id, brief: t.brief, providerKey: t.provider_kind });
}

// ---- Approvals -----------------------------------------------------------

export function decideProposal(
  proposalId: string,
  decision: "approved" | "rejected" | "changes_requested",
  reason: string | null,
  source: "operator" | "autopilot" = "operator",
): void {
  const db = getDb();
  const s = operator();
  const p = repo.getProposal(proposalId);
  if (!p) throw new UserError("Proposal not found");
  if (source === "autopilot") {
    if (decision !== "approved" || UPLOAD_ACTIONS.has(p.action_type as keyof typeof ACTION_TYPES) || !AUTOPILOT_ACTIONS.has(p.action_type as keyof typeof ACTION_TYPES))
      throw new UserError("This action is outside VentureOS autopilot authority and must stay in the upload handoff.");
    const block = autopilotBlock(p.id);
    if (block) throw new UserError(block);
  }
  const renewal = p.status === "approved" && decision === "approved" && approvalRenewable(p.id);
  // An approved action that never ran can still be withdrawn; once an approval was used, the outcome is history.
  const withdrawal = source === "operator" && p.status === "approved" && decision === "rejected" && !repo.approvalsFor(p.id).some((a) => a.used_at !== null);
  if (p.status !== "pending" && !renewal && !withdrawal)
    throw new UserError(`Proposal is ${p.status}; only pending proposals (or approved ones whose unused approval expired) can be decided`);
  const why = reason?.trim() || null;
  if (decision !== "approved" && (!why || why.length < 3)) throw new UserError("A reason is required to reject or request changes");
  db.transaction(() => {
    const decidedAt = nowIso();
    db.prepare(
      `INSERT INTO approvals (id, proposal_id, decision, operator_id, reason, payload_hash, decided_at, decision_source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(newId("apr"), p.id, decision, s.operator_id, why, p.payload_hash, decidedAt, source);
    db.prepare("UPDATE proposals SET status = ?, updated_at = ? WHERE id = ?").run(decision, nowIso(), p.id);
    db.prepare("UPDATE tasks SET status = 'completed' WHERE id = ? AND status = 'awaiting_review'").run(p.task_id);
    const verb = renewal ? "Renewed expired approval for" : withdrawal ? "Withdrew approval (never ran) for" : { approved: "Approved", rejected: "Rejected", changes_requested: "Requested changes on" }[decision];
    logEvent(db, { actor: source === "autopilot" ? "VentureOS autopilot" : s.operator_name, ventureId: p.venture_id, entityType: "proposal", entityId: p.id, eventType: source === "autopilot" ? "proposal_auto_approved" : `proposal_${decision}`, summary: `${verb}: ${p.title}`, details: { reason: why, scope: p.scope, decisionSource: source } });
  })();
}

export const AUTOPILOT_HELD =
  "Held for your approval: this would act on a live platform or spend money. Autopilot does that only after you turn on \"Autopilot may run live and paid actions\" in Settings.";

/** Tell the company loop whether a proposal is executable under the narrow autonomous policy. */
export function autopilotBlock(proposalId: string): string | null {
  const p = repo.getProposal(proposalId);
  if (!p) return "Proposal not found.";
  const action = p.action_type as keyof typeof ACTION_TYPES;
  if (UPLOAD_ACTIONS.has(action)) return "This action is held for the final upload handoff.";
  if (!AUTOPILOT_ACTIONS.has(action)) return "This action is outside the current autonomous execution policy.";
  // Standing rule: a human approves anything that reaches a real platform or spends money, unless the operator opted in.
  const reachesPlatform = adapterFor(p.action_type, JSON.parse(p.payload) as Record<string, unknown>)?.mode === "live";
  const spends = p.expected_cost_minor === null || p.expected_cost_minor > 0;
  if ((reachesPlatform || spends) && !repo.getSettings().autopilot_live_actions) return AUTOPILOT_HELD;
  if (p.action_type === "spend_money" || p.action_type === "promote_purchase") {
    const ventureCap = repo.getSpendCap(p.venture_id);
    if (repo.getSettings().global_monthly_spend_cap_minor === null || ventureCap?.monthly_cap_minor == null)
      return "Set both a company monthly spend cap and a venture monthly spend cap before VentureOS can spend autonomously.";
    if (p.expected_cost_minor === null) return "The proposed spend has no known cost, so VentureOS will not execute it.";
    const settings = repo.getSettings();
    if (ventureCap.currency !== p.currency && p.expected_cost_minor > 0) return `The venture cap is in ${ventureCap.currency}, not ${p.currency}.`;
    if (settings.currency !== p.currency && p.expected_cost_minor > 0) return `The company cap is in ${settings.currency}, not ${p.currency}.`;
    const ventureBlock = spendCapBlock({
      actionType: p.action_type,
      expectedCostMinor: p.expected_cost_minor,
      capMinor: ventureCap.monthly_cap_minor,
      spentThisMonthMinor: monthSpend(p.venture_id, settings.reporting_month, p.currency),
    });
    if (ventureBlock) return ventureBlock;
    const companyBlock = spendCapBlock({
      actionType: p.action_type,
      expectedCostMinor: p.expected_cost_minor,
      capMinor: settings.global_monthly_spend_cap_minor,
      spentThisMonthMinor: monthSpend(undefined, settings.reporting_month, p.currency),
      scope: "company-wide monthly spend cap",
    });
    if (companyBlock) return companyBlock;
  }
  return null;
}

/** An approved proposal may be re-approved only if every approval is unused and expired (nothing has run). */
export function approvalRenewable(proposalId: string): boolean {
  const s = operator();
  const approved = repo.approvalsFor(proposalId).filter((a) => a.decision === "approved");
  return approved.length > 0 && approved.every((a) => a.used_at === null && approvalExpired(a, { now: now(), ttlHours: s.approval_ttl_hours }));
}

export async function requestRevision(proposalId: string): Promise<TaskOutcome> {
  const p = repo.getProposal(proposalId);
  if (!p) throw new UserError("Proposal not found");
  if (p.status !== "changes_requested") throw new UserError("Revisions can only be requested after 'request changes'");
  const t = repo.getTask(p.task_id)!;
  const note = repo.approvalsFor(p.id).filter((a) => a.decision === "changes_requested").at(-1)?.reason ?? null;
  return startTask({ ventureId: p.venture_id, roleId: p.agent_role_id, projectId: p.project_id, brief: t.brief, revisesProposalId: p.id, revisionNote: note, providerKey: t.provider_kind });
}

/** Month-to-date spend (ads + other expenses) for the spend-cap check; null if any unknown. All ventures if no id. */
function monthSpend(ventureId: string | undefined, month: string, currency: string): number | null {
  const rows = repo.listEntries({ month, ventureId }).filter((e) => (e.type === "ad_spend" || e.type === "other_expense") && e.currency === currency);
  if (rows.some((r) => r.amount_minor === null)) return null;
  return rows.reduce((s, r) => s + (r.amount_minor ?? 0), 0);
}

export async function executeProposal(proposalId: string): Promise<string> {
  const db = getDb();
  const s = operator();
  const p = repo.getProposal(proposalId);
  if (!p) throw new UserError("Proposal not found");
  const venture = repo.getVenture(p.venture_id)!;
  const role = repo.getRole(p.agent_role_id)!;
  const fail = (reason: string): never => {
    logEvent(db, { actor: s.operator_name, ventureId: p.venture_id, entityType: "proposal", entityId: p.id, eventType: "execution_blocked", summary: `Execution blocked: ${p.title} — ${reason}` });
    throw new UserError(reason);
  };
  if (p.status !== "approved") fail(`Proposal is ${p.status}; only approved proposals can run`);
  const paused = pauseBlock({ globalPaused: !!s.global_paused, ventureStatus: venture.status, agentPaused: !!role.paused });
  if (paused) fail(paused);
  if (p.action_type === "create_listing" || p.action_type === "edit_listing") {
    const proj = p.project_id ? repo.getProject(p.project_id) : undefined;
    if (!proj || proj.ip_review !== "completed") fail("Trademark/copyright review is unresolved. A human must complete IP review first.");
  }
  const cap = repo.getSpendCap(p.venture_id);
  if (cap && cap.monthly_cap_minor !== null && cap.currency !== p.currency && (p.expected_cost_minor ?? 1) > 0)
    fail(`Spend cap is set in ${cap.currency} but this action is in ${p.currency}; update the cap first (no conversion is applied).`);
  const capMinor = cap?.monthly_cap_minor ?? null;
  const capBlock = spendCapBlock({ actionType: p.action_type, expectedCostMinor: p.expected_cost_minor, capMinor, spentThisMonthMinor: monthSpend(p.venture_id, s.reporting_month, p.currency) });
  if (capBlock) fail(capBlock);
  if (s.global_monthly_spend_cap_minor !== null && p.currency !== s.currency && (p.expected_cost_minor ?? 1) > 0)
    fail(`The company spend cap is in ${s.currency} but this action is in ${p.currency}; no conversion is applied.`);
  const globalBlock = spendCapBlock({
    actionType: p.action_type,
    expectedCostMinor: p.expected_cost_minor,
    capMinor: s.global_monthly_spend_cap_minor,
    spentThisMonthMinor: monthSpend(undefined, s.reporting_month, p.currency),
    scope: "company-wide monthly spend cap",
  });
  if (globalBlock) fail(globalBlock);
  const policy = { now: now(), ttlHours: s.approval_ttl_hours };
  const approvalsNow = repo.approvalsFor(p.id);
  if (!approvalsNow.some((a) => a.decision === "approved" && a.used_at !== null) && approvalsNow.filter((a) => a.decision === "approved").every((a) => approvalExpired(a, policy)))
    fail(`The approval expired (approvals are valid for ${s.approval_ttl_hours} hours). Re-approve the exact action to run it.`);
  const payload = JSON.parse(p.payload) as Record<string, unknown>;
  const adapter = adapterFor(p.action_type, payload);
  if (!adapter) fail(`No adapter for ${p.action_type}`);

  // Publish actions carry the build file; the payload's buildSha256 (hashed into the approval) must match it.
  const build = typeof payload.buildSha256 === "string" ? repo.listRobloxBuilds(p.venture_id).find((b) => b.output_sha256 === payload.buildSha256) : undefined;
  // Never change the live experience with a build whose required checks are not all verified.
  if (p.action_type === "publish_game_update" && adapter!.mode === "live" && build?.status !== "passed")
    fail(`The bound build is ${build ? build.status : "missing"}. A live publish needs a build whose required checks all passed, including the isolated-experience tests.`);
  // The approval covers the exact file the operator reviewed.
  const evidence = evidenceProblem(p.task_id, payload);
  if (evidence) fail(evidence);
  // A post uploads the exact rendered video bound by mediaSha256.
  const media = typeof payload.mediaSha256 === "string" ? repo.mediaForTask(p.task_id).find((m) => m.sha256 === payload.mediaSha256) : undefined;
  const req = { proposalId: p.id, ventureId: p.venture_id, actionType: p.action_type, expectedCostMinor: p.expected_cost_minor, currency: p.currency, payload, artifactPath: build?.output_path ?? media?.file_path ?? undefined };
  let outcome;
  let liveApprovalReserved = false;
  try {
    outcome = await executeWithApproval(adapter!, req, repo.approvalsFor(p.id), adapter!.mode === "live" ? (approvalId) => {
      db.transaction(() => {
        if (repo.getProposal(p.id)?.status !== "approved") throw new UserError("Proposal is no longer approved.");
        const used = db.prepare("UPDATE approvals SET used_at = ? WHERE id = ? AND proposal_id = ? AND used_at IS NULL AND decision = 'approved' AND payload_hash = ?")
          .run(nowIso(), approvalId, p.id, p.payload_hash);
        if (used.changes !== 1) throw new ApprovalRequiredError("No matching, unused, unexpired approval for this exact action.");
        db.prepare("UPDATE proposals SET execution_result = ?, updated_at = ? WHERE id = ?")
          .run("LIVE ACTION RESERVED — request in progress. If the connection drops, the outcome may be unknown; this approval cannot be retried automatically.", nowIso(), p.id);
        liveApprovalReserved = true;
      })();
    } : undefined, policy);
  } catch (e) {
    if (e instanceof ApprovalRequiredError) fail(e.message);
    const msg = e instanceof Error ? e.message : String(e);
    const result = liveApprovalReserved
      ? (e as { outcomeUnknown?: unknown }).outcomeUnknown === false
        ? `${msg} The platform rejected the request, so nothing was created. This single-use approval is consumed; make a new proposal after correcting it.`
        : `${msg} No automatic retry was made. The outcome could be uncertain if the platform received the request before the connection failed.`
      : msg;
    if (liveApprovalReserved) db.prepare("UPDATE proposals SET execution_result = ?, updated_at = ? WHERE id = ?").run(result, nowIso(), p.id);
    logEvent(db, { actor: adapter!.name, ventureId: p.venture_id, entityType: "proposal", entityId: p.id, eventType: "external_action_failed", summary: `External action failed: ${p.title}`, details: { error: result } });
    throw new UserError(`External action failed: ${msg}`);
  }
  // shortcut: demo adapters are synchronous and side-effect free, so marking the approval used after
  // perform() is safe. A live adapter must reserve the approval (in-progress state) before calling out.
  db.transaction(() => {
    if (!liveApprovalReserved) {
      const used = db.prepare("UPDATE approvals SET used_at = ? WHERE id = ? AND used_at IS NULL").run(nowIso(), outcome.approvalId);
      if (used.changes !== 1) throw new UserError("Approval was already used");
    }
    db.prepare("UPDATE proposals SET status = 'executed', execution_mode = ?, execution_result = ?, external_ref = ?, executed_at = ?, updated_at = ? WHERE id = ?").run(outcome.mode, outcome.message, outcome.externalRef ?? null, nowIso(), nowIso(), p.id);
    logEvent(db, {
      actor: adapter!.name,
      ventureId: p.venture_id,
      entityType: "proposal",
      entityId: p.id,
      eventType: outcome.mode === "live" ? "external_action_live" : "external_action_simulated",
      summary: `${outcome.mode === "live" ? "LIVE" : "SIMULATED"}: ${ACTION_TYPES[p.action_type as keyof typeof ACTION_TYPES] ?? p.action_type} — ${p.title}`,
      details: { approvalId: outcome.approvalId, message: outcome.message, externalRef: outcome.externalRef ?? null },
    });
  })();
  return outcome.message;
}

/**
 * After an approved action ran, check the result on the platform where a read API exists. Never re-sends anything.
 * simulated = nothing to check; verified = the platform shows exactly the approved result; failed = it does not;
 * unverified = no way to check (missing read permission or no read API).
 */
export async function verifyOutcome(proposalId: string, fetchImpl: typeof fetch = fetch): Promise<{ state: NonNullable<repo.Proposal["outcome_verification"]>; detail: string }> {
  const p = repo.getProposal(proposalId);
  if (!p || p.status !== "executed") throw new UserError("Only executed proposals can be verified");
  let state: NonNullable<repo.Proposal["outcome_verification"]>;
  let detail: string;
  if (p.execution_mode !== "live") {
    state = "simulated";
    detail = "Simulated outcome: no platform action happened, so there is nothing to verify.";
  } else if (p.action_type === "schedule_post" && JSON.parse(p.payload).platform === "youtube") {
    const payload = JSON.parse(p.payload) as { videoTitle?: string; scheduledFor?: string };
    if (!p.external_ref) {
      state = "unverified";
      detail = "YouTube returned no video ID, so the upload cannot be checked; look in YouTube Studio.";
    } else {
      const r = await getYouTubeVideo(p.external_ref, undefined, fetchImpl);
      if (!r.ok) {
        state = "unverified";
        detail = `Could not read the video back (${r.detail}); the sign-in needs the youtube.readonly scope.`;
      } else if (!r.video) {
        state = "failed";
        detail = `YouTube has no video ${p.external_ref} on this channel.`;
      } else {
        // Compare to the second: YouTube may drop milliseconds.
        const sec = (iso: string | null | undefined) => (iso ? Math.floor(Date.parse(iso) / 1000) : null);
        const sameTime = sec(payload.scheduledFor) !== null && sec(payload.scheduledFor) === sec(r.video.publishAt);
        const ok = r.video.title === (payload.videoTitle ?? "").replace(/[<>]/g, "").trim() && r.video.privacyStatus === "private" && sameTime;
        state = ok ? "verified" : "failed";
        detail = ok
          ? `YouTube shows "${r.video.title}" uploaded and scheduled to publish at ${r.video.publishAt}${r.video.uploadStatus ? ` (upload ${r.video.uploadStatus})` : ""}. Verified as scheduled; confirm it is public after that time.`
          : `YouTube shows "${r.video.title}", ${r.video.privacyStatus ?? "unknown"}, publishing at ${r.video.publishAt ?? "no scheduled time"}; this differs from the approved post.`;
      }
    }
  } else if (p.action_type === "enable_purchase") {
    const payload = JSON.parse(p.payload) as { itemName?: string; priceRobux?: number };
    const kind = purchaseKind(payload);
    const noun = kind === "game_pass" ? "game pass" : "developer product";
    const r = await listRobloxPurchases(kind, robloxConfig(), fetchImpl);
    if (!r.ok) {
      state = "unverified";
      detail = `Could not list ${noun}s (${r.detail}); the key needs ${kind === "game_pass" ? "game-pass:read" : "developer-product:read"} to verify.`;
    } else {
      const found = r.products.find((x) => x.productId === p.external_ref);
      if (!found) {
        state = r.complete ? "failed" : "unverified";
        detail = r.complete ? `The ${noun} ${p.external_ref ?? "(no ID)"} was not found in the universe.` : `The ${noun} is not in the first pages listed; not checked further.`;
      } else {
        const nameOk = found.name === payload.itemName;
        const priceOk = found.priceRobux === null || found.priceRobux === payload.priceRobux;
        state = nameOk && priceOk && found.isForSale !== false ? "verified" : "failed";
        detail = `Roblox shows ${noun} ${found.productId} “${found.name}” at ${found.priceRobux ?? "unknown"} Robux, ${found.isForSale === false ? "not for sale" : "for sale"}${state === "failed" ? "; this differs from the approved action" : ""}.`;
      }
    }
  } else {
    state = "unverified";
    detail = "No read API is used to confirm this live action; check it on the platform.";
  }
  getDb().prepare("UPDATE proposals SET outcome_verification = ?, outcome_check = ?, updated_at = ? WHERE id = ?").run(state, detail, nowIso(), p.id);
  logEvent(getDb(), { actor: "VentureOS (read-only check)", ventureId: p.venture_id, entityType: "proposal", entityId: p.id, eventType: `outcome_${state}`, summary: `Outcome ${state}: ${p.title}`.slice(0, 300), details: { detail } });
  return { state, detail };
}

/**
 * Read-only outcome check for a live Roblox product request whose result is unknown (e.g. timeout).
 * Never re-sends the request. If a product with the approved name exists, the proposal is recorded as executed.
 */
export async function reconcileRobloxProduct(proposalId: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const db = getDb();
  const s = operator();
  const p = repo.getProposal(proposalId);
  if (!p) throw new UserError("Proposal not found");
  if (p.action_type !== "enable_purchase" || p.status !== "approved") throw new UserError("Only approved purchase proposals with an unknown outcome can be checked.");
  if (!repo.approvalsFor(p.id).some((a) => a.decision === "approved" && a.used_at !== null))
    throw new UserError("Nothing was sent for this proposal yet; there is no outcome to check.");
  const config = robloxConfig();
  if (!config.configured) throw new UserError("Roblox is not configured, so the outcome cannot be checked.");
  const payload = JSON.parse(p.payload) as { itemName?: unknown; priceRobux?: unknown };
  const name = String(payload.itemName ?? "");
  // Game pass IDs and developer product IDs are separate namespaces: only compare like with like.
  const kind = purchaseKind(payload);
  const noun = kind === "game_pass" ? "game pass" : "developer product";
  const sentAt = repo.approvalsFor(p.id).find((a) => a.decision === "approved" && a.used_at)?.used_at ?? null;
  // Product IDs already attributed to other proposals (structured ref or the older message format).
  const claimed = new Set(
    repo
      .listProposals({ actionType: "enable_purchase" })
      .filter((x) => x.id !== p.id && x.execution_mode === "live" && purchaseKind(JSON.parse(x.payload)) === kind)
      .map((x) => x.external_ref ?? /product ID (\d+)/.exec(x.execution_result ?? "")?.[1])
      .filter((x): x is string => !!x),
  );
  const r = await listRobloxPurchases(kind, config, fetchImpl);
  if (!r.ok) {
    logEvent(db, { actor: s.operator_name, ventureId: p.venture_id, entityType: "proposal", entityId: p.id, eventType: "outcome_check_failed", summary: `Outcome check failed: ${r.detail}` });
    throw new UserError(`Could not list ${noun}s (${r.detail}). A key with ${kind === "game_pass" ? "game-pass:read" : "developer-product:read"} is needed for this check.`);
  }
  const sameName = r.products.filter((x) => x.name === name);
  const attributable = sameName.filter((x) => {
    if (claimed.has(x.productId)) return false;
    if (x.priceRobux !== null && x.priceRobux !== payload.priceRobux) return false;
    // Created before the request was sent: cannot be this request's product (1 min clock slack).
    if (x.createdTimestamp && sentAt && Date.parse(x.createdTimestamp) < Date.parse(sentAt) - 60_000) return false;
    return true;
  });
  if (sameName.length && attributable.length !== 1) {
    const msg = `Found ${sameName.length} ${noun}(s) named "${name}", but ${attributable.length === 0 ? "none can be attributed to this request (already linked to another proposal, different price, or created earlier)" : "more than one could match"}. Outcome still unverified; nothing was re-sent. Check Creator Hub.`;
    db.prepare("UPDATE proposals SET execution_result = ?, updated_at = ? WHERE id = ?").run(msg, nowIso(), p.id);
    logEvent(db, { actor: "Roblox Open Cloud (read-only)", ventureId: p.venture_id, entityType: "proposal", entityId: p.id, eventType: "outcome_checked", summary: `Outcome check: cannot attribute "${name}"` });
    return msg;
  }
  const match = attributable[0];
  if (!match) {
    const msg = `No ${noun} named "${name}" found at ${nowIso().slice(0, 16)} UTC${r.complete ? "" : " (first pages only)"}. The request most likely did not create one; nothing was re-sent. Make a new proposal if you still want it.`;
    db.prepare("UPDATE proposals SET execution_result = ?, updated_at = ? WHERE id = ?").run(msg, nowIso(), p.id);
    logEvent(db, { actor: "Roblox Open Cloud (read-only)", ventureId: p.venture_id, entityType: "proposal", entityId: p.id, eventType: "outcome_checked", summary: `Outcome check: no product named "${name}"` });
    return msg;
  }
  const msg = `Verified on Roblox after an unknown outcome: ${noun} “${match.name}” exists (${kind === "game_pass" ? "game pass ID" : "product ID"} ${match.productId}${match.priceRobux !== null ? `, ${match.priceRobux} Robux` : ""}).`;
  db.transaction(() => {
    db.prepare("UPDATE proposals SET status = 'executed', execution_mode = 'live', execution_result = ?, external_ref = ?, outcome_verification = 'verified', outcome_check = ?, executed_at = ?, updated_at = ? WHERE id = ?").run(msg, match.productId, msg, nowIso(), nowIso(), p.id);
    logEvent(db, { actor: "Roblox Open Cloud (read-only)", ventureId: p.venture_id, entityType: "proposal", entityId: p.id, eventType: "external_action_live", summary: `LIVE (verified): ${p.title}`, details: { externalRef: match.productId } });
  })();
  return msg;
}

// ---- Ventures, agents, projects ------------------------------------------

export function createVenture(kind: VentureKind, name: string, description: string): string {
  const db = getDb();
  const s = operator();
  const id = newId("ven");
  db.transaction(() => {
    db.prepare("INSERT INTO ventures (id, kind, name, description, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?)").run(id, kind, name, description, nowIso(), nowIso());
    for (const r of ROLES[kind])
      db.prepare("INSERT INTO agent_roles (id, venture_id, role_key, name, description, paused, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)").run(newId("rol"), id, r.key, r.name, r.description, nowIso());
    db.prepare("INSERT INTO spend_caps (venture_id, monthly_cap_minor, currency, updated_at) VALUES (?, NULL, ?, ?)").run(id, s.currency, nowIso());
    logEvent(db, { actor: s.operator_name, ventureId: id, entityType: "venture", entityId: id, eventType: "venture_created", summary: `Created ${kind} venture "${name}"` });
  })();
  return id;
}

export function setVentureStatus(ventureId: string, status: "active" | "paused" | "archived"): void {
  const db = getDb();
  const v = repo.getVenture(ventureId);
  if (!v) throw new UserError("Venture not found");
  if (v.status === "archived") throw new UserError("Archived ventures are read-only");
  db.prepare("UPDATE ventures SET status = ?, updated_at = ?, archived_at = ? WHERE id = ?").run(status, nowIso(), status === "archived" ? nowIso() : null, ventureId);
  const verb = { active: "Resumed", paused: "Paused", archived: "Archived (records preserved)" }[status];
  logEvent(getDb(), { actor: operator().operator_name, ventureId, entityType: "venture", entityId: ventureId, eventType: `venture_${status}`, summary: `${verb} venture "${v.name}"` });
}

export function setAgentPaused(roleId: string, paused: boolean): void {
  const r = repo.getRole(roleId);
  if (!r) throw new UserError("Agent role not found");
  getDb().prepare("UPDATE agent_roles SET paused = ? WHERE id = ?").run(paused ? 1 : 0, roleId);
  logEvent(getDb(), { actor: operator().operator_name, ventureId: r.venture_id, entityType: "agent", entityId: roleId, eventType: paused ? "agent_paused" : "agent_resumed", summary: `${paused ? "Paused" : "Resumed"} agent ${r.name}` });
}

export function createProject(ventureId: string, name: string, details: Record<string, unknown>, sourceTrendId: string | null = null, actor?: string): string {
  const v = repo.getVenture(ventureId);
  if (!v || v.status === "archived") throw new UserError("Venture not found or archived");
  const id = newId("prj");
  getDb()
    .prepare("INSERT INTO projects (id, venture_id, name, status, ip_review, details, source_trend_id, created_at, updated_at) VALUES (?, ?, ?, 'backlog', ?, ?, ?, ?, ?)")
    .run(id, ventureId, name, v.kind === "shop" ? "unresolved" : "not_applicable", JSON.stringify(details), sourceTrendId, nowIso(), nowIso());
  logEvent(getDb(), { actor: actor ?? operator().operator_name, ventureId, entityType: "project", entityId: id, eventType: "project_created", summary: `Created project "${name}" (backlog)` });
  return id;
}

export function setProjectStatus(projectId: string, status: repo.Project["status"], actor?: string): void {
  const db = getDb();
  const p = repo.getProject(projectId);
  if (!p) throw new UserError("Project not found");
  const v = repo.getVenture(p.venture_id)!;
  if (status === "active" && p.status !== "active") {
    const block = activeBuildBlock(v.kind, repo.listProjects(v.id).filter((x) => x.status === "active").length);
    if (block) throw new UserError(block);
  }
  db.prepare("UPDATE projects SET status = ?, updated_at = ? WHERE id = ?").run(status, nowIso(), projectId);
  logEvent(db, { actor: actor ?? operator().operator_name, ventureId: v.id, entityType: "project", entityId: projectId, eventType: `project_${status}`, summary: `Project "${p.name}" → ${status}` });
}

export function completeIpReview(projectId: string, note: string): void {
  const p = repo.getProject(projectId);
  if (!p) throw new UserError("Project not found");
  if (p.ip_review !== "unresolved") throw new UserError("IP review is not pending for this project");
  if (note.trim().length < 5) throw new UserError("Describe what was checked (at least 5 characters)");
  const s = operator();
  getDb().prepare("UPDATE projects SET ip_review = 'completed', ip_reviewed_by = ?, ip_reviewed_at = ?, updated_at = ? WHERE id = ?").run(s.operator_name, nowIso(), nowIso(), projectId);
  logEvent(getDb(), { actor: s.operator_name, ventureId: p.venture_id, entityType: "project", entityId: projectId, eventType: "ip_review_completed", summary: `Human IP review completed for "${p.name}"`, details: { note: note.trim() } });
}

// ---- Trends --------------------------------------------------------------

export function setTrendStatus(trendId: string, status: "saved" | "dismissed" | "new"): void {
  const t = repo.getTrend(trendId);
  if (!t) throw new UserError("Trend not found");
  if (t.status === "converted") throw new UserError("Trend was already converted into a project");
  getDb().prepare("UPDATE trends SET status = ? WHERE id = ?").run(status, trendId);
  logEvent(getDb(), { actor: operator().operator_name, entityType: "trend", entityId: trendId, eventType: `trend_${status}`, summary: `Trend ${status === "new" ? "restored" : status}: ${t.topic}` });
}

export function convertTrend(trendId: string, ventureId: string, name: string, actor?: string): string {
  const t = repo.getTrend(trendId);
  if (!t) throw new UserError("Trend not found");
  if (t.status === "converted") throw new UserError("Trend was already converted");
  const v = repo.getVenture(ventureId);
  if (!v || v.kind !== t.venture_kind) throw new UserError(`Choose a ${t.venture_kind} venture for this trend`);
  const projectId = createProject(ventureId, name.trim() || t.topic, { fromTrend: t.topic, suggestedExperiment: t.suggested_experiment }, t.id, actor);
  getDb().prepare("UPDATE trends SET status = 'converted', project_id = ? WHERE id = ?").run(projectId, trendId);
  logEvent(getDb(), { actor: actor ?? operator().operator_name, ventureId, entityType: "trend", entityId: trendId, eventType: "trend_converted", summary: `Trend turned into project: ${t.topic}`, details: { projectId } });
  return projectId;
}

export async function importTrends(source: TrendSource): Promise<number> {
  const db = getDb();
  let items: Awaited<ReturnType<TrendSource["fetch"]>>;
  try {
    items = await source.fetch(now());
  } catch (e) {
    const message = e instanceof Error ? e.message.slice(0, 400) : "Trend request failed.";
    if (source.mode === "live") {
      db.prepare("UPDATE integrations SET status = 'error', last_checked_at = ?, check_message = ? WHERE key = ?").run(nowIso(), message, source.key);
      logEvent(db, { actor: source.name, entityType: "integration", entityId: source.key, eventType: "trend_import_failed", summary: `${source.name}: ${message}`.slice(0, 300) });
    }
    throw e;
  }
  let added = 0;
  db.transaction(() => {
    for (const t of items) {
      // Seen before: refresh when and where it was observed; keep the operator's status (dismissed stays dismissed).
      const seen = db
        .prepare("UPDATE trends SET observed_at = ?, source_name = ?, confidence = ?, confidence_note = ? WHERE external_id = ?")
        .run(t.observedAt, t.sourceName, t.confidence, t.confidenceNote, t.externalId);
      if (seen.changes) continue;
      const r = db
        .prepare(
          `INSERT OR IGNORE INTO trends (id, external_id, venture_kind, topic, source_name, source_url, observed_at, imported_at, venture_fit, confidence,
             confidence_note, interpretation, suggested_experiment, risks, status, adapter, provenance)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)`,
        )
        .run(newId("trd"), t.externalId, t.ventureKind, t.topic, t.sourceName, t.sourceUrl, t.observedAt, nowIso(), t.ventureFit, t.confidence, t.confidenceNote, t.interpretation, t.suggestedExperiment, t.risks, source.key, source.mode === "demo" ? "demo" : "live");
      added += r.changes;
    }
    db.prepare(
      `UPDATE integrations SET status = CASE WHEN ? = 'live' THEN 'connected' ELSE status END,
       last_checked_at = ?, check_message = ? WHERE key = ?`,
    ).run(source.mode, nowIso(), `Imported ${added} new item(s); ${items.length} returned (${source.mode}).`, source.key);
    logEvent(db, { actor: source.name, entityType: "integration", entityId: source.key, eventType: "trends_imported", summary: `${source.name}: imported ${added} new item(s) (${source.mode})` });
  })();
  return added;
}

// ---- Settings & finance --------------------------------------------------

export function updateSettings(u: { monthlyTargetMinor: number; currency: string; reportingMonth: string; timezone: string }): void {
  const db = getDb();
  const before = repo.getSettings();
  db.prepare("UPDATE settings SET monthly_target_minor = ?, currency = ?, reporting_month = ?, timezone = ?, updated_at = ? WHERE id = 1").run(u.monthlyTargetMinor, u.currency, u.reportingMonth, u.timezone, nowIso());
  // Planning metric only: changing the target never touches budgets, caps or approval rules.
  logEvent(db, {
    actor: before.operator_name,
    entityType: "settings",
    entityId: "settings",
    eventType: "settings_updated",
    summary: "Updated reporting settings",
    details: {
      target: [before.monthly_target_minor, u.monthlyTargetMinor],
      currency: [before.currency, u.currency],
      month: [before.reporting_month, u.reportingMonth],
      timezone: [before.timezone, u.timezone],
    },
  });
}

export function setAiCostLimit(usdMicros: number): void {
  if (!Number.isInteger(usdMicros) || usdMicros < 0) throw new UserError("Cost limit must be a non-negative amount");
  const before = repo.getSettings();
  getDb().prepare("UPDATE settings SET ai_task_cost_limit_usd_micros = ?, updated_at = ? WHERE id = 1").run(usdMicros, nowIso());
  logEvent(getDb(), {
    actor: before.operator_name,
    entityType: "settings",
    entityId: "ai_task_cost_limit",
    eventType: "ai_cost_limit_updated",
    summary: `Anthropic per-task cost limit set to ${usd(usdMicros)}`,
    details: { before: before.ai_task_cost_limit_usd_micros, after: usdMicros },
  });
}

export function updateLimits(u: {
  approvalTtlHours: number;
  globalSpendCapMinor: number | null;
  cycleTaskLimit: number;
  maxTaskAttempts?: number;
  maxTaskSeconds?: number;
  aiMonthlyCapUsdMicros?: number | null;
  autopilotLiveActions?: boolean;
}): void {
  const cur = repo.getSettings();
  const attempts = u.maxTaskAttempts ?? cur.max_task_attempts;
  const seconds = u.maxTaskSeconds ?? cur.max_task_seconds;
  const aiCap = u.aiMonthlyCapUsdMicros === undefined ? cur.ai_monthly_cap_usd_micros : u.aiMonthlyCapUsdMicros;
  const liveActions = u.autopilotLiveActions === undefined ? cur.autopilot_live_actions : u.autopilotLiveActions ? 1 : 0;
  if (aiCap !== null && (!Number.isInteger(aiCap) || aiCap < 0)) throw new UserError("Monthly AI spend cap must be a non-negative amount or blank");
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 10) throw new UserError("Attempts per task must be 1 to 10");
  if (!Number.isInteger(seconds) || seconds < 5 || seconds > 1800) throw new UserError("Time per task must be 5 to 1800 seconds");
  if (!Number.isInteger(u.approvalTtlHours) || u.approvalTtlHours < 1 || u.approvalTtlHours > 720) throw new UserError("Approval validity must be 1 to 720 hours");
  if (!Number.isInteger(u.cycleTaskLimit) || u.cycleTaskLimit < 0 || u.cycleTaskLimit > 30) throw new UserError("Cycle task limit must be 0 to 30");
  if (u.globalSpendCapMinor !== null && (!Number.isInteger(u.globalSpendCapMinor) || u.globalSpendCapMinor < 0)) throw new UserError("Company spend cap must be a non-negative amount or blank");
  const before = repo.getSettings();
  getDb()
    .prepare(
      "UPDATE settings SET approval_ttl_hours = ?, global_monthly_spend_cap_minor = ?, cycle_task_limit = ?, max_task_attempts = ?, max_task_seconds = ?, ai_monthly_cap_usd_micros = ?, autopilot_live_actions = ?, updated_at = ? WHERE id = 1",
    )
    .run(u.approvalTtlHours, u.globalSpendCapMinor, u.cycleTaskLimit, attempts, seconds, aiCap, liveActions, nowIso());
  logEvent(getDb(), {
    actor: before.operator_name,
    entityType: "settings",
    entityId: "limits",
    eventType: "limits_updated",
    summary: "Updated operating limits",
    details: {
      approvalTtlHours: [before.approval_ttl_hours, u.approvalTtlHours],
      globalSpendCapMinor: [before.global_monthly_spend_cap_minor, u.globalSpendCapMinor],
      cycleTaskLimit: [before.cycle_task_limit, u.cycleTaskLimit],
      maxTaskAttempts: [before.max_task_attempts, attempts],
      maxTaskSeconds: [before.max_task_seconds, seconds],
      aiMonthlyCapUsdMicros: [before.ai_monthly_cap_usd_micros, aiCap],
      autopilotLiveActions: [before.autopilot_live_actions, liveActions],
    },
  });
}

/**
 * Paid model spend (micro-USD) for tasks started in a calendar month (YYYY-MM). A task whose exact cost is unknown
 * counts at the per-task limit, its upper bound; `unknown` says how many of those there are.
 */
export function monthModelSpend(month: string): { spent: number; unknown: number } {
  const bound = repo.getSettings().ai_task_cost_limit_usd_micros;
  const r = getDb()
    .prepare(
      `SELECT COALESCE(SUM(COALESCE(api_cost_usd_micros, CASE WHEN model IS NOT NULL THEN ? END)), 0) AS spent,
              SUM(CASE WHEN api_cost_usd_micros IS NULL AND model IS NOT NULL THEN 1 ELSE 0 END) AS unknown
       FROM tasks WHERE provider_kind != 'demo' AND substr(COALESCE(started_at, created_at), 1, 7) = ?`,
    )
    .get(bound, month) as { spent: number; unknown: number | null };
  return { spent: r.spent, unknown: r.unknown ?? 0 };
}

/**
 * Model calls cost money, so they reduce profit: record each paid task's cost as an estimated expense
 * (token usage x the price table). An unknown cost is recorded at its upper bound, the per-task limit, and labelled
 * as such, never as zero. Idempotent per task.
 */
export function recordModelExpense(taskId: string): void {
  const db = getDb();
  const t = repo.getTask(taskId);
  if (!t || t.provider_kind === "demo") return;
  const cost = t.api_cost_usd_micros;
  if (cost === null && !t.model) return; // no call was made (blocked before sending)
  if (cost === 0) return;
  const source = `model-usage:${taskId}`;
  if (db.prepare("SELECT 1 FROM financial_entries WHERE source = ?").get(source)) return;
  const s = repo.getSettings();
  const micros = cost ?? s.ai_task_cost_limit_usd_micros;
  const amount = s.currency !== "USD" ? null : Math.ceil(micros / 10_000);
  const basis = cost === null ? "upper bound: exact cost unknown, counted at the per-task limit" : "estimated from token usage";
  const note = s.currency === "USD" ? basis : `${basis}; about ${(micros / 1e6).toFixed(4)} USD, not converted to ${s.currency}`;
  db.prepare(
    `INSERT INTO financial_entries (id, venture_id, project_id, platform, type, amount_minor, currency, entry_date, description, source, provenance, created_at)
     VALUES (?, ?, ?, 'anthropic', 'other_expense', ?, ?, ?, ?, ?, 'estimated', ?)`,
  ).run(newId("fin"), t.venture_id, t.project_id, amount, s.currency, nowIso().slice(0, 10), `AI model cost for task ${taskId} (${t.model ?? "model"}; ${note})`, source, nowIso());
}

export function setGlobalPause(paused: boolean): void {
  getDb().prepare("UPDATE settings SET global_paused = ?, updated_at = ? WHERE id = 1").run(paused ? 1 : 0, nowIso());
  logEvent(getDb(), { actor: operator().operator_name, entityType: "settings", entityId: "global_pause", eventType: paused ? "global_paused" : "global_resumed", summary: paused ? "Global pause ON — new work stopped" : "Global pause OFF" });
}

export function setSpendCap(ventureId: string, capMinor: number | null, currency: string): void {
  const v = repo.getVenture(ventureId);
  if (!v) throw new UserError("Venture not found");
  getDb()
    .prepare("INSERT INTO spend_caps (venture_id, monthly_cap_minor, currency, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(venture_id) DO UPDATE SET monthly_cap_minor = excluded.monthly_cap_minor, currency = excluded.currency, updated_at = excluded.updated_at")
    .run(ventureId, capMinor, currency, nowIso());
  logEvent(getDb(), { actor: operator().operator_name, ventureId, entityType: "settings", entityId: ventureId, eventType: "spend_cap_updated", summary: `Spend cap for "${v.name}" set to ${capMinor === null ? "none" : `${(capMinor / 100).toFixed(2)} ${currency}`}` });
}

export function addFinancialEntry(e: {
  ventureId: string;
  projectId: string | null;
  platform: string | null;
  type: string;
  amountMinor: number | null;
  currency: string;
  entryDate: string;
  description: string;
  source: string;
  provenance: "actual" | "estimated";
}): void {
  const v = repo.getVenture(e.ventureId);
  if (!v) throw new UserError("Venture not found");
  const id = newId("fin");
  getDb()
    .prepare(
      `INSERT INTO financial_entries (id, venture_id, project_id, platform, type, amount_minor, currency, entry_date, description, source, provenance, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, e.ventureId, e.projectId, e.platform, e.type, e.amountMinor, e.currency, e.entryDate, e.description, e.source, e.provenance, nowIso());
  logEvent(getDb(), { actor: operator().operator_name, ventureId: e.ventureId, entityType: "financial_entry", entityId: id, eventType: "financial_entry_added", summary: `Recorded ${e.provenance} ${e.type.replace("_", " ")}: ${e.amountMinor === null ? "Unknown amount" : `${(e.amountMinor / 100).toFixed(2)} ${e.currency}`}` });
}

