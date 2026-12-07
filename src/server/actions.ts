"use server";
// Server actions: validate form input at the boundary, call the workflow, redirect with feedback.
import { youtubeTrendsAvailable } from "@/adapters/youtubeTrends";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { ready } from "./db";
import * as wf from "./workflow";
import { DemoTrendSource, YouTubeTrendSource } from "@/adapters";
import { BriefTrendSource } from "@/adapters/briefTrends";
import { importFinishedVideos } from "./videoImport";
import { ENTRY_TYPES, parseMoneyToMinor } from "@/domain/finance";
import * as repo from "./repo";
import * as company from "./company";
import { buildRobloxProject, workDir } from "./robloxBuild";
import path from "node:path";
import { checkAnthropic, checkRoblox, checkYouTube } from "./health";

type Result = { msg?: string; to?: string; failed?: boolean } | string | void;

async function backOf(fd: FormData): Promise<string> {
  let b = fd.get("back") as string | null;
  if (!b) {
    // Fall back to the page the form was submitted from (same origin only).
    const ref = (await headers()).get("referer");
    try {
      b = ref ? new URL(ref).pathname + new URL(ref).search : "/";
    } catch {
      b = "/";
    }
  }
  return b.startsWith("/") && !b.startsWith("//") ? b : "/";
}

function withParam(path: string, key: "ok" | "error", value: string): string {
  const url = new URL(path, "http://x");
  url.searchParams.delete("ok");
  url.searchParams.delete("error");
  url.searchParams.set(key, value.slice(0, 300));
  return url.pathname + url.search;
}

async function act(fd: FormData, fn: () => Promise<Result> | Result): Promise<never> {
  await ready();
  let back = await backOf(fd);
  let target: string;
  try {
    const r = await fn();
    const res = typeof r === "string" ? { msg: r } : (r ?? {});
    if (res.to) back = res.to;
    target = withParam(back, res.failed ? "error" : "ok", res.msg ?? "Saved");
  } catch (e) {
    if (e instanceof wf.UserError) target = withParam(back, "error", e.message);
    else if (e instanceof z.ZodError) target = withParam(back, "error", e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; "));
    else throw e;
  }
  revalidatePath("/", "layout");
  redirect(target);
}

const form = (fd: FormData) => Object.fromEntries(fd.entries());
const id = z.string().min(1);
const optId = z.string().optional().transform((v) => (v ? v : null));

export async function startTaskAction(fd: FormData) {
  return act(fd, async () => {
    const f = z
      .object({
        ventureId: id,
        roleId: id,
        projectId: optId,
        brief: z.string().trim().min(3, "Brief must be at least 3 characters").max(300),
        simulateInvalid: z.string().optional(),
        provider: z.enum(["demo", "anthropic"]).default("demo"),
      })
      .parse(form(fd));
    const out = await wf.startTask({ ...f, simulateInvalid: f.simulateInvalid === "on", providerKey: f.provider });
    return { msg: out.message, to: `/work/${out.taskId}`, failed: out.status === "failed" || out.status === "blocked" };
  });
}

export async function retryTaskAction(fd: FormData) {
  return act(fd, async () => {
    const out = await wf.retryTask(z.object({ taskId: id }).parse(form(fd)).taskId);
    return { msg: out.message, to: `/work/${out.taskId}`, failed: out.status === "failed" || out.status === "blocked" };
  });
}

export async function decideAction(fd: FormData) {
  return act(fd, async () => {
    const f = z.object({ proposalId: id, decision: z.enum(["approved", "rejected", "changes_requested"]), reason: z.string().max(500).optional() }).parse(form(fd));
    if (f.decision === "approved") {
      // Approval continues the work: the exact action runs now through the same server-side gates.
      const r = await company.approveAndRun(f.proposalId);
      return { msg: r.message, failed: !r.ok };
    }
    wf.decideProposal(f.proposalId, f.decision, f.reason ?? null);
    company.settleDecision(f.proposalId, f.decision, f.reason?.trim() || null);
    return f.decision === "rejected" ? "Rejected and recorded. The agent will see your reason next cycle." : "Changes requested and recorded.";
  });
}

export async function reviseAction(fd: FormData) {
  return act(fd, async () => {
    const out = await wf.requestRevision(z.object({ proposalId: id }).parse(form(fd)).proposalId);
    return { msg: out.message, to: out.proposalId ? `/approvals/${out.proposalId}` : `/work/${out.taskId}` };
  });
}

export async function executeAction(fd: FormData) {
  return act(fd, async () => {
    const r = await company.executeAndContinue(z.object({ proposalId: id }).parse(form(fd)).proposalId);
    return { msg: r.message, failed: !r.ok };
  });
}

export async function reconcileAction(fd: FormData) {
  return act(fd, async () => wf.reconcileRobloxProduct(z.object({ proposalId: id }).parse(form(fd)).proposalId));
}

export async function runCycleAction(fd: FormData) {
  return act(fd, async () => {
    const r = await company.runCycle({ trigger: "operator" });
    return { msg: r.summary, to: `/company?cycle=${r.cycleId}`, failed: r.status === "failed" };
  });
}

export async function robloxBuildAction(fd: FormData) {
  return act(fd, async () => {
    const ventureId = z.object({ ventureId: id }).parse(form(fd)).ventureId;
    try {
      const b = await buildRobloxProject(ventureId, { actor: repo.getSettings().operator_name });
      return { msg: `Roblox project generated: build ${b.status}.`, failed: b.status === "failed" };
    } catch (e) {
      throw new wf.UserError(e instanceof Error ? e.message : String(e));
    }
  });
}

export async function checkConnectionAction(fd: FormData) {
  return act(fd, async () => {
    const key = z.object({ key: z.enum(["roblox", "anthropic", "youtube"]) }).parse(form(fd)).key;
    const r = key === "roblox" ? await checkRoblox() : key === "youtube" ? await checkYouTube() : await checkAnthropic();
    return { msg: r.message, failed: !r.ok };
  });
}

export async function limitsAction(fd: FormData) {
  return act(fd, () => {
    const f = z
      .object({
        approvalTtlHours: z.coerce.number().int("Approval validity must be whole hours").min(1).max(720),
        cycleTaskLimit: z.coerce.number().int().min(0).max(30),
        maxTaskAttempts: z.coerce.number().int().min(1).max(10),
        maxTaskSeconds: z.coerce.number().int().min(5).max(1800),
        globalCap: z.string().trim(),
        aiMonthlyCap: z.string().trim().default(""),
        autopilotLive: z.string().optional(),
      })
      .parse(form(fd));
    const cap = f.globalCap === "" ? null : parseMoneyToMinor(f.globalCap);
    if (f.globalCap !== "" && cap === null) throw new wf.UserError("Company spend cap must be a non-negative amount or blank for none");
    const aiCents = f.aiMonthlyCap === "" ? null : parseMoneyToMinor(f.aiMonthlyCap);
    if (f.aiMonthlyCap !== "" && aiCents === null) throw new wf.UserError("Monthly AI spend cap must be a non-negative USD amount or blank for none");
    wf.updateLimits({
      approvalTtlHours: f.approvalTtlHours,
      globalSpendCapMinor: cap,
      cycleTaskLimit: f.cycleTaskLimit,
      maxTaskAttempts: f.maxTaskAttempts,
      maxTaskSeconds: f.maxTaskSeconds,
      aiMonthlyCapUsdMicros: aiCents === null ? null : aiCents * 10_000,
      autopilotLiveActions: f.autopilotLive === "on",
    });
    return "Operating limits saved.";
  });
}

export async function createVentureAction(fd: FormData) {
  return act(fd, () => {
    const f = z.object({ kind: z.enum(["video", "roblox", "shop"]), name: z.string().trim().min(2).max(80), description: z.string().trim().max(300).default("") }).parse(form(fd));
    const vid = wf.createVenture(f.kind, f.name, f.description);
    return { msg: `Created venture "${f.name}"`, to: `/ventures/${vid}` };
  });
}

export async function ventureStatusAction(fd: FormData) {
  return act(fd, () => {
    const f = z.object({ ventureId: id, status: z.enum(["active", "paused", "archived"]) }).parse(form(fd));
    wf.setVentureStatus(f.ventureId, f.status);
    return f.status === "archived" ? "Venture archived. All records are preserved." : `Venture ${f.status === "active" ? "resumed" : "paused"}.`;
  });
}

export async function agentPauseAction(fd: FormData) {
  return act(fd, () => {
    const f = z.object({ roleId: id, paused: z.enum(["1", "0"]) }).parse(form(fd));
    wf.setAgentPaused(f.roleId, f.paused === "1");
    return f.paused === "1" ? "Agent paused. New tasks will be blocked." : "Agent resumed.";
  });
}

export async function createProjectAction(fd: FormData) {
  return act(fd, () => {
    const f = z.object({ ventureId: id, name: z.string().trim().min(2).max(80) }).parse(form(fd));
    wf.createProject(f.ventureId, f.name, {});
    return `Project "${f.name}" added to backlog.`;
  });
}

export async function projectStatusAction(fd: FormData) {
  return act(fd, () => {
    const f = z.object({ projectId: id, status: z.enum(["backlog", "active", "shipped", "archived"]) }).parse(form(fd));
    wf.setProjectStatus(f.projectId, f.status);
    return `Project moved to ${f.status}.`;
  });
}

export async function ipReviewAction(fd: FormData) {
  return act(fd, () => {
    const f = z.object({ projectId: id, note: z.string().max(500) }).parse(form(fd));
    wf.completeIpReview(f.projectId, f.note);
    return "IP review recorded as completed by you.";
  });
}

export async function trendStatusAction(fd: FormData) {
  return act(fd, () => {
    const f = z.object({ trendId: id, status: z.enum(["saved", "dismissed", "new"]) }).parse(form(fd));
    wf.setTrendStatus(f.trendId, f.status);
    return `Trend ${f.status === "new" ? "restored" : f.status}.`;
  });
}

export async function convertTrendAction(fd: FormData) {
  return act(fd, () => {
    const f = z.object({ trendId: id, ventureId: z.string().min(1, "Choose a venture"), name: z.string().trim().max(80).default("") }).parse(form(fd));
    wf.convertTrend(f.trendId, f.ventureId, f.name);
    return { msg: "Project created from trend (backlog).", to: `/ventures/${f.ventureId}` };
  });
}

export async function importTrendsAction(fd: FormData) {
  return act(fd, async () => {
    if (youtubeTrendsAvailable()) {
      const n = await wf.importTrends(new YouTubeTrendSource());
      return n ? `Imported ${n} new YouTube popularity signal(s).` : "Refreshed YouTube chart; it contained no new items today.";
    }
    const n = (await wf.importTrends(new DemoTrendSource(1))) + (await wf.importTrends(new DemoTrendSource(2)));
    return n ? `Imported ${n} demo trend item(s). Add YOUTUBE_API_KEY for live video research.` : "No new items from the demo source.";
  });
}

export async function importBriefsAction(fd: FormData) {
  return act(fd, async () => {
    const n = await wf.importTrends(new BriefTrendSource(path.join(/*turbopackIgnore: true*/ workDir(), "briefs")));
    return n ? `Imported ${n} new research brief(s) from work/briefs.` : "Research briefs refreshed; no new briefs.";
  });
}

export async function importVideosAction(fd: FormData) {
  return act(fd, async () => {
    // A bad handoff file is the operator's to fix: show its message instead of the error page.
    const n = await importFinishedVideos().catch((e: unknown) => {
      throw e instanceof Error && !(e instanceof z.ZodError) ? new wf.UserError(e.message) : e;
    });
    return n ? `Imported ${n} finished video(s) for approval. Nothing is uploaded until you approve.` : "No new finished videos in work/videos.";
  });
}

function validTimezone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export async function settingsAction(fd: FormData) {
  return act(fd, () => {
    const f = z
      .object({
        target: z.string().refine((v) => parseMoneyToMinor(v) !== null, "Target must be a non-negative amount, e.g. 3000 or 3000.50"),
        currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO code"),
        reportingMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Month must be YYYY-MM"),
        timezone: z.string().trim().refine(validTimezone, "Unknown IANA timezone"),
      })
      .parse(form(fd));
    wf.updateSettings({ monthlyTargetMinor: parseMoneyToMinor(f.target)!, currency: f.currency, reportingMonth: f.reportingMonth, timezone: f.timezone });
    return "Settings saved. The target is a planning metric only; it does not change budgets or approvals.";
  });
}

export async function aiCostLimitAction(fd: FormData) {
  return act(fd, () => {
    const v = z
      .object({ limit: z.string().trim().regex(/^\d+(\.\d{1,6})?$/, "Limit must be a non-negative USD amount, e.g. 0.50") })
      .parse(form(fd)).limit;
    const micros = Math.round(parseFloat(v) * 1_000_000);
    wf.setAiCostLimit(micros);
    return micros === 0 ? "Per-task limit set to 0: all Anthropic calls will be blocked." : "Per-task API cost limit saved.";
  });
}

export async function globalPauseAction(fd: FormData) {
  return act(fd, () => {
    const paused = z.object({ paused: z.enum(["1", "0"]) }).parse(form(fd)).paused === "1";
    wf.setGlobalPause(paused);
    return paused ? "Global pause ON. New tasks and executions are blocked; history is preserved." : "Global pause OFF.";
  });
}

export async function spendCapAction(fd: FormData) {
  return act(fd, () => {
    const f = z.object({ ventureId: id, cap: z.string().trim() }).parse(form(fd));
    const cap = f.cap === "" ? null : parseMoneyToMinor(f.cap);
    if (f.cap !== "" && cap === null) throw new wf.UserError("Cap must be a non-negative amount or blank for none");
    wf.setSpendCap(f.ventureId, cap, repo.getSettings().currency);
    return "Spend cap saved.";
  });
}

export async function addEntryAction(fd: FormData) {
  return act(fd, () => {
    const f = z
      .object({
        ventureId: z.string().min(1, "Choose a venture"),
        projectId: optId,
        platform: z.string().trim().max(40).optional().transform((v) => v || null),
        type: z.enum(ENTRY_TYPES),
        amount: z.string().trim(),
        entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
        description: z.string().trim().min(3).max(200),
        source: z.string().trim().min(2, "Source is required (e.g. 'Stripe statement')").max(100),
        provenance: z.enum(["actual", "estimated"]),
      })
      .parse(form(fd));
    const amountMinor = f.amount === "" ? null : parseMoneyToMinor(f.amount);
    if (f.amount !== "" && amountMinor === null) throw new wf.UserError("Amount must be a non-negative number, or blank if unknown");
    wf.addFinancialEntry({ ...f, amountMinor, currency: repo.getSettings().currency });
    return amountMinor === null ? "Entry recorded with Unknown amount (net profit will show Incomplete data)." : "Financial entry recorded.";
  });
}
