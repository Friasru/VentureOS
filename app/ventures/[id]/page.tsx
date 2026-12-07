import Link from "next/link";
import { notFound } from "next/navigation";
import { ready } from "@/server/db";
import * as repo from "@/server/repo";
import { monthSummary, monthlySeries } from "@/server/views";
import { FinancialPanel } from "@/components/FinancialPanel";
import { BarChart } from "@/components/BarChart";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Empty, Flash, Money, Pill, ProviderPill, When, usdMicros } from "@/components/ui";
import { RunTaskButton } from "@/components/ConfirmButton";
import { TaskProviderFields } from "@/components/TaskProviderFields";
import { anthropicStatus } from "@/agents/registry";
import { roleDef } from "@/agents/roles";
import { ACTION_TYPES } from "@/domain/rules";
import { formatMoney } from "@/domain/finance";
import { blockersFor } from "@/server/company";
import { productSpecs, REQUIRED_BUILD_CHECKS } from "@/server/robloxBuild";
import { robloxTestConfig } from "@/adapters/robloxTest";
import { robloxIntegrationStatus } from "@/adapters";
import type { StaticCheck } from "@/roblox/project";
import {
  robloxBuildAction,
  agentPauseAction,
  createProjectAction,
  ipReviewAction,
  projectStatusAction,
  startTaskAction,
  ventureStatusAction,
} from "@/server/actions";

export default async function VentureDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await ready();
  const { id } = await params;
  const sp = await searchParams;
  const v = repo.getVenture(id);
  if (!v) notFound();
  const s = repo.getSettings();
  const roles = repo.listRoles(v.id);
  const latest = repo.latestTaskByRole();
  const projects = repo.listProjects(v.id);
  const proposals = repo.listProposals({ ventureId: v.id });
  const tasks = repo.listTasks({ ventureId: v.id, limit: 15 });
  const activity = repo.listActivity({ ventureId: v.id, limit: 15 });
  const cap = repo.getSpendCap(v.id);
  const archived = v.status === "archived";
  const roleName = new Map(roles.map((r) => [r.id, r.name]));
  const here = `/ventures/${v.id}`;
  const ai = anthropicStatus();
  const limit = s.ai_task_cost_limit_usd_micros;
  const blockers = v.status === "active" ? blockersFor(v) : [];
  const builds = v.kind === "roblox" ? repo.listRobloxBuilds(v.id, 5) : [];
  const lastBuild = builds[0];
  const lastChecks = lastBuild ? (JSON.parse(lastBuild.checks) as StaticCheck[]) : [];
  const required = new Set<string>(REQUIRED_BUILD_CHECKS);
  const buildLimits = lastBuild?.limitations ? (JSON.parse(lastBuild.limitations) as string[]) : [];
  const testEnv = robloxTestConfig();
  const products = v.kind === "roblox" ? productSpecs(v.id) : [];
  const activeProject = projects.find((p) => p.status === "active");
  const rbx = robloxIntegrationStatus();
  const openItems = repo.openPlanItems(v.id).slice(0, 6);

  return (
    <div>
      <Flash sp={sp} />
      <div className="page-head">
        <div>
          <p className="small"><Link href="/ventures">Ventures</Link> /</p>
          <h1>{v.name} <Pill value={v.status} /></h1>
          <p className="muted">{v.description || "No description."}</p>
        </div>
        {!archived && (
          <div className="row">
            <form action={ventureStatusAction}>
              <input type="hidden" name="ventureId" value={v.id} />
              <input type="hidden" name="status" value={v.status === "paused" ? "active" : "paused"} />
              <ConfirmButton message={v.status === "paused" ? undefined : "Pause this venture? New tasks and executions stop; nothing is cancelled or deleted."}>
                {v.status === "paused" ? "Resume venture" : "Pause venture"}
              </ConfirmButton>
            </form>
            <form action={ventureStatusAction}>
              <input type="hidden" name="ventureId" value={v.id} />
              <input type="hidden" name="status" value="archived" />
              <ConfirmButton className="danger" message="Archive this venture? It becomes read-only. All records are preserved.">Archive</ConfirmButton>
            </form>
          </div>
        )}
      </div>
      {archived && <div className="flash error">Archived {v.archived_at?.slice(0, 10)}. Read-only; all records are preserved.</div>}
      {s.global_paused ? <div className="flash error">Global pause is on. New tasks will be recorded as blocked.</div> : null}

      <div className="grid g-main">
        <div className="stack">
          {!archived && (
            <form action={startTaskAction} className="card" aria-labelledby="task-h">
              <h2 id="task-h">Start a task</h2>
              <input type="hidden" name="ventureId" value={v.id} />
              <div className="fields">
                {v.kind === "video" ? (
                  <TaskProviderFields
                    roles={roles.map((r) => ({
                      id: r.id,
                      name: r.name,
                      taskLabel: roleDef(v.kind, r.role_key)?.taskLabel ?? r.role_key,
                      roleKey: r.role_key,
                      paused: !!r.paused,
                    }))}
                    anthropicConfigured={ai.configured}
                    model={ai.model}
                  />
                ) : (
                  <div>
                    <label htmlFor="roleId">Agent role</label>
                    <select id="roleId" name="roleId" required>
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} — {roleDef(v.kind, r.role_key)?.taskLabel}{r.paused ? " (paused)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label htmlFor="projectId">Project (optional)</label>
                  <select id="projectId" name="projectId" defaultValue="">
                    <option value="">{v.kind === "roblox" ? "Active build (default)" : "None"}</option>
                    {projects.filter((p) => p.status !== "archived").map((p) => (
                      <option key={p.id} value={p.id}>{p.name} ({p.status})</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="field" style={{ marginTop: 12 }}>
                <label htmlFor="brief">Brief</label>
                <textarea id="brief" name="brief" required minLength={3} maxLength={300} placeholder="e.g. fixing a wobbly chair leg" />
              </div>
              <div className="row between">
                <label className="row" style={{ margin: 0 }}>
                  <input type="checkbox" name="simulateInvalid" /> Simulate invalid agent output (demo)
                </label>
                <RunTaskButton
                  paidMessage={`This sends the brief to the Anthropic API (${ai.model}) and costs money. If the output fails its acceptance checks, the agent retries: up to ${s.max_task_attempts} paid calls in total, all within the per-task limit of ${usdMicros(limit)} (a worst-case pre-check runs before each call). Continue?`}
                />
              </div>
              <p className="small muted" style={{ marginTop: 8 }}>
                The demo provider runs locally.{" "}
                {ai.configured
                  ? `The Anthropic API can run any agent role (${ai.model}) under a per-task limit of ${usdMicros(limit)}. The company cycle uses it automatically when connected. `
                  : "The Anthropic API option is unavailable: ANTHROPIC_API_KEY is not set. "}
                Every output is validated. The company loop runs allowlisted non-publishing actions within its policy; posts, game releases, updates and listings stay in the upload handoff.
              </p>
            </form>
          )}

          <section className="card" id="blockers" aria-labelledby="bl-h">
            <div className="row between">
              <h2 id="bl-h">Blockers and missing connections</h2>
              <Link className="small" href="/company">Company loop</Link>
            </div>
            {blockers.length === 0 ? (
              <Empty>No known blockers.</Empty>
            ) : (
              <ul className="blocker-list small">
                {blockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            )}
            {openItems.length > 0 && (
              <>
                <h3 style={{ marginTop: 12 }}>Open work from company cycles</h3>
                <ul className="clean small">
                  {openItems.map((i) => (
                    <li key={i.id} style={{ padding: "4px 0" }}>
                      <Pill value={i.state} />{" "}
                      {i.proposal_id ? <Link href={`/approvals/${i.proposal_id}`}>{i.title}</Link> : i.task_id ? <Link href={`/work/${i.task_id}`}>{i.title}</Link> : i.title}
                      {i.blocker && <span className="muted"> · {i.blocker}</span>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          {v.kind === "roblox" && (
            <section className="card" id="build" aria-labelledby="build-h">
              <div className="row between">
                <h2 id="build-h">Roblox game project</h2>
                {lastBuild && <Pill value={lastBuild.status} label={`last build ${lastBuild.status}`} />}
              </div>
              <p className="small muted">
                VentureOS generates a source-controlled Rojo project for the active game: gameplay loop, saved progress, a server-side receipt handler
                (idempotent per purchase) and game pass checks. Client code only shows purchase prompts and never grants items.
              </p>
              {!activeProject ? (
                <Empty>No active game build. Start one from Projects, or let a company cycle start one.</Empty>
              ) : (
                <>
                  <p className="small">
                    Active: <strong>{activeProject.name}</strong>
                    {lastBuild && (
                      <>
                        {" "}· built <When iso={lastBuild.created_at} /> · <span className="mono">{lastBuild.dir}</span>
                        {lastBuild.commit_sha && <> · commit <span className="mono">{lastBuild.commit_sha.slice(0, 12)}</span></>}
                        {lastBuild.output_sha256 && <> · place file <span className="mono">{lastBuild.output_sha256.slice(0, 12)}</span></>}
                      </>
                    )}
                  </p>
                  {lastChecks.length > 0 && (
                    <>
                      <h3 style={{ marginTop: 10 }}>Required checks (all must pass)</h3>
                      <ul className="check-list small">
                        {lastChecks.filter((c) => required.has(c.name)).map((c) => (
                          <li key={c.name}>
                            <Pill value={c.result} /> {c.name} <span className="muted">· {c.detail}</span>
                          </li>
                        ))}
                      </ul>
                      <h3 style={{ marginTop: 10 }}>Other checks and limitations</h3>
                      <ul className="check-list small">
                        {lastChecks.filter((c) => !required.has(c.name)).map((c) => (
                          <li key={c.name}>
                            <Pill value={c.result} /> {c.name} <span className="muted">· {c.detail}</span>
                          </li>
                        ))}
                        {buildLimits.filter((l) => !lastChecks.some((c) => l.startsWith(c.name))).map((l) => (
                          <li key={l}>
                            <Pill value="unavailable" label="not verified" /> <span className="muted">{l}</span>
                          </li>
                        ))}
                      </ul>
                      {lastBuild?.status !== "passed" && (
                        <p className="small" style={{ color: "var(--warn)" }}>
                          This build is not finished: {lastBuild?.status === "failed" ? "a required check failed." : "a required check could not run."} It cannot be published to the live experience.
                          {!testEnv.configured && ` ${testEnv.problem}`}
                        </p>
                      )}
                    </>
                  )}
                  <h3 style={{ marginTop: 10 }}>Purchases</h3>
                  {products.length === 0 ? (
                    <p className="small muted">No approved purchases yet.</p>
                  ) : (
                    <ul className="clean small">
                      {products.map((p) => (
                        <li key={p.key}>
                          {p.name} · {p.kind === "game_pass" ? "game pass" : "developer product (legacy)"} · {p.priceRobux} Robux ·{" "}
                          {p.productId ? <Pill value="live" label={`Live ${p.kind === "game_pass" ? "pass" : "product"} ${p.productId}`} /> : <Pill value="unverified" label={p.pendingReason ?? "No live ID"} />}{" "}
                          <Link href={`/approvals/${p.proposalId}`}>approval</Link>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="small muted" style={{ marginTop: 8 }}>
                    One-time items are sold as game passes, created only through an approved proposal. Legacy developer products stay in the receipt handler so earlier purchases still grant, but the game never offers them. Publishing:{" "}
                    {rbx.placeConfigured
                      ? `approved updates bound to a passed build publish live to place ${rbx.placeId}.`
                      : "not configured (ROBLOX_PLACE_ID unset), so approved updates are simulated."}
                  </p>
                  {!archived && (
                    <form action={robloxBuildAction} style={{ marginTop: 8 }}>
                      <input type="hidden" name="ventureId" value={v.id} />
                      <button type="submit">{lastBuild ? "Regenerate and check" : "Generate project and check"}</button>
                    </form>
                  )}
                </>
              )}
            </section>
          )}

          <section className="card" aria-labelledby="prop-h">
            <h2 id="prop-h">Proposals</h2>

            {proposals.length === 0 ? <Empty>No proposals yet. Run a creation task.</Empty> : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Proposal</th><th>Action</th><th>Status</th><th className="num">Expected cost</th></tr></thead>
                  <tbody>
                    {proposals.map((p) => (
                      <tr key={p.id}>
                        <td><Link href={`/approvals/${p.id}`}>{p.title}</Link><div className="small muted">{roleName.get(p.agent_role_id)} · <When iso={p.created_at} /></div></td>
                        <td className="small">{ACTION_TYPES[p.action_type as keyof typeof ACTION_TYPES]}</td>
                        <td><Pill value={p.status} />{p.execution_mode && <> <Pill value={p.execution_mode} /></>}</td>
                        <td className="num"><Money minor={p.expected_cost_minor} currency={p.currency} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card" aria-labelledby="work-h">
            <div className="row between"><h2 id="work-h">Recent work</h2><Link className="small" href={`/work?venture=${v.id}`}>All tasks</Link></div>
            {tasks.length === 0 ? <Empty>No tasks yet.</Empty> : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Task</th><th>Agent</th><th>Status</th><th>Created</th></tr></thead>
                  <tbody>
                    {tasks.map((t) => (
                      <tr key={t.id}>
                        <td><Link href={`/work/${t.id}`}>{t.brief}</Link>{t.error && <div className="small" style={{ color: "var(--bad)" }}>{t.error}</div>}</td>
                        <td className="small">{roleName.get(t.agent_role_id)}<div><ProviderPill kind={t.provider_kind} /></div></td>
                        <td><Pill value={t.status} /></td>
                        <td className="small"><When iso={t.created_at} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card" aria-labelledby="perf-h">
            <h2 id="perf-h">Performance — {s.reporting_month}</h2>
            <FinancialPanel s={monthSummary({ month: s.reporting_month, ventureId: v.id })} period={s.reporting_month} />
            <div style={{ marginTop: 12 }}><BarChart data={monthlySeries(s.reporting_month, 6, v.id)} currency={s.currency} /></div>
            <p className="small"><Link href={`/performance?venture=${v.id}`}>Full performance view</Link></p>
          </section>
        </div>

        <div className="stack">
          <section className="card" aria-labelledby="ag-h">
            <h2 id="ag-h">Agent roles</h2>
            {roles.map((r) => (
              <div key={r.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
                <div className="row between">
                  <strong>{r.name}</strong>
                  <Pill value={repo.agentStatus(r, v, !!s.global_paused, latest.get(r.id))} />
                </div>
                <p className="small muted">{r.description}</p>
                <p className="small muted">
                  Can propose: {roleDef(v.kind, r.role_key)?.allowedActions.map((a) => ACTION_TYPES[a as keyof typeof ACTION_TYPES] ?? a).join(", ") || "nothing external"} · model:{" "}
                  {ai.configured ? `Anthropic (${ai.model}), up to ${usdMicros(limit)}/task, or demo` : "demo provider"} · external actions wait for upload or platform authorization
                </p>
                {!archived && (
                  <form action={agentPauseAction}>
                    <input type="hidden" name="roleId" value={r.id} />
                    <input type="hidden" name="paused" value={r.paused ? "0" : "1"} />
                    <ConfirmButton message={r.paused ? undefined : `Pause ${r.name}? New tasks for this role will be blocked.`}>{r.paused ? "Resume agent" : "Pause agent"}</ConfirmButton>
                  </form>
                )}
              </div>
            ))}
          </section>

          <section className="card" aria-labelledby="pj-h">
            <h2 id="pj-h">Projects</h2>
            {v.kind === "roblox" && <p className="small muted">One active game build at a time. Other ideas stay in the backlog.</p>}
            {projects.length === 0 ? <Empty>No projects. Add one or convert a trend.</Empty> : projects.map((p) => (
              <div key={p.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
                <div className="row between"><strong>{p.name}</strong><Pill value={p.status} /></div>
                {v.kind === "shop" && (
                  <p className="small">IP review: <Pill value={p.ip_review} />{p.ip_reviewed_by && <span className="muted"> by {p.ip_reviewed_by}, <When iso={p.ip_reviewed_at} /></span>}</p>
                )}
                {!archived && p.status !== "archived" && (
                  <div className="row" style={{ marginTop: 6 }}>
                    {(["backlog", "active", "shipped"] as const).filter((st) => st !== p.status).map((st) => (
                      <form key={st} action={projectStatusAction}>
                        <input type="hidden" name="projectId" value={p.id} />
                        <input type="hidden" name="status" value={st} />
                        <button type="submit">{{ backlog: "To backlog", active: v.kind === "roblox" ? "Start build" : "Make active", shipped: "Mark shipped" }[st]}</button>
                      </form>
                    ))}
                    <form action={projectStatusAction}>
                      <input type="hidden" name="projectId" value={p.id} />
                      <input type="hidden" name="status" value="archived" />
                      <ConfirmButton className="danger" message={`Archive project "${p.name}"? Records are preserved.`}>Archive</ConfirmButton>
                    </form>
                  </div>
                )}
                {!archived && p.ip_review === "unresolved" && (
                  <details style={{ marginTop: 6 }}>
                    <summary className="small">Complete human IP review</summary>
                    <form action={ipReviewAction} style={{ marginTop: 6 }}>
                      <input type="hidden" name="projectId" value={p.id} />
                      <label htmlFor={`ip-${p.id}`}>What did you check? (trademarks, copyright, resemblance to other sellers)</label>
                      <textarea id={`ip-${p.id}`} name="note" required minLength={5} maxLength={500} />
                      <ConfirmButton message="Confirm you personally completed the trademark/copyright review for this project.">Record IP review complete</ConfirmButton>
                    </form>
                  </details>
                )}
              </div>
            ))}
            {!archived && (
              <form action={createProjectAction} className="row" style={{ marginTop: 10 }}>
                <input type="hidden" name="ventureId" value={v.id} />
                <label htmlFor="pname" className="sr-only" style={{ margin: 0 }}>New project</label>
                <input id="pname" name="name" required minLength={2} maxLength={80} placeholder="New project name" style={{ flex: 1 }} />
                <button type="submit">Add to backlog</button>
              </form>
            )}
          </section>

          <section className="card">
            <h2>Spend cap</h2>
            <p>{cap?.monthly_cap_minor == null ? "No cap set" : `${formatMoney(cap.monthly_cap_minor, cap.currency)} / month`}</p>
            <p className="small muted">Checked before any approved spend runs. <Link href="/settings">Edit in settings</Link>.</p>
          </section>

          <section className="card" aria-labelledby="h-h">
            <div className="row between"><h2 id="h-h">History</h2><Link className="small" href={`/activity?venture=${v.id}`}>All</Link></div>
            {activity.length === 0 ? <Empty>No activity.</Empty> : activity.map((e) => (
              <div key={e.id} style={{ padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
                <div className="small muted"><When iso={e.ts} /> · {e.actor}</div>
                <div className="small">{e.summary}</div>
              </div>
            ))}
          </section>
        </div>
      </div>
      <p className="small muted" style={{ marginTop: 16 }}>Venture ID <span className="mono">{v.id}</span> · created <When iso={v.created_at} /> · <a href={here}>permalink</a></p>
    </div>
  );
}
