import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { robloxTestConfig, runIsolatedTests } from "./robloxTest";

const env = { ROBLOX_TEST_API_KEY: "test-only-key", ROBLOX_TEST_UNIVERSE_ID: "900", ROBLOX_TEST_PLACE_ID: "901", ROBLOX_UNIVERSE_ID: "123", ROBLOX_OPEN_CLOUD_API_KEY: "live" };
const place = () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "vos-iso-")), "place.rbxlx");
  fs.writeFileSync(f, "<roblox/>");
  return f;
};
const noSleep = async () => {};

describe("isolated Roblox test experience", () => {
  it("refuses to run in the live universe or without configuration", async () => {
    expect(robloxTestConfig({ ...env, ROBLOX_TEST_UNIVERSE_ID: "123" }).problem).toMatch(/live experience/);
    expect(robloxTestConfig({}).configured).toBe(false);
    const fetch = vi.fn();
    const r = await runIsolatedTests(place(), { env: { ...env, ROBLOX_TEST_UNIVERSE_ID: "123" }, fetch: fetch as typeof globalThis.fetch, marker: "m", sleep: noSleep });
    expect(r).toMatchObject({ ok: false, notConfigured: true });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("uploads a Saved (unpublished) version and runs all, write and verify in separate sessions", async () => {
    const calls: string[] = [];
    const scripts: string[] = [];
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      calls.push(`${init?.method} ${u.replace("https://apis.roblox.com", "")}`);
      if (u.includes("/versions?versionType=Saved")) return Response.json({ versionNumber: 42 });
      if (u.endsWith("/luau-execution-session-tasks")) {
        const script = JSON.parse(String(init?.body)).script as string;
        scripts.push(script);
        return Response.json({ path: `universes/900/places/901/versions/42/luau-execution-sessions/s${scripts.length}/tasks/t` });
      }
      const n = Number(/sessions\/s(\d)/.exec(u)?.[1]);
      const phase = ["all", "write", "verify"][n - 1];
      return Response.json({ state: "COMPLETE", output: { results: [{ results: [{ name: `check ${phase}`, pass: true, skipped: false, detail: "ok" }] }] } });
    });
    const r = await runIsolatedTests(place(), { env, fetch: fetch as typeof globalThis.fetch, marker: "bld_1", sleep: noSleep });
    expect(r.ok).toBe(true);
    expect(r.versionNumber).toBe("42");
    expect(calls[0]).toBe("POST /universes/v1/900/places/901/versions?versionType=Saved");
    expect(calls.some((c) => c.includes("versionType=Published"))).toBe(false);
    expect(scripts.map((s) => /phase = "(\w+)"/.exec(s)?.[1])).toEqual(["all", "write", "verify"]);
    expect(scripts[1]).toMatch(/marker = "bld_1"/);
    expect(r.phases.map((p) => p.phase)).toEqual(["all", "write", "verify"]);
  });

  it("a skipped or failing self-test is not a pass; a 503 is transient", async () => {
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      if (u.includes("versionType=Saved")) return Response.json({ versionNumber: 1 });
      if (u.endsWith("/luau-execution-session-tasks")) return Response.json({ path: "universes/900/places/901/versions/1/luau-execution-sessions/s/tasks/t" });
      void init;
      return Response.json({ state: "COMPLETE", output: { results: [{ results: [{ name: "Receipts (real DataStore)", pass: false, skipped: true, detail: "DataStore unavailable" }] }] } });
    });
    const r = await runIsolatedTests(place(), { env, fetch: fetch as typeof globalThis.fetch, marker: "m", sleep: noSleep });
    expect(r.ok).toBe(false);
    const down = vi.fn(async () => new Response("", { status: 503 }));
    const t = await runIsolatedTests(place(), { env, fetch: down as typeof globalThis.fetch, marker: "m", sleep: noSleep });
    expect(t).toMatchObject({ ok: false, transient: true });
  });

  it("never sends the API key anywhere but the x-api-key header", async () => {
    const fetch = vi.fn(async (_u: string | URL | Request, init?: RequestInit) => {
      expect(String(init?.body ?? "")).not.toContain("test-only-key");
      return new Response("", { status: 403 });
    });
    const r = await runIsolatedTests(place(), { env, fetch: fetch as typeof globalThis.fetch, marker: "m", sleep: noSleep });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("test-only-key");
  });
});

// Found in the first real-DataStore run (2026-11-30): Roblox rejects keys over 50 characters (KeyNameLimit).
describe("self-test DataStore keys", () => {
  const run = fs.readFileSync(path.join(process.cwd(), "src/roblox/templates/tests/Run.lua"), "utf8");
  it("fit the 50-character DataStore key limit", () => {
    const marker = "bld_0123456789abcdefr"; // newId("bld") + retry suffix
    const persistPrefix = /"(ventureos_selftest_)" \.\. tostring\(options\.marker\)/.exec(run)![1];
    expect((persistPrefix + marker).length).toBeLessThanOrEqual(50);
    const receiptPrefix = /"(ventureos_rcpt_)" \.\. \(string\.gsub\(HttpService:GenerateGUID\(false\), "-", ""\)\)/.exec(run)![1];
    expect(receiptPrefix.length + 32).toBeLessThanOrEqual(50);
  });
});

describe("generated DataStore name", () => {
  it("fits the 50-character limit and keeps existing names", async () => {
    const { dataStoreName, slugify } = await import("@/roblox/project");
    expect(dataStoreName(slugify("x".repeat(80))).length).toBeLessThanOrEqual(50);
    expect(dataStoreName(slugify("Garden Grove Studio-Cozy Garden Co-op"))).toBe("VentureOS_garden_grove_studio_cozy_garden_co_op_v1");
  });
});

// Found in the Studio test purchase (2026-11-30): grants did not reach the HUD, and owned cosmetics could be bought again.
describe("purchase UI wiring", () => {
  const t = (f: string) => fs.readFileSync(path.join(process.cwd(), "src/roblox/templates", f), "utf8");
  it("pushes receipt grants to the HUD and never re-prompts an owned cosmetic", () => {
    expect(t("Main.server.lua")).toContain("PlayerData.onSessionChanged = syncPlayer");
    expect(t("Main.server.lua")).toContain("GamePasses.onChanged = syncPlayer");
    expect(t("PlayerData.lua")).toMatch(/if PlayerData\.onSessionChanged then\s+PlayerData\.onSessionChanged\(player\)/);
    expect(t("GamePasses.lua")).toMatch(/if GamePasses\.onChanged then\s+GamePasses\.onChanged\(player\)/);
    // One-time items are game passes; the HUD never sells a developer product.
    expect(t("Hud.client.lua")).toMatch(/if not entry\.owned then\s+MarketplaceService:PromptGamePassPurchase/);
    expect(t("Hud.client.lua")).not.toContain("PromptProductPurchase");
  });
});
