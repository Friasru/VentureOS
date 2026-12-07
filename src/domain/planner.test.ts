import { describe, expect, it } from "vitest";
import { planCycle, type PlanInput, type RoleFacts, type VentureFacts } from "./planner";

const role = (key: string, extra: Partial<RoleFacts> = {}): RoleFacts => ({ id: `r-${key}`, key, name: key, paused: false, waiting: null, lastFailure: null, feedback: null, recentlyDone: false, ...extra });

const video = (extra: Partial<VentureFacts> = {}): VentureFacts => ({
  id: "v-video",
  name: "Video",
  kind: "video",
  status: "active",
  runRate: { minor: null, basis: "no actual revenue" },
  roles: [role("trend_researcher"), role("concept_writer"), role("performance_analyst")],
  activeProject: null,
  backlogProject: null,
  freshTrend: { id: "t1", topic: "One-minute fixes" },
  purchaseExists: false,
  listingExists: false,
  metricsCount: 0,
  buildNeeded: null,
  blockers: ["Publishing: not connected"],
  ...extra,
});

const roblox = (extra: Partial<VentureFacts> = {}): VentureFacts => ({
  ...video(),
  id: "v-rbx",
  name: "Roblox",
  kind: "roblox",
  roles: [role("game_researcher"), role("game_designer"), role("monetization_reviewer")],
  activeProject: { id: "p1", name: "Garden" },
  buildNeeded: "No build yet",
  blockers: [],
  ...extra,
});

const input = (ventures: VentureFacts[], extra: Partial<PlanInput> = {}): PlanInput => ({
  month: "2026-11",
  currency: "USD",
  targetMinor: 300000,
  netMinor: 100000,
  netProvenance: "demo",
  unknownCount: 0,
  globalPaused: false,
  taskLimit: 10,
  agentProvider: "demo",
  aiTaskCostLimitUsdMicros: 500000,
  ventures,
  ...extra,
});

describe("company planner", () => {
  it("without verified revenue, works first on the venture closest to a launch-ready product", () => {
    const idle = video({ id: "v-a", name: "A idle", freshTrend: null, activeProject: null, backlogProject: null });
    const building = roblox({ id: "v-z", name: "Z building" });
    const p = planCycle(input([idle, building], { taskLimit: 1 }));
    const first = p.items.find((i) => i.state === "planned")!;
    expect(first.ventureId).toBe("v-z");
  });

  it("plans nothing under global pause", () => {
    const p = planCycle(input([video()], { globalPaused: true }));
    expect(p.stopReason).toMatch(/Global pause/);
    expect(p.items).toHaveLength(0);
  });

  it("never invents revenue: no verified basis means a null estimate with the reason", () => {
    const p = planCycle(input([video()]));
    const task = p.items.find((i) => i.step === "task")!;
    expect(task.expected.revenueMinor).toBeNull();
    expect(task.expected.basis).toMatch(/no actual revenue/);
    expect(task.expected.costMinor).toBe(0);
  });

  it("shows metered model costs instead of claiming AI-backed work is free", () => {
    const task = planCycle(input([video()], { agentProvider: "anthropic", aiTaskCostLimitUsdMicros: 125000 })).items.find((i) => i.step === "task")!;
    expect(task.expected.costMinor).toBeNull();
    expect(task.expected.costBasis).toContain("$0.13 USD");
    expect(task.expected.costBasis).toContain("recorded per task");
  });

  it("states an unknown gap when net profit has unknown amounts", () => {
    expect(planCycle(input([video()], { netMinor: null, unknownCount: 2 })).gapText).toMatch(/unknown: net profit has 2 unknown/);
  });

  it("waits on upload handoffs, skips paused roles and retries failed work with corrective feedback", () => {
    const v = video({
      roles: [
        role("trend_researcher", { paused: true }),
        role("concept_writer", { waiting: { proposalId: "prp1", title: "Schedule X", status: "pending" } }),
        role("performance_analyst", { recentlyDone: true, lastFailure: { taskId: "t9", error: "validation failed", status: "failed", consecutiveFailures: 1 } }),
      ],
      metricsCount: 3,
    });
    const p = planCycle(input([v]));
    expect(p.items.find((i) => i.roleKey === "trend_researcher")?.state).toBe("skipped");
    expect(p.items.find((i) => i.roleKey === "concept_writer")).toMatchObject({ step: "wait", state: "awaiting_approval", waitingProposalId: "prp1" });
    const retry = p.items.find((i) => i.roleKey === "performance_analyst")!;
    expect(retry.state).toBe("planned");
    expect(retry.revisionNote).toMatch(/Automatic repair attempt 2 of 3.*validation failed/);
  });

  it("stops bounded retries after three failed task runs and does not retry provider blocks", () => {
    const exhausted = video({ roles: [role("trend_researcher", { recentlyDone: true }), role("concept_writer", { lastFailure: { taskId: "t9", error: "provider failed", status: "failed", consecutiveFailures: 3 } }), role("performance_analyst")] });
    const exhaustedItem = planCycle(input([exhausted])).items.find((i) => i.roleKey === "concept_writer")!;
    expect(exhaustedItem.state).toBe("needs_attention");
    expect(exhaustedItem.blocker).toMatch(/automatic repair limit/);

    const blocked = video({ roles: [role("trend_researcher", { recentlyDone: true }), role("concept_writer", { lastFailure: { taskId: "t10", error: "monthly model limit", status: "blocked" } }), role("performance_analyst")] });
    const blockedItem = planCycle(input([blocked])).items.find((i) => i.roleKey === "concept_writer")!;
    expect(blockedItem.state).toBe("needs_attention");
    expect(blockedItem.revisionNote).toBeUndefined();
  });

  it("feeds the operator's last rejection reason into the next brief", () => {
    const v = video({ roles: [role("trend_researcher", { recentlyDone: true }), role("concept_writer", { feedback: "Hook too clickbaity" }), role("performance_analyst")] });
    const item = planCycle(input([v])).items.find((i) => i.roleKey === "concept_writer")!;
    expect(item.revisionNote).toBe("Hook too clickbaity");
    expect(item.rationale).toMatch(/clickbaity/);
  });

  it("respects the task limit, prioritizes verified run-rate, and defers the rest visibly", () => {
    const earning = roblox({ runRate: { minor: 50000, basis: "actual" } });
    const p = planCycle(input([video(), earning], { taskLimit: 2 }));
    const planned = p.items.filter((i) => i.state === "planned");
    expect(planned).toHaveLength(2);
    expect(planned[0].ventureId).toBe("v-rbx");
    expect(p.items.some((i) => i.state === "skipped" && /task limit/.test(i.blocker ?? ""))).toBe(true);
  });

  it("roblox: builds, designs and proposes one optional purchase for the active game", () => {
    const steps = planCycle(input([roblox()])).items.filter((i) => i.state === "planned").map((i) => `${i.step}:${i.roleKey}`);
    expect(steps).toEqual(["build:game_designer", "task:game_designer", "task:monetization_reviewer"]);
  });

  it("roblox without a project researches and selects an idea before its build step", () => {
    const planned = planCycle(input([roblox({ activeProject: null, backlogProject: null, buildNeeded: null })])).items.filter((i) => i.state === "planned");
    expect(planned.slice(0, 2).map((i) => `${i.step}:${i.roleKey}`)).toEqual(["task:game_researcher", "build:game_designer"]);
    expect(planned[0].rationale).toMatch(/select one automatically/);
  });

  it("missing connections become explicit blockers", () => {
    const p = planCycle(input([video()]));
    expect(p.items.find((i) => i.step === "blocker")).toMatchObject({ state: "needs_attention", blocker: "Publishing: not connected" });
  });
});
