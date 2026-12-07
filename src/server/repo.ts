// Read queries and row types. Writes live in workflow.ts.
import { getDb } from "./db";
import { monthBounds, type EntryType, type Provenance } from "@/domain/finance";
import type { VentureKind } from "@/domain/rules";

export interface Settings {
  operator_id: string;
  operator_name: string;
  monthly_target_minor: number;
  currency: string;
  reporting_month: string;
  timezone: string;
  global_paused: number;
  ai_task_cost_limit_usd_micros: number;
  approval_ttl_hours: number;
  max_task_attempts: number;
  max_task_seconds: number;
  global_monthly_spend_cap_minor: number | null;
  cycle_task_limit: number;
  /** 1 = the company loop may approve and run live or paid actions itself (operator opt-in). */
  autopilot_live_actions: number;
  /** Monthly cap on paid model calls the company loop starts itself; null = it uses the demo provider. */
  ai_monthly_cap_usd_micros: number | null;
  updated_at: string;
}
export interface Venture {
  id: string;
  kind: VentureKind;
  name: string;
  description: string;
  status: "active" | "paused" | "archived";
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}
export interface AgentRole {
  id: string;
  venture_id: string;
  role_key: string;
  name: string;
  description: string;
  paused: number;
  created_at: string;
}
export interface Project {
  id: string;
  venture_id: string;
  name: string;
  status: "backlog" | "active" | "shipped" | "archived";
  ip_review: "unresolved" | "completed" | "not_applicable";
  ip_reviewed_by: string | null;
  ip_reviewed_at: string | null;
  details: string;
  source_trend_id: string | null;
  created_at: string;
  updated_at: string;
}
export type TaskStatus = "queued" | "working" | "awaiting_review" | "completed" | "failed" | "blocked";
export interface Task {
  id: string;
  venture_id: string;
  agent_role_id: string;
  project_id: string | null;
  task_type: string;
  brief: string;
  status: TaskStatus;
  provider: string;
  provider_kind: "demo" | "anthropic";
  model: string | null;
  usage: string | null;
  cost_precheck_usd_micros: number | null;
  api_cost_usd_micros: number | null;
  cost_note: string | null;
  acceptance: string | null;
  attempts: number;
  attempt_log: string | null;
  verification: "not_run" | "passed" | "failed" | "blocked";
  limitations: string | null;
  error: string | null;
  revises_proposal_id: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  company_plan_item_id: string | null;
}
export interface Artifact {
  id: string;
  task_id: string;
  venture_id: string;
  project_id: string | null;
  kind: "research" | "idea" | "draft" | "review" | "invalid_output";
  title: string;
  content: string;
  valid: number;
  validation_errors: string | null;
  provenance: "demo" | "live";
  created_at: string;
}
export interface MediaAsset {
  id: string;
  task_id: string;
  artifact_id: string;
  venture_id: string;
  file_path: string;
  sha256: string;
  mime_type: "video/mp4";
  byte_size: number;
  duration_seconds: number;
  width: number;
  height: number;
  audio_codec: string;
  video_codec: string;
  created_at: string;
  stills_path: string | null;
  contact_path: string | null;
  engine: "slides" | "reel3d";
}
export interface ShopProductAsset {
  id: string;
  task_id: string;
  artifact_id: string;
  venture_id: string;
  design_path: string;
  preview_path: string;
  sha256: string;
  byte_size: number;
  created_at: string;
}
export interface Trend {
  id: string;
  external_id: string;
  venture_kind: VentureKind;
  topic: string;
  source_name: string;
  source_url: string | null;
  observed_at: string;
  imported_at: string;
  venture_fit: string;
  confidence: "low" | "medium" | "high";
  confidence_note: string;
  interpretation: string;
  suggested_experiment: string;
  risks: string;
  status: "new" | "saved" | "dismissed" | "converted";
  project_id: string | null;
  adapter: string;
  provenance: "demo" | "live";
}
export type ProposalStatus = "pending" | "approved" | "rejected" | "changes_requested" | "superseded" | "executed";
export interface Proposal {
  id: string;
  venture_id: string;
  agent_role_id: string;
  task_id: string;
  artifact_id: string;
  project_id: string | null;
  action_type: string;
  title: string;
  scope: string;
  payload: string;
  payload_hash: string;
  expected_cost_minor: number | null;
  currency: string;
  status: ProposalStatus;
  supersedes_id: string | null;
  execution_mode: "simulated" | "live" | null;
  execution_result: string | null;
  external_ref: string | null;
  outcome_verification: "verified" | "unverified" | "failed" | "simulated" | null;
  outcome_check: string | null;
  executed_at: string | null;
  created_at: string;
  updated_at: string;
}
export interface Approval {
  id: string;
  proposal_id: string;
  decision: "approved" | "rejected" | "changes_requested";
  operator_id: string;
  operator_name?: string;
  decision_source: "operator" | "autopilot";
  reason: string | null;
  payload_hash: string;
  decided_at: string;
  used_at: string | null;
}
export interface Integration {
  id: string;
  key: string;
  name: string;
  category: string;
  env_var: string | null;
  status: "not_connected" | "demo" | "connected" | "error";
  note: string;
  last_checked_at: string | null;
  check_message: string | null;
}
export interface Metric {
  id: string;
  venture_id: string;
  project_id: string | null;
  platform: string;
  metric: string;
  value: number;
  period_start: string;
  period_end: string;
  source: string;
  provenance: Provenance;
  captured_at: string;
}
export interface FinancialEntry {
  id: string;
  venture_id: string;
  project_id: string | null;
  platform: string | null;
  type: EntryType;
  amount_minor: number | null;
  currency: string;
  entry_date: string;
  description: string;
  source: string;
  provenance: Provenance;
  created_at: string;
}
export interface ActivityEvent {
  id: string;
  ts: string;
  actor: string;
  venture_id: string | null;
  entity_type: string;
  entity_id: string | null;
  event_type: string;
  summary: string;
  details: string;
}

const db = () => getDb();

export function getSettings(): Settings {
  return db()
    .prepare("SELECT s.*, o.name AS operator_name FROM settings s JOIN operators o ON o.id = s.operator_id WHERE s.id = 1")
    .get() as Settings;
}

export function listVentures(includeArchived = false): Venture[] {
  return db()
    .prepare(`SELECT * FROM ventures ${includeArchived ? "" : "WHERE status != 'archived'"} ORDER BY created_at`)
    .all() as Venture[];
}
export const getVenture = (id: string) => db().prepare("SELECT * FROM ventures WHERE id = ?").get(id) as Venture | undefined;

export function listRoles(ventureId?: string): AgentRole[] {
  return (ventureId
    ? db().prepare("SELECT * FROM agent_roles WHERE venture_id = ? ORDER BY created_at, name").all(ventureId)
    : db().prepare("SELECT * FROM agent_roles ORDER BY venture_id, created_at, name").all()) as AgentRole[];
}
export const getRole = (id: string) => db().prepare("SELECT * FROM agent_roles WHERE id = ?").get(id) as AgentRole | undefined;

export function listProjects(ventureId?: string): Project[] {
  return (ventureId
    ? db().prepare("SELECT * FROM projects WHERE venture_id = ? ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'backlog' THEN 1 WHEN 'shipped' THEN 2 ELSE 3 END, created_at DESC").all(ventureId)
    : db().prepare("SELECT * FROM projects ORDER BY created_at DESC").all()) as Project[];
}
export const getProject = (id: string) => db().prepare("SELECT * FROM projects WHERE id = ?").get(id) as Project | undefined;

export function listTasks(f: { ventureId?: string; roleId?: string; status?: string; limit?: number } = {}): Task[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.ventureId) (where.push("venture_id = ?"), args.push(f.ventureId));
  if (f.roleId) (where.push("agent_role_id = ?"), args.push(f.roleId));
  if (f.status) (where.push("status = ?"), args.push(f.status));
  return db()
    .prepare(`SELECT * FROM tasks ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY created_at DESC LIMIT ?`)
    .all(...args, f.limit ?? 200) as Task[];
}
export const getTask = (id: string) => db().prepare("SELECT * FROM tasks WHERE id = ?").get(id) as Task | undefined;

export const artifactsForTask = (taskId: string) =>
  db().prepare("SELECT * FROM artifacts WHERE task_id = ? ORDER BY created_at").all(taskId) as Artifact[];
export const listArtifacts = (ventureId: string, limit = 20) =>
  db().prepare("SELECT * FROM artifacts WHERE venture_id = ? ORDER BY created_at DESC LIMIT ?").all(ventureId, limit) as Artifact[];
export const mediaForTask = (taskId: string) => db().prepare("SELECT * FROM media_assets WHERE task_id = ?").all(taskId) as MediaAsset[];
export const getMediaAsset = (id: string) => db().prepare("SELECT * FROM media_assets WHERE id = ?").get(id) as MediaAsset | undefined;
export const productAssetForTask = (taskId: string) => db().prepare("SELECT * FROM product_assets WHERE task_id = ?").get(taskId) as ShopProductAsset | undefined;
export const getProductAsset = (id: string) => db().prepare("SELECT * FROM product_assets WHERE id = ?").get(id) as ShopProductAsset | undefined;
export const listProductAssets = (ventureId: string, limit = 20) => db().prepare("SELECT * FROM product_assets WHERE venture_id = ? ORDER BY created_at DESC LIMIT ?").all(ventureId, limit) as ShopProductAsset[];

export function listTrends(f: { q?: string; kind?: string; status?: string; confidence?: string } = {}): Trend[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.q) (where.push("(topic LIKE ? OR interpretation LIKE ? OR source_name LIKE ?)"), args.push(`%${f.q}%`, `%${f.q}%`, `%${f.q}%`));
  if (f.kind) (where.push("venture_kind = ?"), args.push(f.kind));
  if (f.status) (where.push("status = ?"), args.push(f.status));
  else where.push("status != 'dismissed'");
  if (f.confidence) (where.push("confidence = ?"), args.push(f.confidence));
  return db()
    .prepare(`SELECT * FROM trends ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY observed_at DESC`)
    .all(...args) as Trend[];
}
export const getTrend = (id: string) => db().prepare("SELECT * FROM trends WHERE id = ?").get(id) as Trend | undefined;

export function listProposals(f: { status?: string; ventureId?: string; actionType?: string } = {}): Proposal[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.status) (where.push("status = ?"), args.push(f.status));
  if (f.ventureId) (where.push("venture_id = ?"), args.push(f.ventureId));
  if (f.actionType) (where.push("action_type = ?"), args.push(f.actionType));
  return db()
    .prepare(`SELECT * FROM proposals ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, created_at DESC`)
    .all(...args) as Proposal[];
}
export const getProposal = (id: string) => db().prepare("SELECT * FROM proposals WHERE id = ?").get(id) as Proposal | undefined;
export const approvalsFor = (proposalId: string) =>
  db()
    .prepare("SELECT a.*, o.name AS operator_name FROM approvals a JOIN operators o ON o.id = a.operator_id WHERE proposal_id = ? ORDER BY decided_at")
    .all(proposalId) as Approval[];
export const pendingCount = () => (db().prepare("SELECT COUNT(*) n FROM proposals WHERE status = 'pending'").get() as { n: number }).n;

export const listIntegrations = () => db().prepare("SELECT * FROM integrations ORDER BY category, name").all() as Integration[];

export function listMetrics(f: { ventureId?: string; projectId?: string; platform?: string; month?: string } = {}): Metric[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.ventureId) (where.push("venture_id = ?"), args.push(f.ventureId));
  if (f.projectId) (where.push("project_id = ?"), args.push(f.projectId));
  if (f.platform) (where.push("platform = ?"), args.push(f.platform));
  if (f.month) {
    const { start, end } = monthBounds(f.month);
    where.push("substr(period_end, 1, 10) BETWEEN ? AND ?");
    args.push(start, end);
  }
  return db()
    .prepare(`SELECT * FROM metric_snapshots ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY period_end DESC, platform, metric`)
    .all(...args) as Metric[];
}

export function listEntries(f: { month?: string; from?: string; to?: string; ventureId?: string; projectId?: string; platform?: string } = {}): FinancialEntry[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.month) {
    const { start, end } = monthBounds(f.month);
    where.push("entry_date BETWEEN ? AND ?");
    args.push(start, end);
  }
  if (f.from) (where.push("entry_date >= ?"), args.push(f.from));
  if (f.to) (where.push("entry_date <= ?"), args.push(f.to));
  if (f.ventureId) (where.push("venture_id = ?"), args.push(f.ventureId));
  if (f.projectId) (where.push("project_id = ?"), args.push(f.projectId));
  if (f.platform) (where.push("platform = ?"), args.push(f.platform));
  return db()
    .prepare(`SELECT * FROM financial_entries ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY entry_date DESC, created_at DESC`)
    .all(...args) as FinancialEntry[];
}

export const getSpendCap = (ventureId: string) =>
  db().prepare("SELECT * FROM spend_caps WHERE venture_id = ?").get(ventureId) as
    | { venture_id: string; monthly_cap_minor: number | null; currency: string; updated_at: string }
    | undefined;

export function listActivity(f: { q?: string; ventureId?: string; entityType?: string; limit?: number } = {}): ActivityEvent[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.q) (where.push("(summary LIKE ? OR event_type LIKE ? OR actor LIKE ?)"), args.push(`%${f.q}%`, `%${f.q}%`, `%${f.q}%`));
  if (f.ventureId) (where.push("venture_id = ?"), args.push(f.ventureId));
  if (f.entityType) (where.push("entity_type = ?"), args.push(f.entityType));
  return db()
    .prepare(`SELECT * FROM activity_events ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY ts DESC, rowid DESC LIMIT ?`)
    .all(...args, f.limit ?? 300) as ActivityEvent[];
}

/** Derived agent status from pause flags and the latest task. */
export function agentStatus(role: AgentRole, venture: Venture, globalPaused: boolean, latest?: Task): string {
  if (role.paused || venture.status !== "active" || globalPaused) return "paused";
  if (!latest) return "idle";
  if (latest.status === "completed") return "idle";
  return latest.status; // queued | working | awaiting_review | failed | blocked
}

export function latestTaskByRole(): Map<string, Task> {
  const rows = db()
    .prepare("SELECT t.* FROM tasks t WHERE t.created_at = (SELECT MAX(created_at) FROM tasks WHERE agent_role_id = t.agent_role_id)")
    .all() as Task[];
  return new Map(rows.map((t) => [t.agent_role_id, t]));
}

// ---- Company loop and builds -------------------------------------------------

export type CycleStatus = "running" | "completed" | "stopped" | "failed";
export interface Cycle {
  id: string;
  status: CycleStatus;
  trigger: string;
  inputs: string;
  summary: string;
  stop_reason: string | null;
  started_at: string;
  finished_at: string | null;
}
export type PlanState = "planned" | "in_progress" | "awaiting_approval" | "executing" | "completed" | "failed" | "needs_attention" | "skipped";
export interface PlanItem {
  id: string;
  cycle_id: string;
  venture_id: string;
  agent_role_id: string | null;
  project_id: string | null;
  step: "task" | "build" | "start_project" | "wait" | "blocker";
  title: string;
  rationale: string;
  state: PlanState;
  expected: string;
  actual: string | null;
  blocker: string | null;
  task_id: string | null;
  proposal_id: string | null;
  seq: number;
  created_at: string;
  updated_at: string;
}
export interface RobloxBuild {
  id: string;
  venture_id: string;
  project_id: string;
  dir: string;
  files: string;
  checks: string;
  status: "passed" | "failed" | "unverified";
  output_path: string | null;
  output_sha256: string | null;
  commit_sha: string | null;
  product_count: number;
  missing_product_ids: number;
  limitations: string | null;
  test_run: string | null;
  created_at: string;
}

export const listCycles = (limit = 20) => db().prepare("SELECT * FROM cycles ORDER BY started_at DESC, rowid DESC LIMIT ?").all(limit) as Cycle[];
export const latestCycleForTrigger = (trigger: string) =>
  db().prepare("SELECT * FROM cycles WHERE trigger = ? ORDER BY started_at DESC, rowid DESC LIMIT 1").get(trigger) as Cycle | undefined;
export const getCycle = (id: string) => db().prepare("SELECT * FROM cycles WHERE id = ?").get(id) as Cycle | undefined;
export const planItemsFor = (cycleId: string) => db().prepare("SELECT * FROM plan_items WHERE cycle_id = ? ORDER BY seq").all(cycleId) as PlanItem[];
export const planItemsForProposal = (proposalId: string) => db().prepare("SELECT * FROM plan_items WHERE proposal_id = ?").all(proposalId) as PlanItem[];
/** Unfinished non-blocker work: anything awaiting you or executing, plus failures from the latest cycle only. */
export function openPlanItems(ventureId?: string): PlanItem[] {
  const sql = `SELECT * FROM plan_items WHERE step != 'blocker' ${ventureId ? "AND venture_id = ?" : ""}
    AND (state IN ('awaiting_approval','executing')
      OR (state IN ('needs_attention','failed') AND cycle_id = (SELECT id FROM cycles ORDER BY started_at DESC, rowid DESC LIMIT 1)))
    ORDER BY created_at DESC LIMIT 50`;
  const rows = (ventureId ? db().prepare(sql).all(ventureId) : db().prepare(sql).all()) as PlanItem[];
  const seen = new Set<string>(); // each cycle re-lists the same waiting proposal; show it once
  return rows.filter((r) => !r.proposal_id || (!seen.has(r.proposal_id) && !!seen.add(r.proposal_id)));
}
export const listRobloxBuilds = (ventureId: string, limit = 20) =>
  db().prepare("SELECT * FROM roblox_builds WHERE venture_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?").all(ventureId, limit) as RobloxBuild[];
export const getIntegration = (key: string) => db().prepare("SELECT * FROM integrations WHERE key = ?").get(key) as Integration | undefined;
