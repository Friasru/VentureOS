import { describe, expect, it, vi } from "vitest";
import { actionHash } from "@/domain/rules";
import { executeWithApproval, type ActionRequest, type ExternalActionAdapter } from "./index";
import { createRobloxGamePassAdapter, listRobloxPurchases, purchaseKind, robloxConfig } from "./roblox";

const request: ActionRequest = {
  proposalId: "proposal-1",
  ventureId: "venture-1",
  actionType: "enable_purchase",
  expectedCostMinor: 0,
  currency: "USD",
  payload: {
    purchaseType: "game_pass",
    gameName: "Garden Grove",
    itemName: "Watering Can",
    priceRobux: 25,
    description: "A decorative watering can.",
    optional: true,
    randomizedReward: false,
    pricingShownBeforePurchase: true,
  },
};

const env = { ROBLOX_OPEN_CLOUD_API_KEY: "test-key-never-real", ROBLOX_UNIVERSE_ID: "123456" };

describe("Roblox Open Cloud game pass adapter", () => {
  it("requires both a key and a valid positive universe ID", () => {
    expect(robloxConfig({ ROBLOX_OPEN_CLOUD_API_KEY: "x", ROBLOX_UNIVERSE_ID: "123" }).configured).toBe(true);
    expect(robloxConfig({ ROBLOX_OPEN_CLOUD_API_KEY: "x", ROBLOX_UNIVERSE_ID: "0" }).configured).toBe(false);
    expect(robloxConfig({ ROBLOX_OPEN_CLOUD_API_KEY: "x", ROBLOX_UNIVERSE_ID: "12x" }).configured).toBe(false);
    expect(robloxConfig({ ROBLOX_UNIVERSE_ID: "123" }).configured).toBe(false);
  });

  it("creates a for-sale game pass with the approved title, description, and Robux price", async () => {
    const fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      expect(init?.method).toBe("POST");
      expect(new Headers(init?.headers).get("x-api-key")).toBe(env.ROBLOX_OPEN_CLOUD_API_KEY);
      const form = init?.body as FormData;
      expect(form.get("name")).toBe("Watering Can");
      expect(form.get("description")).toBe("A decorative watering can.");
      expect(form.get("isForSale")).toBe("true");
      expect(form.get("price")).toBe("25");
      return Response.json({ gamePassId: 7654321, name: "Watering Can" }, { status: 200 });
    });
    const adapter = createRobloxGamePassAdapter(env, fetch as typeof globalThis.fetch);
    const result = await adapter.perform(request);
    expect(fetch).toHaveBeenCalledOnce();
    expect(String(fetch.mock.calls[0][0])).toBe("https://apis.roblox.com/game-passes/v1/universes/123456/game-passes");
    expect(result.mode).toBe("live");
    expect(result.message).toContain("game pass ID 7654321");
    expect(result.externalRef).toBe("7654321");
  });

  it("refuses legacy developer-product approvals instead of running them as something else", async () => {
    const fetch = vi.fn();
    const adapter = createRobloxGamePassAdapter(env, fetch as typeof globalThis.fetch);
    const { purchaseType: _drop, ...legacy } = request.payload as Record<string, unknown>;
    void _drop;
    expect(purchaseKind(legacy)).toBe("developer_product");
    await expect(adapter.perform({ ...request, payload: legacy })).rejects.toThrow(/Propose the item again as a game pass/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("lists game passes and developer products from their own endpoints", async () => {
    const fetch = vi.fn(async (url: string | URL | Request) =>
      String(url).includes("/game-passes/")
        ? Response.json({ gamePasses: [{ gamePassId: 11, name: "Hat", isForSale: true, priceInformation: { defaultPriceInRobux: 25 } }], nextPageToken: "" })
        : Response.json({ developerProducts: [{ productId: 22, name: "Hat" }], nextPageToken: null }),
    );
    const cfg = robloxConfig(env);
    const passes = await listRobloxPurchases("game_pass", cfg, fetch as typeof globalThis.fetch);
    const products = await listRobloxPurchases("developer_product", cfg, fetch as typeof globalThis.fetch);
    expect(passes).toMatchObject({ ok: true, complete: true, products: [{ productId: "11", priceRobux: 25, isForSale: true }] });
    expect(products).toMatchObject({ ok: true, products: [{ productId: "22" }] });
    expect(String(fetch.mock.calls[0][0])).toContain("/game-passes/v1/universes/123456/game-passes/creator?");
    expect(String(fetch.mock.calls[1][0])).toContain("/developer-products/v2/universes/123456/developer-products/creator?");
  });

  it("rejects unsafe purchase declarations before making a request", async () => {
    const fetch = vi.fn();
    const adapter = createRobloxGamePassAdapter(env, fetch as typeof globalThis.fetch);
    await expect(adapter.perform({ ...request, payload: { ...request.payload, randomizedReward: true } })).rejects.toThrow(/safety declarations/);
    await expect(adapter.perform({ ...request, payload: { ...request.payload, priceRobux: 0 } })).rejects.toThrow(/invalid details/);
    expect(() => adapter.validate?.({ ...request, payload: { ...request.payload, itemName: "x".repeat(51) } })).toThrow(/50 characters/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reserves exact approval before performing a live action", async () => {
    const events: string[] = [];
    const adapter: ExternalActionAdapter = {
      key: "test-live", name: "test", mode: "live", connected: true, actionTypes: ["enable_purchase"],
      async perform() { events.push("perform"); return { mode: "live", message: "done" }; },
    };
    const approval = {
      id: "approval-1", proposal_id: request.proposalId, decision: "approved" as const,
      payload_hash: actionHash(request), used_at: null,
    };
    const outcome = await executeWithApproval(adapter, request, [approval], () => events.push("reserve"));
    expect(events).toEqual(["reserve", "perform"]);
    expect(outcome.approvalId).toBe("approval-1");
  });
});
