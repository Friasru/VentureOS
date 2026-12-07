import { describe, expect, it } from "vitest";
import { summarize, targetProgress, expenseLine, parseMoneyToMinor, shiftMonth, monthBounds } from "./finance";
import { actionHash, findUsableApproval, pauseBlock, activeBuildBlock, spendCapBlock, freshness, retiredVideoEngineBlock } from "./rules";
import { ROLES, validateAgentOutput } from "@/agents/roles";
import { DemoProvider } from "@/agents/provider";

const e = (type: any, amount_minor: number | null, provenance: any = "demo", currency = "USD") => ({ type, amount_minor, provenance, currency });

describe("finance", () => {
  it("computes net = gross - refunds - fees - direct - other", () => {
    const s = summarize([e("gross_revenue", 10000), e("refund", 500), e("fee", 300), e("direct_cost", 2000), e("ad_spend", 1000), e("other_expense", 200)], "USD");
    expect(s.net).toBe(6000);
    expect(s.netProvenance).toBe("demo");
  });
  it("never treats unknown as zero", () => {
    const s = summarize([e("gross_revenue", 10000), e("fee", null)], "USD");
    expect(s.net).toBeNull();
    expect(s.unknownCount).toBe(1);
    expect(expenseLine(s, ["fee", "refund"]).total).toBeNull();
  });
  it("labels mixed provenance and excludes other currencies", () => {
    const s = summarize([e("gross_revenue", 100, "actual"), e("gross_revenue", 100, "estimated"), e("gross_revenue", 999, "actual", "EUR")], "USD");
    expect(s.netProvenance).toBe("mixed");
    expect(s.net).toBe(200);
    expect(s.excludedOtherCurrency).toBe(1);
  });
  it("reports above-target amounts accurately", () => {
    expect(targetProgress(15000, 10000)).toEqual({ ratio: 1.5, over: 5000 });
    expect(targetProgress(null, 10000).ratio).toBeNull();
  });
  it("parses money and months", () => {
    expect(parseMoneyToMinor("1,234.5")).toBe(123450);
    expect(parseMoneyToMinor("-1")).toBeNull();
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(monthBounds("2028-02").end).toBe("2028-02-29");
  });
});

describe("approval scope", () => {
  const base = { proposalId: "p1", ventureId: "v1", actionType: "schedule_post", expectedCostMinor: 0, currency: "USD", payload: { platform: "tiktok", caption: "a" } };
  it("hash is key-order independent but changes with any field", () => {
    expect(actionHash(base)).toBe(actionHash({ ...base, payload: { caption: "a", platform: "tiktok" } }));
    expect(actionHash(base)).not.toBe(actionHash({ ...base, payload: { platform: "youtube", caption: "a" } }));
    expect(actionHash(base)).not.toBe(actionHash({ ...base, expectedCostMinor: 100 }));
  });
  it("only an unused approval for the exact hash authorizes", () => {
    const h = actionHash(base);
    const ok = { id: "a1", proposal_id: "p1", decision: "approved" as const, payload_hash: h, used_at: null };
    expect(findUsableApproval([ok], "p1", h)?.id).toBe("a1");
    expect(findUsableApproval([{ ...ok, used_at: "x" }], "p1", h)).toBeNull();
    expect(findUsableApproval([{ ...ok, payload_hash: "other" }], "p1", h)).toBeNull();
    expect(findUsableApproval([{ ...ok, decision: "rejected" }], "p1", h)).toBeNull();
    expect(findUsableApproval([ok], "p2", h)).toBeNull();
  });
});

describe("rules", () => {
  it("pauses block new work", () => {
    expect(pauseBlock({ globalPaused: true, ventureStatus: "active", agentPaused: false })).toMatch(/Global/);
    expect(pauseBlock({ globalPaused: false, ventureStatus: "paused", agentPaused: false })).toMatch(/Venture/);
    expect(pauseBlock({ globalPaused: false, ventureStatus: "active", agentPaused: true })).toMatch(/Agent/);
    expect(pauseBlock({ globalPaused: false, ventureStatus: "active", agentPaused: false })).toBeNull();
  });
  it("one active Roblox build", () => {
    expect(activeBuildBlock("roblox", 1)).not.toBeNull();
    expect(activeBuildBlock("roblox", 0)).toBeNull();
    expect(activeBuildBlock("shop", 3)).toBeNull();
  });
  it("spend cap and unknown cost", () => {
    expect(spendCapBlock({ actionType: "spend_money", expectedCostMinor: null, capMinor: 100, spentThisMonthMinor: 0 })).not.toBeNull();
    expect(spendCapBlock({ actionType: "spend_money", expectedCostMinor: 60, capMinor: 100, spentThisMonthMinor: 50 })).not.toBeNull();
    expect(spendCapBlock({ actionType: "spend_money", expectedCostMinor: 40, capMinor: 100, spentThisMonthMinor: 50 })).toBeNull();
  });
  it("freshness", () => {
    const now = new Date("2026-06-30T00:00:00Z");
    expect(freshness("2026-06-28T00:00:00Z", now)).toBe("fresh");
    expect(freshness("2026-05-01T00:00:00Z", now)).toBe("stale");
  });
});

describe("agent output validation", () => {
  const p = new DemoProvider();
  const input = { ventureName: "V", brief: "test brief", now: "2026-06-01T00:00:00.000Z", currency: "USD", project: { id: "x", name: "Game", details: {} } };
  it("every demo role output validates", async () => {
    for (const kind of ["video", "roblox", "shop"] as const)
      for (const role of ROLES[kind]) {
        const raw = (await p.run({ ...input, ventureKind: kind, roleKey: role.key })).output;
        const v = validateAgentOutput(role, raw);
        expect(v.ok, `${kind}:${role.key} ${!v.ok && v.errors.join("; ")}`).toBe(true);
      }
  });
  it("malformed output is rejected", async () => {
    const role = ROLES.video[1];
    const v = validateAgentOutput(role, (await p.run({ ...input, ventureKind: "video", roleKey: role.key, simulateInvalid: true })).output);
    expect(v.ok).toBe(false);
  });
  it("loot-box style purchases are rejected", async () => {
    const role = ROLES.roblox[2];
    const raw: any = (await p.run({ ...input, ventureKind: "roblox", roleKey: role.key })).output;
    raw.proposedAction.payload.randomizedReward = true;
    expect(validateAgentOutput(role, raw).ok).toBe(false);
  });
});

describe("approval expiry", () => {
  it("an approval stops authorizing after its validity window", async () => {
    const { approvalExpired, findUsableApproval } = await import("./rules");
    const a = { id: "a", proposal_id: "p", decision: "approved" as const, payload_hash: "h", used_at: null, decided_at: "2026-11-01T00:00:00.000Z" };
    const at = (h: number) => ({ now: new Date(Date.parse(a.decided_at) + h * 3600_000), ttlHours: 72 });
    expect(approvalExpired(a, at(71))).toBe(false);
    expect(approvalExpired(a, at(72))).toBe(true);
    expect(findUsableApproval([a], "p", "h", at(10))?.id).toBe("a");
    expect(findUsableApproval([a], "p", "h", at(100))).toBeNull();
    expect(approvalExpired({}, at(0))).toBe(true);
  });
});

describe("retired video engines", () => {
  it("blocks only the video concept writer", () => {
    expect(retiredVideoEngineBlock("video", "concept_writer")).toMatch(/retired/);
    expect(retiredVideoEngineBlock("video", "trend_researcher")).toBeNull();
    expect(retiredVideoEngineBlock("shop", "concept_writer")).toBeNull();
  });
});
