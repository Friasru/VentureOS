import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CommandRunner } from "./robloxBuild";
import { buildCaptionSrt, fitVideoText, renderVerticalVideo, RenderToolMissingError, soundtrackArgs, wrapVideoText, type VideoConcept } from "./videoRenderer";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const concept: VideoConcept = {
  topic: "Fixing a squeaky hinge",
  hook: "That squeak is a 30-second fix",
  script: "First, check the hinge screws. Add one drop of lubricant. Open and close the door a few times, then wipe away any extra.",
  storyboard: ["Close-up: a squeaky door", "Tighten the loose hinge", "Add one drop of lubricant", "Test the door and wipe clean"],
  targetPlatform: "youtube",
  caption: "A quick, quiet hinge fix.",
};

describe("local short-video rendering", () => {
  it("wraps captions cleanly and produces timed subtitle cues", () => {
    expect(wrapVideoText("one two three four", 8)).toEqual(["one two", "three", "four"]);
    // A word longer than a line is split instead of running off the frame.
    expect(wrapVideoText("see https://example.com/long", 10)).toEqual(["see", "https://ex", "ample.com/", "long"]);
    // Cut text is marked with an ellipsis.
    expect(fitVideoText("one two three four five", 8, 2)).toEqual(["one two", "three…"]);
    const srt = buildCaptionSrt("First sentence. Second sentence!", 4);
    expect(srt).toContain("00:00:00,000 -->");
    expect(srt).toContain("First");
    expect(srt).toContain("Second");
    expect(buildCaptionSrt("A clear hook. Then the first step.", 5).split("\n\n")).toHaveLength(2);
  });

  it("renders, probes, and hashes a vertical narrated MP4 through the media toolchain", async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "ventureos-video-"));
    dirs.push(base);
    const font = path.join(base, "font.ttf");
    fs.writeFileSync(font, "test-font");
    let filter = "";
    const runner: CommandRunner = async (command, args) => {
      const outputPath = args.at(-1)!;
      // Match by tool name so FFMPEG_PATH/FFPROBE_PATH/pwsh overrides do not break the test.
      const cmd = path.basename(command).replace(/\.exe$/i, "").replace(/^pwsh$/, "powershell");
      if (cmd === "powershell") {
        const outputIndex = args.indexOf("-OutputPath");
        fs.writeFileSync(args[outputIndex + 1], Buffer.from("RIFF-wav-test"));
        return { ok: true, output: "" };
      }
      if (cmd === "ffprobe") {
        if (outputPath.endsWith("narration.wav")) return { ok: true, output: JSON.stringify({ format: { duration: "24.2" } }) };
        return { ok: true, output: JSON.stringify({ format: { duration: "27" }, streams: [
          { codec_name: "h264", codec_type: "video", width: 1080, height: 1920 },
          { codec_name: "aac", codec_type: "audio" },
        ] }) };
      }
      if (cmd === "ffmpeg") {
        filter = args[args.indexOf("-vf") + 1];
        fs.writeFileSync(outputPath, Buffer.alloc(25_000, 1));
        return { ok: true, output: "" };
      }
      return { ok: false, output: `unexpected command: ${cmd}` };
    };
    const result = await renderVerticalVideo("task_video_123", concept, { baseDir: base, fontPath: font, runner });
    expect(result).toMatchObject({ width: 1080, height: 1920, audioCodec: "aac", videoCodec: "h264", bytes: 25_000 });
    expect(result.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(fs.existsSync(path.join(base, "task_video_123", "captions.srt"))).toBe(true);
    // Only the deliverables are kept.
    expect(fs.readdirSync(path.join(base, "task_video_123")).sort()).toEqual(["captions.srt", "upload-ready.mp4"]);
    // Agent text is drawn literally ("100%" must not be parsed as an ffmpeg expansion).
    expect(filter).toContain("fontfile=render-font.ttf:expansion=none");
    expect(filter).toContain("shot-3-0.txt");
    expect(filter).toContain("subtitles=filename=captions.srt:force_style='");
    expect(filter).toContain("FontSize=11");
    expect(filter).toContain("MarginV=35");
  });

  it("rejects voice tracks longer than a short-form upload before rendering", async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "ventureos-video-long-"));
    dirs.push(base);
    const font = path.join(base, "font.ttf");
    fs.writeFileSync(font, "test-font");
    const runner: CommandRunner = async (cmd, args) => {
      if (cmd === "powershell.exe") {
        fs.writeFileSync(args[args.indexOf("-OutputPath") + 1], "wav");
        return { ok: true, output: "" };
      }
      return { ok: true, output: JSON.stringify({ format: { duration: "59" } }) };
    };
    await expect(renderVerticalVideo("task_video_456", concept, { baseDir: base, fontPath: font, runner })).rejects.toThrow(/1–58 second range/);
  });

  it.runIf(process.env.VENTUREOS_REAL_VIDEO_SMOKE === "1")("renders a real narrated vertical MP4 with the local FFmpeg and speech tools", async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "ventureos-video-real-"));
    dirs.push(base);
    // "%" must render literally (ffmpeg drawtext would otherwise fail on it).
    const rendered = await renderVerticalVideo("task_video_real_789", { ...concept, hook: `${concept.hook} 100% of the time` }, { baseDir: base });
    expect(fs.readdirSync(path.dirname(rendered.filePath)).sort()).toEqual(["captions.srt", "upload-ready.mp4"]);
    expect(rendered).toMatchObject({ width: 1080, height: 1920, videoCodec: "h264", audioCodec: "aac" });
    expect(fs.statSync(rendered.filePath).size).toBeGreaterThan(20_000);
    const smokeOutput = process.env.VENTUREOS_VIDEO_SMOKE_OUTPUT;
    if (smokeOutput) {
      fs.mkdirSync(path.dirname(smokeOutput), { recursive: true });
      fs.copyFileSync(rendered.filePath, smokeOutput);
    }
  });

  it("reports a missing tool as a setup blocker, not a content failure", async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "ventureos-video-missing-"));
    dirs.push(base);
    const runner: CommandRunner = async (command) => ({ ok: false, output: `${command} is not installed or not on PATH`, missing: true });
    await expect(renderVerticalVideo("task_missing_tool", concept, { baseDir: base, fontPath: __filename, runner })).rejects.toBeInstanceOf(RenderToolMissingError);
    const seen: string[][] = [];
    await renderVerticalVideo("task_policy", concept, { baseDir: base, fontPath: __filename, runner: async (_c, args) => (seen.push(args), { ok: false, output: "x" }) }).catch(() => undefined);
    expect(seen[0]).toEqual(expect.arrayContaining(["-ExecutionPolicy", "Bypass"]));
  });

  it("refuses an overlong script before speech synthesis and leaves no files behind", async () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "ventureos-video-overlong-"));
    dirs.push(base);
    const runner = vi.fn(async () => ({ ok: true, output: "" }));
    await expect(renderVerticalVideo("task_overlong", { ...concept, script: "word ".repeat(400) }, { baseDir: base, fontPath: __filename, runner })).rejects.toThrow(/limit is 900/);
    expect(runner).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(base, "task_overlong"))).toBe(false);
  });
});

describe("soundtrackArgs", () => {
  it("adds a ducked music bed and one whoosh per scene cut when the library exists", () => {
    const lib = fs.mkdtempSync(path.join(os.tmpdir(), "vos-audio-"));
    dirs.push(lib);
    fs.mkdirSync(path.join(lib, "music"));
    fs.mkdirSync(path.join(lib, "sfx"));
    fs.writeFileSync(path.join(lib, "music", "upbeat_120bpm.wav"), "x");
    fs.writeFileSync(path.join(lib, "sfx", "whoosh.wav"), "x");
    const { inputs, graph } = soundtrackArgs(lib, 1, 30, 27, [0, 3, 10, 20, 29.8]);
    expect(inputs.filter((a) => a === "-i")).toHaveLength(2);
    expect(graph).toContain("sidechaincompress");
    expect(graph.match(/adelay=/g)).toHaveLength(3); // cuts at 3, 10, 20; 0 and 29.8 are outside the window
    expect(graph).toContain("amix=inputs=5");
    expect(graph).toContain("[aout]");
  });

  it("falls back to narration only without a library", () => {
    const { inputs, graph } = soundtrackArgs(null, 1, 30, 27, [3, 10]);
    expect(inputs).toEqual([]);
    expect(graph).toContain("[key]anullsink");
    expect(graph).toContain("amix=inputs=1");
  });
});
