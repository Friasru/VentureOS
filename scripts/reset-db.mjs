// Deletes the local SQLite database. It is re-created and re-seeded with demo data on next start.
import fs from "node:fs";
import path from "node:path";

const file = process.env.VENTUREOS_DB_PATH || path.join(process.cwd(), "data", "ventureos.db");
for (const f of [file, `${file}-wal`, `${file}-shm`]) {
  if (fs.existsSync(f)) {
    fs.rmSync(f);
    console.log(`Removed ${f}`);
  }
}
console.log("Database reset. Start the app to re-seed demo data.");
