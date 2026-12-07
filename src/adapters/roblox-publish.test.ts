import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { actionHash } from "@/domain/rules";
import { executeWithApproval, type ActionRequest } from "./index";
import { createRobloxPlacePublishAdapter, getRobloxUniverse, listRobloxDeveloperProducts, robloxConfig, sha256File } from "./roblox";

const env = { ROBLOX_OPEN_CLOUD_API_KEY: "test-key-never-real", ROBLOX_UNIVERSE_ID: "123456", ROBLOX_PLACE_ID: "777" };

function buildFile(content = "<roblox></roblox>") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vos-pub-"));
  const file = path.join(dir, "place.rbxlx");
  fs.writeFileSync(file, content);
  return file;
}

function publishRequest(file: string, sha = sha256File(file)): ActionRequest {
  return {
    proposalId: "p1",
    ventureId: "v1",
    actionType: "publish_game_update",
    expectedCostMinor: 0,
    currency: "USD",
    payload: { gameName: "G", version: "0.2.0", changelog: ["x"], buildSha256: sha },
    artifactPath: file,
  };
}

describe("Roblox place publishing adapter", () => {
  it("is configured only with a place ID", () => {
    expect(robloxConfig({ ...env, ROBLOX_PLACE_ID: "" }).placeConfigured).toBe(false);
    expect(robloxConfig(env).placeConfigured).toBe(true);
  });

  it("posts the exact approved build to the versions endpoint and records the version", async () => {
    const file = buildFile();
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe("https://apis.roblox.com/universes/v1/123456/places/777/versions?versionType=Published");
      expect(init?.method).toBe("POST");
      expect(new Headers(init?.headers).get("content-type")).toBe("application/xml");
      return Response.json({ versionNumber: 12 });
    });
    const out = await createRobloxPlacePublishAdapter(env, fetch as typeof globalThis.fetch).perform(publishRequest(file));
    expect(out).toMatchObject({ mode: "live", externalRef: "12" });
  });

  it("refuses unbound proposals and builds that changed after approval, without a request", async () => {
    const file = buildFile();
    const fetch = vi.fn();
    const adapter = createRobloxPlacePublishAdapter(env, fetch as typeof globalThis.fetch);
    const unbound = publishRequest(file);
    delete unbound.payload.buildSha256;
    await expect(adapter.perform(unbound)).rejects.toThrow(/not bound/);
    const req = publishRequest(file);
    fs.writeFileSync(file, "<roblox>changed</roblox>");
    await expect(adapter.perform(req)).rejects.toThrow(/changed after approval/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("the artifact path is not part of the approval hash, but the bound sha is", async () => {
    const file = buildFile();
    const req = publishRequest(file);
    const approval = { id: "a1", proposal_id: "p1", decision: "approved" as const, payload_hash: actionHash(req), used_at: null };
    const fetch = vi.fn(async () => Response.json({ versionNumber: 3 }));
    const adapter = createRobloxPlacePublishAdapter(env, fetch as typeof globalThis.fetch);
    await expect(executeWithApproval(adapter, { ...req, artifactPath: file }, [approval])).resolves.toMatchObject({ externalRef: "3" });
    await expect(executeWithApproval(adapter, { ...req, payload: { ...req.payload, buildSha256: "0".repeat(64) } }, [approval])).rejects.toThrow(/approval/);
  });

  it("a network failure is reported as an unknown outcome", async () => {
    const file = buildFile();
    const fetch = vi.fn(async () => {
      throw new Error("socket hang up");
    });
    await expect(createRobloxPlacePublishAdapter(env, fetch as typeof globalThis.fetch).perform(publishRequest(file))).rejects.toMatchObject({ outcomeUnknown: true });
  });
});

describe("Roblox read-only lookups", () => {
  it("reads the universe and paginates developer products using GET only", async () => {
    const calls: string[] = [];
    const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(init?.method).toBe("GET");
      calls.push(String(url));
      if (String(url).includes("/cloud/v2/universes/")) return Response.json({ displayName: "Cozy", rootPlace: "universes/123456/places/777" });
      if (!String(url).includes("pageToken")) return Response.json({ developerProducts: [{ productId: 1, name: "Hat", priceInformation: { defaultPriceInRobux: 50 }, isForSale: true }], nextPageToken: "n2" });
      return Response.json({ developerProducts: [{ productId: "2", name: "Can" }], nextPageToken: "" });
    });
    const cfg = robloxConfig(env);
    expect(await getRobloxUniverse(cfg, fetch as typeof globalThis.fetch)).toMatchObject({ ok: true, displayName: "Cozy", rootPlaceId: "777" });
    const list = await listRobloxDeveloperProducts(cfg, fetch as typeof globalThis.fetch);
    expect(list).toMatchObject({ ok: true, complete: true, products: [{ productId: "1", name: "Hat", priceRobux: 50 }, { productId: "2", name: "Can", priceRobux: null }] });
    expect(calls.some((c) => c.includes("/developer-products/creator?pageSize=50&pageToken=n2"))).toBe(true);
  });

  it("reports HTTP errors without echoing the response body", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ code: "PERMISSION_DENIED", message: "key test-key-never-real lacks scope" }), { status: 403 }));
    const r = await getRobloxUniverse(robloxConfig(env), fetch as typeof globalThis.fetch);
    expect(r).toMatchObject({ ok: false, status: 403 });
    expect(JSON.stringify(r)).not.toContain("test-key-never-real");
  });
});
