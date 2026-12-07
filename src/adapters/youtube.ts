// Live YouTube upload for an approved `schedule_post` on platform "youtube".
// It uploads the exact approved MP4 (checked against the approval's mediaSha256) as a private video with
// publishAt = the approved time, so YouTube publishes it then. Credentials come only from environment variables.
import fs from "node:fs";
import { createHash } from "node:crypto";
import type { ActionRequest, ExternalActionAdapter } from "./index";

type FetchLike = typeof fetch;
type YouTubeEnv = { YOUTUBE_CLIENT_ID?: string; YOUTUBE_CLIENT_SECRET?: string; YOUTUBE_REFRESH_TOKEN?: string; YOUTUBE_CATEGORY_ID?: string };

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const UPLOAD_URL = "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status";
const VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos";
const CHANNELS_URL = "https://www.googleapis.com/youtube/v3/channels";
/** Upload plus read-back of our own private videos for the outcome check. */
export const YOUTUBE_SCOPES = ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"];

export class YouTubeUploadError extends Error {
  constructor(message: string, public outcomeUnknown: boolean) {
    super(message);
    this.name = "YouTubeUploadError";
  }
}

export function youtubeConfig(env: YouTubeEnv = process.env as YouTubeEnv) {
  const clientId = env.YOUTUBE_CLIENT_ID?.trim() || null;
  const clientSecret = env.YOUTUBE_CLIENT_SECRET?.trim() || null;
  const refreshToken = env.YOUTUBE_REFRESH_TOKEN?.trim() || null;
  const category = env.YOUTUBE_CATEGORY_ID?.trim();
  return {
    clientId,
    clientSecret,
    refreshToken,
    // 26 = Howto & Style, which fits short how-to videos; override with YOUTUBE_CATEGORY_ID.
    categoryId: category && /^\d{1,3}$/.test(category) ? category : "26",
    configured: Boolean(clientId && clientSecret && refreshToken),
    problem: !clientId || !clientSecret
      ? "Set YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET (a Google OAuth desktop client) in .env.local."
      : !refreshToken
        ? "Run `npm run youtube:auth` once to sign in to your channel; it stores YOUTUBE_REFRESH_TOKEN in .env.local."
        : null,
  };
}

/** Exchange the refresh token for a short-lived access token. Never returns or logs the secrets. */
export async function youtubeAccessToken(config: ReturnType<typeof youtubeConfig>, fetchImpl: FetchLike = fetch): Promise<string> {
  if (!config.configured) throw new YouTubeUploadError(config.problem ?? "YouTube is not configured.", false);
  let res: Response;
  try {
    res = await fetchImpl(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: config.clientId!, client_secret: config.clientSecret!, refresh_token: config.refreshToken!, grant_type: "refresh_token" }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new YouTubeUploadError("Could not reach Google to sign in to YouTube.", false);
  }
  if (!res.ok) {
    let code = "";
    try {
      const b = (await res.json()) as { error?: unknown };
      if (typeof b.error === "string") code = ` (${b.error.slice(0, 40)})`;
    } catch {
      /* body not shown */
    }
    throw new YouTubeUploadError(`Google refused the YouTube sign-in${code}. Run \`npm run youtube:auth\` again if access was revoked.`, false);
  }
  const b = (await res.json()) as { access_token?: unknown };
  if (typeof b.access_token !== "string") throw new YouTubeUploadError("Google returned no YouTube access token.", false);
  return b.access_token;
}

interface ApprovedUpload {
  synthetic: boolean;
  title: string;
  description: string;
  publishAt: string;
  mediaSha256: string;
  file: string;
}

const noAngles = (s: string) => s.replace(/[<>]/g, "");

function validateUpload(req: ActionRequest, now = Date.now()): ApprovedUpload {
  if (req.actionType !== "schedule_post") throw new Error("The YouTube adapter only schedules approved posts.");
  const { platform, videoTitle, caption, scheduledFor, mediaSha256 } = req.payload;
  if (platform !== "youtube") throw new Error("This approval is not for YouTube.");
  if (req.payload.pipelineTest === true)
    throw new Error("This is a pipeline test (the demo agent re-used the studio's example film). It can never be uploaded; make a real film with the paid agent.");
  if (typeof mediaSha256 !== "string" || !/^[a-f0-9]{64}$/.test(mediaSha256))
    throw new Error("This approval is not bound to a rendered video, so there is nothing to upload. Run the concept again so the video is rendered and approve the new proposal.");
  if (!req.artifactPath || !fs.existsSync(req.artifactPath)) throw new Error("The approved video file is missing. Render it again and approve the new proposal.");
  if (createHash("sha256").update(fs.readFileSync(req.artifactPath)).digest("hex") !== mediaSha256)
    throw new Error("The video file changed after approval. Approve the new version.");
  if (typeof videoTitle !== "string" || !videoTitle.trim()) throw new Error("The approved post has no video title.");
  if (typeof caption !== "string") throw new Error("The approved post has no description.");
  if (typeof scheduledFor !== "string" || Number.isNaN(Date.parse(scheduledFor))) throw new Error("The approved post has no valid publish time.");
  if (Date.parse(scheduledFor) <= now) throw new Error("The approved publish time has passed. Approve a new time.");
  const title = noAngles(videoTitle.trim());
  if (Array.from(title).length > 100) throw new Error("YouTube titles must be 100 characters or fewer.");
  const description = noAngles(caption);
  if (Buffer.byteLength(description, "utf8") > 5000) throw new Error("YouTube descriptions must be 5000 bytes or fewer.");
  return { synthetic: req.payload.syntheticMedia === true, title, description, publishAt: new Date(scheduledFor).toISOString(), mediaSha256, file: req.artifactPath };
}

export function createYouTubeUploadAdapter(env: YouTubeEnv = process.env as YouTubeEnv, fetchImpl: FetchLike = fetch): ExternalActionAdapter {
  const config = youtubeConfig(env);
  let token: string | null = null;
  return {
    key: "youtube_upload",
    name: "YouTube upload",
    mode: "live",
    connected: config.configured,
    actionTypes: ["schedule_post"],
    validate: (req) => {
      validateUpload(req);
    },
    // Sign in before the approval is reserved, so a revoked or expired sign-in does not use it up.
    async preflight() {
      token = await youtubeAccessToken(config, fetchImpl);
    },
    async perform(req: ActionRequest) {
      const u = validateUpload(req);
      token ??= await youtubeAccessToken(config, fetchImpl);
      const bytes = fs.readFileSync(u.file);
      const metadata = {
        snippet: { title: u.title, description: u.description, categoryId: config.categoryId },
        // Private until publishAt; YouTube then publishes it. Made-for-kids is declared false (general how-to audience).
        // AI-generated films are disclosed as altered/synthetic content.
        status: { privacyStatus: "private", publishAt: u.publishAt, selfDeclaredMadeForKids: false, ...(u.synthetic ? { containsSyntheticMedia: true } : {}) },
      };

      let session: Response;
      try {
        session = await fetchImpl(UPLOAD_URL, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json; charset=UTF-8",
            "X-Upload-Content-Length": String(bytes.length),
            "X-Upload-Content-Type": "video/mp4",
          },
          body: JSON.stringify(metadata),
          signal: AbortSignal.timeout(30_000),
        });
      } catch {
        // No upload session exists yet, so nothing was created.
        throw new YouTubeUploadError("YouTube did not respond when starting the upload; nothing was uploaded.", false);
      }
      const location = session.headers.get("location");
      if (!session.ok || !location) throw new YouTubeUploadError(`YouTube refused to start the upload (HTTP ${session.status}); nothing was uploaded.`, false);

      let done: Response;
      try {
        done = await fetchImpl(location, {
          method: "PUT",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "video/mp4", "Content-Length": String(bytes.length) },
          body: bytes,
          signal: AbortSignal.timeout(10 * 60_000),
        });
      } catch {
        throw new YouTubeUploadError("The connection dropped during the upload. YouTube may or may not have the video; check YouTube Studio before approving again.", true);
      }
      if (!done.ok) throw new YouTubeUploadError(`YouTube rejected the upload (HTTP ${done.status}).`, done.status >= 500);
      let id: string | null = null;
      try {
        const b = (await done.json()) as { id?: unknown };
        if (typeof b.id === "string") id = b.id;
      } catch {
        /* no body */
      }
      return {
        mode: "live" as const,
        externalRef: id,
        message: `Uploaded "${u.title}" to YouTube as a private video${id ? ` (video ID ${id})` : ""}, scheduled to publish at ${u.publishAt} (category ${config.categoryId}, declared not made for kids). File ${u.mediaSha256.slice(0, 12)}. Check that it went public after that time.`,
      };
    },
  };
}

export interface YouTubeVideoState {
  id: string;
  title: string;
  privacyStatus: string | null;
  publishAt: string | null;
  uploadStatus: string | null;
}

/** Read-only: our uploaded video's title and schedule (needs youtube.readonly). */
export async function getYouTubeVideo(id: string, env: YouTubeEnv = process.env as YouTubeEnv, fetchImpl: FetchLike = fetch): Promise<{ ok: true; video: YouTubeVideoState | null } | { ok: false; detail: string }> {
  try {
    const token = await youtubeAccessToken(youtubeConfig(env), fetchImpl);
    const res = await fetchImpl(`${VIDEOS_URL}?${new URLSearchParams({ part: "snippet,status", id })}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return { ok: false, detail: `HTTP ${res.status}` };
    const b = (await res.json()) as { items?: { id?: string; snippet?: { title?: string }; status?: { privacyStatus?: string; publishAt?: string; uploadStatus?: string } }[] };
    const v = b.items?.[0];
    return {
      ok: true,
      video: v
        ? { id: v.id ?? id, title: v.snippet?.title ?? "", privacyStatus: v.status?.privacyStatus ?? null, publishAt: v.status?.publishAt ?? null, uploadStatus: v.status?.uploadStatus ?? null }
        : null,
    };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : "request failed" };
  }
}

/** Read-only connection check: sign in, then read the channel this token belongs to. */
export async function checkYouTubeChannel(env: YouTubeEnv = process.env as YouTubeEnv, fetchImpl: FetchLike = fetch): Promise<{ ok: boolean; message: string }> {
  const config = youtubeConfig(env);
  if (!config.configured) return { ok: false, message: config.problem ?? "Not configured." };
  try {
    const token = await youtubeAccessToken(config, fetchImpl);
    const res = await fetchImpl(`${CHANNELS_URL}?part=snippet&mine=true`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return { ok: false, message: `Signed in, but the channel could not be read (HTTP ${res.status}).` };
    const b = (await res.json()) as { items?: { snippet?: { title?: string } }[] };
    const name = b.items?.[0]?.snippet?.title;
    return name ? { ok: true, message: `Signed in to channel "${name}". Uploads are proven only by an approved post.` } : { ok: false, message: "Signed in, but this Google account has no YouTube channel." };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Check failed." };
  }
}
