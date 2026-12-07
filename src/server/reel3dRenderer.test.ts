import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkFilmSpec } from "@/domain/filmSpec";
import { filmStills, finalizeFilmSpec, renderFilm, studioBusy, StudioBusyError, studioConfig, type StudioRunner } from "./reel3dRenderer";
import type { CommandRunner } from "./robloxBuild";

let studio: string;
let work: string;
const prevWork = process.env.VENTUREOS_WORK_DIR;
beforeEach(() => {
  studio = fs.mkdtempSync(path.join(os.tmpdir(), "vos-studio-"));
  fs.mkdirSync(path.join(studio, "pipeline"), { recursive: true });
  fs.writeFileSync(path.join(studio, "pipeline", "reel3d.py"), "");
  const py = path.join(studio, ".venv", process.platform === "win32" ? "Scripts" : "bin");
  fs.mkdirSync(py, { recursive: true });
  fs.writeFileSync(path.join(py, process.platform === "win32" ? "python.exe" : "python"), "");
  work = fs.mkdtempSync(path.join(os.tmpdir(), "vos-work-"));
  process.env.VENTUREOS_WORK_DIR = work;
});
afterEach(() => {
  if (prevWork === undefined) delete process.env.VENTUREOS_WORK_DIR;
  else process.env.VENTUREOS_WORK_DIR = prevWork;
  fs.rmSync(studio, { recursive: true, force: true });
  fs.rmSync(work, { recursive: true, force: true });
});

const shot = (vo: string) => ({ cam: { mode: "fixed", pos: [0, -2, 1.6], look: [0, 0, 1.5] }, vo });
const goodSpec = () => ({
  channel: "last_signal",
  classification: "fiction",
  title: "The Other Key",
  logline: "You find a key that opens a door you never had.",
  set: "apartment",
  cast: { you: { look: { top: "#334" } } },
  shots: Array.from({ length: 10 }, (_, i) => shot(`${i === 0 ? "You find a key." : ""} ${"word ".repeat(13)}`)),
  end: { question: "Would you open it?" },
});
const env = () => ({ VENTUREOS_REEL3D_STUDIO: studio });
const idle: CommandRunner = async () => ({ ok: true, output: "" });

describe("film specs", () => {
  it("accepts an original fiction film of the right length and refuses true stories and bad lengths", () => {
    expect(checkFilmSpec(JSON.stringify(goodSpec())).problems).toEqual([]);
    expect(checkFilmSpec({ ...goodSpec(), classification: "true_dramatized", channel: "on_the_record" }).problems.join(" ")).toMatch(/fiction/);
    expect(checkFilmSpec({ ...goodSpec(), shots: [shot("too short")] }).problems.join(" ")).toMatch(/9–16 shots/);
    expect(checkFilmSpec("{not json").problems).toEqual(["filmSpec is not valid JSON."]);
  });

  it("is finalized with a vos_ id outside the studio's dated folders, today's date and no sources", () => {
    const s = finalizeFilmSpec({ ...goodSpec(), id: "2026-12-01_last_signal_3d9", sources: [] }, "tsk_abc", "2026-11-30", env());
    expect(s).toMatchObject({ id: "vos_tsk_abc", date: "2026-11-30", classification: "fiction" });
    expect(s).not.toHaveProperty("sources");
  });
});

describe("studio renders", () => {
  it("is configured only when the studio folder has reel3d and its Python", () => {
    expect(studioConfig({}).configured).toBe(false);
    expect(studioConfig(env()).configured).toBe(true);
  });

  it("waits while a Night Reel render is running", async () => {
    const busy: CommandRunner = async () => ({ ok: true, output: `python.exe ${studio}\\.venv\\Scripts\\python.exe -m pipeline.run_daily` });
    if (process.platform === "win32") expect(await studioBusy(studio, busy)).toMatch(/rendering/);
    const runner: StudioRunner = async () => ({ ok: true, output: "" });
    if (process.platform === "win32") await expect(filmStills({ ...goodSpec(), id: "vos_t1" }, { env: env(), runner, busyRunner: busy })).rejects.toBeInstanceOf(StudioBusyError);
  });

  it("returns the stills sheet from reel3d's JSON result", async () => {
    const sheet = path.join(studio, "stills_sheet.jpg");
    fs.writeFileSync(sheet, "jpg");
    const seen: string[][] = [];
    const runner: StudioRunner = async (_py, args) => (seen.push(args), { ok: true, output: `[log] reel3d_timeline\n${JSON.stringify({ stills_s: 8.5, sheet }, null, 1)}` });
    expect(await filmStills({ ...goodSpec(), id: "vos_t2" }, { env: env(), runner, busyRunner: idle })).toBe(sheet);
    expect(seen[0]).toEqual(expect.arrayContaining(["-m", "pipeline.reel3d", "--stage", "stills", "--preview"]));
  });

  it("copies the film, contact sheet and stills sheet into VentureOS and verifies the MP4", async () => {
    const filmDir = path.join(studio, "output", "vos", "vos_tsk_x");
    fs.mkdirSync(filmDir, { recursive: true });
    const mp4 = path.join(filmDir, "final.mp4");
    fs.writeFileSync(mp4, Buffer.alloc(200_000, 1));
    fs.writeFileSync(path.join(filmDir, "contact.jpg"), "c");
    fs.writeFileSync(path.join(filmDir, "stills_sheet.jpg"), "s");
    const runner: StudioRunner = async () => ({ ok: true, output: JSON.stringify({ out: mp4, total: 58 }) });
    const probeRunner: CommandRunner = async () => ({ ok: true, output: JSON.stringify({ format: { duration: "58.2" }, streams: [{ codec_type: "video", codec_name: "h264", width: 1080, height: 1920 }, { codec_type: "audio", codec_name: "aac" }] }) });
    const film = await renderFilm("tsk_x", { ...goodSpec(), id: "vos_tsk_x" }, { env: env(), runner, busyRunner: idle, probeRunner });
    expect(film.filePath).toBe(path.join(work, "videos", "tsk_x", "upload-ready.mp4"));
    expect(film.contactPath && fs.existsSync(film.contactPath)).toBe(true);
    expect(film.stillsPath && fs.existsSync(film.stillsPath)).toBe(true);
    expect(film).toMatchObject({ width: 1080, height: 1920, durationSeconds: 58.2 });
  });
});

describe.runIf(process.env.VENTUREOS_REAL_FILM_SMOKE === "1" && !!process.env.VENTUREOS_REEL3D_STUDIO)("real studio render", () => {
  it("renders an owner-approved fiction spec through VentureOS's own code path", async () => {
    const dir = process.env.VENTUREOS_REEL3D_STUDIO!;
    const example = JSON.parse(fs.readFileSync(path.join(dir, "slate3d", "2026-11-12", "2026-11-12_last_signal_3d1.json"), "utf8"));
    const spec = finalizeFilmSpec(example, "tsk_smoke1", "2026-11-30", { VENTUREOS_REEL3D_STUDIO: dir });
    const film = await renderFilm("tsk_smoke1", spec, { env: { VENTUREOS_REEL3D_STUDIO: dir } });
    console.log(JSON.stringify(film));
    expect(film.width).toBe(1080);
  }, 50 * 60_000);
});
