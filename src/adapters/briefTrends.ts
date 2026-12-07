import fs from "node:fs";
import path from "node:path";
import type { TrendInput, TrendSource } from "./index";
import type { VentureKind } from "@/domain/rules";

const KIND: Record<string, VentureKind> = { shop: "shop", video: "video", game: "roblox" };

/** One parsed trend-researcher brief (work/briefs/<date>-<slug>.md). Returns null when it lacks live evidence. */
export function parseBrief(text: string, fileName: string): TrendInput | null {
  const slug = text.match(/^slug:\s*([a-z0-9-]+)/im)?.[1];
  const mode = text.match(/^Mode:\s*(shop|video|game)\b/im)?.[1]?.toLowerCase();
  const retrieved = text.match(/^Retrieved:\s*(\d{4}-\d{2}-\d{2})/im)?.[1];
  const title = text.match(/^#\s+(.+)$/m)?.[1]?.trim();
  if (!slug || !mode || !retrieved || !title) return null;
  const sources = text.split(/^##\s+Sources\s*$/im)[1]?.split(/^##\s/m)[0] ?? "";
  const urls = [...sources.matchAll(/https?:\/\/[^\s)>\]]+/g)].map((m) => m[0]);
  if (!urls.length) return null; // no live source link, no trend
  const summary = (text.split(/^##\s+Trend summary\s*$/im)[1]?.split(/^##\s/m)[0] ?? "").replace(/\s+/g, " ").trim();
  return {
    externalId: `brief:${slug}`,
    ventureKind: KIND[mode],
    topic: title.slice(0, 180),
    sourceName: `Exa research brief · ${fileName} · ${urls.length} source link(s)`,
    sourceUrl: urls[0],
    observedAt: new Date(`${retrieved}T00:00:00.000Z`).toISOString(),
    ventureFit: summary.slice(0, 500) || "See the brief for the trend summary.",
    confidence: urls.length >= 3 ? "medium" : "low",
    confidenceNote: `Compiled by the trend-researcher agent from ${urls.length} live web source(s) retrieved ${retrieved}. Third-party write-ups, not platform sales or view data.`,
    interpretation: "A researched signal to act on with an original design; it is not a demand forecast.",
    suggestedExperiment: "Make one original deliverable from the brief's proposed idea and compare it with the venture's recent work.",
    risks: "Check the brief's Risks section, including trademark words and motifs, before anything is listed or posted.",
  };
}

/** Trend briefs written by the Claude Code trend-researcher (Exa, live sources) become app trends for all ventures. */
export class BriefTrendSource implements TrendSource {
  key = "research_briefs";
  name = "Exa research briefs";
  mode = "live" as const;

  constructor(private dir: string) {}

  async fetch(): Promise<TrendInput[]> {
    if (!fs.existsSync(this.dir)) throw new Error(`No research briefs folder at ${this.dir}. Run the trend-researcher agent first.`);
    const out: TrendInput[] = [];
    for (const name of fs.readdirSync(this.dir).filter((f) => f.endsWith(".md")).sort()) {
      const parsed = parseBrief(fs.readFileSync(path.join(/*turbopackIgnore: true*/ this.dir, name), "utf8"), name);
      if (parsed) out.push(parsed);
    }
    if (!out.length) throw new Error("No research brief with a slug, mode, retrieval date and at least one source link was found.");
    return out;
  }
}
