import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { runCommand, workDir, type CommandRunner } from "./robloxBuild";
import { fitVideoText, wrapVideoText, HOOK_LAYOUT, SHOT_LAYOUT } from "@/domain/videoText";

export { fitVideoText, wrapVideoText };

export interface VideoConcept {
  topic: string;
  hook: string;
  script: string;
  storyboard: string[];
  targetPlatform: string;
  caption: string;
}

export interface RenderedVideo {
  filePath: string;
  sha256: string;
  bytes: number;
  durationSeconds: number;
  width: number;
  height: number;
  audioCodec: string;
  videoCodec: string;
}

const MAX_SPOKEN_CHARS = 900;
const WIN_FONTS = ["C:\\Windows\\Fonts\\arial.ttf", "C:\\Windows\\Fonts\\segoeui.ttf"];
const LINUX_FONTS = ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf"];

function srtTime(seconds: number): string {
  const millis = Math.max(0, Math.floor(seconds * 1000));
  const h = Math.floor(millis / 3_600_000);
  const m = Math.floor((millis % 3_600_000) / 60_000);
  const s = Math.floor((millis % 60_000) / 1000);
  const ms = millis % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

export function buildCaptionSrt(script: string, durationSeconds: number): string {
  const chunks: string[] = [];
  for (const sentence of script.match(/[^.!?]+[.!?]?/g) ?? [script]) chunks.push(...wrapVideoText(sentence.trim(), 46));
  const clean = chunks.filter(Boolean);
  const total = clean.reduce((n, part) => n + part.length, 0) || 1;
  let cursor = 0;
  return clean.map((line, index) => {
    const start = cursor;
    cursor += durationSeconds * (line.length / total);
    return `${index + 1}\n${srtTime(start)} --> ${srtTime(cursor)}\n${line}\n`;
  }).join("\n");
}

function textFile(dir: string, name: string, value: string): string {
  fs.writeFileSync(path.join(dir, name), value, "utf8");
  return name;
}

/** A required local tool is missing: a setup blocker, not a content problem. */
export class RenderToolMissingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RenderToolMissingError";
  }
}

async function runChecked(run: CommandRunner, command: string, args: string[], cwd: string, timeoutMs = 120_000): Promise<string> {
  const result = await run(command, args, cwd, timeoutMs);
  if (!result.ok && result.missing) throw new RenderToolMissingError(result.output || `${command} is not installed or not on PATH`);
  if (!result.ok) throw new Error(result.output || `${command} failed`);
  return result.output;
}

function systemFont(): string {
  const candidates = process.platform === "win32" ? WIN_FONTS : LINUX_FONTS;
  const found = candidates.find((font) => fs.existsSync(font));
  if (!found) throw new Error("A TrueType font is required to render the video captions.");
  return found;
}

/** Create a narrated, captioned vertical explainer clip from a validated agent concept. */
export async function renderVerticalVideo(
  taskId: string,
  concept: VideoConcept,
  opts: { runner?: CommandRunner; baseDir?: string; fontPath?: string; audioLibDir?: string | null } = {},
): Promise<RenderedVideo> {
  const run = opts.runner ?? runCommand;
  const base = path.resolve(/*turbopackIgnore: true*/ opts.baseDir ?? path.join(workDir(), "videos"));
  const id = taskId.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!id || id !== taskId) throw new Error("Invalid task id for video output.");
  const dir = path.join(/*turbopackIgnore: true*/ base, id);
  const cleanHook = concept.hook.trim();
  const spokenText = `${/[.!?…]$/.test(cleanHook) ? cleanHook : `${cleanHook}.`} ${concept.script.trim()}`.replace(/\s+/g, " ");
  // About 58 s of speech; checked before speech synthesis so an overlong script fails fast and cheaply.
  if (spokenText.length > MAX_SPOKEN_CHARS)
    throw new Error(`Hook and script are ${spokenText.length} characters; the limit is ${MAX_SPOKEN_CHARS} (about 58 seconds of narration). Shorten the script and retry.`);
  fs.mkdirSync(dir, { recursive: true });
  try {
    const audioLib = opts.audioLibDir === undefined ? path.join(process.cwd(), "assets", "audio") : opts.audioLibDir;
    const result = await renderInto(dir, concept, spokenText, run, opts.fontPath, audioLib);
    // Keep only the deliverables: the MP4 and its captions.
    for (const name of fs.readdirSync(dir)) if (name !== "upload-ready.mp4" && name !== "captions.srt") fs.rmSync(path.join(dir, name), { force: true });
    return result;
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw e;
  }
}

/**
 * Soundtrack layers from the original synthesised library (scripts/audio/synth_library.py): a music bed ducked
 * under the narration and a whoosh on every scene change. Missing files are skipped, so a bare checkout still renders.
 */
export function soundtrackArgs(audioLib: string | null, narrationIndex: number, duration: number, audioDuration: number, cutTimes: number[]): { inputs: string[]; graph: string } {
  const music = audioLib ? path.join(/*turbopackIgnore: true*/ audioLib, "music", "upbeat_120bpm.wav") : "";
  const whoosh = audioLib ? path.join(/*turbopackIgnore: true*/ audioLib, "sfx", "whoosh.wav") : "";
  const inputs: string[] = [];
  const parts: string[] = [`[${narrationIndex}:a]aresample=48000,aformat=channel_layouts=stereo,apad=pad_dur=${(duration - audioDuration).toFixed(3)},atrim=duration=${duration},asplit=2[voice][key]`];
  const mix = ["[voice]"];
  let next = narrationIndex + 1;
  if (music && fs.existsSync(music)) {
    inputs.push("-stream_loop", "-1", "-i", music);
    parts.push(`[${next}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=duration=${duration},volume=-15dB,afade=t=in:d=0.5,afade=t=out:st=${Math.max(duration - 1.5, 0).toFixed(2)}:d=1.5[mraw]`);
    parts.push("[mraw][key]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[music]");
    mix.push("[music]");
    next++;
  } else parts.push("[key]anullsink");
  const cuts = cutTimes.filter((t) => t > 0.2 && t < duration - 0.5);
  if (whoosh && fs.existsSync(whoosh) && cuts.length) {
    inputs.push("-i", whoosh);
    const labels = cuts.map((_, i) => `[w${i}]`);
    parts.push(`[${next}:a]aresample=48000,aformat=channel_layouts=stereo,volume=-12dB,asplit=${cuts.length}${labels.join("")}`);
    cuts.forEach((t, i) => {
      parts.push(`[w${i}]adelay=${Math.round(Math.max(t - 0.35, 0) * 1000)}:all=1[ws${i}]`);
      mix.push(`[ws${i}]`);
    });
  }
  parts.push(`${mix.join("")}amix=inputs=${mix.length}:normalize=0:duration=first,atrim=duration=${duration},loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[aout]`);
  return { inputs, graph: parts.join(";") };
}

async function renderInto(dir: string, concept: VideoConcept, spokenText: string, run: CommandRunner, fontPath?: string, audioLib: string | null = null): Promise<RenderedVideo> {
  const font = fontPath ?? systemFont();
  fs.copyFileSync(font, path.join(dir, "render-font.ttf"));
  const transcriptPath = path.join(dir, "narration.txt");
  const narrationPath = path.join(dir, "narration.wav");
  const outputPath = path.join(dir, "upload-ready.mp4");
  fs.writeFileSync(transcriptPath, spokenText, "utf8");
  const ps = process.env.VENTUREOS_POWERSHELL_PATH || (process.platform === "win32" ? "powershell.exe" : "pwsh");
  const ttsScript = path.join(process.cwd(), "scripts", "render-narration.ps1");
  // Bypass applies to this one process only, so a Restricted or RemoteSigned machine policy cannot block our own script.
  await runChecked(run, ps, ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", ttsScript, "-TextPath", transcriptPath, "-OutputPath", narrationPath], dir, 90_000);

  const ffprobe = process.env.FFPROBE_PATH || "ffprobe";
  const audioProbe = JSON.parse(await runChecked(run, ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "json", narrationPath], dir)) as { format?: { duration?: string } };
  const audioDuration = Number(audioProbe.format?.duration);
  if (!Number.isFinite(audioDuration) || audioDuration < 1 || audioDuration > 58)
    throw new Error(`Narration duration ${Number.isFinite(audioDuration) ? `${audioDuration.toFixed(1)}s` : "unknown"} is outside the supported 1–58 second range. Shorten the script and retry.`);

  const duration = Math.ceil(audioDuration + 2);
  const intro = Math.min(3, duration * 0.12);
  const outro = Math.min(1.8, duration * 0.08);
  const sceneSeconds = (duration - intro - outro) / Math.max(1, concept.storyboard.length);
  const filters = [
    "drawbox=x=0:y=0:w=1080:h=1920:color=0x10152B:t=fill",
    "drawbox=x=0:y=0:w=1080:h=250:color=0x1B2446:t=fill",
    "drawbox=x=0:y=0:w=18:h=1920:color=0xFFCE62:t=fill",
    "drawbox=x='mod(t*220,1280)-150':y=320:w=170:h=16:color=0x68E1FD:t=fill",
  ];
  // expansion=none: agent text is drawn literally ("100%" would otherwise break the render).
  const fontSpec = "fontfile=render-font.ttf:expansion=none";
  const brand = textFile(dir, "brand.txt", "QUICK FIX  /  ORIGINAL HOW-TO");
  filters.push(`drawtext=${fontSpec}:textfile=${brand}:fontcolor=0xAFC4FF:fontsize=36:x=72:y=82`);
  const hookLines = fitVideoText(concept.hook, HOOK_LAYOUT.maxChars, HOOK_LAYOUT.maxLines);
  hookLines.forEach((line, i) => {
    const file = textFile(dir, `hook-${i}.txt`, line);
    filters.push(`drawtext=${fontSpec}:textfile=${file}:fontcolor=white:fontsize=88:x=80:y=${420 + i * 112}:enable='between(t,0,${intro.toFixed(2)})'`);
  });
  const platform = textFile(dir, "platform.txt", concept.targetPlatform.toUpperCase());
  filters.push(`drawtext=${fontSpec}:textfile=${platform}:fontcolor=0xFFCE62:fontsize=30:x=80:y=260`);

  concept.storyboard.forEach((shot, index) => {
    const start = intro + index * sceneSeconds;
    const end = index === concept.storyboard.length - 1 ? duration - outro : start + sceneSeconds;
    const hue = ["0x29405B", "0x35274E", "0x244A4A", "0x4A3540", "0x2C3D5B"][index % 5];
    const enable = `between(t,${start.toFixed(2)},${end.toFixed(2)})`;
    filters.push(`drawbox=x=56:y=390:w=968:h=800:color=${hue}:t=fill:enable='${enable}'`);
    const label = textFile(dir, `shot-${index}-label.txt`, `SHOT ${String(index + 1).padStart(2, "0")} / ${String(concept.storyboard.length).padStart(2, "0")}`);
    filters.push(`drawtext=${fontSpec}:textfile=${label}:fontcolor=0xFFCE62:fontsize=32:x=88:y=440:enable='${enable}'`);
    fitVideoText(shot, SHOT_LAYOUT.maxChars, SHOT_LAYOUT.maxLines).forEach((line, lineNo) => {
      const file = textFile(dir, `shot-${index}-${lineNo}.txt`, line);
      filters.push(`drawtext=${fontSpec}:textfile=${file}:fontcolor=white:fontsize=66:x=88:y=${540 + lineNo * 98}:enable='${enable}'`);
    });
  });
  filters.push(`drawbox=x=72:y=1780:w=936:h=16:color=0x435274:t=fill`);
  filters.push(`drawbox=x=72:y=1780:w='max(1,min(936,936*t/${duration}))':h=16:color=0x68E1FD:t=fill`);
  const captions = buildCaptionSrt(spokenText, audioDuration);
  fs.writeFileSync(path.join(dir, "captions.srt"), captions, "utf8");
  // SRT captions are laid out in libass's small default script canvas, not the
  // 1080×1920 video canvas. Keep the font and bottom margin small in that space
  // so they scale to readable text above the progress bar on a phone.
  filters.push("subtitles=filename=captions.srt:force_style='FontName=Arial,FontSize=11,PrimaryColour=&H00FFFFFF,OutlineColour=&H0010152B,BorderStyle=3,BackColour=&HCC10152B,Outline=1,Shadow=0,MarginV=35'");

  const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
  const cutTimes = concept.storyboard.map((_, index) => intro + index * sceneSeconds);
  const sound = soundtrackArgs(audioLib, 1, duration, audioDuration, cutTimes);
  await runChecked(run, ffmpeg, [
    "-hide_banner", "-loglevel", "error", "-y",
    "-f", "lavfi", "-i", `color=c=0x10152B:s=1080x1920:r=30:d=${duration}`,
    "-i", narrationPath,
    ...sound.inputs,
    "-filter_complex", sound.graph,
    "-map", "0:v:0", "-map", "[aout]",
    "-vf", filters.join(","),
    "-t", String(duration), "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-movflags", "+faststart", outputPath,
  ], dir, 180_000);

  const probe = JSON.parse(await runChecked(run, ffprobe, ["-v", "error", "-show_entries", "format=duration:stream=codec_name,codec_type,width,height", "-of", "json", outputPath], dir)) as {
    format?: { duration?: string };
    streams?: { codec_name?: string; codec_type?: string; width?: number; height?: number }[];
  };
  const video = probe.streams?.find((stream) => stream.codec_type === "video");
  const audio = probe.streams?.find((stream) => stream.codec_type === "audio");
  const stat = fs.statSync(outputPath);
  const outDuration = Number(probe.format?.duration);
  if (!video || video.codec_name !== "h264" || video.width !== 1080 || video.height !== 1920 || !audio || stat.size < 20_000 || !(Math.abs(outDuration - duration) <= 1))
    throw new Error("Rendered file failed verification: expected a non-empty 1080×1920 H.264 video with narration audio at the planned length.");
  const digest = createHash("sha256").update(fs.readFileSync(outputPath)).digest("hex");
  return {
    filePath: outputPath,
    sha256: digest,
    bytes: stat.size,
    durationSeconds: Number(probe.format?.duration ?? duration),
    width: video.width,
    height: video.height,
    audioCodec: audio.codec_name ?? "unknown",
    videoCodec: video.codec_name ?? "unknown",
  };
}
