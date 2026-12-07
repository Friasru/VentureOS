import { describe, expect, it } from "vitest";
import { STATUS_META, agentHref, asStatus, progressBlocks, approvalsHref, goalHref } from "./model";

describe("office model", () => {
  it("every agent state has a unique label and icon, so color is never the only cue", () => {
    const metas = Object.values(STATUS_META);
    expect(new Set(metas.map((m) => m.label)).size).toBe(metas.length);
    expect(new Set(metas.map((m) => m.icon.join("/"))).size).toBe(metas.length);
    for (const m of metas) expect(m.icon.every((r) => r.length === 5) && m.icon.length === 5).toBe(true);
  });
  it("maps every status the repo can return", () => {
    for (const s of ["idle", "queued", "working", "awaiting_review", "paused", "blocked", "failed"]) expect(asStatus(s)).toBe(s);
    expect(asStatus("completed")).toBe("idle");
  });
  it("links agents to their latest task, or their history when none", () => {
    expect(agentHref("rol_1", "tsk_9")).toBe("/work/tsk_9");
    expect(agentHref("rol_1", null)).toBe("/work?role=rol_1");
    expect(approvalsHref("ven_1")).toBe("/approvals?status=pending&venture=ven_1");
    expect(goalHref("2026-11")).toBe("/performance?month=2026-11");
  });
  it("progress blocks never hide overfill or invent progress", () => {
    expect(progressBlocks(null)).toBe(0);
    expect(progressBlocks(-0.5)).toBe(0);
    expect(progressBlocks(0.5)).toBe(10);
    expect(progressBlocks(1.7)).toBe(20);
  });
});
