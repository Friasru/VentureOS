import Link from "next/link";
import { ready } from "@/server/db";
import * as repo from "@/server/repo";
import { Empty, Flash, Money, Pill, When } from "@/components/ui";
import { ACTION_TYPES } from "@/domain/rules";
import { importVideosAction } from "@/server/actions";

const STATUSES = ["pending", "approved", "executed", "changes_requested", "rejected", "superseded"];

export default async function Approvals({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await ready();
  const sp = await searchParams;
  const ventures = repo.listVentures(true);
  const vmap = new Map(ventures.map((v) => [v.id, v.name]));
  const rmap = new Map(repo.listRoles().map((r) => [r.id, r.name]));
  const proposals = repo.listProposals({ status: sp.status || undefined, ventureId: sp.venture || undefined, actionType: sp.action || undefined });

  return (
    <div>
      <Flash sp={sp} />
      <div className="page-head">
        <div>
          <h1>Approvals</h1>
          <p className="muted">This inbox is for final upload and publish handoffs, plus actions blocked by a missing connection, budget or required review. VentureOS records its own bounded automatic decisions separately.</p>
        </div>
        <form action={importVideosAction}>
          <button type="submit">Import finished videos</button>
        </form>
      </div>
      <form className="card fields" style={{ marginBottom: 16 }}>
        <div>
          <label htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue={sp.status ?? ""}>
            <option value="">All</option>
            {STATUSES.map((x) => <option key={x} value={x}>{x.replace("_", " ")}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="venture">Venture</label>
          <select id="venture" name="venture" defaultValue={sp.venture ?? ""}>
            <option value="">All</option>
            {ventures.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="action">Action type</label>
          <select id="action" name="action" defaultValue={sp.action ?? ""}>
            <option value="">All</option>
            {Object.entries(ACTION_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <div className="row"><button type="submit">Filter</button><Link className="btn" href="/approvals">Clear</Link></div>
      </form>
      <div className="card table-wrap">
        {proposals.length === 0 ? (
          <Empty>No proposals match. Proposals appear here when an agent suggests an external action.</Empty>
        ) : (
          <table>
            <thead><tr><th>Proposed action</th><th>Venture / agent</th><th>Type</th><th className="num">Expected cost</th><th>Status</th><th>Created</th></tr></thead>
            <tbody>
              {proposals.map((p) => (
                <tr key={p.id}>
                  <td><Link href={`/approvals/${p.id}`}>{p.title}</Link></td>
                  <td className="small">{vmap.get(p.venture_id)}<div className="muted">{rmap.get(p.agent_role_id)}</div></td>
                  <td className="small">{ACTION_TYPES[p.action_type as keyof typeof ACTION_TYPES] ?? p.action_type}</td>
                  <td className="num"><Money minor={p.expected_cost_minor} currency={p.currency} /></td>
                  <td><Pill value={p.status} />{p.execution_mode && <> <Pill value={p.execution_mode} /></>}</td>
                  <td className="small"><When iso={p.created_at} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
