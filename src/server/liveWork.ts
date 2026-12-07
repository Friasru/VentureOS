// Running work registry plus heartbeat. Recovery must never fail work that is still running, and never leave
// abandoned work "working" forever, including when two processes share one database.
import { getDb } from "./db";
import { now, nowIso } from "./clock";

const g = globalThis as typeof globalThis & { __vosLiveCycles?: Set<string>; __vosLiveTasks?: Set<string> };
/** Cycles and tasks running in this process (kept on globalThis so dev reloads do not forget them). */
export const liveCycles: Set<string> = (g.__vosLiveCycles ??= new Set());
export const liveTasks: Set<string> = (g.__vosLiveTasks ??= new Set());

export const HEARTBEAT_MS = 60_000;
/** Five missed heartbeats: the work's process has stopped. */
export const HEARTBEAT_STALE_MS = 5 * 60_000;

export const staleCutoff = (): string => new Date(now().getTime() - HEARTBEAT_STALE_MS).toISOString();

/** Mark work as running in this process and refresh its heartbeat every minute. Call the returned function when it ends. */
export function keepAlive(table: "cycles" | "tasks", id: string): () => void {
  const set = table === "cycles" ? liveCycles : liveTasks;
  set.add(id);
  const beat = () => {
    try {
      getDb().prepare(`UPDATE ${table} SET heartbeat_at = ? WHERE id = ?`).run(nowIso(), id);
    } catch {
      // A missed beat only makes the work look older; it never fails it while it is in the live set.
    }
  };
  beat();
  const timer = setInterval(beat, HEARTBEAT_MS);
  timer.unref?.();
  return () => {
    clearInterval(timer);
    set.delete(id);
  };
}
