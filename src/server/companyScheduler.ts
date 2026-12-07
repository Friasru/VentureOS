/**
 * Persistent-process scheduler for the company worker loop.
 * It stores no separate queue state: the latest autopilot cycle in SQLite is
 * the durable heartbeat, so a restart resumes from the last completed start.
 */
import { ready } from "./db";
import { getSettings, getTask, latestCycleForTrigger, listCycles, listTasks, planItemsFor } from "./repo";
import { ABANDONED_CYCLE_REASON, recoverStaleCycles, runCycle } from "./company";

const DAY_MS = 24 * 60 * 60 * 1000;
const TICK_MS = 60 * 1000;
const g = globalThis as typeof globalThis & {
  __ventureosCompanyScheduler?: ReturnType<typeof setInterval>;
  __ventureosCompanySchedulerBusy?: boolean;
};

export function autopilotDue(lastStartedAt: string | null, at = Date.now(), repairPending = false): boolean {
  if (repairPending) return true;
  if (!lastStartedAt) return true;
  const last = Date.parse(lastStartedAt);
  return Number.isFinite(last) && at - last >= DAY_MS;
}

function hasBoundedRepairToRun(cycleId: string | undefined): boolean {
  if (!cycleId) return false;
  return planItemsFor(cycleId).some((item) => {
    if (item.state !== "failed" || !item.task_id || !item.agent_role_id) return false;
    const task = getTask(item.task_id);
    if (task?.status !== "failed") return false;
    const consecutive = listTasks({ roleId: item.agent_role_id, limit: 3 }).filter((x) => x.status === "failed").length;
    return consecutive < 3;
  });
}

async function tick(): Promise<void> {
  if (g.__ventureosCompanySchedulerBusy) return;
  g.__ventureosCompanySchedulerBusy = true;
  try {
    await ready();
    // Recover first: a stale row otherwise looks like a live lock and prevents
    // runCycle's own recovery path from ever running.
    const recovered = recoverStaleCycles();
    const settings = getSettings();
    if (settings.global_paused) return;
    if (listCycles(1).some((cycle) => cycle.status === "running")) return;
    const latest = latestCycleForTrigger("autopilot");
    const interruptedFollowup = latest?.stop_reason === ABANDONED_CYCLE_REASON;
    const repairPending = hasBoundedRepairToRun(latest?.id);
    if (!recovered && !interruptedFollowup && !autopilotDue(latest?.started_at ?? null, Date.now(), repairPending)) return;
    await runCycle({ trigger: "autopilot" });
  } catch (error) {
    // A scheduler tick must not terminate the web process. Cycle failures are
    // recorded by runCycle; this catches startup/database failures before it.
    console.error("VentureOS company scheduler tick failed:", error);
  } finally {
    g.__ventureosCompanySchedulerBusy = false;
  }
}

/** Start once per long-lived Node process; SQLite's cycle lock covers other processes. */
export function startCompanyScheduler(): void {
  if (process.env.NODE_ENV === "test" || g.__ventureosCompanyScheduler) return;
  g.__ventureosCompanyScheduler = setInterval(() => void tick(), TICK_MS);
  g.__ventureosCompanyScheduler.unref?.();
  // Start the first autonomous cycle without waiting a full timer interval.
  void tick();
}

export function companySchedulerActive(): boolean {
  return !!g.__ventureosCompanyScheduler;
}
