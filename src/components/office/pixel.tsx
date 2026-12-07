// Pixel-art primitives: sprites are text maps (one char = one pixel) rendered as merged SVG rects.
import { PX } from "./model";

export type Palette = Record<string, string>;

/** Render a char map at (x, y). '.' is transparent; runs of the same char merge into one rect. */
export function Pixels({ rows, palette, x = 0, y = 0, className }: { rows: string[]; palette: Palette; x?: number; y?: number; className?: string }) {
  const rects: React.ReactElement[] = [];
  rows.forEach((row, ry) => {
    let i = 0;
    while (i < row.length) {
      const ch = row[i];
      let j = i + 1;
      while (j < row.length && row[j] === ch) j++;
      if (ch !== "." && palette[ch]) rects.push(<rect key={`${ry}-${i}`} x={x + i} y={y + ry} width={j - i} height={1} fill={palette[ch]} />);
      i = j;
    }
  });
  return <g className={className}>{rects}</g>;
}

/** Standalone sprite: integer scale keeps edges crisp. */
export function Sprite({ rows, palette, scale = 4, className }: { rows: string[]; palette: Palette; scale?: number; className?: string }) {
  const w = Math.max(...rows.map((r) => r.length));
  const h = rows.length;
  return (
    <svg className={`px ${className ?? ""}`} viewBox={`0 0 ${w} ${h}`} width={w * scale} height={h * scale} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      <Pixels rows={rows} palette={palette} />
    </svg>
  );
}

export function StatusIcon({ icon, color, scale = 3 }: { icon: string[]; color: string; scale?: number }) {
  return <Sprite rows={icon} palette={{ "#": color }} scale={scale} className="px-icon" />;
}

// ---- Sprites -----------------------------------------------------------

export const AGENT = [
  "...HHHHHH...",
  "..HHHHHHHH..",
  "..HSSSSSSH..",
  "..SESSSSES..",
  "..SSSSSSSS..",
  "...SSSSSS...",
  ".TTTTTTTTTT.",
  "TTDTTTTTTDTT",
  "TTDTTTTTTDTT",
  "TTDTTTTTTDTT",
];

/** Per-role looks within a room (index 0..2). */
export const AGENT_LOOKS: { H: string; T: string; D: string }[] = [
  { H: PX.woodDark, T: PX.blue, D: PX.navy },
  { H: PX.orange, T: PX.green, D: PX.teal },
  { H: PX.ink, T: PX.red, D: PX.plum },
];

export const MONITOR = ["BBBBBBBB", "BxxxxxxB", "BxxxxxxB", "BxxxxxxB", "BxxxxxxB", "BBBBBBBB", "...BB...", "..BBBB.."];

export const BUBBLE = [".WWWWW.", "WFFFFFW", "WFFFFFW", "WFFFFFW", "WFFFFFW", "WFFFFFW", ".WWWWW."];

export const PROPS: Record<"video" | "roblox" | "shop", { rows: string[]; palette: Palette; label: string }[]> = {
  video: [
    {
      label: "camera",
      palette: { K: PX.dark, G: PX.sky, R: PX.red, L: PX.silver },
      rows: ["..KKKKKK..", ".KKKKKKKKR", "KKGGKKKKKK", "KKGGKKKKKK", ".KKKKKKKK.", "....LL....", "....LL....", "...L..L...", "..L....L..", ".L......L."],
    },
    {
      label: "ring light",
      palette: { Y: PX.yellow, L: PX.silver },
      rows: ["..YYYY..", ".Y....Y.", "Y......Y", "Y......Y", ".Y....Y.", "..YYYY..", "...LL...", "...LL...", "..L..L..", ".L....L."],
    },
  ],
  roblox: [
    {
      label: "arcade cabinet",
      palette: { P: PX.plum, S: PX.lime, B: PX.ink, R: PX.red, Y: PX.yellow },
      rows: ["PPPPPPPP", "PBBBBBBP", "PBSSSSBP", "PBSBBSBP", "PBSSSSBP", "PBBBBBBP", "PPPPPPPP", "PPRPPYPP", "PPPPPPPP", "PPPPPPPP"],
    },
    {
      label: "block figure",
      palette: { Y: PX.yellow, B: PX.blue, G: PX.green, K: PX.ink },
      rows: ["..YYYY..", "..YKYK..", "..YYYY..", "BBBBBBBB", "YBBBBBBY", "YBBBBBBY", "..GGGG..", "..GG.GG.", "..GG.GG.", "..KK.KK."],
    },
  ],
  shop: [
    {
      label: "shelf with boxes",
      palette: { W: PX.wood, D: PX.woodDark, O: PX.orange, Y: PX.yellow, T: PX.teal },
      rows: ["WWWWWWWWWWWW", "W.OO.YY.TT.W", "W.OO.YY.TT.W", "DDDDDDDDDDDD", "W.YY.TT.OO.W", "W.YY.TT.OO.W", "DDDDDDDDDDDD", "W..........W", "W..........W", "DD........DD"],
    },
    {
      label: "tote bag",
      palette: { L: PX.white, G: PX.green, K: PX.ink },
      rows: ["..KKKK..", ".K....K.", ".K....K.", "LLLLLLLL", "LLLGGLLL", "LLGLLGLL", "LLLGGLLL", "LLLLLLLL", "LLLLLLLL"],
    },
  ],
};

export const TRAY = ["..PPPP..", ".PPPPPP.", "WWWWWWWW", "W......W", "WWWWWWWW"];
export const TRAY_EMPTY = ["........", "........", "WWWWWWWW", "W......W", "WWWWWWWW"];
export const MAILBOX = ["..RRRRRR..", ".RRRRRRRR.", "RRWWWWWWRR", "RRRRRRRRRR", "RRRRRRRRRR", "....LL....", "....LL....", "...LLLL..."];
