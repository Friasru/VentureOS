import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { openDb, setDb } from "./db";
import { seed } from "./seed";
import * as wf from "./workflow";
import * as repo from "./repo";

async function fresh() {
  const db = openDb(":memory:");
  setDb(db);
  await seed(db);
  return db;
}

describe("seeded workflow", () => {
  let db: Awaited<ReturnType<typeof fresh>>;
  beforeEach(async () => {
    db = await fresh();
  });

  it("seed is consistent", () => {
    const pending = repo.listProposals({ status: "pending" });
    expect(pending.length).toBe(2);
    expect(repo.listProposals({ status: "executed" })[0].execution_mode).toBe("simulated");
    expect(repo.listTasks({ status: "failed" }).length).toBe(1);
    expect(repo.listTasks({ status: "blocked" }).length).toBe(1);
    expect(repo.listEntries().every((e) => e.provenance === "demo")).toBe(true);
  });

  it("imports live trend evidence, de-duplicates it, and records source health", async () => {
    const liveItem = {
      externalId: "youtube-test-2026-11-30-video1",
      ventureKind: "video" as const,
      topic: "Popular test topic",
      sourceName: "YouTube test chart",
      sourceUrl: "https://www.youtube.com/watch?v=video1",
      observedAt: new Date().toISOString(),
      ventureFit: "Video test fit",
      confidence: "low" as const,
      confidenceNote: "One chart snapshot.",
      interpretation: "An idea to investigate.",
      suggestedExperiment: "Create one original test short.",
      risks: "Do not copy the source.",
    };
    const source = { key: "youtube_trends", name: "YouTube test chart", mode: "live" as const, fetch: async () => [liveItem] };
    expect(await wf.importTrends(source)).toBe(1);
    expect(repo.getIntegration("youtube_trends")?.status).toBe("connected");
    expect(repo.listTrends({ kind: "video" }).find((t) => t.external_id === liveItem.externalId)?.provenance).toBe("live");
    expect(await wf.importTrends(source)).toBe(0);

    await expect(wf.importTrends({ ...source, fetch: async () => { throw new Error("quota exceeded"); } })).rejects.toThrow("quota exceeded");
    expect(repo.getIntegration("youtube_trends")?.status).toBe("error");
  });

  it("task -> proposal -> approve -> execute once (simulated)", async () => {
    const v = repo.listVentures().find((x) => x.kind === "video")!;
    const role = repo.listRoles(v.id).find((r) => r.role_key === "concept_writer")!;
    const out = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "hanging a shelf" });
    expect(out.status).toBe("awaiting_review");
    await expect(wf.executeProposal(out.proposalId!)).rejects.toThrow(/pending/);
    expect(() => wf.decideProposal(out.proposalId!, "rejected", "")).toThrow(/reason/);
    wf.decideProposal(out.proposalId!, "approved", null);
    const msg = await wf.executeProposal(out.proposalId!);
    expect(msg).toMatch(/Simulated/);
    await expect(wf.executeProposal(out.proposalId!)).rejects.toThrow();
    expect(repo.approvalsFor(out.proposalId!)[0].used_at).not.toBeNull();
  });

  it("tampered payload invalidates the approval", async () => {
    const v = repo.listVentures().find((x) => x.kind === "video")!;
    const role = repo.listRoles(v.id).find((r) => r.role_key === "concept_writer")!;
    const out = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "patching drywall" });
    wf.decideProposal(out.proposalId!, "approved", null);
    db.prepare("UPDATE proposals SET payload = json_set(payload, '$.platform', 'youtube'), payload_hash = 'changed' WHERE id = ?").run(out.proposalId);
    await expect(wf.executeProposal(out.proposalId!)).rejects.toThrow(/matching/);
  });

  it("global pause blocks tasks and execution; history is kept", async () => {
    const v = repo.listVentures().find((x) => x.kind === "roblox")!;
    const approved = repo.listProposals({ status: "approved", ventureId: v.id })[0];
    wf.setGlobalPause(true);
    await expect(wf.executeProposal(approved.id)).rejects.toThrow(/Global pause/);
    const role = repo.listRoles(v.id)[0];
    expect((await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "more ideas" })).status).toBe("blocked");
    wf.setGlobalPause(false);
    expect(await wf.executeProposal(approved.id)).toMatch(/Simulated/);
  });

  it("listing needs human IP review; one active roblox build; activity is append-only", async () => {
    const shop = repo.listVentures().find((x) => x.kind === "shop")!;
    const proj = repo.listProjects(shop.id)[0];
    const role = repo.listRoles(shop.id).find((r) => r.role_key === "product_designer")!;
    const priorWorkDir = process.env.VENTUREOS_WORK_DIR;
    const tempWorkDir = fs.mkdtempSync(path.join(os.tmpdir(), "ventureos-shop-workflow-"));
    let out: Awaited<ReturnType<typeof wf.startTask>>;
    try {
      vi.stubEnv("NODE_ENV", "production");
      process.env.VENTUREOS_WORK_DIR = tempWorkDir;
      out = await wf.startTask({ ventureId: shop.id, roleId: role.id, projectId: proj.id, brief: "ginkgo leaf" });
      const asset = repo.productAssetForTask(out.taskId);
      expect(asset).toBeDefined();
      expect(fs.readFileSync(asset!.design_path, "utf8")).toContain('width="4500" height="5400"');
      expect(fs.readFileSync(asset!.preview_path, "utf8")).toContain("not a supplier photo");
      const { GET } = await import("../../app/api/product-assets/[id]/route");
      const preview = await GET(new Request(`http://localhost/api/product-assets/${asset!.id}?file=preview`), { params: Promise.resolve({ id: asset!.id }) });
      expect(preview.status).toBe(200);
      expect(preview.headers.get("Content-Type")).toContain("image/svg+xml");
      expect(await preview.text()).toContain("Illustrative vector mockup");
      const print = await GET(new Request(`http://localhost/api/product-assets/${asset!.id}?file=print`), { params: Promise.resolve({ id: asset!.id }) });
      expect(print.status).toBe(200);
      expect(print.headers.get("Content-Disposition")).toContain("attachment");
      const unknown = await GET(new Request(`http://localhost/api/product-assets/${asset!.id}?file=other`), { params: Promise.resolve({ id: asset!.id }) });
      expect(unknown.status).toBe(404);

      // The approval is bound to the exact artwork reviewed.
      expect(JSON.parse(repo.getProposal(out.proposalId!)!.payload).artworkSha256).toBe(asset!.sha256);
      wf.decideProposal(out.proposalId!, "approved", null);
      await expect(wf.executeProposal(out.proposalId!)).rejects.toThrow(/IP review/);
      wf.completeIpReview(proj.id, "Checked marks and design originality");
      fs.renameSync(asset!.design_path, `${asset!.design_path}.moved`);
      await expect(wf.executeProposal(out.proposalId!)).rejects.toThrow(/artwork you approved is missing/);
      fs.renameSync(`${asset!.design_path}.moved`, asset!.design_path);
      expect(await wf.executeProposal(out.proposalId!)).toMatch(/Simulated/);
    } finally {
      vi.unstubAllEnvs();
      if (priorWorkDir === undefined) delete process.env.VENTUREOS_WORK_DIR;
      else process.env.VENTUREOS_WORK_DIR = priorWorkDir;
      fs.rmSync(tempWorkDir, { recursive: true, force: true });
    }

    const rb = repo.listVentures().find((x) => x.kind === "roblox")!;
    const p2 = wf.createProject(rb.id, "Second game", {});
    expect(() => wf.setProjectStatus(p2, "active")).toThrow(/active game build/);
    expect(() => db.prepare("DELETE FROM activity_events").run()).toThrow(/append-only/);
  });
});
