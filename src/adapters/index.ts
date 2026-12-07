// External platform adapter boundary. Demo adapters never contact a platform and always report
// "simulated". Live adapters: Roblox (game passes; place publishing) and YouTube uploads, each only when configured.
import { actionHash, findUsableApproval, type ApprovalLike, type ExpiryPolicy, type VentureKind } from "@/domain/rules";
import { createRobloxGamePassAdapter, createRobloxPlacePublishAdapter, robloxConfig } from "./roblox";
import { createYouTubeUploadAdapter, youtubeConfig } from "./youtube";

export interface ActionRequest {
  proposalId: string;
  ventureId: string;
  actionType: string;
  expectedCostMinor: number | null;
  currency: string;
  payload: Record<string, unknown>;
  /** Local build file for publish actions. Not part of the approval hash; the payload binds its sha256. */
  artifactPath?: string;
}

export interface PerformResult {
  mode: "simulated" | "live";
  message: string;
  /** Structured platform reference, e.g. a Roblox product ID or place version number. */
  externalRef?: string | null;
}

export interface ActionOutcome extends PerformResult {
  approvalId: string;
}

export interface ExternalActionAdapter {
  key: string;
  name: string;
  mode: "demo" | "live";
  connected: boolean;
  actionTypes: string[];
  /** Validate without side effects before consuming a live approval. */
  validate?(req: ActionRequest): void;
  /** Async readiness check (e.g. sign-in) before consuming a live approval; must not change anything on the platform. */
  preflight?(req: ActionRequest): Promise<void>;
  perform(req: ActionRequest): Promise<PerformResult>;
}

export class ApprovalRequiredError extends Error {}

/**
 * The only way to run an external action. Checks for an approval that matches the exact
 * action hash and is unused, at execution time. The caller must mark it used atomically.
 */
export async function executeWithApproval(
  adapter: ExternalActionAdapter,
  req: ActionRequest,
  approvals: ApprovalLike[],
  reserve?: (approvalId: string) => void,
  policy?: ExpiryPolicy,
): Promise<ActionOutcome> {
  if (!adapter.actionTypes.includes(req.actionType)) throw new Error(`${adapter.name} does not support ${req.actionType}`);
  const approval = findUsableApproval(approvals, req.proposalId, actionHash(req), policy);
  if (!approval) throw new ApprovalRequiredError("No matching, unused, unexpired approval for this exact action.");
  adapter.validate?.(req);
  // Predictable failures (bad sign-in, expired time) must leave the approval unused.
  await adapter.preflight?.(req);
  reserve?.(approval.id);
  const out = await adapter.perform(req);
  return { ...out, approvalId: approval.id };
}

class DemoActionAdapter implements ExternalActionAdapter {
  mode = "demo" as const;
  connected = false;
  constructor(public key: string, public name: string, public actionTypes: string[]) {}
  async perform(req: ActionRequest) {
    return {
      mode: "simulated" as const,
      message: `Simulated only — no live action taken. ${this.name} is not connected; "${req.actionType}" was recorded as a demo outcome.`,
    };
  }
}

export const ADAPTERS: ExternalActionAdapter[] = [
  new DemoActionAdapter("social_demo", "Social publishing (demo)", ["schedule_post"]),
  new DemoActionAdapter("roblox_demo", "Roblox Open Cloud (demo)", ["publish_game", "publish_game_update", "enable_purchase", "promote_purchase"]),
  new DemoActionAdapter("shop_demo", "Shop platform (demo)", ["create_listing", "edit_listing"]),
  new DemoActionAdapter("payments_demo", "Payments / ads (demo)", ["spend_money", "change_external_settings"]),
];

/** `payload` picks the platform for posts: only a YouTube post goes to the live YouTube adapter. */
export function adapterFor(actionType: string, payload?: Record<string, unknown>): ExternalActionAdapter | undefined {
  if (actionType === "schedule_post" && payload?.platform === "youtube" && youtubeConfig().configured) return createYouTubeUploadAdapter();
  if (actionType === "enable_purchase" && robloxConfig().configured) return createRobloxGamePassAdapter();
  if (actionType === "publish_game_update" && robloxConfig().placeConfigured) return createRobloxPlacePublishAdapter();
  return ADAPTERS.find((a) => a.actionTypes.includes(actionType));
}

export function robloxIntegrationStatus() {
  const config = robloxConfig();
  return {
    configured: config.configured,
    hasApiKey: Boolean(config.apiKey),
    universeId: config.universeId,
    hasUniverseId: Boolean(config.universeId),
    placeId: config.placeId,
    placeConfigured: config.placeConfigured,
  };
}

// ---- Trend sources -------------------------------------------------------

export interface TrendInput {
  externalId: string;
  ventureKind: VentureKind;
  topic: string;
  sourceName: string;
  sourceUrl: string | null;
  observedAt: string;
  ventureFit: string;
  confidence: "low" | "medium" | "high";
  confidenceNote: string;
  interpretation: string;
  suggestedExperiment: string;
  risks: string;
}

export interface TrendSource {
  key: string;
  name: string;
  mode: "demo" | "live";
  fetch(now: Date): Promise<TrendInput[]>;
}

export { YouTubeTrendSource } from "./youtubeTrends";

const ago = (now: Date, days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();

/** Seeded examples. No scraping; a permitted live integration would replace this. */
export class DemoTrendSource implements TrendSource {
  key = "demo_trends";
  name = "Demo trend source";
  mode = "demo" as const;
  constructor(private batch: 1 | 2 = 1) {}
  async fetch(now: Date): Promise<TrendInput[]> {
    const first: TrendInput[] = [
      {
        externalId: "demo-v-001",
        ventureKind: "video",
        topic: "Short 'one-minute fix' home repair clips",
        sourceName: "Demo platform search panel",
        sourceUrl: null,
        observedAt: ago(now, 2),
        ventureFit: "Video studio: practical, low-cost to film",
        confidence: "medium",
        confidenceNote: "Estimate based on a few demo observations over one week.",
        interpretation: "Viewers may favour fast, practical fixes over long tutorials.",
        suggestedExperiment: "Post 2 original fix clips with different hooks; compare 3-second retention.",
        risks: "Safety-sensitive topics need accurate advice; crowded niche.",
      },
      {
        externalId: "demo-v-002",
        ventureKind: "video",
        topic: "Desk plant care myths",
        sourceName: "Demo community forum digest",
        sourceUrl: "https://example.com/demo/plant-myths",
        observedAt: ago(now, 12),
        ventureFit: "Video studio: myth-busting format",
        confidence: "low",
        confidenceNote: "Single source, small sample. Treat as weak signal.",
        interpretation: "Myth-busting angle could drive comments, but interest is uncertain.",
        suggestedExperiment: "One myth-busting short; measure comments per 1k views.",
        risks: "Claims must be accurate; limited evidence.",
      },
      {
        externalId: "demo-r-001",
        ventureKind: "roblox",
        topic: "Cozy co-op gardening games",
        sourceName: "Demo discovery chart snapshot",
        sourceUrl: null,
        observedAt: ago(now, 5),
        ventureFit: "Roblox studio: simple loop, friend play",
        confidence: "medium",
        confidenceNote: "Estimate from a demo chart snapshot; rankings shift quickly.",
        interpretation: "There may be room for a calm, cooperative loop with cosmetic rewards.",
        suggestedExperiment: "Prototype a 10-minute loop; playtest with 5 users.",
        risks: "Many similar games; retention depends on content cadence.",
      },
      {
        externalId: "demo-s-001",
        ventureKind: "shop",
        topic: "Minimal botanical line-art on everyday goods",
        sourceName: "Demo marketplace search panel",
        sourceUrl: "https://example.com/demo/botanical-line-art",
        observedAt: ago(now, 3),
        ventureFit: "Shop: original illustrations, print-on-demand friendly",
        confidence: "medium",
        confidenceNote: "Estimate from demo search volume; not a sales forecast.",
        interpretation: "Simple original line art may suit totes and mugs.",
        suggestedExperiment: "Draft 2 original designs; list one after IP review and cost quote.",
        risks: "Style is common; avoid resemblance to existing sellers' designs.",
      },
      {
        externalId: "demo-s-002",
        ventureKind: "shop",
        topic: "Retro arcade-style pixel patterns",
        sourceName: "Demo social listening export",
        sourceUrl: null,
        observedAt: ago(now, 41),
        ventureFit: "Shop: patterns for stickers",
        confidence: "low",
        confidenceNote: "Old observation (stale); confidence is a rough estimate.",
        interpretation: "Generic pixel patterns could work if they avoid recognizable game IP.",
        suggestedExperiment: "Hold until refreshed data is available.",
        risks: "High IP risk: must not resemble existing game characters or logos.",
      },
    ];
    const second: TrendInput[] = [
      {
        externalId: "demo-v-003",
        ventureKind: "video",
        topic: "Budget meal-prep in under 20 minutes",
        sourceName: "Demo platform search panel",
        sourceUrl: null,
        observedAt: ago(now, 1),
        ventureFit: "Video studio: repeatable series",
        confidence: "low",
        confidenceNote: "New demo observation, one day of data.",
        interpretation: "A series format could be tested cheaply.",
        suggestedExperiment: "Three-episode test series; compare follows per episode.",
        risks: "Very crowded topic.",
      },
      {
        externalId: "demo-r-002",
        ventureKind: "roblox",
        topic: "Short puzzle rooms for quick sessions",
        sourceName: "Demo discovery chart snapshot",
        sourceUrl: null,
        observedAt: ago(now, 1),
        ventureFit: "Roblox studio: backlog idea",
        confidence: "low",
        confidenceNote: "Single demo snapshot.",
        interpretation: "May suit players with short sessions.",
        suggestedExperiment: "Paper-prototype 3 rooms before building.",
        risks: "Puzzle content is expensive to produce.",
      },
    ];
    return this.batch === 1 ? first : second;
  }
}
