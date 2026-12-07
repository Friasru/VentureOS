// Demo seed. Runs the real workflow functions so tasks, proposals, approvals and activity
// stay consistent across every view. All figures are labeled provenance = 'demo'.
import type Database from "better-sqlite3";
import { newId } from "./db";
import { setClock, nowIso } from "./clock";
import { logEvent } from "./activity";
import * as wf from "./workflow";
import * as repo from "./repo";
import { DemoTrendSource } from "@/adapters";
import { shiftMonth } from "@/domain/finance";

const DAY = 86_400_000;

export async function seed(db: Database.Database): Promise<void> {
  const real = Date.now();
  let cursor = real;
  const at = (daysAgo: number) => {
    cursor = real - daysAgo * DAY;
  };
  setClock(() => new Date((cursor += 1500)));
  try {
    await run(db, at, real);
  } finally {
    setClock(null);
  }
}

async function run(db: Database.Database, at: (d: number) => void, real: number) {
  at(30);
  const today = new Date(real);
  const month = `${today.getUTCFullYear()}-${String(today.getUTCMonth() + 1).padStart(2, "0")}`;
  const opId = newId("opr");
  db.prepare("INSERT INTO operators (id, name, created_at) VALUES (?, ?, ?)").run(opId, process.env.VENTUREOS_OPERATOR_NAME || "Operator", nowIso());
  db.prepare("INSERT INTO settings (id, operator_id, monthly_target_minor, currency, reporting_month, timezone, global_paused, updated_at) VALUES (1, ?, 300000, 'USD', ?, 'UTC', 0, ?)").run(opId, month, nowIso());

  const integ = db.prepare("INSERT INTO integrations (id, key, name, category, env_var, status, note, last_checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)");
  const integrations: [string, string, string, string | null, string, string][] = [
    ["demo_agent_provider", "Demo agent provider", "AI provider", null, "demo", "Deterministic offline provider. No model API is called."],
    ["anthropic", "Anthropic API", "AI provider", "ANTHROPIC_API_KEY", "not_connected", "Available to all agent roles and the company cycle when configured. Per-task cost limits still apply."],
    ["demo_trends", "Demo trend source", "Trends", null, "demo", "Seeded examples only. No scraping."],
    ["youtube", "YouTube publishing", "Publishing", null, "not_connected", "Upload adapter not implemented; read-only popularity research uses the separate YouTube trend connection."],
    ["instagram", "Instagram", "Publishing", "INSTAGRAM_ACCESS_TOKEN", "not_connected", "Adapter not implemented in MVP. Actions are simulated."],
    ["tiktok", "TikTok", "Publishing", "TIKTOK_ACCESS_TOKEN", "not_connected", "Adapter not implemented in MVP. Actions are simulated."],
    ["roblox", "Roblox Open Cloud", "Game platform", "ROBLOX_OPEN_CLOUD_API_KEY", "not_connected", "Creates approved game passes (and publishes approved place builds when ROBLOX_PLACE_ID is set). Status reflects the last read-only connection check."],
    ["shop", "Shop platform", "Commerce", "SHOP_PLATFORM_API_KEY", "not_connected", "Adapter not implemented in MVP. Actions are simulated."],
    ["payments", "Payments / ads", "Spend", null, "not_connected", "No spending integration exists. Spend actions are simulated."],
  ];
  for (const [key, name, cat, env, status, note] of integrations) integ.run(newId("int"), key, name, cat, env, status, note);

  const video = wf.createVenture("video", "Quick Fix Shorts", "Original 30-second practical how-to videos for YouTube Shorts, Reels and TikTok.");
  const roblox = wf.createVenture("roblox", "Garden Grove Studio", "Small, cozy Roblox games. One active build at a time.");
  const shop = wf.createVenture("shop", "Linework Goods", "Original line-art designs on print-on-demand goods.");
  wf.setSpendCap(video, 100000, "USD");
  wf.setSpendCap(roblox, 50000, "USD");
  wf.setSpendCap(shop, 80000, "USD");

  at(14);
  await wf.importTrends(new DemoTrendSource(1));
  const trend = (ext: string) => (db.prepare("SELECT id FROM trends WHERE external_id = ?").get(ext) as { id: string }).id;
  const role = (v: string, key: string) => repo.listRoles(v).find((r) => r.role_key === key)!.id;

  at(13);
  const garden = wf.convertTrend(trend("demo-r-001"), roblox, "Cozy Garden Co-op");
  db.prepare("UPDATE projects SET details = ? WHERE id = ?").run(JSON.stringify({ coreLoop: "Plant → water → harvest → decorate together", audience: "Friend groups, ages 9–13" }), garden);
  wf.setProjectStatus(garden, "active");
  const tote = wf.convertTrend(trend("demo-s-001"), shop, "Botanical Line Tote");
  db.prepare("UPDATE projects SET details = ? WHERE id = ?").run(JSON.stringify({ productType: "Printed canvas tote", unitCostKnown: false }), tote);
  wf.createProject(video, "Home fix series", { format: "30s vertical how-to" });
  wf.setTrendStatus(trend("demo-v-001"), "saved");

  // Video studio
  at(10);
  await wf.startTask({ ventureId: video, roleId: role(video, "trend_researcher"), brief: "home repair quick fixes" });
  at(9);
  const squeak = await wf.startTask({ ventureId: video, roleId: role(video, "concept_writer"), brief: "fixing a squeaky door hinge" });
  at(8);
  wf.decideProposal(squeak.proposalId!, "approved", null);
  await wf.executeProposal(squeak.proposalId!);
  at(6);
  await wf.startTask({ ventureId: video, roleId: role(video, "performance_analyst"), brief: "last two weeks of posts" });
  at(2);
  await wf.startTask({ ventureId: video, roleId: role(video, "concept_writer"), brief: "unclogging a sink without chemicals" });

  // Roblox studio
  at(11);
  await wf.startTask({ ventureId: roblox, roleId: role(roblox, "game_researcher"), brief: "garden" });
  at(5);
  const upd = await wf.startTask({ ventureId: roblox, roleId: role(roblox, "game_designer"), brief: "watering can upgrade path" });
  at(4);
  wf.decideProposal(upd.proposalId!, "changes_requested", "Keep zone 2 balance unchanged in this update; ship balance separately.");
  const rev = await wf.requestRevision(upd.proposalId!);
  at(3);
  wf.decideProposal(rev.proposalId!, "approved", null);
  at(1);
  await wf.startTask({ ventureId: roblox, roleId: role(roblox, "monetization_reviewer"), brief: "sunflower hat" });

  // Shop
  at(7);
  await wf.startTask({ ventureId: shop, roleId: role(shop, "trend_researcher"), brief: "botanical line art" });
  at(4);
  const fern = await wf.startTask({ ventureId: shop, roleId: role(shop, "product_designer"), projectId: tote, brief: "fern sprig" });
  wf.decideProposal(fern.proposalId!, "rejected", "Unit cost unknown and IP review not done; get a supplier quote first.");
  at(3);
  await wf.startTask({ ventureId: shop, roleId: role(shop, "listing_reviewer"), projectId: tote, brief: "check tote draft" });
  at(1);
  await wf.startTask({ ventureId: shop, roleId: role(shop, "product_designer"), projectId: tote, brief: "olive branch (malformed demo)", simulateInvalid: true });
  wf.setAgentPaused(role(shop, "listing_reviewer"), true);
  await wf.startTask({ ventureId: shop, roleId: role(shop, "listing_reviewer"), projectId: tote, brief: "re-check after supplier quote" });

  // Financial entries and metrics (demo provenance only), relative to the reporting month.
  at(0);
  const fin = db.prepare(
    `INSERT INTO financial_entries (id, venture_id, project_id, platform, type, amount_minor, currency, entry_date, description, source, provenance, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'USD', ?, ?, 'Demo seed', 'demo', ?)`,
  );
  const dayOf = (m: string, d: number) => {
    const max = m === month ? today.getUTCDate() : 28;
    return `${m}-${String(Math.min(d, max)).padStart(2, "0")}`;
  };
  for (let i = 5; i >= 0; i--) {
    const m = shiftMonth(month, -i);
    const g = 6 - i; // growth factor 1..6
    const add = (v: string, p: string | null, plat: string | null, type: string, amt: number | null, d: number, desc: string) =>
      fin.run(newId("fin"), v, p, plat, type, amt === null ? null : amt * 10, dayOf(m, d), desc, nowIso());
    add(video, null, "youtube", "gross_revenue", 4000 + g * 2200, 12, "Shorts revenue share (demo)");
    add(video, null, "tiktok", "gross_revenue", 2500 + g * 1500, 14, "Creator program payout (demo)");
    add(video, null, null, "direct_cost", 3000, 6, "Props and stock audio licence (demo)");
    if (g >= 4) add(video, null, "tiktok", "ad_spend", 5000, 18, "Boosted post test (demo)");
    add(roblox, garden, "roblox", "gross_revenue", 1500 + g * 1800, 10, "Cosmetic item sales, est. payout value (demo)");
    add(roblox, garden, null, "other_expense", 1200, 3, "Asset tooling subscription (demo)");
    add(shop, tote, "demo-store", "gross_revenue", 9000 + g * 6500, 20, "Store sales (demo)");
    add(shop, tote, "demo-store", "refund", 800 + g * 300, 22, "Customer refunds (demo)");
    add(shop, tote, null, "direct_cost", 4000 + g * 2600, 21, "Print-on-demand production (demo)");
    add(shop, null, "demo-store", "ad_spend", 2500, 8, "Marketplace ads (demo)");
    add(shop, tote, "demo-store", "fee", i === 0 ? null : 900 + g * 500, 25, i === 0 ? "Payment processor fees — statement not yet available (Unknown)" : "Platform & payment fees (demo)");
  }
  const met = db.prepare(
    `INSERT INTO metric_snapshots (id, venture_id, project_id, platform, metric, value, period_start, period_end, source, provenance, captured_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Demo seed (no analytics connected)', 'demo', ?)`,
  );
  for (let i = 1; i >= 0; i--) {
    const m = shiftMonth(month, -i);
    const start = `${m}-01`;
    const end = dayOf(m, 28);
    const k = 2 - i;
    met.run(newId("met"), video, null, "youtube", "views", 18000 * k, start, end, nowIso());
    met.run(newId("met"), video, null, "tiktok", "views", 26000 * k, start, end, nowIso());
    met.run(newId("met"), video, null, "instagram", "views", 9000 * k, start, end, nowIso());
    met.run(newId("met"), video, null, "tiktok", "avg_watch_seconds", 11 + k, start, end, nowIso());
    met.run(newId("met"), roblox, garden, "roblox", "visits", 4200 * k, start, end, nowIso());
    met.run(newId("met"), roblox, garden, "roblox", "avg_session_minutes", 8 + k, start, end, nowIso());
  }
  logEvent(db, { actor: "system", entityType: "system", eventType: "demo_seed_loaded", summary: "Demo seed data loaded. All figures are demo data; optional live integrations are configured separately." });
}
