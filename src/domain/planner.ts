// Company planner. Pure: facts in, an explained plan out. Deterministic rules, no model calls.
// It never invents revenue: without verified (actual) history the estimate is null with a stated basis.
import type { VentureKind } from "./rules";
import type { ProvenanceLabel } from "./finance";
import { formatMoney } from "./finance";

export type PlanStep = "task" | "build" | "start_project" | "wait" | "blocker";
export type PlannedState = "planned" | "awaiting_approval" | "skipped" | "needs_attention";

export interface RoleFacts {
  id: string;
  key: string;
  name: string;
  paused: boolean;
  /** A proposal from this role waiting on the operator (pending, or approved but not executed). */
  waiting: { proposalId: string; title: string; status: string } | null;
  /** Latest failed/blocked task and count of consecutive failed tasks for bounded automatic repair. */
  lastFailure: { taskId: string; error: string; status?: "failed" | "blocked"; consecutiveFailures?: number } | null;
  /** Latest operator rejection / change-request reason for this role (fed into the next brief). */
  feedback: string | null;
  /** Finished a task in the last 7 days. */
  recentlyDone: boolean;
}

export interface VentureFacts {
  id: string;
  name: string;
  kind: VentureKind;
  status: "active" | "paused" | "archived";
  runRate: { minor: number | null; basis: string };
  roles: RoleFacts[];
  activeProject: { id: string; name: string } | null;
  backlogProject: { id: string; name: string } | null;
  freshTrend: { id: string; topic: string } | null;
  purchaseExists: boolean;
  listingExists: boolean;
  metricsCount: number;
  /** Reason a Roblox build is needed now, or null. */
  buildNeeded: string | null;
  /** Missing connections and human-only steps, each stated as an actionable blocker. */
  blockers: string[];
}

export interface PlanInput {
  month: string;
  currency: string;
  targetMinor: number;
  netMinor: number | null;
  netProvenance: ProvenanceLabel;
  unknownCount: number;
  globalPaused: boolean;
  taskLimit: number;
  agentProvider: "demo" | "anthropic";
  /** Why the company loop is not using the paid model, when it is not. */
  agentProviderNote?: string | null;
  aiTaskCostLimitUsdMicros: number;
  ventures: VentureFacts[];
}

export interface Expected {
  revenueMinor: number | null;
  basis: string;
  costMinor: number | null;
  costBasis: string;
  uncertainty: "low" | "medium" | "high";
  risk: string;
}

export interface PlannedItem {
  ventureId: string;
  roleId: string | null;
  roleKey: string | null;
  projectId: string | null;
  step: PlanStep;
  title: string;
  rationale: string;
  state: PlannedState;
  brief?: string;
  revisionNote?: string | null;
  trendId?: string;
  blocker?: string;
  waitingProposalId?: string;
  expected: Expected;
}

export interface Plan {
  gapText: string;
  summary: string;
  stopReason: string | null;
  items: PlannedItem[];
}

function expectedFor(v: VentureFacts, currency: string, risk: string, input: PlanInput): Expected {
  const cost = input.agentProvider === "anthropic"
    ? { costMinor: null, costBasis: `Anthropic API usage is recorded per task in USD; each task is capped at $${(input.aiTaskCostLimitUsdMicros / 1_000_000).toFixed(2)} USD.` }
    : { costMinor: 0, costBasis: "Demo provider and local tools: no model or external spend." };
  return {
    revenueMinor: null,
    basis:
      v.runRate.minor === null
        ? `No per-step revenue estimate: ${v.runRate.basis}`
        : `No per-step revenue estimate. Venture's verified run-rate is ${formatMoney(v.runRate.minor, currency)}/month (${v.runRate.basis}); this step keeps that pipeline moving.`,
    ...cost,
    uncertainty: "high",
    risk,
  };
}

interface Candidate {
  step: "task" | "build" | "start_project";
  roleKey: string;
  title: string;
  rationale: string;
  brief?: string;
  trendId?: string;
  needsProject?: boolean;
  risk: string;
}

/** Ordered next steps for one venture, before role availability and the task limit are applied. */
function candidates(v: VentureFacts, done: (key: string) => boolean): Candidate[] {
  const out: Candidate[] = [];
  const topic = v.freshTrend?.topic ?? null;
  if (v.kind === "video") {
    if (!done("trend_researcher"))
      out.push({ step: "task", roleKey: "trend_researcher", title: "Refresh topic research", rationale: "No research in the last 7 days; concepts need current, sourced evidence.", brief: topic ? `Candidate topics around: ${topic}` : `Candidate topics for ${v.name}`, risk: "Trend data may be demo-only or stale; findings are hypotheses." });
    out.push({ step: "task", roleKey: "concept_writer", title: "Draft the next original video concept", rationale: "No concept is waiting for approval, so the publishing pipeline is empty.", brief: topic ?? "a practical one-minute fix", risk: "Unproven topic; a concept is not a forecast of views." });
    if (v.metricsCount > 0 && !done("performance_analyst"))
      out.push({ step: "task", roleKey: "performance_analyst", title: "Analyze recorded performance", rationale: `${v.metricsCount} metric snapshot(s) recorded and no analysis in the last 7 days; results should steer the next concepts.`, brief: "Which themes performed best, and what should we test next?", risk: "Small samples; demo metrics are not real audience data." });
  }
  if (v.kind === "roblox") {
    const hasProject = !!v.activeProject;
    if (!hasProject && v.backlogProject)
      out.push({ step: "start_project", roleKey: "game_designer", title: `Activate game project "${v.backlogProject.name}"`, rationale: "No active game build; the newest backlog project becomes the single active build (reversible).", risk: "Scope may be larger than one build cycle." });
    else if (!hasProject) {
      out.push({
        step: "task",
        roleKey: "game_researcher",
        title: "Research, rank and select a buildable game idea",
        rationale: v.freshTrend
          ? `A fresh topic signal exists (${v.freshTrend.topic}); compare three original concepts that fit the current playable template, then select one automatically.`
          : "No active or backlog game exists; generate three original concepts that fit the current playable template and select one automatically.",
        brief: v.freshTrend ? `Buildable game ideas inspired by this topic signal: ${v.freshTrend.topic}` : `Small-scope game ideas for ${v.name}`,
        trendId: v.freshTrend?.id,
        risk: "The recommendation is a first experiment, not a demand or revenue forecast.",
      });
      out.push({ step: "build", roleKey: "game_designer", title: "Build and check the selected Roblox game", rationale: "The company creates the project from the research recommendation and then runs the generated-game checks in this same cycle.", needsProject: true, risk: "A missing isolated Roblox test connection leaves the build unverified and blocks live publishing." });
    }
    if (hasProject) {
      if (v.buildNeeded)
        out.push({ step: "build", roleKey: "game_designer", title: "Generate and check the Roblox project", rationale: v.buildNeeded ?? "New active project: generate its Rojo source, receipt handling and checks.", needsProject: true, risk: "Generated Luau is only checked by rojo build and static rules; no Luau analyzer is installed." });
      out.push({ step: "task", roleKey: "game_designer", title: "Design the next game update", rationale: "No update is waiting for approval; the active build needs its next scoped update.", brief: "Next update: one new zone and a balance pass", needsProject: true, risk: "Update quality is unproven until playtested." });
    } else if (v.backlogProject) {
      out.push({ step: "build", roleKey: "game_designer", title: "Generate and check the selected Roblox project", rationale: "The backlog project is automatically activated and built in this cycle.", needsProject: true, risk: "The build must pass the isolated test experience before it can be published." });
    }
    if (!v.purchaseExists)
      out.push({ step: "task", roleKey: "monetization_reviewer", title: "Propose one optional cosmetic purchase", rationale: "The game has no approved or pending purchase; one optional, fixed-price cosmetic is the lowest-risk monetization step.", brief: "Sun hat cosmetic for the garden", needsProject: true, risk: "Revenue depends on players; none is assumed." });
  }
  if (v.kind === "shop") {
    if (!done("trend_researcher"))
      out.push({ step: "task", roleKey: "trend_researcher", title: "Refresh product and style research", rationale: "No research in the last 7 days; product concepts need sourced demand signals.", brief: topic ? `Demand around: ${topic}` : `Product opportunities for ${v.name}`, risk: "Demand signals are weak evidence; IP risk varies by style." });
    const hasProject = !!(v.activeProject ?? v.backlogProject);
    if (!hasProject && v.freshTrend)
      out.push({ step: "start_project", roleKey: "product_designer", title: `Start a product project from "${v.freshTrend.topic}"`, rationale: "No product project exists; the freshest shop trend becomes a backlog project (reversible).", trendId: v.freshTrend.id, risk: "Trend signal is unverified." });
    if ((hasProject || v.freshTrend) && !v.listingExists) {
      out.push({ step: "task", roleKey: "product_designer", title: "Design an original product and draft listing", rationale: "No listing proposal exists for the current project.", brief: "an original botanical line-art design", needsProject: true, risk: "IP review and supplier cost are unresolved until a human completes them." });
      out.push({ step: "task", roleKey: "listing_reviewer", title: "Review the draft listing", rationale: "Every draft listing gets a completeness, pricing and IP-status review before approval.", brief: "Check completeness, pricing assumptions and IP status", needsProject: true, risk: "Review cannot replace the human IP check." });
    }
  }
  return out;
}

/** How close a venture is to something it can launch and sell, from recorded facts (no forecast). */
export function launchReadiness(v: Pick<VentureFacts, "activeProject" | "backlogProject" | "freshTrend">): number {
  if (v.activeProject) return 2;
  if (v.backlogProject || v.freshTrend) return 1;
  return 0;
}

export function planCycle(input: PlanInput): Plan {
  const items: PlannedItem[] = [];
  const gapText =
    input.targetMinor <= 0
      ? "No monthly target set."
      : input.netMinor === null
        ? `Gap to target unknown: net profit has ${input.unknownCount} unknown amount(s).`
        : input.netMinor >= input.targetMinor
          ? `Target reached on ${input.netProvenance} figures (${formatMoney(input.netMinor, input.currency)} of ${formatMoney(input.targetMinor, input.currency)}).`
          : `Gap to target: ${formatMoney(input.targetMinor - input.netMinor, input.currency)} (${input.netProvenance} figures).`;

  if (input.globalPaused) return { gapText, summary: "Global pause is on; nothing was planned or run.", stopReason: "Global pause is on", items };

  const active = input.ventures.filter((v) => v.status !== "archived");
  // Verified run-rate first (largest first); ventures without a basis share the remaining slots equally.
  // Toward the profit target, using recorded facts only: verified profit run-rate first, then the venture closest
  // to a launch-ready product (active project > project or fresh trend to start from > nothing yet).
  const ordered = [...active].sort(
    (a, b) => (b.runRate.minor ?? -Infinity) - (a.runRate.minor ?? -Infinity) || launchReadiness(b) - launchReadiness(a) || a.name.localeCompare(b.name),
  );
  const queues = new Map<string, PlannedItem[]>();

  for (const v of ordered) {
    const exp = (risk: string) => expectedFor(v, input.currency, risk, input);
    for (const b of v.blockers)
      items.push({ ventureId: v.id, roleId: null, roleKey: null, projectId: null, step: "blocker", title: b.split(":")[0], rationale: b, state: "needs_attention", blocker: b, expected: exp("Blocks part of this venture's workflow.") });
    if (v.status === "paused") {
      items.push({ ventureId: v.id, roleId: null, roleKey: null, projectId: null, step: "blocker", title: "Venture paused", rationale: "The operator paused this venture; no work is planned.", state: "skipped", blocker: "Venture is paused", expected: exp("None while paused.") });
      continue;
    }
    const role = (key: string) => v.roles.find((r) => r.key === key);
    const queue: PlannedItem[] = [];
    const seenRoles = new Set<string>();
    for (const c of candidates(v, (key) => {
      const current = role(key);
      return !!current?.recentlyDone && !current.lastFailure;
    })) {
      const r = role(c.roleKey);
      if (!r) continue;
      const projectId = c.needsProject || c.step === "start_project" ? (v.activeProject?.id ?? v.backlogProject?.id ?? null) : null;
      const base = { ventureId: v.id, roleId: r.id, roleKey: r.key, projectId, step: c.step as PlanStep, title: c.title, expected: exp(c.risk) };
      if (c.step === "task" && seenRoles.has(r.key)) continue;
      if (r.paused) {
        items.push({ ...base, rationale: `${c.rationale} Skipped: ${r.name} is paused.`, state: "skipped", blocker: "Agent role is paused" });
        continue;
      }
      if (c.step === "task" && r.waiting) {
        const approved = r.waiting.status === "approved";
        items.push({
          ...base,
          step: "wait",
          title: approved ? `Approved, not run yet: ${r.waiting.title}` : `Waiting for your decision: ${r.waiting.title}`,
          rationale: approved
            ? `${r.name}'s approved proposal has not run (blocked, expired or outcome unknown). Open it to run, renew or check it; new work for this role waits.`
            : `${r.name} already has a proposal waiting for your decision. New work for this role waits until it is decided.`,
          state: "awaiting_approval",
          waitingProposalId: r.waiting.proposalId,
        });
        seenRoles.add(r.key);
        continue;
      }
      const failedTask = c.step === "task" && r.lastFailure?.status !== "blocked" ? r.lastFailure : null;
      const failedCount = failedTask ? Math.max(1, failedTask.consecutiveFailures ?? 1) : 0;
      if (c.step === "task" && r.lastFailure && (r.lastFailure.status === "blocked" || failedCount >= 3)) {
        const reason = r.lastFailure.status === "blocked"
          ? `The last task was blocked (${r.lastFailure.error.slice(0, 160)}). This needs a connection or limit change.`
          : `The role has failed ${failedCount} consecutive task runs. The automatic repair limit is reached; inspect the latest failure.`;
        items.push({ ...base, rationale: `${c.rationale} ${reason}`, state: "needs_attention", blocker: reason });
        seenRoles.add(r.key);
        continue;
      }
      const feedback = c.step === "task" && r.feedback ? r.feedback : null;
      const retryNote = failedTask
        ? `Automatic repair attempt ${failedCount + 1} of 3. Diagnose and correct the previous failure: ${failedTask.error.slice(0, 300)}`
        : feedback;
      queue.push({
        ...base,
        rationale: failedTask
          ? `${c.rationale} Automatically retries after failure ${failedCount}/3 with the error supplied as corrective feedback.`
          : feedback ? `${c.rationale} Uses your last feedback: "${feedback.slice(0, 160)}".` : c.rationale,
        state: "planned",
        brief: c.brief,
        revisionNote: retryNote,
        trendId: c.trendId,
      });
      if (c.step === "task") seenRoles.add(r.key);
    }
    queues.set(v.id, queue);
  }

  // Round-robin allocation in priority order until the task limit is reached.
  let used = 0;
  const allocated: PlannedItem[] = [];
  for (let round = 0; ; round++) {
    let any = false;
    for (const v of ordered) {
      const next = queues.get(v.id)?.[round];
      if (!next) continue;
      any = true;
      if (used < input.taskLimit) {
        allocated.push(next);
        used++;
      } else allocated.push({ ...next, state: "skipped", blocker: `Cycle task limit reached (${input.taskLimit})`, rationale: `${next.rationale} Deferred: the cycle task limit (${input.taskLimit}) was reached.` });
    }
    if (!any) break;
  }

  const planned = allocated.filter((i) => i.state === "planned").length;
  const waiting = items.filter((i) => i.state === "awaiting_approval").length;
  const blockers = items.filter((i) => i.step === "blocker" && i.state === "needs_attention").length;
  const summary = `${gapText}${input.agentProviderNote ? ` ${input.agentProviderNote}` : ""} Planned ${planned} internal step(s) across ${ordered.filter((v) => v.status === "active").length} active venture(s); ${waiting} waiting on your approval; ${blockers} blocker(s) need a connection or a human decision.`;
  return { gapText, summary, stopReason: null, items: [...allocated, ...items] };
}
