// Persistence: SQLite connection, numbered SQL migrations, first-run seed.
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

type DB = Database.Database;
const g = globalThis as unknown as { __ventureosDb?: DB };

export function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

export function defaultDbPath(env: Record<string, string | undefined> = process.env, cwd = process.cwd()): string {
  if (env.VENTUREOS_DB_PATH?.trim()) return env.VENTUREOS_DB_PATH.trim();
  const volume = env.RAILWAY_VOLUME_MOUNT_PATH?.trim();
  return volume ? path.join(volume, "ventureos.db") : path.join(cwd, "data", "ventureos.db");
}

export function migrate(db: DB, dir = path.join(/*turbopackIgnore: true*/ process.cwd(), "migrations")): void {
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    const sql = fs.readFileSync(path.join(/*turbopackIgnore: true*/ dir, file), "utf8");
    // IMMEDIATE takes the write lock before checking, so two processes opening the database at once cannot both apply a file.
    db.transaction(() => {
      if (db.prepare("SELECT 1 FROM schema_migrations WHERE name = ?").get(file)) return;
      db.exec(sql);
      db.prepare("INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)").run(file, new Date().toISOString());
    }).immediate();
  }
}

export function openDb(file: string): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}

const p = globalThis as unknown as { __ventureosReady?: Promise<DB> };

/** Sync access for code that runs after ready() resolved (pages and actions await ready() first). */
export function getDb(): DB {
  if (!g.__ventureosDb) g.__ventureosDb = openDb(defaultDbPath());
  return g.__ventureosDb;
}

/** Opens the DB and seeds demo data on first run. Await this at the top of every page and action. */
export function ready(): Promise<DB> {
  // A dev server keeps its connection across code reloads; apply any new migration files. Idempotent and cheap.
  if (p.__ventureosReady && g.__ventureosDb) migrate(g.__ventureosDb);
  if (!p.__ventureosReady) {
    p.__ventureosReady = (async () => {
      const db = getDb();
      if (!db.prepare("SELECT 1 FROM settings WHERE id = 1").get()) {
        const { seed } = await import("./seed");
        await seed(db);
      }
      return db;
    })().catch((e) => {
      p.__ventureosReady = undefined; // allow retry after a failed open/seed
      throw e;
    });
  }
  return p.__ventureosReady;
}

/** Test/seed hook: replace the active connection. */
export function setDb(db: DB | undefined): void {
  g.__ventureosDb = db;
  p.__ventureosReady = db ? Promise.resolve(db) : undefined;
}
