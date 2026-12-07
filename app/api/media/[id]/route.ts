import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { ready } from "@/server/db";
import * as repo from "@/server/repo";
import { workDir } from "@/server/robloxBuild";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await params;
  const asset = repo.getMediaAsset(id);
  if (!asset) return new Response("Not found", { status: 404 });

  const mediaRoot = path.resolve(workDir(), "videos");
  // ?file=stills|contact serves the film's review images (one frame per shot / the studio contact sheet).
  const which = new URL(request.url).searchParams.get("file");
  const imagePath = which === "stills" ? asset.stills_path : which === "contact" ? asset.contact_path : null;
  if (which && !imagePath) return new Response("Not found", { status: 404 });
  const filePath = path.resolve(imagePath ?? asset.file_path);
  const relative = path.relative(mediaRoot, filePath);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return new Response("Not found", { status: 404 });
  const info = await fs.stat(filePath).catch(() => null);
  if (!info?.isFile()) return new Response("Not found", { status: 404 });

  if (imagePath) {
    const img = await fs.readFile(filePath);
    return new Response(new Uint8Array(img), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Length": String(img.length) } });
  }
  const headers = new Headers({
    "Content-Type": asset.mime_type,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "Content-Disposition": `inline; filename="VentureOS-${id}.mp4"`,
  });
  const range = request.headers.get("range");
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${info.size}` } });
    const start = match[1] ? Number(match[1]) : Math.max(0, info.size - Number(match[2]));
    const end = match[2] && match[1] ? Math.min(info.size - 1, Number(match[2])) : info.size - 1;
    if (start > end || start >= info.size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${info.size}` } });
    headers.set("Content-Length", String(end - start + 1));
    headers.set("Content-Range", `bytes ${start}-${end}/${info.size}`);
    const body = Readable.toWeb(createReadStream(filePath, { start, end })) as ReadableStream<Uint8Array>;
    return new Response(body, { status: 206, headers });
  }

  headers.set("Content-Length", String(info.size));
  const body = Readable.toWeb(createReadStream(filePath)) as ReadableStream<Uint8Array>;
  return new Response(body, { headers });
}
