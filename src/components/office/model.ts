// Pure presentation model for the pixel office: status meta, link targets, palette.
import type { ProvenanceLabel } from "@/domain/finance";

export const PX = {
  ink: "#1a1c2c",
  plum: "#5d275d",
  red: "#b13e53",
  orange: "#ef7d57",
  yellow: "#ffcd75",
  lime: "#a7f070",
  green: "#38b764",
  teal: "#257179",
  navy: "#29366f",
  blue: "#3b5dc9",
  sky: "#41a6f6",
  cyan: "#73eff7",
  white: "#f4f4f4",
  silver: "#94b0c2",
  slate: "#566c86",
  dark: "#333c57",
  wood: "#8b5a3c",
  woodDark: "#5c3a28",
  skin: "#f2c09a",
} as const;

export type AgentStatus = "idle" | "queued" | "working" | "awaiting_review" | "paused" | "blocked" | "failed";

/** Each status has its own icon and text, so it never depends on color alone. */
export const STATUS_META: Record<AgentStatus, { label: string; color: string; icon: string[]; screen: string }> = {
  working: { label: "Working", color: PX.green, screen: PX.cyan, icon: [".#.#.", "#####", "##.##", "#####", ".#.#."] },
  queued: { label: "Queued", color: PX.sky, screen: PX.navy, icon: ["#####", ".###.", "..#..", ".###.", "#####"] },
  idle: { label: "Idle", color: PX.silver, screen: PX.dark, icon: ["#####", "...#.", "..#..", ".#...", "#####"] },
  awaiting_review: { label: "Awaiting approval", color: PX.yellow, screen: PX.yellow, icon: ["..#..", "..#..", "..#..", ".....", "..#.."] },
  paused: { label: "Paused", color: PX.orange, screen: PX.ink, icon: [".#.#.", ".#.#.", ".#.#.", ".#.#.", ".#.#."] },
  blocked: { label: "Blocked", color: PX.red, screen: PX.red, icon: [".###.", "#...#", "#####", "#...#", ".###."] },
  failed: { label: "Failed", color: PX.red, screen: PX.red, icon: ["#...#", ".#.#.", "..#..", ".#.#.", "#...#"] },
};

export function asStatus(s: string): AgentStatus {
  return (s in STATUS_META ? s : "idle") as AgentStatus;
}

/** Agent → its latest task; without one, its task history. */
export function agentHref(roleId: string, latestTaskId: string | null): string {
  return latestTaskId ? `/work/${latestTaskId}` : `/work?role=${roleId}`;
}
export const roomHref = (ventureId: string) => `/ventures/${ventureId}`;
export const approvalsHref = (ventureId?: string) =>
  ventureId ? `/approvals?status=pending&venture=${ventureId}` : "/approvals?status=pending";
export const goalHref = (month: string) => `/performance?month=${month}`;

export const PROV_TAG: Record<ProvenanceLabel, { text: string; glyph: string; color: string }> = {
  demo: { text: "Demo data", glyph: "◆", color: "#c39bff" },
  estimated: { text: "Estimated", glyph: "~", color: PX.yellow },
  actual: { text: "Actual", glyph: "✓", color: PX.lime },
  mixed: { text: "Mixed sources", glyph: "±", color: PX.sky },
  none: { text: "No data", glyph: "–", color: PX.silver },
};

/** Progress bar segments; overfill is reported separately, never hidden. */
export function progressBlocks(ratio: number | null, segments = 20): number {
  if (ratio === null || ratio <= 0) return 0;
  return Math.min(segments, Math.floor(ratio * segments));
}
