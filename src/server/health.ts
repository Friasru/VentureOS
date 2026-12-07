// Operator-triggered, read-only connection checks. Results are stored without credentials.
import Anthropic from "@anthropic-ai/sdk";
import { getDb } from "./db";
import { nowIso } from "./clock";
import { logEvent } from "./activity";
import * as repo from "./repo";
import { anthropicConfig, describeError } from "@/agents/anthropic";
import { getRobloxUniverse, listRobloxGamePasses, robloxConfig } from "@/adapters/roblox";
import { checkYouTubeChannel } from "@/adapters/youtube";

export type ConnectionState = "not_configured" | "unverified" | "verified" | "failed";

/** Truthful status: configuration presence alone is never "verified". */
export function connectionState(configured: boolean, row: Pick<repo.Integration, "status" | "last_checked_at"> | undefined): { state: ConnectionState; label: string } {
  if (!configured) return { state: "not_configured", label: "Not configured" };
  if (!row?.last_checked_at) return { state: "unverified", label: "Configured · not verified" };
  if (row.status === "connected") return { state: "verified", label: "Verified" };
  if (row.status === "error") return { state: "failed", label: "Check failed" };
  return { state: "unverified", label: "Configured · not verified" };
}

function record(key: string, ok: boolean, message: string) {
  const db = getDb();
  db.prepare("UPDATE integrations SET status = ?, last_checked_at = ?, check_message = ? WHERE key = ?").run(ok ? "connected" : "error", nowIso(), message.slice(0, 500), key);
  logEvent(db, { actor: repo.getSettings().operator_name, entityType: "integration", entityId: key, eventType: ok ? "connection_verified" : "connection_check_failed", summary: `${key} connection check: ${message}`.slice(0, 300) });
}

export interface CheckResult {
  ok: boolean;
  message: string;
}

/** GET universe, then GET one page of game passes. Both read-only. */
export async function checkRoblox(fetchImpl: typeof fetch = fetch): Promise<CheckResult> {
  const config = robloxConfig();
  if (!config.configured) return { ok: false, message: "Not configured: set ROBLOX_OPEN_CLOUD_API_KEY and ROBLOX_UNIVERSE_ID." };
  const u = await getRobloxUniverse(config, fetchImpl);
  if (!u.ok) {
    const msg = `Universe ${config.universeId} not reachable with this key (${u.detail}).`;
    record("roblox", false, msg);
    return { ok: false, message: msg };
  }
  const parts = [`Universe ${config.universeId}${u.displayName ? ` "${u.displayName}"` : ""} reachable`];
  const list = await listRobloxGamePasses(config, fetchImpl, 1, 10);
  parts.push(list.ok ? `game passes readable (${list.products.length} on first page)` : `game passes not readable (${list.detail}); outcome checks need game-pass:read`);
  if (config.placeId) {
    parts.push(
      u.rootPlaceId === config.placeId
        ? `ROBLOX_PLACE_ID matches the root place`
        : `ROBLOX_PLACE_ID ${config.placeId} is not the root place${u.rootPlaceId ? ` (${u.rootPlaceId})` : ""}; publish permission is only proven by an approved publish`,
    );
  } else parts.push("place publishing not configured (no ROBLOX_PLACE_ID)");
  const ok = list.ok;
  const msg = (ok ? "" : "Partially verified: ") + parts.join("; ") + ".";
  record("roblox", ok, msg);
  return { ok, message: msg };
}

/** Model lookup: free, read-only, proves the key and model access. */
export async function checkAnthropic(client?: { models: { retrieve(id: string): Promise<{ id: string; display_name?: string }> } }): Promise<CheckResult> {
  const c = anthropicConfig();
  if (!c.apiKey && !client) return { ok: false, message: "Not configured: set ANTHROPIC_API_KEY." };
  const api = client ?? new Anthropic({ apiKey: c.apiKey!, authToken: null, timeout: 15_000, maxRetries: 0 });
  try {
    const m = await api.models.retrieve(c.model);
    const msg = `Key accepted; model ${m.id} available.`;
    record("anthropic", true, msg);
    return { ok: true, message: msg };
  } catch (e) {
    const msg = describeError(e, 15_000).message;
    record("anthropic", false, msg);
    return { ok: false, message: msg };
  }
}

/** Sign in with the stored refresh token and read the channel. Read-only; never uploads. */
export async function checkYouTube(fetchImpl: typeof fetch = fetch): Promise<CheckResult> {
  const r = await checkYouTubeChannel(undefined, fetchImpl);
  record("youtube", r.ok, r.message);
  return r;
}
