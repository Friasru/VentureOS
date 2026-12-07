import Link from "next/link";
import { ready, getDb } from "@/server/db";
import * as repo from "@/server/repo";
import { Empty, Flash, When } from "@/components/ui";

export default async function Activity({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await ready();
  const sp = await searchParams;
  const ventures = repo.listVentures(true);
  const vmap = new Map(ventures.map((v) => [v.id, v.name]));
  const types = (getDb().prepare("SELECT DISTINCT entity_type FROM activity_events ORDER BY 1").all() as { entity_type: string }[]).map((r) => r.entity_type);
  const events = repo.listActivity({ q: sp.q || undefined, ventureId: sp.venture || undefined, entityType: sp.type || undefined, limit: 500 });

  const linkFor = (type: string, id: string | null) => {
    if (!id) return null;
    if (type === "task") return `/work/${id}`;
    if (type === "proposal") return `/approvals/${id}`;
    if (type === "venture") return `/ventures/${id}`;
    return null;
  };

  return (
    <div>
      <Flash sp={sp} />
      <div className="page-head">
        <div>
          <h1>Activity</h1>
          <p className="muted">Append-only history of tasks, proposals, approvals, settings, adapters and external action outcomes. Secrets are never logged.</p>
        </div>
      </div>
      <form className="card fields" style={{ marginBottom: 16 }} role="search">
        <div>
          <label htmlFor="q">Search</label>
          <input id="q" name="q" defaultValue={sp.q ?? ""} placeholder="e.g. simulated, approved, blocked" />
        </div>
        <div>
          <label htmlFor="venture">Venture</label>
          <select id="venture" name="venture" defaultValue={sp.venture ?? ""}>
            <option value="">All</option>
            {ventures.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="type">Entity</label>
          <select id="type" name="type" defaultValue={sp.type ?? ""}>
            <option value="">All</option>
            {types.map((t) => <option key={t} value={t}>{t.replace("_", " ")}</option>)}
          </select>
        </div>
        <div className="row"><button type="submit">Search</button><Link className="btn" href="/activity">Clear</Link></div>
      </form>
      <section className="card">
        <p className="small muted">{events.length} event(s), newest first{events.length === 500 ? " (showing the latest 500)" : ""}.</p>
        {events.length === 0 ? (
          <Empty>No events match.</Empty>
        ) : (
          events.map((e) => {
            const href = linkFor(e.entity_type, e.entity_id);
            const details = JSON.parse(e.details) as Record<string, unknown>;
            return (
              <div key={e.id} className="event">
                <span className="small muted"><When iso={e.ts} /></span>
                <div>
                  <div>{href ? <Link href={href}>{e.summary}</Link> : e.summary}</div>
                  <div className="small muted">
                    <span className="mono">{e.event_type}</span> · {e.actor}
                    {e.venture_id && <> · {vmap.get(e.venture_id)}</>}
                  </div>
                  {Object.keys(details).length > 0 && (
                    <details>
                      <summary className="small muted">Details</summary>
                      <pre className="mono small" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(details, null, 2)}</pre>
                    </details>
                  )}
                </div>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
