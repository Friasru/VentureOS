// Pure business rules: approval scope, pauses, one-active-build, freshness.
import { createHash } from "node:crypto";

export type VentureKind = "video" | "roblox" | "shop";

/** Action types that always require explicit, single-use human approval. */
export const ACTION_TYPES = {
  schedule_post: "Publish / schedule short-form video",
  publish_game: "Publish Roblox game",
  publish_game_update: "Publish Roblox game update",
  enable_purchase: "Enable / change in-game purchase",
  promote_purchase: "Promote in-game purchase",
  create_listing: "Create live product listing",
  edit_listing: "Edit live product listing",
  spend_money: "Spend money / buy ads / start paid service",
  change_external_settings: "Change credentials, permissions or external settings",
} as const;
export type ActionType = keyof typeof ACTION_TYPES;

/** Actions that cross the final upload/publish boundary and stay in the operator handoff. */
export const UPLOAD_ACTIONS = new Set<ActionType>([
  "schedule_post",
  "publish_game",
  "publish_game_update",
  "create_listing",
  "edit_listing",
]);

/** Explicit allowlist for work the autonomous company loop may execute itself. */
export const AUTOPILOT_ACTIONS = new Set<ActionType>(["enable_purchase", "promote_purchase", "spend_money"]);

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Hash of the exact action. Any change to type, venture, cost or payload yields a different hash. */
export function actionHash(a: {
  proposalId: string;
  ventureId: string;
  actionType: string;
  expectedCostMinor: number | null;
  currency: string;
  payload: unknown;
}): string {
  // Pick the bound fields explicitly so extra request fields (e.g. a build path) never change the hash.
  const { proposalId, ventureId, actionType, expectedCostMinor, currency, payload } = a;
  return createHash("sha256").update(canonical({ proposalId, ventureId, actionType, expectedCostMinor, currency, payload })).digest("hex");
}

export interface ApprovalLike {
  id: string;
  proposal_id: string;
  decision: "approved" | "rejected" | "changes_requested";
  payload_hash: string;
  used_at: string | null;
  decided_at?: string;
}

export interface ExpiryPolicy {
  now: Date;
  ttlHours: number;
}

/** When an approval stops authorizing anything. */
export const approvalExpiresAt = (decidedAt: string, ttlHours: number) => new Date(new Date(decidedAt).getTime() + ttlHours * 3_600_000);

export function approvalExpired(a: { decided_at?: string }, policy: ExpiryPolicy): boolean {
  if (!a.decided_at) return true; // no decision time: cannot prove it is still valid
  return approvalExpiresAt(a.decided_at, policy.ttlHours).getTime() <= policy.now.getTime();
}

/** Find an approval that authorizes exactly this action, has not been used and (with a policy) has not expired. */
export function findUsableApproval(
  approvals: ApprovalLike[],
  proposalId: string,
  currentHash: string,
  policy?: ExpiryPolicy,
): ApprovalLike | null {
  return (
    approvals.find(
      (a) =>
        a.proposal_id === proposalId &&
        a.decision === "approved" &&
        a.payload_hash === currentHash &&
        a.used_at === null &&
        !(policy && approvalExpired(a, policy)),
    ) ?? null
  );
}

export interface PauseState {
  globalPaused: boolean;
  ventureStatus: "active" | "paused" | "archived";
  agentPaused: boolean;
}

/** Returns a reason string if new work is blocked, otherwise null. */
export function pauseBlock(s: PauseState): string | null {
  if (s.globalPaused) return "Global pause is on";
  if (s.ventureStatus === "archived") return "Venture is archived";
  if (s.ventureStatus === "paused") return "Venture is paused";
  if (s.agentPaused) return "Agent role is paused";
  return null;
}

/** Owner decision 2026-12-06: the in-app video engines (slides and Night Reel toon films) are retired. Every new
 * video is a 3D Reel built in Claude Code (video-producer + blender_kit), passed by the CEO reviewer and imported. */
export const VIDEO_ENGINE_RETIRED =
  "In-app video rendering (slides and toon films) is retired. New videos are 3D Reels made in Claude Code by the video-producer agent with the Blender kit, passed by the CEO reviewer, then brought in with \"Import finished videos\".";

export function retiredVideoEngineBlock(kind: string, roleKey: string): string | null {
  return kind === "video" && roleKey === "concept_writer" ? VIDEO_ENGINE_RETIRED : null;
}

/** Roblox ventures may have at most one active game build. */
export function activeBuildBlock(kind: VentureKind, activeProjectCount: number): string | null {
  if (kind === "roblox" && activeProjectCount >= 1)
    return "This Roblox venture already has an active game build. Ship or archive it first.";
  return null;
}

export type Freshness = "fresh" | "aging" | "stale";
export function freshness(observedAt: string, now: Date): Freshness {
  const days = (now.getTime() - new Date(observedAt).getTime()) / 86_400_000;
  if (days <= 7) return "fresh";
  if (days <= 30) return "aging";
  return "stale";
}

/** Spend-cap check. Unknown cost on a spend action blocks execution rather than assuming zero. */
export function spendCapBlock(opts: {
  actionType: string;
  expectedCostMinor: number | null;
  capMinor: number | null;
  spentThisMonthMinor: number | null;
  /** what the cap belongs to, for the message */
  scope?: string;
}): string | null {
  const scope = opts.scope ?? "venture's monthly spend cap";
  const isSpend = opts.actionType === "spend_money" || opts.actionType === "promote_purchase";
  if (isSpend && opts.expectedCostMinor === null) return "Expected cost is unknown; a spend action cannot run without a known cost.";
  if (opts.expectedCostMinor === null || opts.expectedCostMinor === 0 || opts.capMinor === null) return null;
  if (opts.spentThisMonthMinor === null) return `Month-to-date spend includes unknown amounts; cannot verify the ${scope}.`;
  if (opts.spentThisMonthMinor + opts.expectedCostMinor > opts.capMinor)
    return `This action would exceed the ${scope}.`;
  return null;
}
