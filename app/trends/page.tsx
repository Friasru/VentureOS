import Link from "next/link";
import { ready } from "@/server/db";
import * as repo from "@/server/repo";
import { Empty, Flash, Fresh, Pill, When } from "@/components/ui";
import { convertTrendAction, importBriefsAction, importTrendsAction, trendStatusAction } from "@/server/actions";

export default async function Trends({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await ready();
  const sp = await searchParams;
  const trends = repo.listTrends({ q: sp.q || undefined, kind: sp.kind || undefined, status: sp.status || undefined, confidence: sp.confidence || undefined });
  const ventures = repo.listVentures();
  const liveConfigured = Boolean(process.env.YOUTUBE_API_KEY?.trim());
  const source = repo.listIntegrations().find((i) => i.key === (liveConfigured ? "youtube_trends" : "demo_trends"));

  const statusButton = (id: string, status: "saved" | "dismissed" | "new", label: string) => (
    <form action={trendStatusAction}>
      <input type="hidden" name="trendId" value={id} />
      <input type="hidden" name="status" value={status} />
      <button type="submit">{label}</button>
    </form>
  );

  return (
    <div>
      <Flash sp={sp} />
      <div className="page-head">
        <div>
          <h1>Trends &amp; ideas</h1>
          <p className="muted">
            Trend items are hypotheses, not guaranteed opportunities. Confidence is an estimate of evidence quality, not a prediction.
          </p>
          <p className="small muted">
            Source: {source?.name} <Pill value={source?.status ?? "not_connected"} /> · last import <When iso={source?.last_checked_at ?? null} />
            {source?.check_message && <span> · {source.check_message}</span>}
          </p>
        </div>
        <form action={importTrendsAction}>
          <button type="submit">{liveConfigured ? "Refresh YouTube popularity chart" : "Import demo trend examples"}</button>
        </form>
        <form action={importBriefsAction}>
          <button type="submit">Import Exa research briefs</button>
        </form>
      </div>

      <form className="card fields" style={{ marginBottom: 16 }} role="search">
        <div>
          <label htmlFor="q">Search</label>
          <input id="q" name="q" defaultValue={sp.q ?? ""} placeholder="topic, source, interpretation" />
        </div>
        <div>
          <label htmlFor="kind">Venture type</label>
          <select id="kind" name="kind" defaultValue={sp.kind ?? ""}>
            <option value="">All</option>
            <option value="video">Video</option>
            <option value="roblox">Roblox</option>
            <option value="shop">Shop</option>
          </select>
        </div>
        <div>
          <label htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue={sp.status ?? ""}>
            <option value="">All except dismissed</option>
            <option value="new">New</option>
            <option value="saved">Saved</option>
            <option value="converted">Converted</option>
            <option value="dismissed">Dismissed</option>
          </select>
        </div>
        <div>
          <label htmlFor="confidence">Confidence</label>
          <select id="confidence" name="confidence" defaultValue={sp.confidence ?? ""}>
            <option value="">All</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </div>
        <div className="row"><button type="submit">Apply</button><Link className="btn" href="/trends">Clear</Link></div>
      </form>

      {trends.length === 0 ? (
        <Empty>No trend items match. Try clearing filters or importing from the demo source.</Empty>
      ) : (
        <div className="grid g2">
          {trends.map((t) => {
            const matching = ventures.filter((v) => v.kind === t.venture_kind);
            return (
              <article key={t.id} className="card">
                <div className="row between">
                  <strong>{t.topic}</strong>
                  <span className="row"><Pill value={t.status} /><Fresh iso={t.observed_at} /></span>
                </div>
                <div style={{ marginTop: 8 }}>
                  <div className="sourced-label">Sourced</div>
                  <dl className="data small">
                    <dt>source</dt>
                    <dd>{t.source_url ? <a href={t.source_url} rel="noopener noreferrer" target="_blank">{t.source_name}</a> : t.source_name} <Pill value="demo" label={t.provenance === "demo" ? "Demo seed" : "Live"} /></dd>
                    <dt>observed</dt><dd><When iso={t.observed_at} /></dd>
                    <dt>imported</dt><dd><When iso={t.imported_at} /></dd>
                    <dt>venture type</dt><dd>{t.venture_kind}</dd>
                  </dl>
                </div>
                <div className="interp" style={{ marginTop: 10 }}>
                  <div className="interp-label">Agent interpretation — not a sourced fact</div>
                  <p className="small"><strong>Fit:</strong> {t.venture_fit}</p>
                  <p className="small"><strong>Reading:</strong> {t.interpretation}</p>
                  <p className="small"><strong>Suggested experiment:</strong> {t.suggested_experiment}</p>
                  <p className="small"><strong>Risks:</strong> {t.risks}</p>
                  <p className="small">
                    <strong>Confidence (estimate):</strong> <Pill value={t.confidence === "high" ? "ok" : t.confidence === "medium" ? "pending" : "muted"} label={t.confidence} /> {t.confidence_note}
                  </p>
                </div>
                {t.status === "converted" ? (
                  <p className="small" style={{ marginTop: 8 }}>Converted into a project{t.project_id && (() => {
                    const p = repo.getProject(t.project_id!);
                    return p ? <> — <Link href={`/ventures/${p.venture_id}`}>{p.name}</Link></> : null;
                  })()}.</p>
                ) : (
                  <div style={{ marginTop: 10 }}>
                    <div className="row">
                      {t.status !== "saved" && statusButton(t.id, "saved", "Save")}
                      {t.status !== "dismissed" ? statusButton(t.id, "dismissed", "Dismiss") : statusButton(t.id, "new", "Restore")}
                    </div>
                    {matching.length === 0 ? (
                      <p className="small muted" style={{ marginTop: 8 }}>No active {t.venture_kind} venture to convert into.</p>
                    ) : (
                      <form action={convertTrendAction} className="row" style={{ marginTop: 8 }}>
                        <input type="hidden" name="trendId" value={t.id} />
                        <label htmlFor={`v-${t.id}`} className="sr-only">Venture</label>
                        <select id={`v-${t.id}`} name="ventureId" style={{ width: "auto" }} required>
                          {matching.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                        </select>
                        <label htmlFor={`n-${t.id}`} className="sr-only">Project name</label>
                        <input id={`n-${t.id}`} name="name" placeholder="Project name (optional)" maxLength={80} style={{ flex: 1, minWidth: 140 }} />
                        <button type="submit">Turn into project</button>
                      </form>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
