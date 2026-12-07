// Specialized agent roles: each accepts a task and produces one typed result.
import type { ZodTypeAny } from "zod";
import type { VentureKind } from "@/domain/rules";
import {
  actionPayloads,
  envelopeSchema,
  gameConceptsBody,
  gameDesignBody,
  performanceBody,
  productConceptBody,
  researchBody,
  reviewBody,
  videoConceptBody,
  type AgentEnvelope,
  type ProposableAction,
} from "./schemas";

export interface RoleDef {
  key: string;
  name: string;
  description: string;
  taskLabel: string;
  resultKind: AgentEnvelope["kind"];
  body: ZodTypeAny;
  allowedActions: ProposableAction[];
  /** role needs a project (e.g. designing an update for the active game) */
  needsProject?: boolean;
}

export const ROLES: Record<VentureKind, RoleDef[]> = {
  video: [
    {
      key: "trend_researcher",
      name: "Trend researcher",
      description: "Identifies candidate topics and records sources, dates and uncertainty.",
      taskLabel: "Research candidate topics",
      resultKind: "research",
      body: researchBody,
      allowedActions: [],
    },
    {
      key: "concept_writer",
      name: "Concept writer",
      description: "Proposes an original hook, short script, storyboard, caption and platform adaptations.",
      taskLabel: "Write an original video concept",
      resultKind: "draft",
      body: videoConceptBody,
      allowedActions: ["schedule_post"],
    },
    {
      key: "performance_analyst",
      name: "Performance analyst",
      description: "Summarizes provided metrics and suggests experiments.",
      taskLabel: "Analyze recorded metrics",
      resultKind: "research",
      body: performanceBody,
      allowedActions: [],
    },
  ],
  roblox: [
    {
      key: "game_researcher",
      name: "Game researcher",
      description: "Proposes small game concepts with a clear gameplay loop and audience.",
      taskLabel: "Propose small game concepts",
      resultKind: "idea",
      body: gameConceptsBody,
      allowedActions: [],
    },
    {
      key: "game_designer",
      name: "Game designer",
      description: "Drafts progression, levels, rewards and update ideas for the active build.",
      taskLabel: "Draft design for the active game",
      resultKind: "draft",
      body: gameDesignBody,
      allowedActions: ["publish_game_update"],
      needsProject: true,
    },
    {
      key: "monetization_reviewer",
      name: "Monetization reviewer",
      description: "Checks that a proposed purchase is optional, clearly described and fair.",
      taskLabel: "Review an optional purchase idea",
      resultKind: "review",
      body: reviewBody,
      allowedActions: ["enable_purchase"],
      needsProject: true,
    },
  ],
  shop: [
    {
      key: "trend_researcher",
      name: "Trend researcher",
      description: "Records product and style opportunities with source and date.",
      taskLabel: "Research product/style opportunities",
      resultKind: "research",
      body: researchBody,
      allowedActions: [],
    },
    {
      key: "product_designer",
      name: "Product designer",
      description: "Proposes original product concepts and a draft listing.",
      taskLabel: "Design an original product + draft listing",
      resultKind: "draft",
      body: productConceptBody,
      allowedActions: ["create_listing"],
      needsProject: true,
    },
    {
      key: "listing_reviewer",
      name: "Listing reviewer",
      description: "Checks listing completeness, pricing assumptions and IP-review status.",
      taskLabel: "Review a draft listing",
      resultKind: "review",
      body: reviewBody,
      allowedActions: [],
      needsProject: true,
    },
  ],
};

export function roleDef(kind: VentureKind, key: string): RoleDef | undefined {
  return ROLES[kind].find((r) => r.key === key);
}

export type ValidationResult = { ok: true; result: AgentEnvelope } | { ok: false; errors: string[] };

function issues(prefix: string, err: { issues: { path: PropertyKey[]; message: string }[] }): string[] {
  return err.issues.map((i) => `${prefix}${i.path.map(String).join(".") || "(root)"}: ${i.message}`);
}

/** Application-boundary validation of raw agent output. */
export function validateAgentOutput(role: RoleDef, raw: unknown): ValidationResult {
  const env = envelopeSchema.safeParse(raw);
  if (!env.success) return { ok: false, errors: issues("", env.error) };
  const errors: string[] = [];
  if (env.data.kind !== role.resultKind) errors.push(`kind: expected "${role.resultKind}", got "${env.data.kind}"`);
  const body = role.body.safeParse(env.data.body);
  if (!body.success) errors.push(...issues("body.", body.error));
  const action = env.data.proposedAction;
  if (action) {
    if (!role.allowedActions.includes(action.actionType))
      errors.push(`proposedAction.actionType: "${action.actionType}" is not allowed for ${role.name}`);
    const payload = actionPayloads[action.actionType].safeParse(action.payload);
    if (!payload.success) errors.push(...issues("proposedAction.payload.", payload.error));
  }
  return errors.length ? { ok: false, errors } : { ok: true, result: { ...env.data, body: body.data } };
}
