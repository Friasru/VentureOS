// Writes the generated Roblox project to disk, runs the available checks, commits it to the project's own
// git repository and records the build. Internal, reversible work: nothing here contacts Roblox.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { getDb, newId } from "./db";
import { nowIso } from "./clock";
import { logEvent } from "./activity";
import * as repo from "./repo";
import { generateProject, productKey, slugify, staticChecks, type ProductSpec, type StaticCheck } from "@/roblox/project";
import { runIsolatedTests, type IsolatedTestRun } from "@/adapters/robloxTest";
import { purchaseKind } from "@/adapters/roblox";

/**
 * Acceptance criteria for a build, fixed before generating it. All must pass for the build to count as
 * finished; an unavailable required check makes the build "unverified", never "passed".
 */
export const REQUIRED_BUILD_CHECKS = [
  "One server-side ProcessReceipt handler",
  "Client never grants or touches saved data",
  "Receipt grants are idempotent and saved before PurchaseGranted",
  "Anti-idle collection rules wired into the seed loop",
  "Agent design shapes generated game theme and HUD",
  "Headless self-tests included",
  "Client sells one-time items only as game passes",
  "rojo build produces a place file",
  "Self-tests pass in the isolated test experience",
  "Progress persists across servers in the isolated test experience",
] as const;

export type CommandRunner = (cmd: string, args: string[], cwd: string, timeoutMs: number) => Promise<{ ok: boolean; output: string; missing?: boolean }>;

export const runCommand: CommandRunner = (cmd, args, cwd, timeoutMs) =>
  new Promise((resolve) => {
    execFile(cmd, args, { cwd, timeout: timeoutMs, windowsHide: true, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      const output = `${stdout ?? ""}${stderr ?? ""}`.trim().slice(0, 2000);
      if (err && (err as NodeJS.ErrnoException).code === "ENOENT") resolve({ ok: false, output: `${cmd} is not installed or not on PATH`, missing: true });
      else resolve({ ok: !err, output: output || (err ? String(err.message).slice(0, 500) : "") });
    });
  });

export const workDir = (env: Record<string, string | undefined> = process.env, cwd = process.cwd()) =>
  env.VENTUREOS_WORK_DIR || path.join(env.RAILWAY_VOLUME_MOUNT_PATH || cwd, "work");

/** Roblox ID (game pass ID, or developer product ID for legacy proposals) of an executed live purchase proposal. */
export function liveProductId(p: repo.Proposal): string | null {
  if (p.execution_mode !== "live" || p.status !== "executed") return null;
  if (p.external_ref && /^\d+$/.test(p.external_ref)) return p.external_ref;
  return /product ID (\d+)/.exec(p.execution_result ?? "")?.[1] ?? null;
}

export function productSpecs(ventureId: string): ProductSpec[] {
  const out = new Map<string, ProductSpec>();
  const props = repo.listProposals({ ventureId, actionType: "enable_purchase" }).filter((p) => p.status === "approved" || p.status === "executed");
  // Oldest first so a later live product with the same name replaces a simulated one.
  for (const p of props.reverse()) {
    const payload = JSON.parse(p.payload) as { itemName?: string; priceRobux?: number };
    const kind = purchaseKind(payload);
    const name = String(payload.itemName ?? p.title);
    const key = productKey(name);
    const id = liveProductId(p);
    const slot = `${kind}:${key}`;
    const prev = out.get(slot);
    if (prev?.productId && !id) continue;
    out.set(slot, {
      kind,
      key,
      name,
      priceRobux: Number(payload.priceRobux ?? 0),
      productId: id,
      proposalId: p.id,
      pendingReason: id
        ? undefined
        : kind === "developer_product"
          ? "Proposed as a developer product before one-time items became game passes; propose it again as a game pass"
          : p.status !== "approved"
          ? "Simulated only: no real Roblox product exists"
          : repo.approvalsFor(p.id).some((a) => a.used_at)
            ? "Live request rejected or outcome unknown; no product ID"
            : "Approved; not executed yet",
    });
  }
  return [...out.values()];
}

export interface BuildOutcome {
  buildId: string;
  status: repo.RobloxBuild["status"];
  dir: string;
  checks: StaticCheck[];
  missingProductIds: number;
  limitations: string[];
}

/** Remove files under src/ that the generator no longer produces (only inside the project directory). */
function pruneStale(dir: string, keep: Set<string>) {
  const src = path.join(dir, "src");
  if (!fs.existsSync(src)) return;
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (!keep.has(path.relative(dir, full).split(path.sep).join("/"))) fs.unlinkSync(full);
    }
  };
  walk(src);
}

export async function buildRobloxProject(
  ventureId: string,
  opts: { actor?: string; run?: CommandRunner; dir?: string; isolatedTest?: (rbxlx: string, marker: string) => Promise<IsolatedTestRun> } = {},
): Promise<BuildOutcome> {
  const run = opts.run ?? runCommand;
  const db = getDb();
  const venture = repo.getVenture(ventureId);
  if (!venture || venture.kind !== "roblox") throw new Error("Not a Roblox venture");
  const project = repo.listProjects(venture.id).find((p) => p.status === "active");
  if (!project) throw new Error("No active game build. Activate a project first.");
  const details = JSON.parse(project.details) as {
    gameName?: string;
    coreLoop?: string;
    progression?: string;
    levels?: string[];
    themePalette?: "garden" | "cosmic" | "ocean" | "volcano" | "candy" | "sky";
    collectibleName?: string;
    currencyName?: string;
    upgradeName?: string;
    sourceArtifactId?: string;
  };
  const design = repo
    .listArtifacts(venture.id, 50)
    // Only a design whose task passed its acceptance checks may shape the build; a failed task's last valid attempt may not.
    .find((a) => {
      if (!a.valid || a.project_id !== project.id || a.kind !== "draft" || !(JSON.parse(a.content) as { body?: { levels?: unknown } }).body?.levels) return false;
      const task = a.task_id ? repo.getTask(a.task_id) : undefined;
      return task?.status === "completed" || task?.status === "awaiting_review";
    });
  const body = design ? ((JSON.parse(design.content) as { body: { gameName?: string; coreLoop?: string; progression?: string; levels?: string[]; themePalette?: "garden" | "cosmic" | "ocean" | "volcano" | "candy" | "sky"; collectibleName?: string; currencyName?: string; upgradeName?: string } }).body) : null;
  const slug = slugify(`${venture.name}-${project.name}`);
  const products = productSpecs(venture.id);
  const files = generateProject({
    game: {
      slug,
      gameName: body?.gameName ?? details.gameName ?? project.name,
      coreLoop: body?.coreLoop ?? details.coreLoop ?? "Collect -> upgrade -> unlock",
      progression: body?.progression ?? details.progression,
      levels: body?.levels ?? details.levels ?? [],
      themePalette: body?.themePalette ?? details.themePalette,
      collectibleName: body?.collectibleName ?? details.collectibleName,
      currencyName: body?.currencyName ?? details.currencyName,
      upgradeName: body?.upgradeName ?? details.upgradeName,
    },
    products,
    generatedAt: nowIso(),
    sourceArtifactId: design?.id ?? details.sourceArtifactId ?? null,
  });

  const dir = opts.dir ?? path.join(workDir(), "roblox", slug);
  fs.mkdirSync(dir, { recursive: true });
  pruneStale(dir, new Set(Object.keys(files)));
  const fileList = Object.entries(files).map(([rel, content]) => {
    const full = path.join(/*turbopackIgnore: true*/ dir, ...rel.split("/"));
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
    return { path: rel, sha256: createHash("sha256").update(content).digest("hex") };
  });

  const checks = staticChecks(files, products);
  const outRel = "build/place.rbxlx";
  const outFull = path.join(dir, "build", "place.rbxlx");
  fs.mkdirSync(path.dirname(outFull), { recursive: true });
  if (fs.existsSync(outFull)) fs.unlinkSync(outFull);
  const rojo = await run("rojo", ["build", "default.project.json", "-o", outRel], dir, 120_000);
  const built = rojo.ok && fs.existsSync(outFull);
  checks.push({
    name: "rojo build produces a place file",
    result: rojo.missing ? "unavailable" : built ? "pass" : "fail",
    detail: rojo.missing ? rojo.output : built ? `${(fs.statSync(outFull).size / 1024).toFixed(1)} KB ${outRel}` : rojo.output || "No output file",
  });
  checks.push({ name: "Luau lint / type check", result: "unavailable", detail: "No Luau analyzer is configured (selene/stylua have no project manifest). Syntax is first checked when the place loads in Roblox." });

  let commit: string | null = null;
  if (!fs.existsSync(path.join(dir, ".git"))) await run("git", ["init", "-q"], dir, 20_000);
  const add = await run("git", ["add", "-A"], dir, 20_000);
  if (add.ok) {
    const status = await run("git", ["status", "--porcelain"], dir, 20_000);
    if (status.ok && status.output) await run("git", ["-c", "user.name=VentureOS", "-c", "user.email=ventureos@localhost", "commit", "-q", "-m", `VentureOS build for ${project.name}`], dir, 30_000);
    const head = await run("git", ["rev-parse", "HEAD"], dir, 20_000);
    if (head.ok && /^[0-9a-f]{40}$/.test(head.output)) commit = head.output;
  }
  checks.push({ name: "Source committed to the project's git repository", result: commit ? "pass" : "unavailable", detail: commit ? commit.slice(0, 12) : "git commit did not succeed; files are written but not versioned" });

  // Isolated experience: only for a build whose local checks passed. One retry for transport errors only.
  const buildId = newId("bld");
  let testRun: IsolatedTestRun | null = null;
  if (built && !checks.some((c) => c.result === "fail")) {
    const runTests = opts.isolatedTest ?? ((file: string, marker: string) => runIsolatedTests(file, { marker }));
    testRun = await runTests(outFull, buildId);
    if (!testRun.ok && testRun.transient) testRun = await runTests(outFull, `${buildId}r`);
  }
  const phase = (p: string) => testRun?.phases.find((x) => x.phase === p);
  const notRun = !testRun ? "Not run: the local build did not pass" : testRun.error && !testRun.phases.length ? testRun.error : null;
  // No phase ran (not configured, access denied, upload refused, network): an access blocker, not a failing test.
  const unavailable = !testRun || !!testRun.notConfigured || testRun.phases.length === 0;
  const allResults = phase("all")?.results ?? [];
  const failedTests = allResults.filter((r) => !r.pass && !r.skipped);
  const skippedTests = allResults.filter((r) => r.skipped);
  checks.push({
    name: "Self-tests pass in the isolated test experience",
    result: unavailable ? "unavailable" : allResults.length && !failedTests.length && !skippedTests.length ? "pass" : "fail",
    detail: notRun ?? (allResults.length ? `${allResults.length - failedTests.length - skippedTests.length}/${allResults.length} passed${failedTests.length ? `; failed: ${failedTests.map((r) => `${r.name} (${r.detail})`).join("; ")}` : ""}${skippedTests.length ? `; skipped: ${skippedTests.map((r) => r.name).join(", ")}` : ""} (place version ${testRun?.versionNumber})` : (testRun?.error ?? "no results")),
  });
  const w = phase("write")?.results[0];
  const vr = phase("verify")?.results[0];
  checks.push({
    name: "Progress persists across servers in the isolated test experience",
    result: unavailable ? "unavailable" : w?.pass && vr?.pass ? "pass" : "fail",
    detail: notRun ?? (vr ? `${w?.detail ?? "write: no result"}; ${vr.detail}` : (testRun?.error ?? "no result")),
  });

  const limitations: string[] = [];
  for (const c of checks) if (!REQUIRED_BUILD_CHECKS.includes(c.name as (typeof REQUIRED_BUILD_CHECKS)[number]) && c.result !== "pass") limitations.push(`${c.name}: ${c.detail}`);
  limitations.push("Character and physics behaviour (touch collection, HUD) is not exercised by headless tests; it needs a play test with a player.");
  limitations.push("Real-money purchase prompts are not exercised; receipts are tested with synthetic receipts.");

  const required = checks.filter((c) => REQUIRED_BUILD_CHECKS.includes(c.name as (typeof REQUIRED_BUILD_CHECKS)[number]));
  const status: repo.RobloxBuild["status"] = required.some((c) => c.result === "fail")
    ? "failed"
    : required.length === REQUIRED_BUILD_CHECKS.length && required.every((c) => c.result === "pass")
      ? "passed"
      : "unverified";
  const missing = products.filter((p) => !p.productId).length;
  db.prepare(
    `INSERT INTO roblox_builds (id, venture_id, project_id, dir, files, checks, status, output_path, output_sha256, commit_sha, product_count, missing_product_ids, limitations, test_run, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    buildId,
    venture.id,
    project.id,
    dir,
    JSON.stringify(fileList),
    JSON.stringify(checks),
    status,
    built ? outFull : null,
    built ? createHash("sha256").update(fs.readFileSync(outFull)).digest("hex") : null,
    commit,
    products.length,
    missing,
    JSON.stringify(limitations),
    testRun ? JSON.stringify(testRun) : null,
    nowIso(),
  );
  logEvent(db, {
    actor: opts.actor ?? "Game designer",
    ventureId: venture.id,
    entityType: "build",
    entityId: buildId,
    eventType: `roblox_build_${status}`,
    summary: `Roblox project for "${project.name}" generated and checked: ${status}${missing ? ` (${missing} product(s) without a live ID)` : ""}`,
    details: { files: fileList.length, commit, checks: checks.map((c) => `${c.name}: ${c.result}`) },
  });
  return { buildId, status, dir, checks, missingProductIds: missing, limitations };
}
