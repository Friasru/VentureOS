import { ready, getDb } from "@/server/db";
import { companySchedulerActive } from "@/server/companyScheduler";

export const runtime = "nodejs";

export async function GET() {
  try {
    await ready();
    getDb().prepare("SELECT 1").get();
    const worker = companySchedulerActive();
    return Response.json(
      { status: worker ? "ok" : "worker-not-running", scheduler: worker ? "running" : "stopped" },
      { status: worker ? 200 : 503, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json({ status: "not-ready" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
