// Typed agent output schemas. Every agent result is validated here before the app accepts it.
import { z } from "zod";

const text = z.string().trim().min(1);
const confidence = z.enum(["low", "medium", "high"]);
const minorAmount = z.number().int().nonnegative();

export const findingSchema = z.object({
  observation: text,
  source: text,
  sourceUrl: z.string().url().nullable(),
  observedAt: z.string().datetime(),
  confidence,
  uncertainty: text,
});

export const researchBody = z.object({
  findings: z.array(findingSchema).min(1),
  caveats: text,
});

export const gameConceptsBody = z.object({
  concepts: z.array(z.object({
    title: text.max(60),
    gameplayMode: z.literal("collect_upgrade"),
    coreLoop: text.max(180),
    progression: text.max(120),
    levels: z.array(text.max(64)).min(3).max(20),
    audience: text.max(100),
    sessionLength: text.max(40),
    risks: text.max(160),
    themePalette: z.enum(["garden", "cosmic", "ocean", "volcano", "candy", "sky"]),
    collectibleName: text.max(16),
    currencyName: text.max(18),
    upgradeName: text.max(20),
  })).length(3),
  recommendedIndex: z.number().int().min(0).max(2),
  selectionRationale: text.max(240),
});

export const PLATFORMS = ["youtube", "instagram", "tiktok"] as const;

export const videoConceptBody = z.object({
  topic: text,
  audience: text,
  hook: text,
  script: text,
  storyboard: z.array(text).min(1),
  caption: text,
  targetPlatform: z.enum(PLATFORMS),
  platformAdaptations: z.record(z.enum(PLATFORMS), text),
  sourceEvidence: z.array(text).min(1),
  originalityNotes: text,
  estimatedEffortHours: z.number().positive(),
  // Animated film mode: the complete Night Reel 3D film spec as JSON text (format: the studio's AUTHORING guide).
  filmSpec: z.string().optional(),
});

export const gameDesignBody = z.object({
  gameName: text.max(60),
  coreLoop: text.max(180),
  progression: text.max(120),
  levels: z.array(text.max(64)).min(1).max(20),
  rewards: z.array(text.max(100)).min(1).max(12),
  updateIdeas: z.array(text.max(140)).min(1).max(12),
  themePalette: z.enum(["garden", "cosmic", "ocean", "volcano", "candy", "sky"]),
  collectibleName: text.max(16),
  currencyName: text.max(18),
  upgradeName: text.max(20),
});

export const reviewBody = z.object({
  checks: z.array(z.object({ check: text, result: z.enum(["pass", "fail", "unresolved"]), note: text })).min(1),
  verdict: text,
});

export const productConceptBody = z.object({
  productType: text,
  audience: text,
  trendEvidence: z.array(text).min(1),
  designBrief: text,
  artwork: z.object({
    motif: z.enum(["wildflower", "fern", "mountain_sun", "mushroom", "citrus", "ocean_wave"]),
    palette: z.enum(["forest_cream", "terracotta_sage", "midnight_gold", "coastal_blue"]),
    composition: z.enum(["center_emblem", "vertical_sprig"]),
  }),
  productionAssumptions: text,
  draftTitle: text,
  draftDescription: text,
  priceAssumptionMinor: minorAmount,
  estimatedUnitCostMinor: minorAmount.nullable(),
  ipReviewStatus: z.literal("unresolved"), // only a human can complete IP review
});

export const performanceBody = z.object({
  metricsSummary: text,
  observations: z.array(text).min(1),
  experiments: z.array(z.object({ hypothesis: text, change: text, measure: text })).min(1),
  dataCaveats: text,
});

// Exact action payloads. Approval binds to these fields.
export const actionPayloads = {
  schedule_post: z.object({
    platform: z.enum(PLATFORMS),
    scheduledFor: z.string().datetime(),
    videoTitle: text,
    caption: text,
  }),
  publish_game_update: z.object({
    gameName: text,
    version: text,
    changelog: z.array(text).min(1),
    // Added by VentureOS (not the agent) when a passed build exists, so approval binds the exact build file.
    buildSha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  }),
  enable_purchase: z.object({
    gameName: text,
    // One-time items are Roblox game passes (developer products are repeatable, so a one-time item there can be bought twice).
    purchaseType: z.literal("game_pass"),
    itemName: z.string().trim().min(1).max(50), // Kept at 50 characters, the limit Roblox enforced on product names.
    priceRobux: z.number().int().positive(),
    description: text,
    optional: z.literal(true), // purchases must be optional
    randomizedReward: z.literal(false), // no loot boxes / gambling mechanics
    pricingShownBeforePurchase: z.literal(true),
  }),
  create_listing: z.object({
    storePlatform: text,
    title: text,
    description: text,
    priceMinor: minorAmount,
    currency: z.string().regex(/^[A-Z]{3}$/),
  }),
  spend_money: z.object({ purpose: text, vendor: text, amountMinor: minorAmount }),
} as const;
export type ProposableAction = keyof typeof actionPayloads;

export const proposedActionSchema = z.object({
  actionType: z.enum(Object.keys(actionPayloads) as [ProposableAction, ...ProposableAction[]]),
  title: text,
  scope: text,
  payload: z.record(z.string(), z.unknown()),
  expectedCostMinor: minorAmount.nullable(),
});

export const envelopeSchema = z.object({
  kind: z.enum(["research", "idea", "draft", "review"]),
  title: text,
  summary: text,
  body: z.unknown(),
  proposedAction: proposedActionSchema.optional(),
});

export type AgentEnvelope = z.infer<typeof envelopeSchema>;
export type ProposedAction = z.infer<typeof proposedActionSchema>;
