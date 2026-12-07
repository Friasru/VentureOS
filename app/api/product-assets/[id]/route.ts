import fs from "node:fs/promises";
import path from "node:path";
import { ready } from "@/server/db";
import * as repo from "@/server/repo";
import { workDir } from "@/server/robloxBuild";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ready();
  const { id } = await params;
  const asset = repo.getProductAsset(id);
  if (!asset) return new Response("Not found", { status: 404 });
  const requested = new URL(request.url).searchParams.get("file");
  if (requested !== "print" && requested !== "preview") return new Response("Not found", { status: 404 });

  const root = path.resolve(workDir(), "product-assets");
  const filePath = path.resolve(requested === "print" ? asset.design_path : asset.preview_path);
  const relative = path.relative(root, filePath);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return new Response("Not found", { status: 404 });

  let body: Buffer;
  try {
    body = await fs.readFile(filePath);
  } catch {
    return new Response("Product asset file is missing", { status: 410 });
  }
  const headers = new Headers({
    "Content-Type": "image/svg+xml; charset=utf-8",
    "Content-Length": String(body.byteLength),
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; style-src 'none'; sandbox",
    "Cache-Control": "private, no-store",
  });
  if (requested === "print") headers.set("Content-Disposition", `attachment; filename="VentureOS-${asset.task_id}-print-art.svg"`);
  return new Response(new Uint8Array(body), { headers });
}
