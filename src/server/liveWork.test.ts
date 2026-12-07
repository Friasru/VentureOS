import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb, newId, openDb, setDb, migrate } from "./db";
import { seed } from "./seed";
import { setClock } from "./clock";
import * as wf from "./workflow";
import * as repo from "./repo";
import * as company from "./company";
import { defaultProvider, type AgentProvider } from "@/agents/provider";
import { liveTasks } from "./liveWork";

beforeEach(async () => {
  process.env.ANTHROPIC_API_KEY = "";
  process.env.ROBLOX_OPEN_CLOUD_API_KEY = "";
  process.env.ROBLOX_UNIVERSE_ID = "";
  const db = openDb(":memory:");
  setDb(db);
  await seed(db);
});
afterEach(() => setClock(() => new Date()));

const later = (ms: number) => setClock(() => new Date(Date.now() + ms));

describe("recovering abandoned work", () => {
  it("never fails a task that is still running in this process, even past 30 minutes", async () => {
    const v = repo.listVentures().find((x) => x.kind === "video")!;
    const role = repo.listRoles(v.id).find((r) => r.role_key === "concept_writer")!;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow: AgentProvider = { id: defaultProvider.id, kind: defaultProvider.kind, mode: defaultProvider.mode, run: async (i) => (await gate, defaultProvider.run(i)) };
    const running = wf.startTask({ ventureId: v.id, roleId: role.id, brief: "fixing a squeaky door" }, slow);
    await new Promise((r) => setTimeout(r, 10));
    const taskId = [...liveTasks][0];
    expect(repo.getTask(taskId)!.status).toBe("working");
    later(40 * 60_000);
    company.recoverStaleCycles();
    expect(company.recoverInterruptedTasks()).toBe(0);
    expect(repo.getTask(taskId)!.status).toBe("working");
    release();
    const out = await running;
    expect(out.status).toBe("awaiting_review");
    expect(liveTasks.has(taskId)).toBe(false);
  });

  it("closes a task whose heartbeat stopped, including a manually started one", () => {
    const db = getDb();
    const v = repo.listVentures()[0];
    const role = repo.listRoles(v.id)[0];
    const id = newId("tsk");
    const old = new Date(Date.now() - 10 * 60_000).toISOString();
    db.prepare(
      `INSERT INTO tasks (id, venture_id, agent_role_id, task_type, brief, status, provider, created_at, started_at, heartbeat_at)
       VALUES (?, ?, ?, 'research', 'b', 'working', 'demo', ?, ?, ?)`,
    ).run(id, v.id, role.id, old, old, old);
    expect(company.recoverInterruptedTasks()).toBe(1);
    expect(repo.getTask(id)).toMatchObject({ status: "failed" });
    expect(repo.getTask(id)!.error).toMatch(/server stopped/);
  });

  it("leaves a cycle alone while its heartbeat is fresh", () => {
    const db = getDb();
    const id = newId("cyc");
    db.prepare("INSERT INTO cycles (id, status, trigger, started_at, heartbeat_at) VALUES (?, 'running', 'autopilot', ?, ?)").run(
      id,
      new Date(Date.now() - 2 * 3600_000).toISOString(),
      new Date(Date.now() - 60_000).toISOString(),
    );
    expect(company.recoverStaleCycles()).toBe(0);
    later(10 * 60_000);
    expect(company.recoverStaleCycles()).toBe(1);
  });
});

describe("migrations", () => {
  it("apply each file once, even when run again on the same database", () => {
    const db = getDb();
    const before = (db.prepare("SELECT COUNT(*) AS n FROM schema_migrations").get() as { n: number }).n;
    migrate(db);
    expect((db.prepare("SELECT COUNT(*) AS n FROM schema_migrations").get() as { n: number }).n).toBe(before);
  });
});
