// Animated 3D films through the Night Reel studio engine (`python -m pipeline.reel3d`), the same Blender pipeline
// and look as the Night Reel shorts. VentureOS only calls reel3d: it never runs the studio's run_daily, QC approval,
// packaging or publish queue, and never edits studio files. Film ids start with "vos_" so they render to
// output/vos/<id>, outside the dated folders the studio's reports and queue read.
import fs from "node:fs";
import path from "node:path";
import { spawn, execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { workDir, runCommand, type CommandRunner } from "./robloxBuild";
import { RenderToolMissingError, type RenderedVideo } from "./videoRenderer";
import { checkFilmSpec } from "@/domain/filmSpec";

export class StudioBusyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StudioBusyError";
  }
}

type Env = Record<string, string | undefined>;

export function studioConfig(env: Env = process.env) {
  const dir = env.VENTUREOS_REEL3D_STUDIO?.trim() || null;
  const python = dir ? path.join(dir, ".venv", process.platform === "win32" ? "Scripts" : "bin", process.platform === "win32" ? "python.exe" : "python") : null;
  const ok = !!dir && fs.existsSync(path.join(dir, "pipeline", "reel3d.py")) && !!python && fs.existsSync(python);
  return {
    dir,
    python,
    configured: ok,
    problem: !dir
      ? "Set VENTUREOS_REEL3D_STUDIO to the Night Reel studio folder to render animated films."
      : ok
        ? null
        : `VENTUREOS_REEL3D_STUDIO (${dir}) has no pipeline/reel3d.py or .venv Python.`,
  };
}

/** True when this venture's concept writer should write animated films. */
export const filmModeEnabled = (env: Env = process.env) => studioConfig(env).configured;

/** The studio's authoring guide plus one owner-approved fiction example, for the agent's prompt. */
export function filmGuide(env: Env = process.env): { guide: string; example: string; rights: unknown } | null {
  const cfg = studioConfig(env);
  if (!cfg.configured) return null;
  try {
    const guide = fs.readFileSync(path.join(cfg.dir!, "slate3d", "AUTHORING.md"), "utf8");
    const exampleText = fs.readFileSync(path.join(cfg.dir!, "slate3d", "2026-11-12", "2026-11-12_last_signal_3d1.json"), "utf8");
    const example = JSON.parse(exampleText) as Record<string, unknown>;
    return { guide, example: exampleText, rights: example.rights ?? null };
  } catch {
    return null;
  }
}

/** The spec VentureOS renders: the agent's film with ids, date and rights set by VentureOS. */
export function finalizeFilmSpec(raw: unknown, taskId: string, today: string, env: Env = process.env): Record<string, unknown> {
  const c = checkFilmSpec(raw);
  if (!c.spec || c.problems.length) throw new Error(`Film spec is not renderable: ${c.problems.join(" ")}`);
  const g = filmGuide(env);
  const { sources: _s, ...rest } = c.spec;
  void _s;
  return { ...rest, id: `vos_${taskId}`, date: today, classification: "fiction", ...(g?.rights ? { rights: g.rights } : {}) };
}

export type StudioRunner = (python: string, args: string[], cwd: string, timeoutMs: number) => Promise<{ ok: boolean; output: string; missing?: boolean; timedOut?: boolean }>;

/** Runs the studio Python; on timeout kills the whole process tree (Blender is a child of Python). Keeps the output tail. */
export const runStudio: StudioRunner = (python, args, cwd, timeoutMs) =>
  new Promise((resolve) => {
    let out = "";
    let timedOut = false;
    const child = spawn(python, args, { cwd, windowsHide: true });
    const keep = (b: Buffer) => {
      out = (out + b.toString("utf8")).slice(-20_000);
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    const timer = setTimeout(() => {
      timedOut = true;
      if (process.platform === "win32" && child.pid) execFile("taskkill", ["/T", "/F", "/PID", String(child.pid)], () => {});
      else child.kill("SIGKILL");
    }, timeoutMs);
    child.on("error", (e) => {
      clearTimeout(timer);
      resolve({ ok: false, output: e.message, missing: (e as NodeJS.ErrnoException).code === "ENOENT" });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0 && !timedOut, output: out, timedOut });
    });
  });

/** The JSON result reel3d prints last. */
function lastJson(output: string): Record<string, unknown> | null {
  const i = output.lastIndexOf("\n{");
  const start = i >= 0 ? i + 1 : output.indexOf("{");
  if (start < 0) return null;
  try {
    return JSON.parse(output.slice(start)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

const g = globalThis as typeof globalThis & { __vosStudioLock?: boolean };

/** Refuse to start while any studio render is running, so VentureOS never competes with Night Reel for the GPU. */
export async function studioBusy(dir: string, run: CommandRunner = runCommand): Promise<string | null> {
  if (g.__vosStudioLock) return "Another VentureOS film is rendering.";
  if (process.platform !== "win32") return null;
  const probe = await run(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine } | ForEach-Object { $_.Name + ' ' + $_.CommandLine }"],
    dir,
    30_000,
  );
  if (!probe.ok) return null;
  // Compare paths with one slash style, so C:/x and C:\x match.
  const norm = (s: string) => s.replace(/\\/g, "/").toLowerCase();
  const studio = norm(dir).replace(/\/+$/, "");
  const busy = probe.output
    .split(/\r?\n/)
    .some((l) => norm(l).includes(studio) && /pipeline\.(run_daily|reel3d)|blender\.exe/i.test(l));
  return busy ? "The Night Reel studio is rendering right now; this film will be made in a later cycle." : null;
}

async function exclusive<T>(dir: string, fn: () => Promise<T>, run?: CommandRunner): Promise<T> {
  const busy = await studioBusy(dir, run);
  if (busy) throw new StudioBusyError(busy);
  g.__vosStudioLock = true;
  try {
    return await fn();
  } finally {
    g.__vosStudioLock = false;
  }
}

function specFile(spec: Record<string, unknown>): string {
  const dir = path.join(workDir(), "reel3d");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${String(spec.id).replace(/[^a-zA-Z0-9_-]/g, "")}.json`);
  fs.writeFileSync(file, JSON.stringify(spec, null, 1), "utf8");
  return file;
}

export interface StudioOptions {
  env?: Env;
  runner?: StudioRunner;
  busyRunner?: CommandRunner;
  probeRunner?: CommandRunner;
}

/** Quick check render: one still per shot (also generates the narration). Returns the stills sheet path. */
export async function filmStills(spec: Record<string, unknown>, opts: StudioOptions = {}): Promise<string> {
  const cfg = studioConfig(opts.env);
  if (!cfg.configured) throw new RenderToolMissingError(cfg.problem ?? "Studio not configured.");
  const run = opts.runner ?? runStudio;
  return exclusive(cfg.dir!, async () => {
    const r = await run(cfg.python!, ["-m", "pipeline.reel3d", specFile(spec), "--stage", "stills", "--preview"], cfg.dir!, 15 * 60_000);
    if (r.missing) throw new RenderToolMissingError(`The studio Python could not start: ${r.output.slice(-300)}`);
    if (!r.ok) throw new Error(r.timedOut ? "The stills render timed out after 15 minutes." : `The stills render failed: ${r.output.slice(-600)}`);
    const sheet = lastJson(r.output)?.sheet;
    if (typeof sheet !== "string" || !fs.existsSync(sheet)) throw new Error("The stills render finished without a stills sheet.");
    return sheet;
  }, opts.busyRunner);
}

export interface RenderedFilm extends RenderedVideo {
  stillsPath: string | null;
  contactPath: string | null;
}

/** Full film render (≈10 min), then copy the MP4, contact sheet and stills sheet into VentureOS's media folder. */
export async function renderFilm(taskId: string, spec: Record<string, unknown>, opts: StudioOptions = {}): Promise<RenderedFilm> {
  const cfg = studioConfig(opts.env);
  if (!cfg.configured) throw new RenderToolMissingError(cfg.problem ?? "Studio not configured.");
  const run = opts.runner ?? runStudio;
  const id = taskId.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!id || id !== taskId) throw new Error("Invalid task id for film output.");
  const result = await exclusive(cfg.dir!, async () => {
    const r = await run(cfg.python!, ["-m", "pipeline.reel3d", specFile(spec), "--stage", "all"], cfg.dir!, 45 * 60_000);
    if (r.missing) throw new RenderToolMissingError(`The studio Python could not start: ${r.output.slice(-300)}`);
    if (!r.ok) throw new Error(r.timedOut ? "The film render timed out after 45 minutes." : `The film render failed: ${r.output.slice(-600)}`);
    return lastJson(r.output);
  }, opts.busyRunner);
  const src = typeof result?.out === "string" ? result.out : null;
  if (!src || !fs.existsSync(src)) throw new Error("The film render finished without an MP4.");
  const studioFilmDir = path.dirname(src);
  const dir = path.join(path.resolve(workDir(), "videos"), id);
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, "upload-ready.mp4");
  fs.copyFileSync(src, filePath);
  const copy = (name: string) => {
    const from = path.join(studioFilmDir, name);
    if (!fs.existsSync(from)) return null;
    const to = path.join(dir, name);
    fs.copyFileSync(from, to);
    return to;
  };
  const contactPath = copy("contact.jpg");
  const stillsPath = copy("stills_sheet.jpg");

  const ffprobe = process.env.FFPROBE_PATH || "ffprobe";
  const probeRun = opts.probeRunner ?? runCommand;
  const pr = await probeRun(ffprobe, ["-v", "error", "-show_entries", "format=duration:stream=codec_name,codec_type,width,height", "-of", "json", filePath], dir, 60_000);
  if (pr.missing) throw new RenderToolMissingError("ffprobe is not installed or not on PATH.");
  const probe = JSON.parse(pr.output || "{}") as { format?: { duration?: string }; streams?: { codec_name?: string; codec_type?: string; width?: number; height?: number }[] };
  const video = probe.streams?.find((s) => s.codec_type === "video");
  const audio = probe.streams?.find((s) => s.codec_type === "audio");
  const bytes = fs.statSync(filePath).size;
  const duration = Number(probe.format?.duration);
  if (!video || !audio || video.width !== 1080 || video.height !== 1920 || bytes < 100_000 || !(duration >= 30 && duration <= 120))
    throw new Error("The rendered film failed verification: expected a 1080×1920 video with narration, 30–120 seconds long.");
  return {
    filePath,
    sha256: createHash("sha256").update(fs.readFileSync(filePath)).digest("hex"),
    bytes,
    durationSeconds: duration,
    width: video.width!,
    height: video.height!,
    audioCodec: audio.codec_name ?? "unknown",
    videoCodec: video.codec_name ?? "unknown",
    stillsPath,
    contactPath,
  };
}
