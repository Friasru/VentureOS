import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, openDb, newId, setDb } from "./db";
import { seed } from "./seed";
import { setClock } from "./clock";
import * as wf from "./workflow";
import * as repo from "./repo";
import * as company from "./company";
import { buildRobloxProject, type CommandRunner } from "./robloxBuild";
import type { IsolatedTestRun } from "@/adapters/robloxTest";
import { checkRoblox, connectionState } from "./health";
import { actionHash } from "@/domain/rules";

const SECRET = "sentinel-roblox-key-never-real";

/** Fake toolchain: rojo writes a place file, git reports a commit. No real processes. */
const fakeRun: CommandRunner = async (cmd, args, cwd) => {
  if (cmd === "rojo") {
    fs.writeFileSync(path.join(cwd, "build", "place.rbxlx"), "<roblox version=\"4\"></roblox>");
    return { ok: true, output: "Built project" };
  }
  if (cmd === "git" && args[0] === "rev-parse") return { ok: true, output: "a".repeat(40) };
  if (cmd === "git" && args[0] === "status") return { ok: true, output: " M src" };
  return { ok: true, output: "" };
};

/** Fake isolated test experience: every self-test and the cross-server persistence check pass. */
const passingTests = async (): Promise<IsolatedTestRun> => ({
  ok: true,
  transient: false,
  versionNumber: "12",
  error: null,
  phases: [
    { phase: "all", state: "COMPLETE", error: null, results: [{ name: "Modules load", pass: true, skipped: false, detail: "ok" }] },
    { phase: "write", state: "COMPLETE", error: null, results: [{ name: "Persistence across servers (write)", pass: true, skipped: false, detail: "marker written" }] },
    { phase: "verify", state: "COMPLETE", error: null, results: [{ name: "Persistence across servers (verify)", pass: true, skipped: false, detail: "marker read back in a new server" }] },
  ],
});

let work: string;
beforeEach(async () => {
  process.env.ROBLOX_OPEN_CLOUD_API_KEY = "";
  process.env.ROBLOX_UNIVERSE_ID = "";
  process.env.ROBLOX_PLACE_ID = "";
  process.env.ROBLOX_TEST_API_KEY = "";
  process.env.ROBLOX_TEST_UNIVERSE_ID = "";
  process.env.ROBLOX_TEST_PLACE_ID = "";
  process.env.ANTHROPIC_API_KEY = "";
  process.env.YOUTUBE_API_KEY = "";
  process.env.YOUTUBE_TRENDS_REGION = "US";
  work = fs.mkdtempSync(path.join(os.tmpdir(), "vos-work-"));
  process.env.VENTUREOS_WORK_DIR = work;
  const db = openDb(":memory:");
  setDb(db);
  await seed(db);
});
afterEach(() => setClock(null));

const ventureOf = (kind: string) => repo.listVentures().find((v) => v.kind === kind)!;

describe("company cycle", () => {
  it("recovers an abandoned cycle and leaves interrupted work for the next automatic plan", () => {
    const db = getDb();
    const v = ventureOf("roblox");
    const started = new Date("2026-11-30T10:00:00.000Z");
    setClock(() => new Date("2026-11-30T11:00:00.000Z"));
    const cycleId = newId("cyc");
    const itemId = newId("pli");
    const role = repo.listRoles(v.id)[0];
    const taskId = newId("tsk");
    db.prepare("INSERT INTO cycles (id, status, trigger, started_at) VALUES (?, 'running', 'autopilot', ?)").run(cycleId, started.toISOString());
    db.prepare(
      `INSERT INTO plan_items (id, cycle_id, venture_id, agent_role_id, step, title, rationale, state, seq, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'task', 'Research game', 'Continue the selected game project', 'in_progress', 0, ?, ?)`,
    ).run(itemId, cycleId, v.id, role.id, started.toISOString(), started.toISOString());
    db.prepare(
      `INSERT INTO tasks (id, venture_id, agent_role_id, task_type, brief, status, provider, created_at, started_at, company_plan_item_id)
       VALUES (?, ?, ?, 'research', 'Continue game research', 'working', 'demo', ?, ?, ?)`,
    ).run(taskId, v.id, role.id, started.toISOString(), started.toISOString(), itemId);
    db.prepare("UPDATE plan_items SET task_id = ? WHERE id = ?").run(taskId, itemId);

    expect(company.recoverStaleCycles()).toBe(1);
    expect(repo.listCycles(1)[0].status).toBe("failed");
    const item = repo.planItemsFor(cycleId)[0];
    expect(item.state).toBe("needs_attention");
    expect(item.blocker).toContain("reassess this work in its next cycle");
    expect(repo.getTask(taskId)?.status).toBe("failed");
    expect(repo.getTask(taskId)?.error).toContain("provider outcome and any charge are unknown");
    expect(company.recoverStaleCycles()).toBe(0);
  });

  it("refreshes the live YouTube chart before making its company plan", async () => {
    process.env.YOUTUBE_API_KEY = "unit-test-key";
    const fetch = vi.fn(async () => Response.json({ items: [
      { id: "live-video-1", snippet: { title: "A current popular topic", channelTitle: "Creator" } },
    ] }));
    vi.stubGlobal("fetch", fetch);
    const result = await company.runCycle({ run: fakeRun });
    expect(result.status).toBe("completed");
    expect(fetch).toHaveBeenCalledOnce();
    expect(repo.getIntegration("youtube_trends")?.status).toBe("connected");
    expect(repo.listTrends({ kind: "video" }).some((t) => t.external_id.endsWith(":live-video-1") && t.provenance === "live")).toBe(true);
  });

  it("selects a researched Roblox idea, starts it, and builds it without asking the operator", async () => {
    const v = ventureOf("roblox");
    const db = (await import("./db")).getDb();
    for (const project of repo.listProjects(v.id)) wf.setProjectStatus(project.id, "shipped", "Test setup");
    db.prepare("UPDATE trends SET observed_at = ? WHERE venture_kind = 'roblox'").run(new Date(Date.now() - 20 * 86_400_000).toISOString());
    wf.updateLimits({ approvalTtlHours: 72, globalSpendCapMinor: null, cycleTaskLimit: 10 });

    const cycle = await company.runCycle({ run: fakeRun });
    const researchItem = repo.planItemsFor(cycle.cycleId).find((item) => {
      if (item.venture_id !== v.id || !item.task_id) return false;
      return repo.getRole(repo.getTask(item.task_id)!.agent_role_id)?.role_key === "game_researcher";
    });
    expect(researchItem).toBeTruthy();
    const activeProject = repo.listProjects(v.id).find((project) => project.status === "active");
    expect(activeProject?.name).toBe("Garden Sprint");
    const details = JSON.parse(activeProject!.details);
    expect(details).toMatchObject({ themePalette: "garden", collectibleName: "Seed", currencyName: "Leaves", upgradeName: "Watering Can" });
    expect(details.sourceArtifactId).toMatch(/^art_/);
    expect(researchItem!.actual).toMatch(/selected "Garden Sprint"/);
    expect(repo.listRobloxBuilds(v.id)[0].project_id).toBe(activeProject!.id);
    const generatedConfig = fs.readFileSync(path.join(repo.listRobloxBuilds(v.id)[0].dir, "src/shared/Config.lua"), "utf8");
    expect(generatedConfig).toContain('Config.currencyName = "Leaves"');
    expect(generatedConfig).toContain('Config.themePalette = "garden"');
  });

  it("plans, runs internal steps with the demo provider, and explains every item", async () => {
    const r = await company.runCycle({ run: fakeRun });
    expect(r.status).toBe("completed");
    const items = repo.planItemsFor(r.cycleId);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.rationale.length > 10)).toBe(true);
    const ran = items.filter((i) => i.task_id);
    expect(ran.length).toBeGreaterThan(0);
    expect(ran.length).toBeLessThanOrEqual(repo.getSettings().cycle_task_limit);
    for (const i of ran) {
      const task = repo.getTask(i.task_id!)!;
      expect(task.provider_kind).toBe("demo");
      expect(task.company_plan_item_id).toBe(i.id);
    }
    // Missing connections are reported, never hidden.
    expect(items.some((i) => i.step === "blocker" && /Publishing/.test(i.rationale))).toBe(true);
    // The company loop may run its allowlisted purchase configuration itself, but it leaves publishing for the upload handoff.
    expect(repo.listProposals({ status: "pending", actionType: "schedule_post" }).length).toBeGreaterThan(0);
  });

  it("allows only one running cycle and clears abandoned ones", async () => {
    const db = (await import("./db")).getDb();
    db.prepare("INSERT INTO cycles (id, status, trigger, started_at) VALUES ('c-live', 'running', 'test', ?)").run(new Date().toISOString());
    await expect(company.runCycle({ run: fakeRun })).rejects.toThrow(/already running/);
    db.prepare("UPDATE cycles SET started_at = ? WHERE id = 'c-live'").run(new Date(Date.now() - 3600_000).toISOString());
    expect((await company.runCycle({ run: fakeRun })).status).toBe("completed");
    expect(repo.getCycle("c-live")!.status).toBe("failed");
  });

  it("stops under global pause without starting tasks", async () => {
    const before = repo.listTasks().length;
    wf.setGlobalPause(true);
    const r = await company.runCycle({ run: fakeRun });
    expect(r.status).toBe("stopped");
    expect(repo.listTasks().length).toBe(before);
  });

  it("task limit 0 plans but runs nothing", async () => {
    wf.updateLimits({ approvalTtlHours: 72, globalSpendCapMinor: null, cycleTaskLimit: 0 });
    const before = repo.listTasks().length;
    const r = await company.runCycle({ run: fakeRun });
    expect(repo.listTasks().length).toBe(before);
    expect(repo.planItemsFor(r.cycleId).some((i) => /task limit/.test(i.blocker ?? ""))).toBe(true);
  });
});

describe("autopilot action policy", () => {
  it("automatically runs a validated game-pass proposal and records who decided it", async () => {
    const v = ventureOf("roblox");
    const role = repo.listRoles(v.id).find((r) => r.role_key === "monetization_reviewer")!;
    const project = repo.listProjects(v.id).find((p) => p.status === "active")!;
    const task = await wf.startTask({ ventureId: v.id, roleId: role.id, projectId: project.id, brief: "Create a fair optional cosmetic hat pass" });
    expect(task.proposalId).toBeTruthy();
    const result = await company.autopilotAndRun(task.proposalId!, fakeRun);
    expect(result.ok).toBe(true);
    expect(repo.getProposal(task.proposalId!)!.status).toBe("executed");
    expect(repo.getProposal(task.proposalId!)!.execution_mode).toBe("simulated");
    const approval = repo.approvalsFor(task.proposalId!)[0];
    expect(approval.decision_source).toBe("autopilot");
    expect(approval.reason).toMatch(/bounded non-publishing/);
    const db = (await import("./db")).getDb();
    expect(() => db.prepare("UPDATE approvals SET decision_source = 'operator' WHERE id = ?").run(approval.id)).toThrow(/immutable/);
  });

  it("keeps a publish proposal at the upload handoff", async () => {
    const v = ventureOf("video");
    const role = repo.listRoles(v.id).find((r) => r.role_key === "concept_writer")!;
    const task = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "Write a short video about fixing a wobbly chair" });
    expect(task.proposalId).toBeTruthy();
    const result = await company.autopilotAndRun(task.proposalId!, fakeRun);
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/upload handoff/);
    expect(repo.getProposal(task.proposalId!)!.status).toBe("pending");
    expect(repo.approvalsFor(task.proposalId!)).toHaveLength(0);
  });

  it("will not autonomously spend unless both company and venture caps are set", async () => {
    const db = (await import("./db")).getDb();
    const v = ventureOf("shop");
    const task = repo.listTasks({ ventureId: v.id, limit: 1 })[0];
    const p = newId("prp");
    const payload = { purpose: "Small ad test", vendor: "Demo ads", amountMinor: 500 };
    const s = repo.getSettings();
    const hash = actionHash({ proposalId: p, ventureId: v.id, actionType: "spend_money", expectedCostMinor: 500, currency: s.currency, payload });
    db.prepare(
      `INSERT INTO proposals (id, venture_id, agent_role_id, task_id, artifact_id, action_type, title, scope, payload, payload_hash, expected_cost_minor, currency, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'spend_money', 'Test ad spend', 'One capped test', ?, ?, 500, ?, 'pending', ?, ?)`,
    ).run(p, v.id, task.agent_role_id, task.id, repo.listArtifacts(v.id)[0].id, JSON.stringify(payload), hash, s.currency, new Date().toISOString(), new Date().toISOString());
    // Default: spending waits for the operator.
    const held = await company.autopilotAndRun(p, fakeRun);
    expect(held).toMatchObject({ ok: false, message: wf.AUTOPILOT_HELD });
    // Opted in: still refused without both caps.
    db.prepare("UPDATE settings SET autopilot_live_actions = 1 WHERE id = 1").run();
    const result = await company.autopilotAndRun(p, fakeRun);
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/both a company monthly spend cap and a venture monthly spend cap/);
    expect(repo.getProposal(p)!.status).toBe("pending");
    expect(repo.approvalsFor(p)).toHaveLength(0);
  });

  it("holds a live game pass for the operator unless autopilot live actions are switched on", async () => {
    process.env.ROBLOX_OPEN_CLOUD_API_KEY = "test-only-key";
    process.env.ROBLOX_UNIVERSE_ID = "123456";
    try {
      const v = ventureOf("roblox");
      const role = repo.listRoles(v.id).find((r) => r.role_key === "monetization_reviewer")!;
      const project = repo.listProjects(v.id).find((p) => p.status === "active")!;
      const task = await wf.startTask({ ventureId: v.id, roleId: role.id, projectId: project.id, brief: "Create a fair optional cosmetic hat pass" });
      const fetch = vi.fn();
      const result = await company.autopilotAndRun(task.proposalId!, fakeRun, fetch as typeof globalThis.fetch);
      expect(result).toMatchObject({ ok: false, message: wf.AUTOPILOT_HELD });
      expect(fetch).not.toHaveBeenCalled();
      expect(repo.getProposal(task.proposalId!)!.status).toBe("pending");
      expect(repo.approvalsFor(task.proposalId!)).toHaveLength(0);
    } finally {
      delete process.env.ROBLOX_OPEN_CLOUD_API_KEY;
      delete process.env.ROBLOX_UNIVERSE_ID;
    }
  });
});

describe("paid model spend in the company loop", () => {
  it("uses the paid model only under a monthly AI cap with room for one more task", async () => {
    const db = (await import("./db")).getDb();
    process.env.ANTHROPIC_API_KEY = "test-only-key";
    try {
      expect(company.companyProvider()).toMatchObject({ key: "demo", note: expect.stringMatching(/set a monthly AI spend cap/) });
      const limit = repo.getSettings().ai_task_cost_limit_usd_micros;
      db.prepare("UPDATE settings SET ai_monthly_cap_usd_micros = ? WHERE id = 1").run(limit * 2);
      expect(company.companyProvider().key).toBe("anthropic");
      // A paid task this month uses most of the cap.
      const t = repo.listTasks({ limit: 1 })[0];
      // Counted by the calendar month it was spent in, even if the reporting month was never advanced.
      db.prepare("UPDATE settings SET reporting_month = '2001-01' WHERE id = 1").run();
      db.prepare("UPDATE tasks SET provider_kind = 'anthropic', model = 'm', api_cost_usd_micros = ?, started_at = ? WHERE id = ?").run(limit + 1, new Date().toISOString(), t.id);
      expect(company.companyProvider()).toMatchObject({ key: "demo", note: expect.stringMatching(/monthly AI cap is used/) });
      expect(company.gatherFacts().agentProviderNote).toMatch(/monthly AI cap is used/);
    } finally {
      delete process.env.ANTHROPIC_API_KEY;
    }
  });

  it("records each paid task's model cost as an estimated expense, once", async () => {
    const db = (await import("./db")).getDb();
    const t = repo.listTasks({ limit: 1 })[0];
    db.prepare("UPDATE tasks SET provider_kind = 'anthropic', model = 'm', api_cost_usd_micros = 123456 WHERE id = ?").run(t.id);
    wf.recordModelExpense(t.id);
    wf.recordModelExpense(t.id);
    const rows = db.prepare("SELECT * FROM financial_entries WHERE source = ?").all(`model-usage:${t.id}`) as { amount_minor: number | null; type: string; provenance: string }[];
    expect(rows).toHaveLength(1);
    // 0.123456 USD rounds up to 13 cents; currency is USD in the seed.
    expect(rows[0]).toMatchObject({ amount_minor: 13, type: "other_expense", provenance: "estimated" });
    // An unknown cost is recorded at its upper bound (the per-task limit), labelled, never as zero.
    const u = repo.listTasks({ limit: 2 })[1];
    db.prepare("UPDATE tasks SET provider_kind = 'anthropic', model = 'm', api_cost_usd_micros = NULL WHERE id = ?").run(u.id);
    wf.recordModelExpense(u.id);
    const bound = db.prepare("SELECT amount_minor, description FROM financial_entries WHERE source = ?").get(`model-usage:${u.id}`) as { amount_minor: number; description: string };
    expect(bound.amount_minor).toBe(Math.ceil(repo.getSettings().ai_task_cost_limit_usd_micros / 10_000));
    expect(bound.description).toMatch(/upper bound/);
  });

  it("saves the two new limits through Settings and keeps them when a save omits them", () => {
    const s = repo.getSettings();
    const base = { approvalTtlHours: s.approval_ttl_hours, globalSpendCapMinor: s.global_monthly_spend_cap_minor, cycleTaskLimit: s.cycle_task_limit };
    wf.updateLimits({ ...base, aiMonthlyCapUsdMicros: 5_000_000, autopilotLiveActions: true });
    expect(repo.getSettings()).toMatchObject({ ai_monthly_cap_usd_micros: 5_000_000, autopilot_live_actions: 1 });
    wf.updateLimits(base);
    expect(repo.getSettings()).toMatchObject({ ai_monthly_cap_usd_micros: 5_000_000, autopilot_live_actions: 1 });
    wf.updateLimits({ ...base, aiMonthlyCapUsdMicros: null, autopilotLiveActions: false });
    expect(repo.getSettings()).toMatchObject({ ai_monthly_cap_usd_micros: null, autopilot_live_actions: 0 });
  });
});

describe("approval continues the work", () => {
  async function newProposal() {
    const v = ventureOf("video");
    const role = repo.listRoles(v.id).find((r) => r.role_key === "concept_writer")!;
    return (await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "fixing a squeaky door" })).proposalId!;
  }

  it("an approved action that never ran can be withdrawn; a used one cannot", async () => {
    const id = await newProposal();
    wf.decideProposal(id, "approved", null);
    wf.decideProposal(id, "rejected", "Made before videos were rendered");
    expect(repo.getProposal(id)!.status).toBe("rejected");
    await expect(wf.executeProposal(id)).rejects.toThrow();

    const ran = await newProposal();
    expect((await company.approveAndRun(ran)).ok).toBe(true);
    expect(() => wf.decideProposal(ran, "rejected", "too late")).toThrow(/executed/);
  });

  it("approve-and-run executes the exact action once (simulated)", async () => {
    const id = await newProposal();
    const r = await company.approveAndRun(id);
    expect(r.ok).toBe(true);
    expect(repo.getProposal(id)!.status).toBe("executed");
    expect(repo.getProposal(id)!.execution_mode).toBe("simulated");
    await expect(company.executeAndContinue(id)).resolves.toMatchObject({ ok: false });
  });

  it("a gate failure leaves the approval unused and the item needing attention; Execute resumes later", async () => {
    const id = await newProposal();
    wf.setGlobalPause(true);
    const r = await company.approveAndRun(id);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/still unused/);
    expect(repo.approvalsFor(id).every((a) => a.used_at === null)).toBe(true);
    wf.setGlobalPause(false);
    expect((await company.executeAndContinue(id)).ok).toBe(true);
  });

  it("approvals expire and can be renewed only while unused", async () => {
    const id = await newProposal();
    wf.decideProposal(id, "approved", null);
    const t0 = Date.now();
    setClock(() => new Date(t0 + 73 * 3600_000));
    await expect(wf.executeProposal(id)).rejects.toThrow(/expired/);
    expect(wf.approvalRenewable(id)).toBe(true);
    wf.decideProposal(id, "approved", null);
    expect(await wf.executeProposal(id)).toMatch(/Simulated/);
    expect(() => wf.decideProposal(id, "approved", null)).toThrow();
  });

  it("enforces the company-wide spend cap across ventures", async () => {
    const db = (await import("./db")).getDb();
    const v = ventureOf("shop");
    const art = db.prepare("SELECT id, task_id FROM artifacts WHERE venture_id = ? LIMIT 1").get(v.id) as { id: string; task_id: string };
    const task = repo.getTask(art.task_id)!;
    const pid = newId("prp");
    const payload = { purpose: "Test ads", vendor: "Demo ads", amountMinor: 5000 };
    const s = repo.getSettings();
    const hash = actionHash({ proposalId: pid, ventureId: v.id, actionType: "spend_money", expectedCostMinor: 5000, currency: s.currency, payload });
    db.prepare(
      `INSERT INTO proposals (id, venture_id, agent_role_id, task_id, artifact_id, action_type, title, scope, payload, payload_hash, expected_cost_minor, currency, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'spend_money', 'Buy ads', 'One ad buy', ?, ?, 5000, ?, 'pending', ?, ?)`,
    ).run(pid, v.id, task.agent_role_id, task.id, art.id, JSON.stringify(payload), hash, s.currency, new Date().toISOString(), new Date().toISOString());
    wf.setSpendCap(v.id, null, s.currency);
    wf.updateLimits({ approvalTtlHours: 72, globalSpendCapMinor: 1000, cycleTaskLimit: 6 });
    const r = await company.approveAndRun(pid);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/company-wide monthly spend cap|unknown amounts/);
    expect(repo.approvalsFor(pid).every((a) => a.used_at === null)).toBe(true);
  });
});

describe("Roblox project generation", () => {
  it("uses only a design whose task passed acceptance", async () => {
    const db = (await import("./db")).getDb();
    const v = ventureOf("roblox");
    const project = repo.listProjects(v.id).find((p) => p.status === "active")!;
    const role = repo.listRoles(v.id).find((r) => r.role_key === "game_designer")!;
    const body = { gameName: "Hijacked Design", coreLoop: "x", progression: "Pay to unlock every zone with Robux", levels: ["Lava"], themePalette: "volcano" };
    db.prepare(
      `INSERT INTO tasks (id, venture_id, agent_role_id, project_id, task_type, brief, status, provider, provider_kind, created_at)
       VALUES ('tsk_failed_design', ?, ?, ?, 'game_designer', 'b', 'failed', 'demo', 'demo', ?)`,
    ).run(v.id, role.id, project.id, new Date().toISOString());
    db.prepare(
      `INSERT INTO artifacts (id, task_id, venture_id, project_id, kind, title, content, valid, provenance, created_at)
       VALUES ('art_failed_design', 'tsk_failed_design', ?, ?, 'draft', 't', ?, 1, 'demo', ?)`,
    ).run(v.id, project.id, JSON.stringify({ kind: "draft", body }), new Date(Date.now() + 60_000).toISOString());
    const b = await buildRobloxProject(v.id, { run: fakeRun });
    expect(fs.readFileSync(path.join(b.dir, "src/shared/Config.lua"), "utf8")).not.toContain("Hijacked Design");
  });

  async function simulatedPurchase(v: repo.Venture) {
    const pending = repo.listProposals({ ventureId: v.id, actionType: "enable_purchase", status: "pending" })[0];
    expect((await company.approveAndRun(pending.id)).ok).toBe(true);
    return pending.id;
  }

  it("generates a Rojo project with one server receipt handler and records the build", async () => {
    const v = ventureOf("roblox");
    await simulatedPurchase(v);
    const b = await buildRobloxProject(v.id, { run: fakeRun, isolatedTest: passingTests });
    expect(b.status).toBe("passed");
    const entry = fs.readFileSync(path.join(b.dir, "src/server/Receipts.server.lua"), "utf8");
    expect(entry).toMatch(/MarketplaceService\.ProcessReceipt = function\(receiptInfo\)\s*return ReceiptHandler\.process\(receiptInfo\)/);
    const receipt = fs.readFileSync(path.join(b.dir, "src/server/ReceiptHandler.lua"), "utf8");
    expect(receipt.indexOf(":UpdateAsync(")).toBeLessThan(receipt.lastIndexOf("Enum.ProductPurchaseDecision.PurchaseGranted"));
    // Anti-idle: seeds respawn away from players and the same spot has a per-player cooldown.
    const main = fs.readFileSync(path.join(b.dir, "src/server/Main.server.lua"), "utf8");
    expect(main).toMatch(/Economy\.canCollect/);
    expect(main).toMatch(/Economy\.pickSpawnSpot/);
    const config = fs.readFileSync(path.join(b.dir, "src/shared/Config.lua"), "utf8");
    expect(config).toContain('Config.themePalette = "garden"');
    expect(config).toContain('Config.collectibleName = "Seed"');
    expect(config).toContain('Config.currencyName = "Leaves"');
    expect(config).toContain('Config.upgradeName = "Watering Can"');
    expect(b.checks.find((check) => check.name === "Agent design shapes generated game theme and HUD")?.result).toBe("pass");
    expect(fs.existsSync(path.join(b.dir, "src/tests/Run.lua"))).toBe(true);
    // Found in a Studio play test: an unguarded GetDataStore throws in unpublished places and kills every server script.
    const playerData = fs.readFileSync(path.join(b.dir, "src/server/PlayerData.lua"), "utf8");
    expect(playerData).toMatch(/pcall\(function\(\)\s*return DataStoreService:GetDataStore/);
    expect(playerData).not.toMatch(/^PlayerData\.store = DataStoreService:GetDataStore/m);
    expect(receipt).toMatch(/not player or not store/);
    const client = fs.readFileSync(path.join(b.dir, "src/client/Hud.client.lua"), "utf8");
    expect(client).not.toMatch(/ProcessReceipt|DataStoreService/);
    const build = repo.listRobloxBuilds(v.id)[0];
    expect(build.output_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(build.commit_sha).toBe("a".repeat(40));
    // The seeded purchase was simulated, so it has no live product ID and is not purchasable.
    expect(b.missingProductIds).toBeGreaterThan(0);
    expect(fs.readFileSync(path.join(b.dir, "src/shared/Products.lua"), "utf8")).toMatch(/Simulated only/);
  });

  it("a live game pass ID is linked into the game pass table and offered in the HUD", async () => {
    const db = (await import("./db")).getDb();
    const v = ventureOf("roblox");
    const pid = await simulatedPurchase(v);
    db.prepare("UPDATE proposals SET execution_mode = 'live', external_ref = '3737722043' WHERE id = ?").run(pid);
    const b = await buildRobloxProject(v.id, { run: fakeRun });
    const products = fs.readFileSync(path.join(b.dir, "src/shared/Products.lua"), "utf8");
    expect(products).toMatch(/Products\.gamePasses = \{\s*\{ passId = 3737722043,/);
    expect(products).toMatch(/Products\.developerProducts = \{\s*\}/);
    expect(b.missingProductIds).toBe(0);
    expect(b.checks.find((c) => c.name === "Client sells one-time items only as game passes")).toMatchObject({ result: "pass" });
  });

  it("a legacy live developer product stays in the receipt handler but does not block a game pass", async () => {
    const db = (await import("./db")).getDb();
    const v = ventureOf("roblox");
    const pid = await simulatedPurchase(v);
    const legacy = JSON.parse(repo.getProposal(pid)!.payload);
    delete legacy.purchaseType;
    db.prepare("UPDATE proposals SET payload = ?, execution_mode = 'live', external_ref = '3737722043' WHERE id = ?").run(JSON.stringify(legacy), pid);
    const b = await buildRobloxProject(v.id, { run: fakeRun });
    const products = fs.readFileSync(path.join(b.dir, "src/shared/Products.lua"), "utf8");
    expect(products).toMatch(/Products\.developerProducts = \{\s*\{ productId = 3737722043,/);
    expect(products).toMatch(/Products\.gamePasses = \{\s*\}/);
    // Only game passes count as an existing purchase, so the loop proposes the replacement.
    expect(company.gatherFacts().ventures.find((x) => x.id === v.id)!.purchaseExists).toBe(false);
  });

  it("without an isolated test experience a build is unverified, never passed", async () => {
    const b = await buildRobloxProject(ventureOf("roblox").id, { run: fakeRun });
    expect(b.status).toBe("unverified");
    expect(b.checks.find((c) => c.name === "Self-tests pass in the isolated test experience")).toMatchObject({ result: "unavailable" });
    expect(b.limitations.join(" ")).toMatch(/Character and physics/);
  });

  it("a failing self-test in the isolated experience fails the build", async () => {
    const failing = async (): Promise<IsolatedTestRun> => {
      const r = await passingTests();
      r.ok = false;
      r.phases[0].results.push({ name: "Idle simulation", pass: false, skipped: false, detail: "idle player earned 5" });
      return r;
    };
    const b = await buildRobloxProject(ventureOf("roblox").id, { run: fakeRun, isolatedTest: failing });
    expect(b.status).toBe("failed");
    expect(b.checks.find((c) => c.name === "Self-tests pass in the isolated test experience")!.detail).toMatch(/Idle simulation/);
  });

  it("a transport error in the test experience is retried once, then reported", async () => {
    let calls = 0;
    const flaky = async (): Promise<IsolatedTestRun> => {
      calls++;
      return { ok: false, transient: true, versionNumber: null, phases: [], error: "Uploading the build to the test place failed (HTTP 503)." };
    };
    const b = await buildRobloxProject(ventureOf("roblox").id, { run: fakeRun, isolatedTest: flaky });
    expect(calls).toBe(2);
    // Access/transport problems are a blocker (unverified), not a failed check.
    expect(b.status).toBe("unverified");
    expect(b.checks.find((c) => c.name === "Self-tests pass in the isolated test experience")!.detail).toMatch(/HTTP 503/);
  });

  it("rojo missing makes the build unverified, not passed", async () => {
    const run: CommandRunner = async (cmd, args, cwd) => (cmd === "rojo" ? { ok: false, output: "rojo is not installed", missing: true } : fakeRun(cmd, args, cwd, 1));
    expect((await buildRobloxProject(ventureOf("roblox").id, { run })).status).toBe("unverified");
  });

  it("game update proposals are bound to the passed build's sha256", async () => {
    const v = ventureOf("roblox");
    await buildRobloxProject(v.id, { run: fakeRun, isolatedTest: passingTests });
    const role = repo.listRoles(v.id).find((r) => r.role_key === "game_designer")!;
    const out = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "rain zone" });
    const payload = JSON.parse(repo.getProposal(out.proposalId!)!.payload);
    expect(payload.buildSha256).toBe(repo.listRobloxBuilds(v.id)[0].output_sha256);
    // Not configured for publishing: execution is simulated.
    expect((await company.approveAndRun(out.proposalId!)).message).toMatch(/Simulated/);
  });
});

describe("connection checks and outcome reconciliation", () => {
  it("connection state never calls configuration alone verified", () => {
    expect(connectionState(false, undefined).state).toBe("not_configured");
    expect(connectionState(true, { status: "connected", last_checked_at: null }).state).toBe("unverified");
    expect(connectionState(true, { status: "connected", last_checked_at: "2026-11-30T00:00:00Z" }).state).toBe("verified");
    expect(connectionState(true, { status: "error", last_checked_at: "2026-11-30T00:00:00Z" }).state).toBe("failed");
  });

  it("Roblox check uses GET only, records the result and never stores the key", async () => {
    process.env.ROBLOX_OPEN_CLOUD_API_KEY = SECRET;
    process.env.ROBLOX_UNIVERSE_ID = "123456";
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(init?.method).toBe("GET");
      return String(url).includes("/cloud/v2/") ? Response.json({ displayName: "Cozy" }) : new Response("{}", { status: 403 });
    });
    const r = await checkRoblox(fetch as typeof globalThis.fetch);
    // Universe reachable but product read denied: partial, so not labeled verified.
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/Partially verified.*not readable/);
    const row = repo.getIntegration("roblox")!;
    expect(connectionState(true, row).state).toBe("failed");
    const db = (await import("./db")).getDb();
    const dump = JSON.stringify([db.prepare("SELECT * FROM integrations").all(), db.prepare("SELECT * FROM activity_events").all()]);
    expect(dump).not.toContain(SECRET);
  });

  it("an unknown product outcome is reconciled read-only, without re-sending", async () => {
    const db = (await import("./db")).getDb();
    process.env.ROBLOX_OPEN_CLOUD_API_KEY = SECRET;
    process.env.ROBLOX_UNIVERSE_ID = "123456";
    const v = ventureOf("roblox");
    const role = repo.listRoles(v.id).find((r) => r.role_key === "monetization_reviewer")!;
    const out = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "Sun hat cosmetic" });
    wf.decideProposal(out.proposalId!, "approved", null);
    // Simulate a live request whose response was lost: approval consumed, proposal still approved.
    db.prepare("UPDATE approvals SET used_at = ? WHERE proposal_id = ?").run(new Date().toISOString(), out.proposalId);
    const name = JSON.parse(repo.getProposal(out.proposalId!)!.payload).itemName;
    const fetch = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
      expect(init?.method).toBe("GET");
      expect(String(_u)).toContain("/game-passes/");
      return Response.json({ gamePasses: [{ gamePassId: 99, name }], nextPageToken: "" });
    });
    expect(await wf.reconcileRobloxProduct(out.proposalId!, fetch as typeof globalThis.fetch)).toMatch(/Verified.*game pass/);
    const p = repo.getProposal(out.proposalId!)!;
    expect(p).toMatchObject({ status: "executed", execution_mode: "live", external_ref: "99" });
  });

  it("never attributes a product already linked to another proposal, a different price, or an older product", async () => {
    const db = (await import("./db")).getDb();
    process.env.ROBLOX_OPEN_CLOUD_API_KEY = SECRET;
    process.env.ROBLOX_UNIVERSE_ID = "123456";
    const v = ventureOf("roblox");
    const role = repo.listRoles(v.id).find((r) => r.role_key === "monetization_reviewer")!;
    const first = (await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "Sun hat cosmetic" })).proposalId!;
    db.prepare("UPDATE proposals SET status = 'executed', execution_mode = 'live', external_ref = '99' WHERE id = ?").run(first);
    // A second "Sun hat" would now fail the duplicate-name acceptance check, so use a different item.
    const second = (await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "Garden gloves cosmetic" })).proposalId!;
    wf.decideProposal(second, "approved", null);
    const sentAt = new Date().toISOString();
    db.prepare("UPDATE approvals SET used_at = ? WHERE proposal_id = ?").run(sentAt, second);
    const name = JSON.parse(repo.getProposal(second)!.payload).itemName;
    const older = new Date(Date.parse(sentAt) - 86_400_000).toISOString();
    const fetch = vi.fn(async () =>
      Response.json({
        gamePasses: [
          { gamePassId: 99, name, priceInformation: { defaultPriceInRobux: 50 } }, // linked to the first proposal
          { gamePassId: 100, name, priceInformation: { defaultPriceInRobux: 999 } }, // different price
          { gamePassId: 101, name, priceInformation: { defaultPriceInRobux: 50 }, createdTimestamp: older }, // created before the request
        ],
        nextPageToken: "",
      }),
    );
    expect(await wf.reconcileRobloxProduct(second, fetch as typeof globalThis.fetch)).toMatch(/none can be attributed/);
    expect(repo.getProposal(second)!.status).toBe("approved");
  });
});

describe("YouTube post via approve-and-run (fake HTTP)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    for (const k of ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REFRESH_TOKEN"]) delete process.env[k];
  });

  it("uploads the reviewed video once, then verifies the schedule on YouTube", async () => {
    const db = getDb();
    const v = ventureOf("video");
    const task = repo.listTasks({ ventureId: v.id, limit: 1 })[0];
    const artifact = repo.listArtifacts(v.id)[0];
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vos-yt-e2e-"));
    const file = path.join(dir, "upload-ready.mp4");
    fs.writeFileSync(file, Buffer.alloc(25_000, 3));
    const { createHash } = await import("node:crypto");
    const sha = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
    db.prepare(
      `INSERT INTO media_assets (id, task_id, artifact_id, venture_id, file_path, sha256, mime_type, byte_size, duration_seconds, width, height, audio_codec, video_codec, created_at)
       VALUES ('med_e2e', ?, ?, ?, ?, ?, 'video/mp4', 25000, 20, 1080, 1920, 'aac', 'h264', ?)`,
    ).run(task.id, artifact.id, v.id, file, sha, new Date().toISOString());
    const when = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const payload = { platform: "youtube", scheduledFor: when, videoTitle: "Fix a squeaky hinge", caption: "Quick fix", mediaSha256: sha };
    const s = repo.getSettings();
    const id = newId("prp");
    const hash = actionHash({ proposalId: id, ventureId: v.id, actionType: "schedule_post", expectedCostMinor: 0, currency: s.currency, payload });
    db.prepare(
      `INSERT INTO proposals (id, venture_id, agent_role_id, task_id, artifact_id, action_type, title, scope, payload, payload_hash, expected_cost_minor, currency, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'schedule_post', 'Post: squeaky hinge', 'One YouTube post', ?, ?, 0, ?, 'pending', ?, ?)`,
    ).run(id, v.id, task.agent_role_id, task.id, artifact.id, JSON.stringify(payload), hash, s.currency, new Date().toISOString(), new Date().toISOString());

    process.env.YOUTUBE_CLIENT_ID = "cid";
    process.env.YOUTUBE_CLIENT_SECRET = "test-secret";
    process.env.YOUTUBE_REFRESH_TOKEN = "test-refresh";
    // Autopilot never launches a post, even with live actions allowed.
    expect(wf.autopilotBlock(id)).toMatch(/upload handoff/);
    const uploads: string[] = [];
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      if (u.startsWith("https://oauth2.googleapis.com/token")) return Response.json({ access_token: "at" });
      if (u.includes("uploadType=resumable")) return new Response("", { status: 200, headers: { Location: "https://upload.example/s" } });
      if (u === "https://upload.example/s") {
        uploads.push(createHash("sha256").update(init!.body as Buffer).digest("hex"));
        return Response.json({ id: "vid9" }, { status: 201 });
      }
      if (u.startsWith("https://www.googleapis.com/youtube/v3/videos"))
        return Response.json({ items: [{ id: "vid9", snippet: { title: "Fix a squeaky hinge" }, status: { privacyStatus: "private", publishAt: when, uploadStatus: "uploaded" } }] });
      return new Response("unexpected", { status: 500 });
    });
    vi.stubGlobal("fetch", fetch);
    // A refused sign-in is found before the approval is reserved, so the approval stays usable.
    fetch.mockImplementationOnce(async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }));
    const refused = await company.approveAndRun(id, fakeRun);
    expect(refused.ok).toBe(false);
    expect(refused.message).toMatch(/still unused/);
    expect(repo.approvalsFor(id).every((a) => a.used_at === null)).toBe(true);
    const r = await company.executeAndContinue(id, fakeRun);
    expect(r.ok).toBe(true);
    expect(uploads).toEqual([sha]);
    expect(repo.getProposal(id)).toMatchObject({ status: "executed", execution_mode: "live", external_ref: "vid9", outcome_verification: "verified" });
    const dump = JSON.stringify([db.prepare("SELECT * FROM activity_events").all(), db.prepare("SELECT * FROM proposals").all()]);
    expect(dump).not.toMatch(/test-secret|test-refresh/);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("live Roblox product via approve-and-run (fake HTTP)", () => {
  async function livePurchaseProposal() {
    process.env.ROBLOX_OPEN_CLOUD_API_KEY = SECRET;
    process.env.ROBLOX_UNIVERSE_ID = "123456";
    const v = ventureOf("roblox");
    const role = repo.listRoles(v.id).find((r) => r.role_key === "monetization_reviewer")!;
    return { v, id: (await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "Sun hat cosmetic" })).proposalId! };
  }
  afterEach(() => vi.unstubAllGlobals());

  it("success: one POST creates a game pass; its ID is stored, verified and linked into the game", async () => {
    const { v, id } = await livePurchaseProposal();
    const name = JSON.parse(repo.getProposal(id)!.payload).itemName;
    const fetch = vi.fn(async (_u: string | URL | Request, init?: RequestInit) =>
      init?.method === "POST"
        ? Response.json({ gamePassId: 555, name })
        : Response.json({ gamePasses: [{ gamePassId: 555, name, isForSale: true, priceInformation: { defaultPriceInRobux: 50 } }], nextPageToken: "" }),
    );
    vi.stubGlobal("fetch", fetch);
    const r = await company.approveAndRun(id, fakeRun);
    expect(r.ok).toBe(true);
    // Exactly one write; the second call is the read-only outcome check.
    expect(fetch.mock.calls.filter((c) => c[1]?.method === "POST")).toHaveLength(1);
    expect(fetch.mock.calls.filter((c) => c[1]?.method === "GET")).toHaveLength(1);
    expect(repo.getProposal(id)).toMatchObject({ status: "executed", execution_mode: "live", external_ref: "555", outcome_verification: "verified" });
    const dir = repo.listRobloxBuilds(v.id)[0].dir;
    expect(String(fetch.mock.calls.find((c) => c[1]?.method === "POST")![0])).toContain("/game-passes/v1/universes/123456/game-passes");
    expect(fs.readFileSync(path.join(dir, "src/shared/Products.lua"), "utf8")).toMatch(/passId = 555/);
  });

  it("an outcome that differs on Roblox is reported as failed, not done", async () => {
    const { id } = await livePurchaseProposal();
    const fetch = vi.fn(async (_u: string | URL | Request, init?: RequestInit) =>
      init?.method === "POST"
        ? Response.json({ gamePassId: 556, name: "Sun Hat" })
        : Response.json({ gamePasses: [{ gamePassId: 556, name: "Something Else", priceInformation: { defaultPriceInRobux: 50 } }], nextPageToken: "" }),
    );
    vi.stubGlobal("fetch", fetch);
    const r = await company.approveAndRun(id, fakeRun);
    expect(r.message).toMatch(/Outcome failed/);
    expect(repo.getProposal(id)!.outcome_verification).toBe("failed");
  });

  it("a live game publish is refused unless the bound build passed every required check", async () => {
    process.env.ROBLOX_OPEN_CLOUD_API_KEY = SECRET;
    process.env.ROBLOX_UNIVERSE_ID = "123456";
    process.env.ROBLOX_PLACE_ID = "777";
    const v = ventureOf("roblox");
    await buildRobloxProject(v.id, { run: fakeRun }); // no isolated test experience: unverified
    const db = (await import("./db")).getDb();
    db.prepare("UPDATE roblox_builds SET status = 'passed' WHERE venture_id = ?").run(v.id); // make it bindable
    const role = repo.listRoles(v.id).find((r) => r.role_key === "game_designer")!;
    const out = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "rain zone" });
    db.prepare("UPDATE roblox_builds SET status = 'unverified' WHERE venture_id = ?").run(v.id);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const r = await company.approveAndRun(out.proposalId!, fakeRun);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/required checks all passed/);
    expect(fetch).not.toHaveBeenCalled();
    expect(repo.approvalsFor(out.proposalId!).every((a) => a.used_at === null)).toBe(true);
  });

  it("timeout: approval consumed, no retry, outcome left unknown", async () => {
    const { id } = await livePurchaseProposal();
    const fetch = vi.fn(async () => {
      throw new Error("The operation was aborted due to timeout");
    });
    vi.stubGlobal("fetch", fetch);
    const r = await company.approveAndRun(id, fakeRun);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/did not complete/);
    expect(fetch).toHaveBeenCalledOnce();
    expect(repo.getProposal(id)!.status).toBe("approved");
    expect(repo.approvalsFor(id).some((a) => a.used_at !== null)).toBe(true);
    await expect(company.executeAndContinue(id, fakeRun)).resolves.toMatchObject({ ok: false });
    expect(fetch).toHaveBeenCalledOnce();
  });
});
