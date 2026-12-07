// Anthropic provider tests. A fake client stands in for the SDK: no network, no cost.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { openDb, setDb } from "@/server/db";
import { seed } from "@/server/seed";
import * as wf from "@/server/workflow";
import * as repo from "@/server/repo";
import { agentJsonSchema, AnthropicProvider, buildRequest, MAX_TOKENS, precheckCost, type MessagesClient } from "./anthropic";
import { roleDef } from "./roles";
import { actionPayloads, videoConceptBody } from "./schemas";
import { ROLES } from "./roles";

const SENTINEL = "sk-ant-TEST-SENTINEL-do-not-log";

function message(text: string, stop: Anthropic.Message["stop_reason"] = "end_turn", usage = { input_tokens: 1200, output_tokens: 900 }): Anthropic.Message {
  return {
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    content: [{ type: "text", text, citations: null }],
    stop_reason: stop,
    stop_sequence: null,
    usage: { ...usage, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  } as unknown as Anthropic.Message;
}

function fake(opts: { count?: number | Error; reply?: Anthropic.Message | Error }) {
  const calls = { count: 0, create: 0, params: [] as Anthropic.MessageCreateParamsNonStreaming[] };
  const client: MessagesClient = {
    messages: {
      countTokens: async () => {
        calls.count++;
        if (opts.count instanceof Error) throw opts.count;
        return { input_tokens: opts.count ?? 1500 };
      },
      create: async (params: Anthropic.MessageCreateParamsNonStreaming) => {
        calls.create++;
        calls.params.push(params);
        if (opts.reply instanceof Error) throw opts.reply;
        return opts.reply!;
      },
    },
  };
  return { calls, client, provider: new AnthropicProvider({ model: "claude-opus-5-5", apiKey: SENTINEL, client }) };
}

const validConcept = () =>
  JSON.stringify({
    kind: "draft",
    title: "Video concept: Fixing a dripping tap",
    summary: "Original 30-second fix for TikTok.",
    body: {
      topic: "fixing a dripping tap",
      audience: "Renters who want quick fixes",
      hook: "That drip costs you more than you think.",
      script: "Problem, three steps, result.",
      storyboard: ["Drip close-up", "Turn off supply", "Swap washer", "Dry tap"],
      caption: "Fix a dripping tap in 30 seconds.",
      targetPlatform: "tiktok",
      platformAdaptations: { youtube: "Shorts 9:16", instagram: "Reels 9:16", tiktok: "Vertical, captions" },
      sourceEvidence: ["Operator brief only; no external evidence"],
      originalityNotes: "Original script and footage.",
      estimatedEffortHours: 2,
    },
    proposedAction: {
      actionType: "schedule_post",
      title: "Schedule dripping tap fix on TikTok",
      scope: "One post on TikTok only. Not other platforms or paid promotion.",
      payload: { platform: "tiktok", scheduledFor: "2030-01-05T15:00:00Z", videoTitle: "Dripping tap fix", caption: "Fix a dripping tap in 30 seconds." },
      expectedCostMinor: 0,
    },
  });

let db: ReturnType<typeof openDb>;
let savedKey: string | undefined;
const writer = () => {
  const v = repo.listVentures().find((x) => x.kind === "video")!;
  return { v, role: repo.listRoles(v.id).find((r) => r.role_key === "concept_writer")! };
};

beforeEach(async () => {
  savedKey = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  db = openDb(":memory:");
  setDb(db);
  await seed(db);
});
afterEach(() => {
  if (savedKey === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = savedKey;
});

describe("Anthropic provider", () => {
  it("API schema stays in sync with the app's zod schemas", () => {
    const role = ROLES.video.find((r) => r.key === "concept_writer")!;
    const schema = agentJsonSchema(role) as { required: string[]; properties: Record<string, { required?: string[]; properties?: Record<string, { required?: string[]; properties?: Record<string, unknown> }> }> };
    const s = schema.properties;
    expect([...schema.required].sort()).toEqual(["body", "kind", "proposedAction", "summary", "title"]);
    // filmSpec is optional (only used when the animation studio is connected).
    expect([...s.body.required!].sort()).toEqual(Object.keys(videoConceptBody.shape).filter((k) => k !== "filmSpec").sort());
    expect(s.body.properties!).toHaveProperty("filmSpec");
    expect([...s.proposedAction.properties!.payload.required!].sort()).toEqual(Object.keys(actionPayloads.schedule_post.shape).sort());
    expect(Object.keys(s.body.properties!.platformAdaptations.properties!).sort()).toEqual(["instagram", "tiktok", "youtube"]);
  });

  it("builds strict typed output schemas for every registered role", () => {
    for (const roles of Object.values(ROLES)) for (const role of roles) {
      const schema = agentJsonSchema(role) as { properties: Record<string, unknown>; required: string[] };
      expect(schema.properties.body, role.key).toBeTruthy();
      expect(schema.required).toContain("body");
      expect(schema.required.includes("proposedAction")).toBe(role.allowedActions.length > 0);
    }
  });

  it("tells the model its exact limits and the automatic checks it must pass", () => {
    const request = buildRequest({ ventureKind: "video", ventureName: "Fix It", roleKey: "concept_writer", brief: "squeaky door", now: "2026-11-30T12:00:00.000Z", currency: "USD" });
    expect(String(request.system)).toMatch(/checked automatically and rejected unless all of these pass/);
    expect(String(request.system)).toMatch(/Storyboard has 3 to 6 shots/);
    expect(String(request.system)).toMatch(/at most 900 characters/);
    const roblox = roleDef("roblox", "game_researcher")!;
    expect(JSON.stringify(agentJsonSchema(roblox))).toMatch(/Must be (exactly|at most|\d+ to \d+)/);
  });

  it("gives agents the monthly profit target as their company objective", () => {
    const request = buildRequest({
      ventureKind: "roblox", ventureName: "Garden", roleKey: "game_researcher", brief: "find a small game idea",
      now: "2026-11-30T12:00:00.000Z", currency: "USD",
      companyGoal: { month: "2026-11", monthlyNetProfitTargetMinor: 300000, currency: "USD" },
    });
    expect(JSON.stringify(request.messages)).toContain("$3,000.00");
    expect(JSON.stringify(request.system)).toMatch(/monthly net-profit target.*objective/i);
  });

  it("valid output: proposal is created but still needs approval, and execution stays simulated", async () => {
    const { v, role } = writer();
    const { provider, calls } = fake({ reply: message(validConcept()) });
    const out = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap" }, provider);
    expect(out.status).toBe("awaiting_review");
    expect(calls).toMatchObject({ count: 1, create: 1 });

    const t = repo.getTask(out.taskId)!;
    expect(t.provider_kind).toBe("anthropic");
    expect(t.model).toBe("claude-opus-5-5");
    expect(JSON.parse(t.usage!)).toMatchObject({ input_tokens: 1200, output_tokens: 900 });
    expect(t.api_cost_usd_micros).toBe(1200 * 4 + 900 * 20);
    expect(t.cost_precheck_usd_micros).toBe(precheckCost("claude-opus-5-5", 1500));
    expect(repo.listIntegrations().find((i) => i.key === "anthropic")!.status).toBe("connected");

    // Approval gate is unchanged for model-generated proposals.
    const p = repo.getProposal(out.proposalId!)!;
    expect(p.status).toBe("pending");
    await expect(wf.executeProposal(p.id)).rejects.toThrow(/pending/);
    wf.decideProposal(p.id, "approved", null);
    expect(await wf.executeProposal(p.id)).toMatch(/Simulated/);
    expect(repo.getProposal(p.id)!.execution_mode).toBe("simulated");
    await expect(wf.executeProposal(p.id)).rejects.toThrow();
  });

  it("invalid output is rejected at the boundary and shown for review; usage is still recorded", async () => {
    const { v, role } = writer();
    const bad = JSON.parse(validConcept());
    delete bad.body.hook;
    bad.proposedAction.payload.scheduledFor = "next tuesday";
    const { provider } = fake({ reply: message(JSON.stringify(bad)) });
    const out = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap" }, provider);
    expect(out.status).toBe("failed");
    const [a] = repo.artifactsForTask(out.taskId);
    expect(a.kind).toBe("invalid_output");
    expect(JSON.parse(a.validation_errors!).join(" ")).toMatch(/hook/);
    expect(repo.listProposals().some((p) => p.task_id === out.taskId)).toBe(false);
    // The agent retried with the validation errors as feedback, up to the attempt limit; cost is the total.
    const t = repo.getTask(out.taskId)!;
    expect(t.attempts).toBe(3);
    expect(t.verification).toBe("failed");
    expect(t.api_cost_usd_micros).toBe(3 * 22800);
  });

  it("stops retrying when the per-task spend limit is used up", async () => {
    const { v, role } = writer();
    const bad = JSON.parse(validConcept());
    delete bad.body.hook;
    const { provider } = fake({ reply: message(JSON.stringify(bad)) });
    const probe = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap" }, provider);
    const precheck = repo.getTask(probe.taskId)!.cost_precheck_usd_micros!;
    // Room for exactly two attempts: after two calls (22,800 each) less than one worst case is left.
    wf.setAiCostLimit(precheck + 22800 + 1000);
    const out = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap" }, provider);
    const t = repo.getTask(out.taskId)!;
    expect(out.status).toBe("failed");
    expect(t.attempts).toBe(2);
    expect(t.api_cost_usd_micros).toBe(2 * 22800);
    expect(JSON.parse(t.limitations!).join(" ")).toMatch(/Attempt 3 did not produce output/);
  });

  it("a paid retry tells the model which checks failed and shows its previous output", async () => {
    const { v, role } = writer();
    const long = JSON.parse(validConcept());
    long.body.hook = "x".repeat(200);
    const { provider, calls } = fake({ reply: message(JSON.stringify(long)) });
    const out = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap" }, provider);
    expect(out.status).toBe("failed");
    expect(calls.create).toBe(3);
    const second = JSON.stringify(calls.params[1].messages);
    expect(second).toMatch(/\[acceptance:hook_short\]/);
    expect(second).toMatch(/previous output/);
    expect(second).not.toMatch(/Operator requested changes/);
  });

  it("malformed or truncated text is rejected, not accepted", async () => {
    const { v, role } = writer();
    const { provider } = fake({ reply: message('{"kind": "draft", "title": "cut off', "max_tokens") });
    const out = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap" }, provider);
    expect(out.status).toBe("failed");
    expect(repo.artifactsForTask(out.taskId)[0].kind).toBe("invalid_output");
    expect(repo.getTask(out.taskId)!.cost_note).toMatch(/truncated/);
  });

  it("refusal fails the task without accepting output", async () => {
    const { v, role } = writer();
    const { provider } = fake({ reply: message("", "refusal") });
    const out = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap" }, provider);
    expect(out.status).toBe("failed");
    expect(out.message).toMatch(/refusal/);
    expect(repo.artifactsForTask(out.taskId)).toHaveLength(0);
  });

  it("provider failure (timeout) keeps history, records unknown cost, and creates no proposal", async () => {
    const { v, role } = writer();
    const before = repo.listActivity({ limit: 1000 }).length;
    const { provider } = fake({ reply: new Anthropic.APIConnectionTimeoutError() });
    const out = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap" }, provider);
    expect(out.status).toBe("failed");
    expect(out.message).toMatch(/timed out/);
    const t = repo.getTask(out.taskId)!;
    expect(t.api_cost_usd_micros).toBeNull();
    expect(t.cost_note).toMatch(/Unknown/);
    expect(repo.listProposals().some((p) => p.task_id === out.taskId)).toBe(false);
    expect(repo.listActivity({ limit: 1000 }).length).toBeGreaterThan(before);
    expect(repo.listIntegrations().find((i) => i.key === "anthropic")!.status).toBe("error");
  });

  it("blocks before calling when the worst case exceeds the per-task limit", async () => {
    const { v, role } = writer();
    wf.setAiCostLimit(100_000); // $0.10 < worst case (~$0.17)
    const { provider, calls } = fake({ reply: message(validConcept()) });
    const out = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap" }, provider);
    expect(out.status).toBe("blocked");
    expect(out.message).toMatch(/cost limit/);
    expect(calls.create).toBe(0);
    expect(repo.getTask(out.taskId)!.cost_precheck_usd_micros).toBeGreaterThan(100_000);
    expect(repo.getTask(out.taskId)!.api_cost_usd_micros).toBe(0); // no call made

    wf.setAiCostLimit(0);
    const zero = fake({ reply: message(validConcept()) });
    expect((await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap" }, zero.provider)).status).toBe("blocked");
    expect(zero.calls.create).toBe(0);
  });

  it("blocks when cost cannot be checked: token count fails, unknown model, or missing key", async () => {
    const { v, role } = writer();
    const counting = fake({ count: new Anthropic.APIConnectionError({ message: "down" }), reply: message(validConcept()) });
    const a = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap" }, counting.provider);
    expect(a.status).toBe("blocked");
    expect(a.message).toMatch(/Cost cannot be checked/);
    expect(counting.calls.create).toBe(0);

    const unknown = new AnthropicProvider({ model: "claude-unknown-9", apiKey: SENTINEL, client: fake({}).client });
    const b = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap" }, unknown);
    expect(b.status).toBe("blocked");
    expect(b.message).toMatch(/no price is known/);

    const c = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap", providerKey: "anthropic" });
    expect(c.status).toBe("blocked");
    expect(c.message).toMatch(/ANTHROPIC_API_KEY is not set/);
    expect(repo.getTask(c.taskId)!.provider_kind).toBe("anthropic");
  });

  it("runs all venture roles with Anthropic, and retry keeps the provider", async () => {
    const shop = repo.listVentures().find((x) => x.kind === "shop")!;
    const shopRole = repo.listRoles(shop.id).find((r) => r.role_key === "trend_researcher")!;
    const trend = repo.listTrends({ kind: "shop" }).find((t) => t.status !== "dismissed")!;
    const research = JSON.stringify({
      kind: "research",
      title: "Research: botanical prints",
      summary: "A seeded sample signal was checked; it is not live market research.",
      body: { findings: [{ observation: trend.topic, source: `${trend.source_name} (seeded sample)`, sourceUrl: trend.source_url, observedAt: trend.observed_at, confidence: trend.confidence, uncertainty: "Seeded sample only; current demand has not been verified." }], caveats: "No live trend source is connected." },
    });
    const shopOut = await wf.startTask({ ventureId: shop.id, roleId: shopRole.id, brief: "botanical", providerKey: "anthropic" }, fake({ reply: message(research) }).provider);
    expect(shopOut.status).toBe("completed");
    expect(repo.getTask(shopOut.taskId)!.provider_kind).toBe("anthropic");

    const { v, role } = writer();
    const first = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap", providerKey: "anthropic" });
    const retried = await wf.retryTask(first.taskId);
    expect(repo.getTask(retried.taskId)!.provider_kind).toBe("anthropic");
  });

  it("revising an Anthropic proposal keeps the Anthropic provider", async () => {
    const { v, role } = writer();
    const out = await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap" }, fake({ reply: message(validConcept()) }).provider);
    wf.decideProposal(out.proposalId!, "changes_requested", "Use YouTube instead");
    const rev = await wf.requestRevision(out.proposalId!); // no key in env: recorded as blocked, no call
    expect(repo.getTask(rev.taskId)!.provider_kind).toBe("anthropic");
    expect(rev.status).toBe("blocked");
  });

  it("never writes the API key anywhere in the database", async () => {
    process.env.ANTHROPIC_API_KEY = SENTINEL;
    const { v, role } = writer();
    const failing = fake({ reply: new Error(`boom ${SENTINEL}`) });
    await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap" }, failing.provider);
    const counting = fake({ count: new Error(`count ${SENTINEL}`) });
    await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap" }, counting.provider);
    wf.setAiCostLimit(1);
    await wf.startTask({ ventureId: v.id, roleId: role.id, brief: "dripping tap" }, fake({ reply: message(validConcept()) }).provider);

    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name);
    const dump = tables.map((t) => JSON.stringify(db.prepare(`SELECT * FROM "${t}"`).all())).join("\n");
    expect(dump).not.toContain(SENTINEL);
    expect(MAX_TOKENS).toBeGreaterThan(0);
  });
});
