// Observable acceptance criteria for every agent role. Criteria are fixed before the agent builds anything;
// the same checks then run on each attempt's output. Pure: output + context in, results out.
import type { VentureKind } from "@/domain/rules";
import type { AgentEnvelope } from "./schemas";
import { fitsVideoCard, HOOK_LAYOUT, SHOT_LAYOUT } from "@/domain/videoText";
import { checkFilmSpec, FILM_SHOTS, FILM_WORDS } from "@/domain/filmSpec";

export interface Criterion {
  id: string;
  description: string;
}

export interface CheckResult extends Criterion {
  pass: boolean;
  detail: string;
}

export interface AcceptanceContext {
  now: string;
  projectName: string | null;
  currency: string;
  /** Names of Roblox products that already exist or are proposed (avoid duplicate live products). */
  existingProductNames: string[];
  /** Video concepts are animated 3D films (Night Reel studio connected) instead of narrated slides. */
  filmMode?: boolean;
}

export interface AcceptanceOutcome {
  results: CheckResult[];
  /** Things the checks could not verify. Recorded, not hidden. */
  limitations: string[];
}

type Body = Record<string, unknown>;
type Check = { c: Criterion; run: (r: AgentEnvelope, b: Body, ctx: AcceptanceContext, lim: string[]) => [boolean, string] };

const DAY = 86_400_000;
const PROMISE = /\b(guarantee[sd]?|guaranteed|100%|you will (earn|make|go viral)|get rich|risk[- ]free)\b/i;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const payload = (r: AgentEnvelope): Body => (r.proposedAction?.payload ?? {}) as Body;

const crit = (id: string, description: string, run: Check["run"]): Check => ({ c: { id, description }, run });

const RESEARCH: Check[] = [
  crit("sources_dated", "Every finding names a source and an observation date that is not in the future", (_r, b, ctx) => {
    const bad = arr(b.findings).filter((f) => {
      const x = f as Body;
      return !str(x.source) || !str(x.observedAt) || Date.parse(str(x.observedAt)) > Date.parse(ctx.now) + 60_000;
    });
    return [bad.length === 0, bad.length ? `${bad.length} finding(s) lack a source or have a future date` : `${arr(b.findings).length} finding(s) sourced and dated`];
  }),
  crit("uncertainty_stated", "Every finding states its uncertainty and a confidence level", (_r, b) => {
    const bad = arr(b.findings).filter((f) => str((f as Body).uncertainty).length < 10);
    return [bad.length === 0, bad.length ? `${bad.length} finding(s) without a real uncertainty note` : "uncertainty stated for all findings"];
  }),
  crit("fresh_evidence", "At least one finding was observed in the last 30 days", (_r, b, ctx) => {
    const fresh = arr(b.findings).filter((f) => Date.parse(ctx.now) - Date.parse(str((f as Body).observedAt)) <= 30 * DAY);
    return [fresh.length > 0, fresh.length ? `${fresh.length} fresh finding(s)` : "all evidence is older than 30 days"];
  }),
];

const CHECKS: Record<string, Check[]> = {
  "video:trend_researcher": RESEARCH,
  "shop:trend_researcher": RESEARCH,
  "video:concept_writer": [
    crit("hook_short", "Hook is at most 150 characters", (_r, b) => [str(b.hook).length > 0 && str(b.hook).length <= 150, `${str(b.hook).length} characters`]),
    crit("storyboard_shots", "Storyboard has 3 to 6 shots", (_r, b) => [arr(b.storyboard).length >= 3 && arr(b.storyboard).length <= 6, `${arr(b.storyboard).length} shots`]),
    // What the operator reviews is the rendered video: on-screen text must fit its cards, not be cut off.
    crit("hook_fits_screen", "Hook fits the opening card: at most 4 lines of 22 characters (roughly 60-80 characters)", (_r, b) => [
      fitsVideoCard(str(b.hook), HOOK_LAYOUT),
      `${str(b.hook).length} characters`,
    ]),
    crit("shots_fit_screen", "Each storyboard shot fits its card: at most 5 lines of 23 characters", (_r, b) => {
      const over = arr(b.storyboard).map(str).filter((shot) => !fitsVideoCard(shot, SHOT_LAYOUT));
      return [over.length === 0, over.length ? `${over.length} shot(s) too long` : "all fit"];
    }),
    // The renderer narrates hook + script; more than ~900 characters cannot fit a 58-second short.
    crit("narration_fits", "Hook and script together are at most 900 characters (about 58 seconds of narration)", (_r, b) => {
      const len = `${str(b.hook)} ${str(b.script)}`.trim().length;
      return [len <= 900, `${len} characters`];
    }),
    crit("all_platforms", "Adaptations exist for YouTube, Instagram and TikTok", (_r, b) => {
      const a = (b.platformAdaptations ?? {}) as Body;
      const missing = ["youtube", "instagram", "tiktok"].filter((p) => !str(a[p]));
      return [missing.length === 0, missing.length ? `missing: ${missing.join(", ")}` : "all three platforms"];
    }),
    crit("action_matches_draft", "The proposed post uses the draft's platform and caption exactly", (r, b) => {
      const p = payload(r);
      const ok = !!r.proposedAction && p.platform === b.targetPlatform && p.caption === b.caption;
      return [ok, ok ? "platform and caption match" : "proposed post differs from the draft"];
    }),
    crit("schedule_lead_time", "The post is scheduled at least 24 hours ahead", (r, _b, ctx) => {
      const at = Date.parse(str(payload(r).scheduledFor));
      const hours = (at - Date.parse(ctx.now)) / 3_600_000;
      return [Number.isFinite(hours) && hours >= 24, Number.isFinite(hours) ? `${hours.toFixed(0)} h ahead` : "no valid time"];
    }),
    crit("no_promises", "No promises of views, growth or earnings in hook, script or caption", (_r, b) => {
      const hit = [str(b.hook), str(b.script), str(b.caption)].find((t) => PROMISE.test(t));
      return [!hit, hit ? `promise-like wording: "${PROMISE.exec(hit)?.[0]}"` : "none found"];
    }),
    crit("evidence_and_originality", "Source evidence and originality notes are present", (_r, b) => [
      arr(b.sourceEvidence).length > 0 && str(b.originalityNotes).length >= 20,
      `${arr(b.sourceEvidence).length} evidence item(s)`,
    ]),
    crit("organic_only", "Expected cost is 0 (organic post, no paid promotion)", (r) => [r.proposedAction?.expectedCostMinor === 0, `expected cost ${r.proposedAction?.expectedCostMinor ?? "unknown"}`]),
  ],
  "video:performance_analyst": [
    crit("measurable_experiments", "Every experiment names a change and a measurable metric", (_r, b) => {
      const bad = arr(b.experiments).filter((e) => str((e as Body).measure).length < 5 || str((e as Body).change).length < 5);
      return [arr(b.experiments).length > 0 && bad.length === 0, `${arr(b.experiments).length} experiment(s)`];
    }),
    crit("caveats_stated", "Data caveats are stated", (_r, b) => [str(b.dataCaveats).length >= 10, str(b.dataCaveats).slice(0, 60)]),
  ],
  "roblox:game_researcher": [
    crit("enough_concepts", "Exactly three distinct concepts supported by the current playable template", (_r, b) => {
      const titles = new Set(arr(b.concepts).map((c) => str((c as Body).title).toLowerCase()));
      const modes = arr(b.concepts).every((c) => (c as Body).gameplayMode === "collect_upgrade");
      return [arr(b.concepts).length === 3 && titles.size === 3 && modes, `${titles.size}/3 distinct; ${modes ? "supported" : "unsupported"} gameplay mode`];
    }),
    crit("risks_and_session", "Each concept states risks and session length", (_r, b) => {
      const bad = arr(b.concepts).filter((c) => !str((c as Body).risks) || !str((c as Body).sessionLength));
      return [bad.length === 0, bad.length ? `${bad.length} incomplete concept(s)` : "complete"];
    }),
    crit("buildable_recommendation", "A recommended concept has all fields needed to build it automatically", (_r, b) => {
      const index = typeof b.recommendedIndex === "number" ? b.recommendedIndex : -1;
      const selected = arr(b.concepts)[index] as Body | undefined;
      const complete = !!selected &&
        str(selected.title).length > 0 &&
        str(selected.coreLoop).length > 0 &&
        str(selected.progression).length > 0 &&
        arr(selected.levels).length >= 3 &&
        [selected.collectibleName, selected.currencyName, selected.upgradeName].every((name) => str(name).length > 0) &&
        str(b.selectionRationale).length >= 20;
      return [complete, complete ? `selected concept ${index + 1}: ${str(selected?.title)}` : "recommended concept is incomplete or rationale is missing"];
    }),
  ],
  "roblox:game_designer": [
    crit("targets_active_game", "Design targets the active game project", (_r, b, ctx) => [!ctx.projectName || str(b.gameName) === ctx.projectName, `game "${str(b.gameName)}"`]),
    crit("enough_levels", "At least 3 levels or zones", (_r, b) => [arr(b.levels).length >= 3, `${arr(b.levels).length} level(s)`]),
    crit("playable_theme_spec", "The build receives a supported theme and short in-game names", (_r, b) => {
      const palette = str(b.themePalette);
      const supported = ["garden", "cosmic", "ocean", "volcano", "candy", "sky"].includes(palette);
      const names = [str(b.collectibleName), str(b.currencyName), str(b.upgradeName)];
      const maxLengths = [16, 18, 20];
      return [supported && names.every((name, index) => name.length > 0 && Array.from(name).length <= maxLengths[index]), `${palette || "missing theme"}; ${names.filter(Boolean).length}/3 names`];
    }),
    crit("free_progression", "Progression does not require paying", (_r, b) => {
      // Judge the progression itself; drop explicitly negated mentions ("no Robux needed") first.
      // A reward that says "no paid component" must not excuse a progression that requires paying.
      // Only the negated words are removed, so "no Robux at first but pay to unlock zone 2" still fails.
      const t = str(b.progression).replace(/\b(no|without|never|not)\s+(any\s+)?(paid|paying|pay|robux|purchases?)\b/gi, " ");
      const bad = /\b(robux|pay to|paid shortcut|purchase required)\b/i.test(t);
      return [!bad, bad ? "progression mentions paying" : "free progression"];
    }),
    crit("versioned_changelog", "The update has a semantic version and a non-empty changelog", (r) => {
      const p = payload(r);
      return [/^\d+\.\d+\.\d+$/.test(str(p.version)) && arr(p.changelog).length > 0, `version ${str(p.version) || "missing"}`];
    }),
  ],
  "roblox:monetization_reviewer": [
    crit("review_passes", "Every fairness check in the review passes", (_r, b) => {
      const bad = arr(b.checks).filter((c) => (c as Body).result !== "pass");
      return [arr(b.checks).length > 0 && bad.length === 0, bad.length ? `${bad.length} check(s) not passing` : `${arr(b.checks).length} check(s) pass`];
    }),
    crit("item_name_short", "Product name is a short item name (6 words, 50 characters at most)", (r) => {
      const n = str(payload(r).itemName);
      const words = n.trim().split(/\s+/).filter(Boolean).length;
      return [n.length > 0 && Array.from(n).length <= 50 && words <= 6, `"${n}" (${words} words)`];
    }),
    crit("price_reasonable", "Cosmetic price is between 1 and 1,000 Robux", (r) => {
      const p = Number(payload(r).priceRobux);
      return [Number.isInteger(p) && p >= 1 && p <= 1000, `${p} Robux`];
    }),
    crit("not_duplicate", "No existing or pending product already uses this name", (r, _b, ctx) => {
      const n = str(payload(r).itemName).trim().toLowerCase();
      const dup = ctx.existingProductNames.some((x) => x.trim().toLowerCase() === n);
      return [!dup, dup ? "a product with this name already exists or is pending" : "unique"];
    }),
  ],
  "shop:product_designer": [
    crit("original_design", "Design brief states it is original and avoids logos, characters and third-party art", (_r, b) => {
      const t = str(b.designBrief);
      return [/original/i.test(t) && /no logos|without logos|no (logos|characters)/i.test(t), t.slice(0, 80)];
    }),
    crit("listing_matches_draft", "Proposed listing uses the draft title, price and reporting currency", (r, b, ctx) => {
      const p = payload(r);
      const ok = p.title === b.draftTitle && p.priceMinor === b.priceAssumptionMinor && p.currency === ctx.currency;
      return [ok, ok ? "matches" : "listing differs from the draft"];
    }),
    crit("price_and_margin", "Price is positive; margin is at least 20% when unit cost is known", (_r, b, _ctx, lim) => {
      const price = Number(b.priceAssumptionMinor);
      const cost = b.estimatedUnitCostMinor;
      if (!(price > 0)) return [false, "no price"];
      if (cost === null || cost === undefined) {
        lim.push("Unit cost is unknown (no supplier quote), so the margin could not be checked.");
        return [true, "price set; unit cost unknown"];
      }
      const margin = (price - Number(cost)) / price;
      return [margin >= 0.2, `margin ${(margin * 100).toFixed(0)}%`];
    }),
    crit("ip_left_to_human", "IP review is left unresolved for a human", (_r, b) => [b.ipReviewStatus === "unresolved", String(b.ipReviewStatus)]),
  ],
  "shop:listing_reviewer": [
    crit("ip_not_self_approved", "The review does not mark trademark/copyright as passed (only a human can)", (_r, b) => {
      const ip = arr(b.checks).find((c) => /trademark|copyright|\bip\b/i.test(str((c as Body).check))) as Body | undefined;
      return [!!ip && ip.result !== "pass", ip ? `IP check: ${String(ip.result)}` : "no IP check in the review"];
    }),
    crit("verdict_given", "A verdict is given", (_r, b) => [str(b.verdict).length >= 5, str(b.verdict).slice(0, 60)]),
  ],
};

// Animated films: the spec must render, be original fiction and fit a 40-90 s short. Slide-layout checks do not apply.
CHECKS["video:concept_writer:film"] = [
  crit("film_spec_valid", `filmSpec is a complete film: original fiction series, ${FILM_SHOTS.min}-${FILM_SHOTS.max} shots each with a camera, ${FILM_WORDS.min}-${FILM_WORDS.max} narration words, hook spoken in shot 1, an end question`, (_r, b) => {
    const c = checkFilmSpec(b.filmSpec);
    return [c.problems.length === 0, c.problems.length ? c.problems.join(" ").slice(0, 400) : `${c.shots} shots, ${c.narrationWords} words`];
  }),
  crit("film_no_promises", "No promises of views, growth or earnings in the narration", (_r, b) => {
    const t = checkFilmSpec(b.filmSpec).narration;
    return [!/(guarantee|go viral|viral guaranteed|get rich|make money fast)/i.test(t), "narration checked"];
  }),
  ...(CHECKS["video:concept_writer"] ?? []).filter((x) => ["all_platforms", "action_matches_draft", "schedule_lead_time", "no_promises", "evidence_and_originality", "organic_only"].includes(x.c.id)),
];

/** In film mode the video concept writer delivers a 3D film spec, so it gets film checks instead of slide checks. */
const checkKey = (kind: VentureKind, roleKey: string, filmMode?: boolean) => {
  const base = `${kind}:${roleKey}`;
  return filmMode && CHECKS[`${base}:film`] ? `${base}:film` : base;
};

export function criteriaFor(kind: VentureKind, roleKey: string, filmMode?: boolean): Criterion[] {
  return [{ id: "schema", description: "Output matches the role's typed schema and allowed actions" }, ...(CHECKS[checkKey(kind, roleKey, filmMode)] ?? []).map((x) => x.c)];
}

/** Runs every criterion on a schema-valid result. */
export function checkOutput(kind: VentureKind, roleKey: string, result: AgentEnvelope, ctx: AcceptanceContext): AcceptanceOutcome {
  const limitations: string[] = [];
  const body = (result.body ?? {}) as Body;
  const results: CheckResult[] = [{ id: "schema", description: "Output matches the role's typed schema and allowed actions", pass: true, detail: "valid" }];
  for (const x of CHECKS[checkKey(kind, roleKey, ctx.filmMode)] ?? []) {
    let r: [boolean, string];
    try {
      r = x.run(result, body, ctx, limitations);
    } catch (e) {
      r = [false, `check error: ${e instanceof Error ? e.message : String(e)}`];
    }
    results.push({ ...x.c, pass: r[0], detail: r[1] });
  }
  return { results, limitations };
}

/** Feedback for the next attempt: only the failed criteria, in plain words, tagged for the demo provider. */
export function feedbackFor(results: CheckResult[]): string {
  const failed = results.filter((r) => !r.pass);
  return `Acceptance checks failed. Fix exactly these and keep everything else: ${failed.map((f) => `[acceptance:${f.id}] ${f.description} (got: ${f.detail})`).join("; ")}`;
}
