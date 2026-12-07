import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BriefTrendSource, parseBrief } from "./briefTrends";

const brief = (mode: string, sources: string) => `slug: botanical-lines\n\n# Botanical line-art totes\nMode: ${mode}\nRetrieved: 2026-12-04\n## Trend summary\nMinimal botanical line art is selling.\n## Sources\n${sources}\n## Proposed idea(s)\nA tote.\n`;

describe("parseBrief", () => {
  it("maps a shop brief with live links to a shop trend", () => {
    const t = parseBrief(brief("shop", "- https://a.example/x (2026-12-01)\n- https://b.example/y\n- https://c.example/z"), "2026-12-04-botanical-lines.md")!;
    expect(t.ventureKind).toBe("shop");
    expect(t.externalId).toBe("brief:botanical-lines");
    expect(t.sourceUrl).toBe("https://a.example/x");
    expect(t.confidence).toBe("medium");
    expect(t.observedAt).toBe("2026-12-04T00:00:00.000Z");
  });

  it("maps game briefs to roblox and rejects briefs without a source link", () => {
    expect(parseBrief(brief("game", "- https://a.example"), "g.md")!.ventureKind).toBe("roblox");
    expect(parseBrief(brief("shop", "none found"), "s.md")).toBeNull();
    expect(parseBrief("# no front matter", "x.md")).toBeNull();
  });
});

describe("BriefTrendSource", () => {
  it("reads every valid brief in the folder and fails when none is usable", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vos-briefs-"));
    try {
      await expect(new BriefTrendSource(dir).fetch()).rejects.toThrow(/No research brief/);
      fs.writeFileSync(path.join(dir, "a.md"), brief("shop", "- https://a.example"));
      fs.writeFileSync(path.join(dir, "b.md"), brief("video", "nothing"));
      const items = await new BriefTrendSource(dir).fetch();
      expect(items).toHaveLength(1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
