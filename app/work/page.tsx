import Link from "next/link";
import { ready } from "@/server/db";
import * as repo from "@/server/repo";
import { Empty, Flash, Pill, ProviderPill, When } from "@/components/ui";
import { agentPauseAction } from "@/server/actions";
import { ConfirmButton } from "@/components/ConfirmButton";

const STATUSES = ["queued", "working", "awaiting_review", "completed", "failed", "blocked"];

export default async function Work({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await ready();
  const sp = await searchParams;
  const s = repo.getSettings();
  const ventures = repo.listVentures(true);
  const vmap = new Map(ventures.map((v) => [v.id, v]));
  const roles = repo.listRoles();
  const rmap = new Map(roles.map((r) => [r.id, r]));
  const latest = repo.latestTaskByRole();
  const tasks = repo.listTasks({ ventureId: sp.venture || undefined, status: sp.status || undefined, roleId: sp.role || undefined });

  return (
    <div>
      <Flash sp={sp} />
      <div className="page-head">
        <div>
          <h1>Work &amp; agents</h1>
          <p className="muted">Agents are specialized roles that take one task and return one typed, validated result. Start tasks from a venture page.</p>
        </div>
      </div>

      <section className="card table-wrap" aria-labelledby="ag-h">
        <h2 id="ag-h">Agent roles</h2>
        <table>
          <thead>
            <tr><th>Role</th><th>Venture</th><th>Status</th><th>Current / last task</th><th>Last result</th><th><span className="sr-only">Controls</span></th></tr>
          </thead>
          <tbody>
            {roles
              .filter((r) => vmap.get(r.venture_id)?.status !== "archived")
              .map((r) => {
                const v = vmap.get(r.venture_id)!;
                const t = latest.get(r.id);
                return (
                  <tr key={r.id}>
                    <td><Link href={`/work?role=${r.id}`}>{r.name}</Link></td>
                    <td><Link href={`/ventures/${v.id}`}>{v.name}</Link></td>
                    <td><Pill value={repo.agentStatus(r, v, !!s.global_paused, t)} /></td>
                    <td className="small">{t ? <Link href={`/work/${t.id}`}>{t.brief}</Link> : <span className="muted">No tasks yet</span>}</td>
                    <td>{t ? <><Pill value={t.status} /> <span className="small muted"><When iso={t.finished_at ?? t.created_at} /></span></> : "—"}</td>
                    <td>
                      <form action={agentPauseAction}>
                        <input type="hidden" name="roleId" value={r.id} />
                        <input type="hidden" name="paused" value={r.paused ? "0" : "1"} />
                        <ConfirmButton message={r.paused ? undefined : `Pause ${r.name}? New tasks for this role will be blocked.`}>{r.paused ? "Resume" : "Pause"}</ConfirmButton>
                      </form>
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </section>

      <section className="card" style={{ marginTop: 16 }} aria-labelledby="th-h">
        <h2 id="th-h">Task history</h2>
        <form className="fields" style={{ marginBottom: 12 }}>
          <div>
            <label htmlFor="venture">Venture</label>
            <select id="venture" name="venture" defaultValue={sp.venture ?? ""}>
              <option value="">All</option>
              {ventures.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="status">Status</label>
            <select id="status" name="status" defaultValue={sp.status ?? ""}>
              <option value="">All</option>
              {STATUSES.map((x) => <option key={x} value={x}>{x.replace("_", " ")}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="role">Role</label>
            <select id="role" name="role" defaultValue={sp.role ?? ""}>
              <option value="">All</option>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name} — {vmap.get(r.venture_id)?.name}</option>)}
            </select>
          </div>
          <div className="row"><button type="submit">Filter</button><Link href="/work" className="btn">Clear</Link></div>
        </form>
        {tasks.length === 0 ? (
          <Empty>No tasks match these filters.</Empty>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Task</th><th>Venture</th><th>Agent</th><th>Status</th><th>Provider</th><th>Created</th></tr></thead>
              <tbody>
                {tasks.map((t) => (
                  <tr key={t.id}>
                    <td><Link href={`/work/${t.id}`}>{t.brief}</Link>{t.error && <div className="small" style={{ color: "var(--bad)" }}>{t.error}</div>}</td>
                    <td className="small">{vmap.get(t.venture_id)?.name}</td>
                    <td className="small">{rmap.get(t.agent_role_id)?.name}</td>
                    <td><Pill value={t.status} /></td>
                    <td className="small"><ProviderPill kind={t.provider_kind} model={t.model} /></td>
                    <td className="small"><When iso={t.created_at} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
