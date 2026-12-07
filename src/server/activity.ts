// Append-only activity log. The table rejects UPDATE/DELETE via triggers.
import type Database from "better-sqlite3";
import { newId } from "./db";
import { nowIso } from "./clock";

export interface ActivityInput {
  actor: string;
  ventureId?: string | null;
  entityType: string;
  entityId?: string | null;
  eventType: string;
  summary: string;
  details?: Record<string, unknown>;
}

const SECRET_KEY = /key|token|secret|password|credential|auth/i;

/** Drop anything that looks like a secret before it reaches the log. */
export function scrub(details: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(details).filter(([k]) => !SECRET_KEY.test(k)));
}

export function logEvent(db: Database.Database, e: ActivityInput): void {
  db.prepare(
    `INSERT INTO activity_events (id, ts, actor, venture_id, entity_type, entity_id, event_type, summary, details)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(newId("evt"), nowIso(), e.actor, e.ventureId ?? null, e.entityType, e.entityId ?? null, e.eventType, e.summary, JSON.stringify(scrub(e.details ?? {})));
}
