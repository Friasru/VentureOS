import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { workDir } from "./robloxBuild";

export type ShopArtwork = {
  motif: "wildflower" | "fern" | "mountain_sun" | "mushroom" | "citrus" | "ocean_wave";
  palette: "forest_cream" | "terracotta_sage" | "midnight_gold" | "coastal_blue";
  composition: "center_emblem" | "vertical_sprig";
};

export interface ShopProductConcept {
  productType: string;
  draftTitle: string;
  artwork: ShopArtwork;
}

export interface RenderedShopProduct {
  designPath: string;
  previewPath: string;
  sha256: string;
  byteSize: number;
}

const palettes: Record<ShopArtwork["palette"], { ink: string; accent: string; leaf: string; light: string }> = {
  forest_cream: { ink: "#233d32", accent: "#c77f59", leaf: "#66816a", light: "#f3eddb" },
  terracotta_sage: { ink: "#633e35", accent: "#c46e4d", leaf: "#829078", light: "#f1e5d6" },
  midnight_gold: { ink: "#28334d", accent: "#d2ac5e", leaf: "#788b8d", light: "#f3ecd8" },
  coastal_blue: { ink: "#21495a", accent: "#d18e68", leaf: "#4f8790", light: "#edf0e6" },
};

function motifSvg(motif: ShopArtwork["motif"], c: (typeof palettes)[keyof typeof palettes]): string {
  const line = `fill="none" stroke="${c.ink}" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"`;
  switch (motif) {
    case "wildflower":
      return `<g ${line}><path d="M450 900C440 720 470 580 452 390"/><path stroke="${c.leaf}" d="M450 680C360 650 320 590 300 530c80 5 135 40 150 118M454 760c85-28 140-82 170-145-85 12-140 48-166 126"/></g><g fill="${c.accent}"><ellipse cx="450" cy="300" rx="50" ry="108"/><ellipse cx="450" cy="300" rx="50" ry="108" transform="rotate(60 450 300)"/><ellipse cx="450" cy="300" rx="50" ry="108" transform="rotate(120 450 300)"/><circle cx="450" cy="300" r="48" fill="${c.light}"/></g>`;
    case "fern":
      return `<g ${line}><path d="M455 930C425 730 488 520 450 180"/>${[0, 1, 2, 3, 4, 5].map((i) => {
        const y = 270 + i * 100;
        const side = i % 2 ? 1 : -1;
        return `<path stroke="${c.leaf}" d="M450 ${y + 50}q${side * 60} -65 ${side * 175} -78q${side * -10} 105 ${side * 155} 145M450 ${y + 20}q${side * 45} -40 ${side * 120} -45"/>`;
      }).join("")}</g>`;
    case "mountain_sun":
      return `<circle cx="450" cy="340" r="150" fill="${c.accent}"/><g ${line}><path d="M140 800l220-285 130 160 105-120 165 245H140z" fill="${c.light}"/><path stroke="${c.leaf}" d="M140 825h620M220 900h460"/></g>`;
    case "mushroom":
      return `<g ${line}><path d="M450 470v365c0 60-95 60-120 22M450 835c0 62 105 70 135 24" fill="${c.light}"/><path d="M190 470c30-200 180-310 270-310s240 110 270 310c-150 65-390 65-540 0z" fill="${c.accent}"/><path stroke="${c.light}" d="M330 360h2M445 285h2M560 375h2M390 430h2M510 435h2"/><path stroke="${c.leaf}" d="M295 925c55-60 100-75 155-70M610 920c-45-50-90-65-140-65"/></g>`;
    case "citrus":
      return `<g ${line}><path d="M275 875c135-100 160-300 340-575"/><path stroke="${c.leaf}" d="M415 690c-120 10-200-30-250-115 125-20 220 15 260 95M500 555c75-105 170-145 275-125-50 95-135 145-250 145"/><circle cx="635" cy="715" r="130" fill="${c.accent}"/><circle cx="635" cy="715" r="88" fill="${c.light}"/><path stroke="${c.accent}" d="M635 627v176M547 715h176M573 653l124 124M697 653L573 777"/></g>`;
    case "ocean_wave":
      return `<circle cx="450" cy="300" r="135" fill="${c.accent}"/><g ${line}><path d="M130 620c100-130 205-130 315 0s220 130 325 0M130 790c100-130 205-130 315 0s220 130 325 0" stroke="${c.leaf}"/><path d="M180 920h540"/></g>`;
  }
}

function escapeXml(s: string): string {
  // XML 1.0 forbids most control characters; one in a title would make the SVG unreadable.
  // eslint-disable-next-line no-control-regex
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "");
  return s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);
}

function artSvg(concept: ShopProductConcept): string {
  const art = motifSvg(concept.artwork.motif, palettes[concept.artwork.palette]);
  const group = concept.artwork.composition === "vertical_sprig" ? "translate(55 0) scale(.88 1)" : "translate(0 0)";
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="4500" height="5400" viewBox="0 0 900 1080" role="img" aria-labelledby="title desc"><title id="title">${escapeXml(concept.draftTitle)}</title><desc id="desc">Template ${concept.artwork.motif.replaceAll("_", " ")} vector print art in a ${concept.artwork.palette.replaceAll("_", " ")} palette. Transparent background.</desc><g transform="${group}">${art}</g></svg>`;
}

function previewSvg(concept: ShopProductConcept): string {
  const c = palettes[concept.artwork.palette];
  const bag = /tote|bag/i.test(concept.productType);
  const productShape = bag
    ? `<path d="M310 300v-85c0-90 65-145 140-145s140 55 140 145v85" fill="none" stroke="#6e685e" stroke-width="28"/><path d="M250 285h400l45 590H205l45-590z" fill="#e8dfcc" stroke="#c6beaf" stroke-width="8"/>`
    : `<path d="M330 175l-130 78-110 195 145 90 65-88v465h400V450l65 88 145-90-110-195-130-78c-30 55-100 90-170 90s-140-35-170-90z" fill="#e7e3dc" stroke="#c5c2bb" stroke-width="8"/>`;
  const top = bag ? 360 : 350;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1080" viewBox="0 0 900 1080" role="img" aria-labelledby="title"><title id="title">Preview: ${escapeXml(concept.draftTitle)}</title><rect width="900" height="1080" rx="30" fill="#f2efe8"/>${productShape}<g transform="translate(315 ${top}) scale(.3 .3)">${motifSvg(concept.artwork.motif, c)}</g><text x="450" y="1000" text-anchor="middle" font-family="Arial,sans-serif" font-size="26" fill="#625e55">Illustrative vector mockup · not a supplier photo</text></svg>`;
}

export function renderProductSvgs(concept: ShopProductConcept): { design: string; preview: string } {
  return { design: artSvg(concept), preview: previewSvg(concept) };
}

export function renderShopProductAssets(taskId: string, concept: ShopProductConcept): RenderedShopProduct {
  const safeTask = taskId.replace(/[^A-Za-z0-9_-]/g, "_");
  const dir = path.join(workDir(), "product-assets", safeTask);
  fs.mkdirSync(dir, { recursive: true });
  const { design, preview } = renderProductSvgs(concept);
  const designPath = path.join(dir, "print-art.svg");
  const previewPath = path.join(dir, "mockup-preview.svg");
  fs.writeFileSync(designPath, design, "utf8");
  fs.writeFileSync(previewPath, preview, "utf8");
  const data = fs.readFileSync(designPath);
  if (!design.startsWith("<?xml") || !design.includes('width="4500" height="5400"') || !preview.includes('width="900" height="1080"'))
    throw new Error("Generated product SVG failed its structural checks.");
  return { designPath, previewPath, sha256: createHash("sha256").update(data).digest("hex"), byteSize: data.byteLength };
}
