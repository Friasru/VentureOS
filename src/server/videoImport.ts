// Brings a finished video made outside the in-app renderer (e.g. by the Claude Code video-producer agent) into the
// approval inbox as a YouTube schedule proposal bound to the file's sha256. Nothing is uploaded here: the existing
// YouTube adapter runs only after the operator approves the proposal.
//
// Handoff file: work/videos/<slug>/post*.json
//   { "video": "promo_v5.mp4", "title": "...", "caption": "...", "scheduledFor": "2026-12-06T18:00:00Z",
//     "syntheticMedia": true, "summary": "what the reviewer should know" }
// "video" is resolved inside the handoff file's own folder.
// Requires work/reviews/<slug>/ceo_review.json with verdict "PASS" and the video's sha256 (CEO reviewer agent).
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { getDb, newId } from "./db";
import { nowIso } from "./clock";
import { logEvent } from "./activity";
import * as repo from "./repo";
import { workDir } from "./robloxBuild";
import { sha256File } from "@/adapters/roblox";
import { actionHash } from "@/domain/rules";
import { actionPayloads } from "@/agents/schemas";

export interface VideoProbe {
  durationSeconds: number;
  width: number;
  height: number;
  videoCodec: string;
  audioCodec: string;
}
export type ProbeFn = (file: string) => Promise<VideoProbe>;

const run = promisify(execFile);

export const ffprobeVideo: ProbeFn = async (file) => {
  const { stdout } = await run(process.env.FFPROBE_PATH || "ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_name,codec_type,width,height", "-of", "json", file]);
  const j = JSON.parse(stdout) as { format?: { duration?: string }; streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number }[] };
  const v = j.streams?.find((s) => s.codec_type === "video");
  const a = j.streams?.find((s) => s.codec_type === "audio");
  return { durationSeconds: Number(j.format?.duration ?? 0), width: v?.width ?? 0, height: v?.height ?? 0, videoCodec: v?.codec_name ?? "", audioCodec: a?.codec_name ?? "" };
};

const MAX_SHORT_SECONDS = 180;

/** Imports every new post*.json handoff under work/videos. Returns how many proposals were created; throws on an invalid handoff. */
export async function importFinishedVideos(dir = path.join(workDir(), "videos"), probe: ProbeFn = ffprobeVideo, now = Date.now()): Promise<number> {
  if (!fs.existsSync(dir)) return 0;
  const root = path.resolve(dir);
  let created = 0;
  for (const slug of fs.readdirSync(root)) {
    const folder = path.join(root, slug);
    if (!fs.statSync(folder).isDirectory()) continue;
    for (const name of fs.readdirSync(folder).filter((n) => /^post.*\.json$/.test(n))) {
      if (await importOne(path.join(folder, name), root, probe, now)) created++;
    }
  }
  return created;
}

async function importOne(handoff: string, root: string, probe: ProbeFn, now: number): Promise<boolean> {
  const where = path.relative(root, handoff);
  const spec = JSON.parse(fs.readFileSync(handoff, "utf8")) as Record<string, unknown>;
  const file = path.resolve(path.dirname(handoff), String(spec.video ?? ""));
  const rel = path.relative(root, file);
  // The media route only serves files under work/videos, so the approval page could not show anything else.
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel) || !file.endsWith(".mp4") || !fs.existsSync(file)) throw new Error(`${where}: "video" must be an existing .mp4 inside work/videos.`);
  const sha256 = sha256File(file);
  if (getDb().prepare("SELECT 1 FROM media_assets WHERE sha256 = ?").get(sha256)) return false; // already imported
  // Owner rule (2026-12-05): only work the CEO reviewer passed reaches Approvals, and only the exact file it reviewed.
  const reviewFile = path.join(path.dirname(root), "reviews", path.basename(path.dirname(handoff)), "ceo_review.json");
  const review = fs.existsSync(reviewFile) ? (JSON.parse(fs.readFileSync(reviewFile, "utf8")) as { verdict?: unknown; sha256?: unknown }) : null;
  if (review?.verdict !== "PASS" || review.sha256 !== sha256)
    throw new Error(`${where}: no CEO review PASS for this exact video (expected ${path.relative(path.dirname(root), reviewFile)} with verdict PASS and sha256 ${sha256.slice(0, 12)}...).`);

  const payload = actionPayloads.schedule_post.parse({ platform: "youtube", scheduledFor: spec.scheduledFor, videoTitle: spec.title, caption: spec.caption });
  if (Array.from(payload.videoTitle).length > 100) throw new Error(`${where}: YouTube titles must be 100 characters or fewer.`);
  if (Date.parse(payload.scheduledFor) <= now) throw new Error(`${where}: scheduledFor is in the past.`);
  const p = await probe(file);
  if (p.width !== 1080 || p.height !== 1920 || !p.audioCodec || !p.videoCodec || !(p.durationSeconds > 0) || p.durationSeconds > MAX_SHORT_SECONDS)
    throw new Error(`${where}: expected a 1080x1920 Short with audio, at most ${MAX_SHORT_SECONDS} s; got ${p.width}x${p.height}, ${p.durationSeconds.toFixed(1)} s, audio "${p.audioCodec}".`);

  const db = getDb();
  const venture = db.prepare("SELECT id FROM ventures WHERE kind = 'video' AND status != 'archived' ORDER BY created_at LIMIT 1").get() as { id: string } | undefined;
  const role = venture && (db.prepare("SELECT id FROM agent_roles WHERE venture_id = ? AND role_key = 'concept_writer'").get(venture.id) as { id: string } | undefined);
  if (!venture || !role) throw new Error("No video venture with a concept writer exists to own this post.");

  const synthetic = spec.syntheticMedia === true;
  const fullPayload: Record<string, unknown> = { ...payload, mediaSha256: sha256, ...(synthetic ? { syntheticMedia: true } : {}) };
  const title = `Schedule "${payload.videoTitle}" on youtube`;
  const scope = `One private YouTube upload that publishes at ${payload.scheduledFor}. Imported finished video ${where}. Bound to video ${sha256.slice(0, 12)}.${synthetic ? " Disclosed as altered or synthetic content." : ""}`;
  const summary = typeof spec.summary === "string" && spec.summary.trim() ? spec.summary.trim() : "Finished video imported for approval.";
  const settings = repo.getSettings();
  const [taskId, artifactId, mediaId, proposalId] = [newId("tsk"), newId("art"), newId("med"), newId("prp")];
  const hash = actionHash({ proposalId, ventureId: venture.id, actionType: "schedule_post", expectedCostMinor: 0, currency: settings.currency, payload: fullPayload });
  db.transaction(() => {
    const t = nowIso();
    // provider_kind 'demo' = no API cost; the column only allows demo|anthropic.
    db.prepare(
      `INSERT INTO tasks (id, venture_id, agent_role_id, task_type, brief, status, provider, provider_kind, created_at, started_at, finished_at)
       VALUES (?, ?, ?, 'concept_writer', ?, 'awaiting_review', 'video_import', 'demo', ?, ?, ?)`,
    ).run(taskId, venture.id, role.id, `Imported finished video: ${payload.videoTitle}`, t, t, t);
    db.prepare(
      `INSERT INTO artifacts (id, task_id, venture_id, kind, title, content, valid, provenance, created_at)
       VALUES (?, ?, ?, 'draft', ?, ?, 1, 'live', ?)`,
    ).run(artifactId, taskId, venture.id, payload.videoTitle, JSON.stringify({ summary, body: { handoff: where, caption: payload.caption } }), t);
    db.prepare(
      `INSERT INTO media_assets (id, task_id, artifact_id, venture_id, file_path, sha256, mime_type, byte_size, duration_seconds, width, height, audio_codec, video_codec, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'video/mp4', ?, ?, ?, ?, ?, ?, ?)`,
    ).run(mediaId, taskId, artifactId, venture.id, file, sha256, fs.statSync(file).size, p.durationSeconds, p.width, p.height, p.audioCodec, p.videoCodec, t);
    db.prepare(
      `INSERT INTO proposals (id, venture_id, agent_role_id, task_id, artifact_id, action_type, title, scope, payload, payload_hash, expected_cost_minor, currency, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'schedule_post', ?, ?, ?, ?, 0, ?, 'pending', ?, ?)`,
    ).run(proposalId, venture.id, role.id, taskId, artifactId, title, scope, JSON.stringify(fullPayload), hash, settings.currency, t, t);
    logEvent(db, { actor: "Video import", ventureId: venture.id, entityType: "proposal", entityId: proposalId, eventType: "proposal_created", summary: `Approval requested: ${title}`, details: { handoff: where, sha256 } });
  })();
  return true;
}
