import { beforeEach, describe, expect, it } from "vitest";
import { openDb, setDb } from "@/server/db";
import { seed } from "@/server/seed";
import * as wf from "@/server/workflow";
import * as repo from "@/server/repo";
import { checkOutput, criteriaFor } from "./acceptance";

beforeEach(async () => {
  process.env.ANTHROPIC_API_KEY = "";
  process.env.ROBLOX_OPEN_CLOUD_API_KEY = "";
  process.env.ROBLOX_UNIVERSE_ID = "";
  const db = openDb(":memory:");
  setDb(db);
  await seed(db);
});

const venture = (kind: string) => repo.listVentures().find((v) => v.kind === kind)!;
const roleOf = (kind: string, key: string) => repo.listRoles(venture(kind).id).find((r) => r.role_key === key)!;

describe("acceptance criteria", () => {
  it("are defined for every role before building, starting with the schema", () => {
    for (const [kind, key] of [["video", "concept_writer"], ["roblox", "monetization_reviewer"], ["shop", "product_designer"]] as const) {
      const c = criteriaFor(kind, key);
      expect(c[0].id).toBe("schema");
      expect(c.length).toBeGreaterThan(2);
    }
  });

  it("in film mode, judge the 3D film spec instead of slide layout", () => {
    const ctx = { now: new Date().toISOString(), projectName: null, currency: "USD", existingProductNames: [], filmMode: true };
    const shot = (vo: string) => ({ cam: { mode: "fixed" }, vo });
    const spec = { channel: "static_hour", classification: "fiction", title: "Night Shift", logline: "x", set: "apartment", cast: { you: {} }, end: { question: "?" }, shots: Array.from({ length: 10 }, () => shot("word ".repeat(14))) };
    const body = (filmSpec: unknown) => ({ topic: "t", hook: "x".repeat(140), script: "s", storyboard: ["a"], caption: "c", targetPlatform: "youtube", platformAdaptations: { youtube: "y", instagram: "i", tiktok: "t" }, sourceEvidence: ["e"], originalityNotes: "Original premise and characters.", filmSpec: JSON.stringify(filmSpec) });
    const env = (filmSpec: unknown) => ({ kind: "draft" as const, title: "t", summary: "s", body: body(filmSpec), proposedAction: { actionType: "schedule_post" as const, title: "t", scope: "s", payload: { platform: "youtube", caption: "c", scheduledFor: "2099-01-01T00:00:00Z" }, expectedCostMinor: 0 } });
    const ids = (filmSpec: unknown) => Object.fromEntries(checkOutput("video", "concept_writer", env(filmSpec) as never, ctx).results.map((r) => [r.id, r.pass]));
    const ok = ids(spec);
    expect(ok.film_spec_valid).toBe(true);
    // Slide-only checks do not apply to films (a long hook card is fine; there is no 3-6 shot storyboard rule).
    expect(ok).not.toHaveProperty("storyboard_shots");
    expect(ok).not.toHaveProperty("hook_fits_screen");
    expect(ids({ ...spec, classification: "true_dramatized" }).film_spec_valid).toBe(false);
    expect(criteriaFor("video", "concept_writer", true).map((c) => c.id)).toContain("film_spec_valid");
  });

  it("judge free progression on the progression itself, not on a reward's wording", () => {
    const ctx = { now: new Date().toISOString(), projectName: null, currency: "USD", existingProductNames: [] };
    const check = (progression: string) => {
      const env = { kind: "draft" as const, title: "t", summary: "s", body: { progression, rewards: ["Daily play streak cosmetic (no paid component)"] } };
      return checkOutput("roblox", "game_designer", env as never, ctx).results.find((r) => r.id === "free_progression")!.pass;
    };
    expect(check("Pay to unlock every zone with Robux")).toBe(false);
    expect(check("Zones unlock with coins earned in play; no Robux needed")).toBe(true);
    expect(check("No Robux at first, but pay to unlock zone 2")).toBe(false);
  });

  it("flag promises of results in a video concept", () => {
    const env = {
      kind: "draft" as const,
      title: "t",
      summary: "s",
      body: { hook: "This will go viral, guaranteed", script: "x", storyboard: ["a", "b", "c"], caption: "c", targetPlatform: "tiktok", platformAdaptations: { youtube: "y", instagram: "i", tiktok: "t" }, sourceEvidence: ["e"], originalityNotes: "Original script and visuals throughout." },
      proposedAction: { actionType: "schedule_post" as const, title: "t", scope: "s", payload: { platform: "tiktok", caption: "c", scheduledFor: "2099-01-01T00:00:00Z" }, expectedCostMinor: 0 },
    };
    const out = checkOutput("video", "concept_writer", env, { now: new Date().toISOString(), projectName: null, currency: "USD", existingProductNames: [] });
    expect(out.results.find((r) => r.id === "no_promises")!.pass).toBe(false);
    expect(out.results.find((r) => r.id === "storyboard_shots")!.pass).toBe(true);
  });
});

describe("agent iteration", () => {
  it("retries with the failed checks as feedback and records every attempt (demo agent fixes the hook)", async () => {
    const v = venture("video");
    const brief = "fixing a squeaky interior door hinge with household items you already have in the kitchen drawer today";
    const out = await wf.startTask({ ventureId: v.id, roleId: roleOf("video", "concept_writer").id, brief });
    const t = repo.getTask(out.taskId)!;
    expect(out.status).toBe("awaiting_review");
    expect(t.attempts).toBe(2);
    expect(t.verification).toBe("passed");
    const log = JSON.parse(t.attempt_log!);
    expect(log[0].results.find((r: { id: string }) => r.id === "hook_short").pass).toBe(false);
    expect(log[1].results.every((r: { pass: boolean }) => r.pass)).toBe(true);
    expect(JSON.parse(t.acceptance!).map((c: { id: string }) => c.id)).toContain("hook_short");
  });

  it("work that never meets its criteria is not sent for approval and needs attention", async () => {
    const v = venture("roblox");
    const role = roleOf("roblox", "monetization_reviewer");
    const first = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "Sun hat cosmetic" });
    expect(first.status).toBe("awaiting_review");
    const dup = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "Sun hat cosmetic" });
    const t = repo.getTask(dup.taskId)!;
    expect(dup.status).toBe("failed");
    expect(dup.proposalId).toBeUndefined();
    expect(t.verification).toBe("failed");
    expect(t.attempts).toBe(repo.getSettings().max_task_attempts);
    expect(t.error).toMatch(/not_duplicate/);
  });

  it("records limitations it could not verify", async () => {
    const v = venture("shop");
    const proj = repo.listProjects(v.id)[0];
    const out = await wf.startTask({ ventureId: v.id, roleId: roleOf("shop", "product_designer").id, projectId: proj.id, brief: "ginkgo leaf" });
    expect(out.status).toBe("awaiting_review");
    expect(JSON.parse(repo.getTask(out.taskId)!.limitations!).join(" ")).toMatch(/Unit cost is unknown/);
  });
});
