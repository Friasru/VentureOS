import Link from "next/link";
import { ready } from "@/server/db";
import * as repo from "@/server/repo";
import { monthSummary, ventureCounts } from "@/server/views";
import { Empty, Flash, Money, Pill, Prov } from "@/components/ui";
import { createVentureAction } from "@/server/actions";
import { ROLES } from "@/agents/roles";

export default async function Ventures({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await ready();
  const sp = await searchParams;
  const s = repo.getSettings();
  const showArchived = sp.archived === "1";
  const ventures = repo.listVentures(showArchived);
  return (
    <div>
      <Flash sp={sp} />
      <div className="page-head">
        <div>
          <h1>Ventures</h1>
          <p className="muted">Each venture has its own agent roles, projects, proposals and history.</p>
        </div>
        <Link href={showArchived ? "/ventures" : "/ventures?archived=1"} className="btn">
          {showArchived ? "Hide archived" : "Show archived"}
        </Link>
      </div>
      <div className="grid g-main">
        <div className="card table-wrap">
          {ventures.length === 0 ? (
            <Empty>No ventures. Create one with the form.</Empty>
          ) : (
            <table>
              <thead>
                <tr><th>Venture</th><th>Status</th><th>Agent roles</th><th className="num">Active projects</th><th className="num">Pending</th><th className="num">Net {s.reporting_month}</th></tr>
              </thead>
              <tbody>
                {ventures.map((v) => {
                  const c = ventureCounts(v);
                  const fs = monthSummary({ month: s.reporting_month, ventureId: v.id });
                  return (
                    <tr key={v.id}>
                      <td><Link href={`/ventures/${v.id}`}>{v.name}</Link><div className="small muted">{v.kind}</div></td>
                      <td><Pill value={v.status} /></td>
                      <td className="small">{repo.listRoles(v.id).map((r) => r.name).join(", ")}</td>
                      <td className="num">{c.activeProjects}</td>
                      <td className="num">{c.pending}</td>
                      <td className="num"><Money minor={fs.net} currency={s.currency} unknown="Incomplete" /> <Prov p={fs.netProvenance} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <form action={createVentureAction} className="card">
          <h2>Create venture</h2>
          <div className="field">
            <label htmlFor="kind">Type</label>
            <select id="kind" name="kind" required>
              <option value="video">Short-form video studio</option>
              <option value="roblox">Roblox game studio</option>
              <option value="shop">Trend-led online shop</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="name">Name</label>
            <input id="name" name="name" required minLength={2} maxLength={80} />
          </div>
          <div className="field">
            <label htmlFor="description">Description</label>
            <textarea id="description" name="description" maxLength={300} />
          </div>
          <p className="small muted">
            Roles created automatically: video — {ROLES.video.map((r) => r.name).join(", ")}; Roblox — {ROLES.roblox.map((r) => r.name).join(", ")}; shop — {ROLES.shop.map((r) => r.name).join(", ")}.
          </p>
          <button className="primary" type="submit">Create venture</button>
        </form>
      </div>
    </div>
  );
}
