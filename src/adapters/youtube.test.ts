import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createYouTubeUploadAdapter, youtubeConfig, YouTubeUploadError } from "./youtube";
import type { ActionRequest } from "./index";

const env = { YOUTUBE_CLIENT_ID: "cid", YOUTUBE_CLIENT_SECRET: "test-secret", YOUTUBE_REFRESH_TOKEN: "test-refresh" };
let dir: string;
let file: string;
let sha: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "vos-yt-"));
  file = path.join(dir, "upload-ready.mp4");
  fs.writeFileSync(file, Buffer.alloc(30_000, 7));
  sha = createHash("sha256").update(fs.readFileSync(file)).digest("hex");
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const when = new Date(Date.now() + 2 * 86_400_000).toISOString();
const req = (payload: Record<string, unknown> = {}): ActionRequest => ({
  proposalId: "p1",
  ventureId: "v1",
  actionType: "schedule_post",
  expectedCostMinor: 0,
  currency: "USD",
  payload: { platform: "youtube", scheduledFor: when, videoTitle: "Fix a squeaky hinge", caption: "Quick fix <3", mediaSha256: sha, ...payload },
  artifactPath: file,
});

function fakeYouTube(opts: { putThrows?: boolean; initStatus?: number } = {}) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    const u = String(url);
    if (u.startsWith("https://oauth2.googleapis.com/token")) return Response.json({ access_token: "at", expires_in: 3600 });
    if (u.startsWith("https://www.googleapis.com/upload/youtube/v3/videos"))
      return new Response("", { status: opts.initStatus ?? 200, headers: opts.initStatus ? {} : { Location: "https://upload.example/session/1" } });
    if (u === "https://upload.example/session/1") {
      if (opts.putThrows) throw new TypeError("socket hang up");
      return Response.json({ id: "vid123" }, { status: 201 });
    }
    return new Response("unexpected", { status: 500 });
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls };
}

describe("YouTube upload adapter", () => {
  it("is configured only with client ID, secret and refresh token", () => {
    expect(youtubeConfig({}).problem).toMatch(/YOUTUBE_CLIENT_ID/);
    expect(youtubeConfig({ YOUTUBE_CLIENT_ID: "a", YOUTUBE_CLIENT_SECRET: "b" }).problem).toMatch(/youtube:auth/);
    expect(youtubeConfig(env).configured).toBe(true);
  });

  it("uploads the exact approved file as private, scheduled for the approved time", async () => {
    const { fetch, calls } = fakeYouTube();
    const out = await createYouTubeUploadAdapter(env, fetch).perform(req());
    expect(out).toMatchObject({ mode: "live", externalRef: "vid123" });
    const init = calls.find((c) => c.url.includes("uploadType=resumable"))!;
    const meta = JSON.parse(String(init.init!.body));
    expect(meta.status).toEqual({ privacyStatus: "private", publishAt: when, selfDeclaredMadeForKids: false });
    expect(meta.snippet).toMatchObject({ title: "Fix a squeaky hinge", description: "Quick fix 3", categoryId: "26" });
    const put = calls.find((c) => c.url === "https://upload.example/session/1")!;
    expect(put.init!.method).toBe("PUT");
    expect(createHash("sha256").update(put.init!.body as Buffer).digest("hex")).toBe(sha);
    // Secrets never appear in what the adapter returns.
    expect(JSON.stringify(out)).not.toMatch(/test-secret|test-refresh/);
  });

  it("discloses AI-generated films and never uploads a pipeline test", async () => {
    const { fetch, calls } = fakeYouTube();
    await createYouTubeUploadAdapter(env, fetch).perform(req({ syntheticMedia: true }));
    const meta = JSON.parse(String(calls.find((c) => c.url.includes("uploadType=resumable"))!.init!.body));
    expect(meta.status.containsSyntheticMedia).toBe(true);
    const test = fakeYouTube();
    await expect(createYouTubeUploadAdapter(env, test.fetch).perform(req({ pipelineTest: true }))).rejects.toThrow(/pipeline test/);
    expect(test.calls).toHaveLength(0);
  });

  it("refuses before any request when the post is not an approved, current YouTube upload", async () => {
    const { fetch, calls } = fakeYouTube();
    const a = createYouTubeUploadAdapter(env, fetch);
    await expect(a.perform(req({ platform: "tiktok" }))).rejects.toThrow(/not for YouTube/);
    await expect(a.perform(req({ mediaSha256: "0".repeat(64) }))).rejects.toThrow(/changed after approval/);
    await expect(a.perform(req({ scheduledFor: new Date(Date.now() - 1000).toISOString() }))).rejects.toThrow(/has passed/);
    await expect(a.perform(req({ videoTitle: "x".repeat(101) }))).rejects.toThrow(/100 characters/);
    await expect(a.perform({ ...req(), artifactPath: path.join(dir, "missing.mp4") })).rejects.toThrow(/missing/);
    expect(calls).toHaveLength(0);
  });

  it("says when nothing was uploaded and when the outcome is unknown", async () => {
    const refused = fakeYouTube({ initStatus: 403 });
    const e1 = await createYouTubeUploadAdapter(env, refused.fetch).perform(req()).catch((e) => e);
    expect(e1).toBeInstanceOf(YouTubeUploadError);
    expect(e1).toMatchObject({ outcomeUnknown: false });
    const dropped = fakeYouTube({ putThrows: true });
    const e2 = await createYouTubeUploadAdapter(env, dropped.fetch).perform(req()).catch((e) => e);
    expect(e2).toMatchObject({ outcomeUnknown: true });
    expect(String(e2.message)).toMatch(/YouTube Studio/);
  });

  it("sends the upload over real HTTP: metadata, Location session, exact bytes, 201 body", async () => {
    const http = await import("node:http");
    const seen: { method?: string; url?: string; headers: Record<string, unknown>; body: Buffer }[] = [];
    const server = http.createServer((rq, rs) => {
      const chunks: Buffer[] = [];
      rq.on("data", (c: Buffer) => chunks.push(c));
      rq.on("end", () => {
        seen.push({ method: rq.method, url: rq.url, headers: rq.headers, body: Buffer.concat(chunks) });
        if (rq.url === "/token") rs.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ access_token: "at" }));
        else if (rq.url?.startsWith("/upload")) rs.writeHead(200, { Location: `http://127.0.0.1:${port}/session` }).end();
        else rs.writeHead(201, { "Content-Type": "application/json" }).end(JSON.stringify({ id: "real-http-1" }));
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    const port = (server.address() as { port: number }).port;
    // Route Google's URLs to the local server; everything else is real fetch.
    const local = ((url: string | URL | Request, init?: RequestInit) => {
      const u = String(url)
        .replace("https://oauth2.googleapis.com/token", `http://127.0.0.1:${port}/token`)
        .replace("https://www.googleapis.com/upload/youtube/v3/videos", `http://127.0.0.1:${port}/upload`);
      return fetch(u, init);
    }) as typeof globalThis.fetch;
    try {
      const out = await createYouTubeUploadAdapter(env, local).perform(req());
      expect(out.externalRef).toBe("real-http-1");
      const put = seen.find((x) => x.url === "/session")!;
      expect(put.method).toBe("PUT");
      expect(Number(put.headers["content-length"])).toBe(30_000);
      expect(createHash("sha256").update(put.body).digest("hex")).toBe(sha);
      const init = seen.find((x) => x.url?.startsWith("/upload"))!;
      expect(init.headers["x-upload-content-length"]).toBe("30000");
      expect(JSON.parse(init.body.toString()).status.privacyStatus).toBe("private");
    } finally {
      server.close();
    }
  });
});
