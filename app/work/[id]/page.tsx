import Link from "next/link";
import { notFound } from "next/navigation";
import { ready } from "@/server/db";
import * as repo from "@/server/repo";
import { DataView, Empty, Flash, Pill, ProviderPill, When, usdMicros } from "@/components/ui";
import { retryTaskAction } from "@/server/actions";
import { ConfirmButton } from "@/components/ConfirmButton";

export default async function TaskDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await ready();
  const { id } = await params;
  const sp = await searchParams;
  const t = repo.getTask(id);
  if (!t) notFound();
  const v = repo.getVenture(t.venture_id)!;
  const role = repo.getRole(t.agent_role_id)!;
  const project = t.project_id ? repo.getProject(t.project_id) : undefined;
  const artifacts = repo.artifactsForTask(t.id);
  const media = repo.mediaForTask(t.id);
  const productAsset = repo.productAssetForTask(t.id);
  const proposals = repo.listProposals({ ventureId: v.id }).filter((p) => p.task_id === t.id);
  const related = new Set([t.id, ...artifacts.map((a) => a.id), ...proposals.map((p) => p.id)]);
  const events = repo.listActivity({ ventureId: v.id, limit: 1000 }).filter((e) => e.entity_id && related.has(e.entity_id)).reverse();
  const criteria = t.acceptance ? (JSON.parse(t.acceptance) as { id: string; description: string }[]) : [];
  const attemptLog = t.attempt_log ? (JSON.parse(t.attempt_log) as { attempt: number; results: { id: string; pass: boolean; detail: string }[]; costUsdMicros: number | null }[]) : [];
  const limitations = t.limitations ? (JSON.parse(t.limitations) as string[]) : [];
  const verificationLabel = { passed: "Acceptance passed", failed: "Acceptance failed", blocked: "Blocked before checks", not_run: "Checks not recorded" }[t.verification];

  return (
    <div>
      <Flash sp={sp} />
      <p className="small"><Link href="/work">Work</Link> / <Link href={`/ventures/${v.id}`}>{v.name}</Link> /</p>
      <div className="page-head">
        <div>
          <h1>{role.name}: {t.brief} <Pill value={t.status} /> <ProviderPill kind={t.provider_kind} model={t.model} /></h1>
          <p className="muted small">
            Task <span className="mono">{t.id}</span> · provider <span className="mono">{t.provider}</span> · created <When iso={t.created_at} /> · finished <When iso={t.finished_at} />
            {project && <> · project {project.name}</>}
          </p>
        </div>
        {(t.status === "blocked" || t.status === "failed") && v.status !== "archived" && (
          <form action={retryTaskAction}>
            <input type="hidden" name="taskId" value={t.id} />
            <ConfirmButton
              message={
                t.provider_kind === "anthropic"
                  ? `Retry with the Anthropic API? This makes a new paid call, subject to the per-task limit of ${usdMicros(repo.getSettings().ai_task_cost_limit_usd_micros)}.`
                  : undefined
              }
            >
              {t.provider_kind === "anthropic" ? "Retry as new task (Anthropic API, may cost money)" : "Retry as new task (demo provider)"}
            </ConfirmButton>
          </form>
        )}
      </div>
      {t.error && <div className="flash error" role="alert">{t.error}</div>}
      {t.revises_proposal_id && <p className="small">Revision of <Link href={`/approvals/${t.revises_proposal_id}`}>an earlier proposal</Link>.</p>}

      <div className="grid g-main">
        <div className="stack">
          <section className="card" aria-labelledby="acc-h">
            <div className="row between">
              <h2 id="acc-h">Acceptance record</h2>
              <Pill value={t.verification === "passed" ? "pass" : t.verification === "not_run" ? "unavailable" : "fail"} label={verificationLabel} />
            </div>
            {criteria.length === 0 ? (
              <p className="small muted">This task ran before acceptance checks were recorded.</p>
            ) : (
              <>
                <p className="small muted">
                  Criteria fixed before the agent started. {t.attempts} attempt{t.attempts === 1 ? "" : "s"} (limit {repo.getSettings().max_task_attempts}); after a failed
                  check the agent retried with the failures as feedback. Work is only sent for approval when every check passes.
                </p>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Criterion</th>
                        {attemptLog.map((a) => (
                          <th key={a.attempt}>Attempt {a.attempt}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {criteria.map((c) => (
                        <tr key={c.id}>
                          <td className="small">{c.description}</td>
                          {attemptLog.map((a) => {
                            const r = a.results.find((x) => x.id === c.id);
                            return (
                              <td key={a.attempt} className="small">
                                {r ? <><Pill value={r.pass ? "pass" : "fail"} /> <span className="muted">{r.detail}</span></> : <span className="muted">not checked</span>}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            {limitations.length > 0 && (
              <>
                <h3 style={{ marginTop: 10 }}>Not verified</h3>
                <ul className="blocker-list small">
                  {limitations.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              </>
            )}
          </section>

          {artifacts.length === 0 ? (
            <Empty>{t.status === "blocked" ? "Blocked before the agent ran. No output." : "No output recorded."}</Empty>
          ) : (
            artifacts.map((a) => {
              const content = JSON.parse(a.content);
              return (
                <section key={a.id} className="card">
                  <div className="row between">
                    <h2 style={{ margin: 0 }}>{a.title}</h2>
                    <span className="row">
                      <Pill value={a.valid ? "info" : "failed"} label={a.kind.replace("_", " ")} />
                      <ProviderPill kind={t.provider_kind} model={t.model} />
                    </span>
                  </div>
                  {a.valid ? (
                    <>
                      <p style={{ marginTop: 10 }}>{content.summary}</p>
                      <DataView value={content.body} />
                    </>
                  ) : (
                    <>
                      <p style={{ color: "var(--bad)", marginTop: 10 }}>Output failed validation and was not accepted. Needs review.</p>
                      <h3>Validation errors</h3>
                      <ul className="clean small">
                        {(JSON.parse(a.validation_errors ?? "[]") as string[]).map((e, i) => <li key={i} className="mono">{e}</li>)}
                      </ul>
                      <h3 style={{ marginTop: 12 }}>Raw output (untrusted)</h3>
                      <pre className="mono" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(content, null, 2)}</pre>
                    </>
                  )}
                </section>
              );
            })
          )}
          {media.map((m) => (
            <section key={m.id} className="card">
              <div className="row between">
                <h2 style={{ margin: 0 }}>Finished video</h2>
                <Pill value="passed" label="Render verified" />
              </div>
              <p className="small muted">Narrated · {m.width} × {m.height} · {m.duration_seconds.toFixed(1)} seconds · {m.video_codec} / {m.audio_codec} · {(m.byte_size / 1_000_000).toFixed(1)} MB</p>
              <video controls playsInline preload="metadata" style={{ display: "block", width: "min(100%, 360px)", maxHeight: 680, background: "#10152B", border: "2px solid var(--border)" }}>
                <source src={`/api/media/${m.id}`} type="video/mp4" />
                Your browser does not support embedded video.
              </video>
              <p className="small" style={{ marginTop: 10 }}><a href={`/api/media/${m.id}`} download={`VentureOS-${t.id}.mp4`}>Download MP4 for upload</a> · SHA-256 <span className="mono">{m.sha256.slice(0, 16)}…</span></p>
            </section>
          ))}
          {productAsset && (
            <section className="card" aria-labelledby="product-art-h">
              <div className="row between">
                <h2 id="product-art-h" style={{ margin: 0 }}>Upload-ready product artwork</h2>
                <Pill value="passed" label="Vector files checked" />
              </div>
              <p className="small muted">SVG print art from built-in template motifs at 4500 × 5400 px (15 × 18 in at 300 DPI), plus an illustrative mockup preview. The preview is not a supplier photo.</p>
              <img src={`/api/product-assets/${productAsset.id}?file=preview`} alt="Illustrative product mockup preview" style={{ display: "block", width: "min(100%, 360px)", border: "1px solid var(--border)", borderRadius: 8 }} />
              <p className="small" style={{ marginTop: 10 }}>
                <a href={`/api/product-assets/${productAsset.id}?file=print`}>Download print artwork SVG</a>
                {" · SHA-256 "}<span className="mono">{productAsset.sha256.slice(0, 16)}…</span>
              </p>
            </section>
          )}
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="prov-h">
            <h2 id="prov-h">Agent provider</h2>
            {t.provider_kind === "demo" ? (
              <p className="small">Deterministic demo provider (<span className="mono">{t.provider}</span>). No API call, no cost.</p>
            ) : (
              <dl className="data small">
                <dt>provider</dt>
                <dd>Anthropic API</dd>
                <dt>model</dt>
                <dd className="mono">{t.model ?? "—"}</dd>
                <dt>usage</dt>
                <dd>
                  {t.usage ? (
                    <DataView value={JSON.parse(t.usage)} />
                  ) : (
                    <span className="muted">Not reported</span>
                  )}
                </dd>
                <dt>est. API cost</dt>
                <dd>{t.api_cost_usd_micros === null ? <span className="pill warn">Unknown</span> : usdMicros(t.api_cost_usd_micros)}</dd>
                <dt>pre-check</dt>
                <dd>{t.cost_precheck_usd_micros === null ? "—" : `worst case ${usdMicros(t.cost_precheck_usd_micros)}`}</dd>
                <dt>note</dt>
                <dd>{t.cost_note ?? "—"}</dd>
              </dl>
            )}
            <p className="small muted" style={{ marginTop: 6 }}>API costs are estimates in USD and are not included in venture financials.</p>
          </section>
          <section className="card">
            <h2>Proposed action</h2>
            {proposals.length === 0 ? (
              <p className="muted small">None. This result does not request any external action.</p>
            ) : (
              proposals.map((p) => (
                <div key={p.id}>
                  <Link href={`/approvals/${p.id}`}>{p.title}</Link> <Pill value={p.status} />
                </div>
              ))
            )}
          </section>
          <section className="card">
            <h2>Task timeline</h2>
            {events.length === 0 ? (
              <Empty>No events.</Empty>
            ) : (
              events.map((e) => (
                <div key={e.id} style={{ padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
                  <div className="small muted"><When iso={e.ts} /> · {e.actor}</div>
                  <div className="small">{e.summary}</div>
                </div>
              ))
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
