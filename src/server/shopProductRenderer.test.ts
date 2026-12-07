import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { renderProductSvgs, renderShopProductAssets, type ShopProductConcept } from "./shopProductRenderer";

const concept: ShopProductConcept = {
  productType: "Printed canvas tote",
  draftTitle: "Quiet Garden",
  artwork: { motif: "wildflower", palette: "forest_cream", composition: "center_emblem" },
};

let previousWorkDir: string | undefined;
let tempDir: string | undefined;
afterEach(() => {
  if (previousWorkDir === undefined) delete process.env.VENTUREOS_WORK_DIR;
  else process.env.VENTUREOS_WORK_DIR = previousWorkDir;
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
  previousWorkDir = undefined;
  tempDir = undefined;
});

describe("shop product artwork", () => {
  it("renders every supported motif as safe, transparent, print-sized SVG", () => {
    const motifs = ["wildflower", "fern", "mountain_sun", "mushroom", "citrus", "ocean_wave"] as const;
    for (const motif of motifs) {
      const files = renderProductSvgs({ ...concept, artwork: { ...concept.artwork, motif } });
      expect(files.design).toContain('width="4500" height="5400"');
      expect(files.design).toContain("Transparent background");
      expect(files.preview).toContain('width="900" height="1080"');
      expect(files.preview).toContain("not a supplier photo");
      expect(files.design).not.toMatch(/<script|<foreignObject|javascript:|(?:href|xlink:href)=|url\(/i);
    }
  });

  it("strips control characters so the SVG stays well-formed, and does not claim the template art is original", () => {
    const files = renderProductSvgs({ ...concept, draftTitle: "Bell\u0007 & <Garden>" });
    expect(files.design).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/);
    expect(files.design).toContain("<title id=\"title\">Bell &amp; &lt;Garden&gt;</title>");
    expect(files.design).not.toMatch(/<desc[^>]*>Original/);
  });

  it("writes print and preview assets with a stable checksum", () => {
    previousWorkDir = process.env.VENTUREOS_WORK_DIR;
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ventureos-shop-art-"));
    process.env.VENTUREOS_WORK_DIR = tempDir;
    const result = renderShopProductAssets("tsk_test-1", concept);
    expect(fs.existsSync(result.designPath)).toBe(true);
    expect(fs.existsSync(result.previewPath)).toBe(true);
    expect(result.byteSize).toBeGreaterThan(500);
    expect(result.sha256).toMatch(/^[a-f0-9]{64}$/);
  });
});
