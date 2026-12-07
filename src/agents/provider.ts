// Agent provider boundary. Providers return raw output plus call metadata; the app validates
// the output (see roles.ts). Providers never create proposals or take external actions.
import type { VentureKind } from "@/domain/rules";

export interface AgentInput {
  ventureKind: VentureKind;
  ventureName: string;
  roleKey: string;
  brief: string;
  now: string; // ISO timestamp from the app clock
  currency: string;
  companyGoal?: { month: string; monthlyNetProfitTargetMinor: number; currency: string };
  project?: { id: string; name: string; details: Record<string, unknown> } | null;
  trends?: { topic: string; source: string; url: string | null; observedAt: string; confidence: string }[];
  metrics?: { platform: string; metric: string; value: number; periodEnd: string; provenance: string }[];
  revisionNote?: string | null;
  /** demo only: deliberately return malformed output to exercise the validation path */
  simulateInvalid?: boolean;
  /** paid providers: block the call if the worst-case cost exceeds this (micro-USD) */
  costLimitUsdMicros?: number;
  /** retries only: the agent's previous output, so it can fix the failed acceptance checks */
  previousOutput?: unknown;
  /** Animated film mode (video concept writer): the studio's authoring guide and one approved example spec. */
  film?: { guide: string; example: string };
}

export type ProviderKind = "demo" | "anthropic";

/** What a call cost and used. Cost null = unknown (never treat as zero). */
export interface CallMeta {
  model: string | null;
  usage: Record<string, number | null> | null;
  costPrecheckUsdMicros: number | null;
  apiCostUsdMicros: number | null;
  costNote: string;
  stopReason?: string | null;
  /** "ok" if the API answered, "error" for auth/network failures; undefined if no call was attempted */
  connection?: "ok" | "error";
}

export interface ProviderResult {
  output: unknown;
  meta?: CallMeta;
}

/** blocked = no call was made (e.g. cost limit); failed = the call errored or was unusable. */
export class ProviderError extends Error {
  constructor(
    message: string,
    public kind: "blocked" | "failed",
    public meta?: CallMeta,
  ) {
    super(message);
  }
}

export interface AgentProvider {
  id: string;
  kind: ProviderKind;
  mode: "demo" | "live";
  run(input: AgentInput): Promise<ProviderResult>;
}

function pick<T>(arr: T[], seed: string): T {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return arr[h % arr.length];
}

function daysFrom(iso: string, days: number): string {
  return new Date(new Date(iso).getTime() + days * 86_400_000).toISOString();
}

const UNCERTAIN = "Demo hypothesis only. Trend signals do not reliably predict results; validate with a small test.";

function robloxProductNameFromBrief(brief: string): string {
  let name = brief.trim().split(/[\r\n.!?;]/, 1)[0]?.trim() ?? "";
  name = name
    .replace(/^(?:please\s+)?(?:review|create|add|make|design)\s+/i, "")
    .replace(/^(?:an?\s+)?optional\s+/i, "")
    .replace(/\s+(?:cosmetic|item|purchase)\b.*$/i, "")
    .replace(/^['"“”]+|['"“”]+$/g, "")
    .trim();
  if (!name) name = brief.trim();
  const chars = Array.from(name);
  if (chars.length > 50) name = chars.slice(0, 50).join("").trimEnd();
  return name ? name.replace(/\b\p{L}/gu, (char) => char.toLocaleUpperCase()) : "Cosmetic Item";
}

/** Deterministic, offline provider. Same input -> same output. Never claims live data. */
export class DemoProvider implements AgentProvider {
  id = "demo-deterministic-v1";
  kind = "demo" as const;
  mode = "demo" as const;

  async run(i: AgentInput): Promise<ProviderResult> {
    return { output: await this.generate(i) };
  }

  private async generate(i: AgentInput): Promise<unknown> {
    if (i.simulateInvalid) {
      // Missing body fields and a disallowed action: must be rejected at the boundary.
      return {
        kind: "draft",
        title: "Malformed demo output",
        summary: "",
        body: { hook: 42 },
        proposedAction: { actionType: "spend_money", title: "Buy ads", scope: "", payload: {}, expectedCostMinor: null },
      };
    }
    let brief = i.brief.trim() || "general exploration";
    // The demo provider cannot actually apply edits; say so instead of claiming a revision.
    const acceptanceRetry = !!i.revisionNote?.startsWith("Acceptance checks failed");
    const wants = (id: string) => !!i.revisionNote?.includes(`[acceptance:${id}]`);
    const note = acceptanceRetry
      ? " Retried after failed acceptance checks; the demo provider applies a template fix only where it has one."
      : i.revisionNote
        ? ` Operator note received: "${i.revisionNote}". Demo provider regenerates from templates and may not apply it — review carefully.`
        : "";
    const trendFindings = (i.trends ?? []).slice(0, 3).map((t) => ({
      observation: t.topic,
      source: `${t.source} (demo seed)`,
      sourceUrl: t.url,
      observedAt: t.observedAt,
      confidence: t.confidence,
      uncertainty: UNCERTAIN,
    }));
    const projectName = i.project?.name ?? "Untitled";

    switch (`${i.ventureKind}:${i.roleKey}`) {
      case "video:trend_researcher":
      case "shop:trend_researcher":
        return {
          kind: "research",
          title: `Research: ${brief}`,
          summary: `Collected ${Math.max(trendFindings.length, 1)} candidate signal(s) for "${brief}". All are hypotheses from demo sources.${note}`,
          body: {
            findings: trendFindings.length
              ? trendFindings
              : [
                  {
                    observation: `Operator-provided focus: ${brief}`,
                    source: "Operator brief (no external source)",
                    sourceUrl: null,
                    observedAt: i.now,
                    confidence: "low",
                    uncertainty: UNCERTAIN,
                  },
                ],
            caveats: "Demo provider: findings come from seeded demo trend items, not live platform data.",
          },
        };

      case "video:concept_writer": {
        const platform = /Target platform: youtube/i.test(brief) ? "youtube" : pick(["tiktok", "youtube", "instagram"] as const, brief);
        // The platform instruction is for the agent, not part of the topic.
        brief = brief.replace(/\s*Target platform:.*$/i, "").trim() || brief;
        const title = `${brief[0].toUpperCase()}${brief.slice(1)} in 30 seconds`;
        const caption = `${title}. Original explainer — try it and tell us what worked.`;
        return {
          kind: "draft",
          title: `Video concept: ${title}`,
          summary: `Original 30-second concept for ${platform}.${note}`,
          body: {
            topic: brief,
            audience: "Curious beginners, 18–34, who want quick practical tips",
            hook: wants("hook_fits_screen")
              ? `"${Array.from(brief).slice(0, 28).join("").trim()}: the 3-second fix."`
              : wants("hook_short")
              ? `"Most people get ${Array.from(brief).slice(0, 40).join("").trim()} wrong. Here's the fix."`
              : `"Most people get ${brief} wrong in the first 3 seconds — here's the fix."`,
            script: `Open on the problem (0–3s). Show one clear technique for ${brief} (3–20s). Recap and invite a comment with their result (20–30s).`,
            storyboard: ["Close-up of the problem", "Hands-on demonstration, 3 steps on screen", "Before/after side by side", "End card with question"],
            caption,
            targetPlatform: platform,
            platformAdaptations: {
              tiktok: "Vertical 9:16, on-screen captions, 25–30s",
              youtube: "Shorts 9:16, title card in first frame",
              instagram: "Reels 9:16, cover frame with readable text",
            },
            sourceEvidence: trendFindings.length ? trendFindings.map((f) => `${f.observation} — ${f.source}`) : ["Operator brief only; no external evidence"],
            originalityNotes: "Script, visuals and wording are original. Does not reuse another creator's script, branding, audio or distinctive artwork.",
            estimatedEffortHours: 3,
            // The free demo agent cannot write a film. It re-uses the studio's approved example so the render
            // pipeline can be tested; VentureOS marks the result as a pipeline test that can never be uploaded.
            ...(i.film ? { filmSpec: i.film.example } : {}),
          },
          proposedAction: {
            actionType: "schedule_post",
            title: `Schedule "${title}" on ${platform}`,
            scope: `Schedule ONE post of this exact video concept on ${platform} only, at the stated time, with the stated caption. Does not cover other platforms, edits, or paid promotion.`,
            payload: { platform, scheduledFor: daysFrom(i.now, 3), videoTitle: title, caption },
            expectedCostMinor: 0,
          },
        };
      }

      case "video:performance_analyst": {
        const m = i.metrics ?? [];
        return {
          kind: "research",
          title: "Performance summary",
          summary: m.length ? `Summarized ${m.length} recorded metric snapshot(s).` : "No metrics recorded yet; nothing to analyze.",
          body: {
            metricsSummary: m.length
              ? m.slice(0, 5).map((x) => `${x.platform} ${x.metric}: ${x.value} (${x.provenance}, to ${x.periodEnd.slice(0, 10)})`).join("; ")
              : "No metric snapshots available.",
            observations: m.length ? ["Values are demo data; patterns may not hold with real audiences."] : ["Record metrics before drawing conclusions."],
            experiments: [{ hypothesis: "A question-style hook increases 3-second retention", change: "A/B two hooks on the next two posts", measure: "3-second retention and average watch time" }],
            dataCaveats: "Small sample. Demo values. Do not treat as a forecast.",
          },
        };
      }

      case "roblox:game_researcher":
        return {
          kind: "idea",
          title: `Ranked game concepts: ${brief}`,
          summary: `Three buildable collect-and-upgrade concepts for "${brief}". The recommended concept will be started and built automatically.${note}`,
          body: {
            concepts: [
              { title: "Garden Sprint", gameplayMode: "collect_upgrade", coreLoop: "Collect seeds → earn Leaves → upgrade a Watering Can → unlock meadow zones", progression: "Earn Leaves through play to unlock each of five zones; no paid shortcut is required.", levels: ["Meadow", "Riverbank", "Mushroom Grove", "Cloud Garden", "Flower Summit"], audience: "Players who enjoy calm, short progression loops", sessionLength: "5–10 min", risks: "Cozy collection games are common; test the first-session loop and return rate.", themePalette: "garden", collectibleName: "Seed", currencyName: "Leaves", upgradeName: "Watering Can" },
              { title: "Star Miner", gameplayMode: "collect_upgrade", coreLoop: "Collect star shards → earn Stardust → upgrade a Space Suit → unlock planets", progression: "Earn Stardust through play to open each of five planets; no paid shortcut is required.", levels: ["Moon Meadow", "Comet Canyon", "Blue Nebula", "Ringed Planet", "Star Summit"], audience: "Players who enjoy space themes and visible upgrades", sessionLength: "5–10 min", risks: "Space collection games are common; test whether the upgrade loop feels distinct.", themePalette: "cosmic", collectibleName: "Star Shard", currencyName: "Stardust", upgradeName: "Space Suit" },
              { title: "Coral Cove", gameplayMode: "collect_upgrade", coreLoop: "Collect pearls → earn Pearls → upgrade Dive Gear → unlock reef zones", progression: "Earn Pearls through play to open each of five reef zones; no paid shortcut is required.", levels: ["Tide Pool", "Kelp Forest", "Coral Arch", "Blue Trench", "Pearl Palace"], audience: "Players who enjoy ocean exploration and simple goals", sessionLength: "5–10 min", risks: "Ocean collection games are common; test navigation and session completion.", themePalette: "ocean", collectibleName: "Pearl", currencyName: "Pearls", upgradeName: "Dive Gear" },
            ],
            recommendedIndex: 0,
            selectionRationale: "Garden Sprint uses familiar, readable objects and short progression steps that fit the current safe collect-upgrade template; it is the lowest-scope concept to test before adding more mechanics.",
          },
        };

      case "roblox:game_designer": {
        const version = `0.${(brief.length % 8) + 2}.0`;
        const themeText = `${projectName} ${brief}`.toLowerCase();
        const palette = /space|star|moon|galaxy|cosmic/.test(themeText) ? "cosmic"
          : /ocean|sea|underwater|coral/.test(themeText) ? "ocean"
          : /volcano|lava|fire/.test(themeText) ? "volcano"
          : /candy|sweet|dessert/.test(themeText) ? "candy"
          : /sky|cloud|airship/.test(themeText) ? "sky"
          : "garden";
        const themeItems = {
          garden: { collectibleName: "Seed", currencyName: "Leaves", upgradeName: "Watering Can" },
          cosmic: { collectibleName: "Star Shard", currencyName: "Stardust", upgradeName: "Space Suit" },
          ocean: { collectibleName: "Pearl", currencyName: "Pearls", upgradeName: "Dive Gear" },
          volcano: { collectibleName: "Ember", currencyName: "Embers", upgradeName: "Heat Shield" },
          candy: { collectibleName: "Jellybean", currencyName: "Jellybeans", upgradeName: "Candy Cart" },
          sky: { collectibleName: "Cloud Puff", currencyName: "Clouds", upgradeName: "Glider" },
        }[palette];
        return {
          kind: "draft",
          title: `Design draft: ${projectName} v${version}`,
          summary: `Progression and update plan for ${projectName}.${note}`,
          body: {
            gameName: projectName,
            coreLoop: String(i.project?.details?.coreLoop ?? "Collect → upgrade → unlock"),
            progression: "5 zones, each unlocked by in-game currency earned through play. No paid shortcuts required.",
            levels: ["Zone 1: tutorial meadow", "Zone 2: river crossing", "Zone 3: cave", "Zone 4: sky islands", "Zone 5: summit"],
            rewards: ["Cosmetic badge per zone", "Daily play streak cosmetic (no paid component)"],
            updateIdeas: [`Focus for this update: ${brief}`, "Seasonal decorations", "Leaderboard reset"],
            themePalette: palette,
            ...themeItems,
          },
          proposedAction: {
            actionType: "publish_game_update",
            title: `Publish ${projectName} update v${version}`,
            scope: `Publish ONE update (v${version}) of ${projectName} with exactly the listed changelog. Does not enable purchases, paid promotion, or future updates.`,
            payload: { gameName: projectName, version, changelog: [`New content: ${brief}`, "Bug fixes", "Balance pass on zone 2"] },
            expectedCostMinor: 0,
          },
        };
      }

      case "roblox:monetization_reviewer":
        {
          const fullName = robloxProductNameFromBrief(brief);
          // Template fix for a failed "short item name" check: keep the first three words.
          const itemName = wants("item_name_short") ? fullName.split(/\s+/).slice(0, 3).join(" ") : fullName;
        return {
          kind: "review",
          title: `Monetization review: ${brief}`,
          summary: `Fairness review of an optional cosmetic purchase for ${projectName}.${note}`,
          body: {
            checks: [
              { check: "Purchase is optional", result: "pass", note: "Cosmetic only; all gameplay is reachable for free." },
              { check: "No randomized rewards", result: "pass", note: "Fixed item, no loot box or chance mechanics." },
              { check: "Price shown before purchase", result: "pass", note: "Price and contents appear on the prompt." },
              { check: "No manipulative targeting", result: "pass", note: "No countdowns, no pressure messaging, no targeting by spend history." },
            ],
            verdict: "Acceptable to propose. VentureOS may create the optional pass automatically after its fairness checks; publishing the game remains an upload handoff.",
          },
          proposedAction: {
            actionType: "enable_purchase",
            title: `Enable optional game pass "${itemName}" in ${projectName}`,
            scope: `Create ONE optional one-time game pass at the stated price in ${projectName}. Does not cover promotion, price changes or other items.`,
            payload: {
              purchaseType: "game_pass",
              gameName: projectName,
              itemName,
              priceRobux: 50,
              description: `Cosmetic ${itemName}. Visual only, no gameplay advantage.`,
              optional: true,
              randomizedReward: false,
              pricingShownBeforePurchase: true,
            },
            expectedCostMinor: 0,
          },
        };
        }

      case "shop:product_designer": {
        const title = `${projectName} — original ${brief}`;
        const price = 2400;
        return {
          kind: "draft",
          title: `Product concept: ${title}`,
          summary: `Original concept and draft listing. IP review unresolved until a human completes it.${note}`,
          body: {
            productType: String(i.project?.details?.productType ?? "Printed tote bag"),
            audience: "Shoppers who like minimal, nature-inspired designs",
            trendEvidence: trendFindings.length ? trendFindings.map((f) => `${f.observation} — ${f.source}`) : ["Operator brief only"],
            designBrief: `Original line-art illustration inspired by "${brief}". No logos, characters or third-party artwork.`,
            artwork: { motif: "wildflower", palette: "forest_cream", composition: "center_emblem" },
            productionAssumptions: "Print-on-demand, natural canvas, 2-colour print. Supplier not yet selected.",
            draftTitle: title,
            draftDescription: `An original ${brief} design on a durable canvas tote. Designed in-house.`,
            priceAssumptionMinor: price,
            estimatedUnitCostMinor: null,
            ipReviewStatus: "unresolved",
          },
          proposedAction: {
            actionType: "create_listing",
            title: `Create live listing "${title}"`,
            scope: "Create ONE live listing with exactly this title, description and price on the demo store. Does not cover edits, ads or additional products.",
            payload: { storePlatform: "Demo store (not connected)", title, description: `An original ${brief} design on a durable canvas tote.`, priceMinor: price, currency: i.currency },
            expectedCostMinor: null,
          },
        };
      }

      case "shop:listing_reviewer":
        return {
          kind: "review",
          title: `Listing review: ${projectName}`,
          summary: "Completeness and pricing review. IP review remains a human step.",
          body: {
            checks: [
              { check: "Title and description present", result: "pass", note: "Draft fields are filled." },
              { check: "Unit cost known", result: i.project?.details?.unitCostKnown ? "pass" : "unresolved", note: "Supplier quote needed before margin can be computed." },
              { check: "Trademark / copyright review", result: "unresolved", note: "Must be completed by a human operator." },
            ],
            verdict: "Not ready for listing until unit cost and IP review are resolved.",
          },
        };
    }
    throw new Error(`Demo provider has no template for ${i.ventureKind}:${i.roleKey}`);
  }
}

export const defaultProvider: AgentProvider = new DemoProvider();
