import Link from "next/link";
import { ready } from "@/server/db";
import { getDb } from "@/server/db";
import * as repo from "@/server/repo";
import { monthSummary } from "@/server/views";
import { FinancialPanel } from "@/components/FinancialPanel";
import { Empty, Flash, Money, Prov, When } from "@/components/ui";
import { addEntryAction } from "@/server/actions";
import { ENTRY_TYPES, ENTRY_TYPE_LABELS } from "@/domain/finance";

export default async function Performance({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await ready();
  const sp = await searchParams;
  const s = repo.getSettings();
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : s.reporting_month;
  const f = { month, ventureId: sp.venture || undefined, projectId: sp.project || undefined, platform: sp.platform || undefined };
  const ventures = repo.listVentures(true);
  const vmap = new Map(ventures.map((v) => [v.id, v.name]));
  const projects = repo.listProjects();
  const pmap = new Map(projects.map((p) => [p.id, p.name]));
  const platforms = (getDb().prepare("SELECT platform FROM financial_entries WHERE platform IS NOT NULL UNION SELECT platform FROM metric_snapshots ORDER BY 1").all() as { platform: string }[]).map((r) => r.platform);
  const entries = repo.listEntries(f);
  const metrics = repo.listMetrics(f);
  const summary = monthSummary(f);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <Flash sp={sp} />
      <div className="page-head">
        <div>
          <h1>Performance</h1>
          <p className="muted">Financial entries and platform metrics, with source and provenance. Metrics appear only where data was recorded.</p>
        </div>
      </div>
      <form className="card fields" style={{ marginBottom: 16 }}>
        <div>
          <label htmlFor="month">Month</label>
          <input id="month" name="month" type="month" defaultValue={month} />
        </div>
        <div>
          <label htmlFor="venture">Venture</label>
          <select id="venture" name="venture" defaultValue={sp.venture ?? ""}>
            <option value="">All</option>
            {ventures.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="project">Project</label>
          <select id="project" name="project" defaultValue={sp.project ?? ""}>
            <option value="">All</option>
            {projects.filter((p) => !sp.venture || p.venture_id === sp.venture).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="platform">Platform</label>
          <select id="platform" name="platform" defaultValue={sp.platform ?? ""}>
            <option value="">All</option>
            {platforms.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div className="row"><button type="submit">Apply</button><Link className="btn" href="/performance">Reset</Link></div>
      </form>

      <div className="grid g-main">
        <section className="card">
          <h2>Financial summary</h2>
          <FinancialPanel s={summary} period={month} targetMinor={f.ventureId || f.projectId || f.platform ? undefined : s.monthly_target_minor} />
          {(f.platform || f.projectId) && <p className="small muted" style={{ marginTop: 6 }}>Filtered view: entries without a matching platform/project are excluded.</p>}
        </section>
        <form action={addEntryAction} className="card">
          <h2>Record a financial entry</h2>
          <div className="field">
            <label htmlFor="e-venture">Venture</label>
            <select id="e-venture" name="ventureId" required defaultValue={sp.venture ?? ""}>
              <option value="" disabled>Choose…</option>
              {repo.listVentures().map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>
          <div className="fields">
            <div>
              <label htmlFor="e-type">Type</label>
              <select id="e-type" name="type" required>
                {ENTRY_TYPES.map((t) => <option key={t} value={t}>{ENTRY_TYPE_LABELS[t]}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="e-amount">Amount ({s.currency})</label>
              <input id="e-amount" name="amount" inputMode="decimal" placeholder="blank = unknown" />
            </div>
            <div>
              <label htmlFor="e-date">Date</label>
              <input id="e-date" name="entryDate" type="date" required defaultValue={today} />
            </div>
            <div>
              <label htmlFor="e-prov">Provenance</label>
              <select id="e-prov" name="provenance" required>
                <option value="actual">Actual</option>
                <option value="estimated">Estimated</option>
              </select>
            </div>
            <div>
              <label htmlFor="e-project">Project (optional)</label>
              <select id="e-project" name="projectId" defaultValue="">
                <option value="">None</option>
                {projects.filter((p) => p.status !== "archived").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="e-platform">Platform (optional)</label>
              <input id="e-platform" name="platform" maxLength={40} />
            </div>
          </div>
          <div className="field" style={{ marginTop: 12 }}>
            <label htmlFor="e-desc">Description</label>
            <input id="e-desc" name="description" required minLength={3} maxLength={200} />
          </div>
          <div className="field">
            <label htmlFor="e-source">Source</label>
            <input id="e-source" name="source" required minLength={2} maxLength={100} placeholder="e.g. payout statement, invoice" />
          </div>
          <button type="submit" className="primary">Record entry</button>
          <p className="small muted" style={{ marginTop: 6 }}>Leave amount blank if unknown; it will show as Unknown and net profit as Incomplete data.</p>
        </form>
      </div>

      <section className="card table-wrap" style={{ marginTop: 16 }}>
        <h2>Entries — {month}</h2>
        {entries.length === 0 ? (
          <Empty>No financial entries for this filter.</Empty>
        ) : (
          <table>
            <thead><tr><th>Date</th><th>Venture / project</th><th>Platform</th><th>Type</th><th className="num">Amount</th><th>Provenance</th><th>Source</th></tr></thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="small">{e.entry_date}</td>
                  <td className="small">{vmap.get(e.venture_id)}{e.project_id && <div className="muted">{pmap.get(e.project_id)}</div>}</td>
                  <td className="small">{e.platform ?? "—"}</td>
                  <td className="small">{ENTRY_TYPE_LABELS[e.type]}<div className="muted">{e.description}</div></td>
                  <td className="num"><Money minor={e.amount_minor} currency={e.currency} /></td>
                  <td><Prov p={e.provenance} /></td>
                  <td className="small">{e.source}<div className="muted">recorded <When iso={e.created_at} /></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card table-wrap" style={{ marginTop: 16 }}>
        <h2>Platform metrics — {month}</h2>
        {metrics.length === 0 ? (
          <Empty>No metrics recorded for this filter. No analytics integration is connected, so nothing is shown rather than estimated.</Empty>
        ) : (
          <table>
            <thead><tr><th>Platform</th><th>Metric</th><th className="num">Value</th><th>Venture / project</th><th>Period</th><th>Provenance</th><th>Source / updated</th></tr></thead>
            <tbody>
              {metrics.map((m) => (
                <tr key={m.id}>
                  <td>{m.platform}</td>
                  <td>{m.metric.replace(/_/g, " ")}</td>
                  <td className="num">{m.value.toLocaleString("en-US")}</td>
                  <td className="small">{vmap.get(m.venture_id)}{m.project_id && <div className="muted">{pmap.get(m.project_id)}</div>}</td>
                  <td className="small">{m.period_start.slice(0, 10)} → {m.period_end.slice(0, 10)}</td>
                  <td><Prov p={m.provenance} /></td>
                  <td className="small">{m.source}<div className="muted"><When iso={m.captured_at} /></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
