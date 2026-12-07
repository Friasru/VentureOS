import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { openDb, setDb } from "./db";
import { seed } from "./seed";
import * as repo from "./repo";
import { sha256File } from "@/adapters/roblox";
import { importFinishedVideos, type ProbeFn } from "./videoImport";

const okProbe: ProbeFn = async () => ({ durationSeconds: 51.3, width: 1080, height: 1920, videoCodec: "h264", audioCodec: "aac" });
const NOW = Date.parse("2026-12-05T00:00:00Z");

// work/videos/snowcap/{promo.mp4,post.json} + work/reviews/snowcap/ceo_review.json; returns the videos dir.
function handoff(extra: Record<string, unknown> = {}, review: "pass" | "changes" | "stale" | "none" = "pass") {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "vimport-"));
  const dir = path.join(work, "videos", "snowcap");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "promo.mp4"), "fake mp4 bytes");
  fs.writeFileSync(path.join(dir, "post.json"), JSON.stringify({ video: "promo.mp4", title: "A title #Shorts", caption: "A caption", scheduledFor: "2026-12-06T18:00:00Z", syntheticMedia: true, ...extra }));
  if (review !== "none") {
    fs.mkdirSync(path.join(work, "reviews", "snowcap"), { recursive: true });
    const sha256 = review === "stale" ? "0".repeat(64) : sha256File(path.join(dir, "promo.mp4"));
    fs.writeFileSync(path.join(work, "reviews", "snowcap", "ceo_review.json"), JSON.stringify({ verdict: review === "changes" ? "CHANGES" : "PASS", sha256 }));
  }
  return path.join(work, "videos");
}

describe("importFinishedVideos", () => {
  beforeEach(async () => {
    const db = openDb(":memory:");
    setDb(db);
    await seed(db);
  });

  it("creates one pending YouTube proposal bound to the file, once", async () => {
    const root = handoff();
    const before = repo.listProposals({ status: "pending" }).length;
    expect(await importFinishedVideos(root, okProbe, NOW)).toBe(1);
    expect(await importFinishedVideos(root, okProbe, NOW)).toBe(0);
    const p = repo.listProposals({ status: "pending" }).find((x) => x.title.includes("A title"))!;
    expect(repo.listProposals({ status: "pending" }).length).toBe(before + 1);
    const payload = JSON.parse(p.payload);
    expect(payload).toMatchObject({ platform: "youtube", videoTitle: "A title #Shorts", syntheticMedia: true });
    expect(repo.mediaForTask(p.task_id)[0].sha256).toBe(payload.mediaSha256);
  });

  it("rejects past times, wrong format and files outside the folder", async () => {
    await expect(importFinishedVideos(handoff({ scheduledFor: "2026-12-01T00:00:00Z" }), okProbe, NOW)).rejects.toThrow(/past/);
    await expect(importFinishedVideos(handoff(), async () => ({ ...(await okProbe("")), width: 1920, height: 1080 }), NOW)).rejects.toThrow(/1080x1920/);
    await expect(importFinishedVideos(handoff({ video: "../../x.mp4" }), okProbe, NOW)).rejects.toThrow(/inside work\/videos/);
  });

  it("requires a CEO PASS bound to the exact file", async () => {
    for (const r of ["none", "changes", "stale"] as const)
      await expect(importFinishedVideos(handoff({}, r), okProbe, NOW)).rejects.toThrow(/CEO review PASS/);
  });
});
