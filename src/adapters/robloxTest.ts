// Isolated Roblox test environment: a separate, non-live experience. A build is uploaded as a *Saved*
// (unpublished) place version, then the generated self-tests run there via Open Cloud Luau Execution.
// Nothing here can touch the live experience: the test universe must differ from ROBLOX_UNIVERSE_ID.
import fs from "node:fs";
import { robloxConfig } from "./roblox";

type FetchLike = typeof fetch;
type Env = Record<string, string | undefined>;
const API = "https://apis.roblox.com";
const ID = /^\d{1,20}$/;

export function robloxTestConfig(env: Env = process.env) {
  const apiKey = env.ROBLOX_TEST_API_KEY?.trim() || null;
  const universeId = env.ROBLOX_TEST_UNIVERSE_ID?.trim() || null;
  const placeId = env.ROBLOX_TEST_PLACE_ID?.trim() || null;
  const live = robloxConfig(env).universeId;
  let problem: string | null = null;
  if (!apiKey || !universeId || !placeId) problem = "No isolated test experience configured (ROBLOX_TEST_API_KEY, ROBLOX_TEST_UNIVERSE_ID, ROBLOX_TEST_PLACE_ID).";
  else if (!ID.test(universeId) || !ID.test(placeId)) problem = "ROBLOX_TEST_UNIVERSE_ID and ROBLOX_TEST_PLACE_ID must be numeric.";
  else if (live && universeId === live) problem = "The test universe is the live experience. Tests must run in a separate experience.";
  return { apiKey, universeId, placeId, configured: problem === null, problem };
}

export interface SelfTestResult {
  name: string;
  pass: boolean;
  skipped: boolean;
  detail: string;
}

export interface PhaseRun {
  phase: "all" | "write" | "verify";
  state: string;
  results: SelfTestResult[];
  error: string | null;
}

export interface IsolatedTestRun {
  ok: boolean;
  /** true when the failure is transport-level (worth one retry), not a failing test. */
  transient: boolean;
  /** No isolated test experience is configured, so nothing ran. */
  notConfigured?: boolean;
  versionNumber: string | null;
  phases: PhaseRun[];
  error: string | null;
}

type TaskJson = { state?: string; output?: { results?: unknown[] }; error?: { code?: string; message?: string } };

const sleepMs = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function call(fetchImpl: FetchLike, key: string, method: string, url: string, body?: BodyInit, contentType = "application/json") {
  try {
    const res = await fetchImpl(url, { method, headers: { "x-api-key": key, ...(body ? { "Content-Type": contentType } : {}) }, body, signal: AbortSignal.timeout(60_000), cache: "no-store" });
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      /* empty body */
    }
    return { ok: res.ok, status: res.status, json };
  } catch {
    return { ok: false, status: 0, json: null };
  }
}

const transientStatus = (s: number) => s === 0 || s === 408 || s === 429 || s >= 500;

/** Runs phases "all", "write", "verify" (write and verify in separate servers prove persistence). Bounded polling. */
export async function runIsolatedTests(
  rbxlxPath: string,
  opts: { env?: Env; fetch?: FetchLike; sleep?: (ms: number) => Promise<void>; marker: string; maxPolls?: number; pollMs?: number; deadlineMs?: number },
): Promise<IsolatedTestRun> {
  const cfg = robloxTestConfig(opts.env);
  const f = opts.fetch ?? fetch;
  const sleep = opts.sleep ?? sleepMs;
  const fail = (error: string, transient: boolean, versionNumber: string | null = null, phases: PhaseRun[] = []): IsolatedTestRun => ({ ok: false, transient, versionNumber, phases, error });
  if (!cfg.configured) return { ...fail(cfg.problem!, false), notConfigured: true };
  const key = cfg.apiKey!;
  // Whole run (upload + three sessions) is bounded; the caller may be an operator request.
  const deadline = Date.now() + (opts.deadlineMs ?? 6 * 60_000);

  const up = await call(f, key, "POST", `${API}/universes/v1/${cfg.universeId}/places/${cfg.placeId}/versions?versionType=Saved`, fs.readFileSync(rbxlxPath), "application/xml");
  const version = (up.json as { versionNumber?: unknown } | null)?.versionNumber;
  if (!up.ok || typeof version !== "number") return fail(`Uploading the build to the test place failed (HTTP ${up.status}).`, transientStatus(up.status));
  const versionNumber = String(version);

  const phases: PhaseRun[] = [];
  for (const phase of ["all", "write", "verify"] as const) {
    const script = `return require(game:GetService("ServerStorage"):WaitForChild("VentureOSTests"):WaitForChild("Run"))({ phase = "${phase}", marker = "${opts.marker.replace(/[^A-Za-z0-9_-]/g, "")}" })`;
    const created = await call(f, key, "POST", `${API}/cloud/v2/universes/${cfg.universeId}/places/${cfg.placeId}/versions/${versionNumber}/luau-execution-session-tasks`, JSON.stringify({ script, timeout: "120s" }));
    const taskPath = (created.json as { path?: unknown } | null)?.path;
    if (!created.ok || typeof taskPath !== "string") return fail(`Starting the ${phase} test session failed (HTTP ${created.status}).`, transientStatus(created.status), versionNumber, phases);

    let task: TaskJson | null = null;
    for (let i = 0; i < (opts.maxPolls ?? 60) && Date.now() < deadline; i++) {
      await sleep(opts.pollMs ?? 3000);
      const got = await call(f, key, "GET", `${API}/cloud/v2/${taskPath}`);
      if (!got.ok) {
        if (transientStatus(got.status)) continue;
        return fail(`Reading the ${phase} test session failed (HTTP ${got.status}).`, false, versionNumber, phases);
      }
      task = got.json as TaskJson | null;
      if (task?.state === "COMPLETE" || task?.state === "FAILED" || task?.state === "CANCELLED") break;
    }
    const state = task?.state ?? "UNKNOWN";
    if (state !== "COMPLETE") {
      phases.push({ phase, state, results: [], error: task?.error?.message?.slice(0, 300) ?? (state === "UNKNOWN" ? "no result before the poll limit" : state) });
      return fail(`The ${phase} test session ended ${state}.`, state === "UNKNOWN", versionNumber, phases);
    }
    const out = (task?.output?.results?.[0] ?? {}) as { results?: SelfTestResult[] };
    const results = Array.isArray(out.results) ? out.results.map((r) => ({ name: String(r.name), pass: !!r.pass, skipped: !!r.skipped, detail: String(r.detail ?? "") })) : [];
    phases.push({ phase, state, results, error: results.length ? null : "the test module returned no results" });
  }
  const all = phases.flatMap((p) => p.results);
  const ok = all.length > 0 && all.every((r) => r.pass && !r.skipped);
  return { ok, transient: false, versionNumber, phases, error: ok ? null : "Some self-tests failed or were skipped in the test experience." };
}
