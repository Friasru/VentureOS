import fs from "node:fs";
import { createHash } from "node:crypto";
import type { ActionRequest, ExternalActionAdapter } from "./index";

type FetchLike = typeof fetch;
type RobloxEnvironment = { ROBLOX_OPEN_CLOUD_API_KEY?: string; ROBLOX_UNIVERSE_ID?: string; ROBLOX_PLACE_ID?: string };
const API = "https://apis.roblox.com";

export class RobloxOpenCloudError extends Error {
  constructor(message: string, public outcomeUnknown: boolean) {
    super(message);
    this.name = "RobloxOpenCloudError";
  }
}

export function robloxConfig(env: RobloxEnvironment = process.env as RobloxEnvironment) {
  const apiKey = env.ROBLOX_OPEN_CLOUD_API_KEY?.trim();
  const universeId = env.ROBLOX_UNIVERSE_ID?.trim();
  const validUniverseId = universeId && /^\d{1,20}$/.test(universeId) && BigInt(universeId) > 0n;
  const placeId = env.ROBLOX_PLACE_ID?.trim();
  const validPlaceId = placeId && /^\d{1,20}$/.test(placeId) && BigInt(placeId) > 0n;
  return {
    apiKey: apiKey || null,
    universeId: validUniverseId ? universeId : null,
    placeId: validPlaceId ? placeId : null,
    configured: Boolean(apiKey && validUniverseId),
    /** Place publishing additionally needs ROBLOX_PLACE_ID and a key with universe-places write access. */
    placeConfigured: Boolean(apiKey && validUniverseId && validPlaceId),
  };
}

/**
 * One-time items are Roblox game passes. Proposals made before that switch have no purchaseType and were
 * developer products; VentureOS still verifies and reconciles those, but never creates new ones.
 */
export type PurchaseKind = "game_pass" | "developer_product";
export const purchaseKind = (payload: unknown): PurchaseKind =>
  (payload as { purchaseType?: unknown } | null)?.purchaseType === "game_pass" ? "game_pass" : "developer_product";

type ApprovedRobloxProduct = {
  gameName: string;
  itemName: string;
  priceRobux: number;
  description: string;
};

function validateProductRequest(req: ActionRequest, config: ReturnType<typeof robloxConfig>): ApprovedRobloxProduct {
  if (!config.configured || !config.apiKey || !config.universeId)
    throw new Error("Roblox Open Cloud is not configured. Set ROBLOX_OPEN_CLOUD_API_KEY and ROBLOX_UNIVERSE_ID in .env.local, then restart the server.");
  if (req.actionType !== "enable_purchase") throw new Error("This Roblox adapter only supports creating a game pass.");
  if (purchaseKind(req.payload) !== "game_pass")
    throw new Error("This approval is for a developer product. VentureOS now sells one-time items as game passes only, so it will not create it. Propose the item again as a game pass.");
  const { gameName, itemName, priceRobux, description, optional, randomizedReward, pricingShownBeforePurchase } = req.payload;
  if (typeof gameName !== "string" || typeof itemName !== "string" || Array.from(itemName).length > 50 ||
      typeof description !== "string" || typeof priceRobux !== "number" || !Number.isSafeInteger(priceRobux) ||
      priceRobux < 1 || priceRobux > 1_000_000_000 || optional !== true || randomizedReward !== false ||
      pricingShownBeforePurchase !== true) {
    throw new Error("The approved purchase proposal has invalid details. Names must be 50 characters or fewer; check the safety declarations and Robux price.");
  }
  return { gameName, itemName, priceRobux, description };
}

/** Creates the approved one-time item as a game pass: POST /game-passes/v1/universes/{u}/game-passes (game-pass:write). */
export function createRobloxGamePassAdapter(
  env: RobloxEnvironment = process.env as RobloxEnvironment,
  fetchImpl: FetchLike = fetch,
): ExternalActionAdapter {
  const config = robloxConfig(env);
  const validate = (req: ActionRequest) => { validateProductRequest(req, config); };
  return {
    key: "roblox_open_cloud",
    name: "Roblox Open Cloud game passes",
    mode: "live",
    connected: config.configured,
    actionTypes: ["enable_purchase"],
    validate,
    async perform(req: ActionRequest) {
      const { gameName, itemName, priceRobux, description } = validateProductRequest(req, config);

      const form = new FormData();
      form.set("name", itemName);
      form.set("description", description);
      form.set("isForSale", "true");
      form.set("price", String(priceRobux));

      let response: Response;
      try {
        response = await fetchImpl(
          `${API}/game-passes/v1/universes/${config.universeId}/game-passes`,
          {
            method: "POST",
            headers: { "x-api-key": config.apiKey! },
            body: form,
            signal: AbortSignal.timeout(20_000),
            cache: "no-store",
          },
        );
      } catch {
        throw new RobloxOpenCloudError("Roblox Open Cloud did not return a response. The game pass may or may not have been created.", true);
      }

      if (!response.ok) {
        let description = `HTTP ${response.status}`;
        try {
          const body = await response.json() as { errorCode?: unknown; errorMessage?: unknown; errors?: Array<{ message?: unknown }> };
          const apiCode = typeof body.errorCode === "string" ? body.errorCode : null;
          const apiMessage = typeof body.errorMessage === "string" ? body.errorMessage :
            typeof body.errors?.[0]?.message === "string" ? body.errors[0].message : null;
          description = [description, apiCode, apiMessage].filter(Boolean).join(" — ").slice(0, 500);
        } catch { /* Do not expose raw response bodies or credentials. */ }
        throw new RobloxOpenCloudError(`Roblox rejected the approved game pass creation (${description}).`, response.status >= 500 || response.status === 408);
      }

      let body: { gamePassId?: unknown; name?: unknown } = {};
      try { body = await response.json() as typeof body; } catch { /* A successful response may have no JSON body. */ }
      const passId = typeof body.gamePassId === "number" || typeof body.gamePassId === "string" ? String(body.gamePassId) : null;
      const createdName = typeof body.name === "string" ? body.name : itemName;
      return {
        mode: "live" as const,
        externalRef: passId,
        message: `Created Roblox game pass “${createdName}” at ${priceRobux} Robux for experience ${gameName} (universe ${config.universeId})${passId ? `; game pass ID ${passId}` : "; Roblox did not return a game pass ID"}. It is configured for sale. VentureOS links it into the generated game project (ownership is checked on Roblox); players can buy it in-game only after that build is published.`,
      };
    },
  };
}

// ---- Read-only checks --------------------------------------------------------

export interface RobloxProductSummary {
  productId: string;
  name: string;
  priceRobux: number | null;
  isForSale: boolean | null;
  createdTimestamp: string | null;
}

type GetResult = { ok: true; body: unknown } | { ok: false; status: number | null; detail: string };

async function getJson(fetchImpl: FetchLike, apiKey: string, url: string): Promise<GetResult> {
  let res: Response;
  try {
    res = await fetchImpl(url, { method: "GET", headers: { "x-api-key": apiKey }, signal: AbortSignal.timeout(15_000), cache: "no-store" });
  } catch {
    return { ok: false, status: null, detail: "No response from Roblox (network error or timeout)" };
  }
  if (!res.ok) {
    let code = "";
    try {
      const b = (await res.json()) as { errorCode?: unknown; code?: unknown };
      const c = [b.errorCode, b.code].find((x) => typeof x === "string");
      code = typeof c === "string" ? c.slice(0, 60) : "";
    } catch { /* body not shown: it could echo request details */ }
    return { ok: false, status: res.status, detail: `HTTP ${res.status}${code ? ` ${code}` : ""}` };
  }
  try {
    return { ok: true, body: await res.json() };
  } catch {
    return { ok: true, body: null };
  }
}

/** GET /cloud/v2/universes/{id}: proves the key reaches the configured universe. No side effects. */
export async function getRobloxUniverse(config: ReturnType<typeof robloxConfig>, fetchImpl: FetchLike = fetch) {
  if (!config.apiKey || !config.universeId) return { ok: false as const, status: null, detail: "Not configured" };
  const r = await getJson(fetchImpl, config.apiKey, `${API}/cloud/v2/universes/${config.universeId}`);
  if (!r.ok) return r;
  const b = (r.body ?? {}) as { displayName?: unknown; rootPlace?: unknown; visibility?: unknown };
  return {
    ok: true as const,
    displayName: typeof b.displayName === "string" ? b.displayName : null,
    rootPlaceId: typeof b.rootPlace === "string" ? (b.rootPlace.split("/").pop() ?? null) : null,
    visibility: typeof b.visibility === "string" ? b.visibility : null,
  };
}

/** GET developer products for the universe (needs developer-product:read). Reads at most `maxPages` pages. */
export const listRobloxDeveloperProducts = (config: ReturnType<typeof robloxConfig>, fetchImpl: FetchLike = fetch, maxPages = 5, pageSize = 50) =>
  listRobloxPurchases("developer_product", config, fetchImpl, maxPages, pageSize);

/** GET game passes for the universe (needs game-pass:read). Reads at most `maxPages` pages. */
export const listRobloxGamePasses = (config: ReturnType<typeof robloxConfig>, fetchImpl: FetchLike = fetch, maxPages = 5, pageSize = 50) =>
  listRobloxPurchases("game_pass", config, fetchImpl, maxPages, pageSize);

/** `productId` holds the developer product ID or the game pass ID, depending on `kind`. */
export async function listRobloxPurchases(kind: PurchaseKind, config: ReturnType<typeof robloxConfig>, fetchImpl: FetchLike = fetch, maxPages = 5, pageSize = 50) {
  if (!config.apiKey || !config.universeId) return { ok: false as const, status: null, detail: "Not configured" };
  const products: RobloxProductSummary[] = [];
  const [listPath, listKey, idKey] =
    kind === "game_pass"
      ? [`game-passes/v1/universes/${config.universeId}/game-passes/creator`, "gamePasses", "gamePassId"]
      : [`developer-products/v2/universes/${config.universeId}/developer-products/creator`, "developerProducts", "productId"];
  let token: string | null = null;
  for (let page = 0; page < maxPages; page++) {
    const q = new URLSearchParams({ pageSize: String(pageSize) });
    if (token) q.set("pageToken", token);
    const r = await getJson(fetchImpl, config.apiKey, `${API}/${listPath}?${q}`);
    if (!r.ok) return r;
    const b = (r.body ?? {}) as Record<string, unknown>;
    for (const raw of (b[listKey] as unknown[] | undefined) ?? []) {
      const p = raw as Record<string, unknown> & { name?: unknown; isForSale?: unknown; createdTimestamp?: unknown; priceInformation?: { defaultPriceInRobux?: unknown } };
      const id = p[idKey];
      if (typeof id !== "number" && typeof id !== "string") continue;
      products.push({
        productId: String(id),
        name: typeof p.name === "string" ? p.name : "",
        priceRobux: typeof p.priceInformation?.defaultPriceInRobux === "number" ? p.priceInformation.defaultPriceInRobux : null,
        isForSale: typeof p.isForSale === "boolean" ? p.isForSale : null,
        createdTimestamp: typeof p.createdTimestamp === "string" ? p.createdTimestamp : null,
      });
    }
    token = typeof b.nextPageToken === "string" && b.nextPageToken ? b.nextPageToken : null;
    if (!token) return { ok: true as const, products, complete: true };
  }
  return { ok: true as const, products, complete: false };
}

// ---- Place publishing ---------------------------------------------------------

export const sha256File = (file: string) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

/**
 * Publishes an approved, locally built .rbxlx to the configured place:
 * POST /universes/v1/{universeId}/places/{placeId}/versions?versionType=Published (body = XML place file).
 * The proposal payload must carry the build's sha256, and the file must still match it.
 */
export function createRobloxPlacePublishAdapter(
  env: RobloxEnvironment = process.env as RobloxEnvironment,
  fetchImpl: FetchLike = fetch,
): ExternalActionAdapter {
  const config = robloxConfig(env);
  const check = (req: ActionRequest) => {
    if (!config.placeConfigured) throw new Error("Roblox place publishing is not configured. Set ROBLOX_PLACE_ID (and a key with universe-places write access).");
    if (req.actionType !== "publish_game_update") throw new Error("This adapter only publishes game updates.");
    const bound = req.payload.buildSha256;
    if (typeof bound !== "string" || !/^[a-f0-9]{64}$/.test(bound))
      throw new Error("This proposal is not bound to a specific build, so it cannot be published live. Run a build and create a new proposal.");
    if (!req.artifactPath || !fs.existsSync(req.artifactPath)) throw new Error("The approved build file is missing. Rebuild and create a new proposal.");
    if (sha256File(req.artifactPath) !== bound) throw new Error("The build file changed after approval. Create a new proposal for the new build.");
    if (fs.statSync(req.artifactPath).size > 100 * 1024 * 1024) throw new Error("Build file is larger than 100 MB.");
    return req.artifactPath;
  };
  return {
    key: "roblox_place_publish",
    name: "Roblox Open Cloud place publishing",
    mode: "live",
    connected: config.placeConfigured,
    actionTypes: ["publish_game_update"],
    validate: (req) => {
      check(req);
    },
    async perform(req: ActionRequest) {
      const file = check(req);
      let response: Response;
      try {
        response = await fetchImpl(`${API}/universes/v1/${config.universeId}/places/${config.placeId}/versions?versionType=Published`, {
          method: "POST",
          headers: { "x-api-key": config.apiKey!, "Content-Type": "application/xml" },
          body: fs.readFileSync(file),
          signal: AbortSignal.timeout(60_000),
          cache: "no-store",
        });
      } catch {
        throw new RobloxOpenCloudError("Roblox did not return a response to the publish request. The place may or may not have been updated; check the place's version history.", true);
      }
      if (!response.ok) throw new RobloxOpenCloudError(`Roblox rejected the place publish (HTTP ${response.status}).`, response.status >= 500 || response.status === 408);
      let version: string | null = null;
      try {
        const b = (await response.json()) as { versionNumber?: unknown };
        if (typeof b.versionNumber === "number") version = String(b.versionNumber);
      } catch {
        /* no body */
      }
      return {
        mode: "live" as const,
        externalRef: version,
        message: `Published build ${String(req.payload.buildSha256).slice(0, 12)} to place ${config.placeId} (universe ${config.universeId})${version ? ` as version ${version}` : ""}.`,
      };
    },
  };
}
