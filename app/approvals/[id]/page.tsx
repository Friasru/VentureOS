import Link from "next/link";
import { notFound } from "next/navigation";
import { ready } from "@/server/db";
import * as repo from "@/server/repo";
import { DataView, Flash, Money, Pill, ProviderPill, When } from "@/components/ui";
import { ConfirmButton } from "@/components/ConfirmButton";
import { ApproveButton } from "@/components/ApproveButton";
import { decideAction, executeAction, reconcileAction, reviseAction } from "@/server/actions";
import { ACTION_TYPES, approvalExpired, approvalExpiresAt } from "@/domain/rules";
import { adapterFor, robloxIntegrationStatus } from "@/adapters";
import { purchaseKind } from "@/adapters/roblox";
import { approvalRenewable } from "@/server/workflow";
import { connectionState } from "@/server/health";
import { now } from "@/server/clock";
import { LaunchEvidence } from "@/components/LaunchEvidence";

const artifactProvenanceLabel = (p?: string) => (p === "live" ? "Agent estimate (Anthropic API)" : "Agent estimate (demo provider)");

export default async function ApprovalDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await ready();
  const { id } = await params;
  const sp = await searchParams;
  const p = repo.getProposal(id);
  if (!p) notFound();
  const s = repo.getSettings();
  const v = repo.getVenture(p.venture_id)!;
  const role = repo.getRole(p.agent_role_id)!;
  const task = repo.getTask(p.task_id)!;
  const artifact = repo.artifactsForTask(task.id).find((a) => a.id === p.artifact_id);
  const project = p.project_id ? repo.getProject(p.project_id) : undefined;
  const approvals = repo.approvalsFor(p.id);
  const usedApproval = approvals.some((a) => a.decision === "approved" && a.used_at !== null);
  const rejectedLongRobloxName = p.execution_result?.includes("HTTP 400 — InvalidName") ?? false;
  const adapter = adapterFor(p.action_type, JSON.parse(p.payload) as Record<string, unknown>);
  const roblox = robloxIntegrationStatus();
  const supersededBy = repo.listProposals({ ventureId: v.id }).find((x) => x.supersedes_id === p.id);
  const actionLabel = ACTION_TYPES[p.action_type as keyof typeof ACTION_TYPES] ?? p.action_type;
  const isListing = p.action_type === "create_listing" || p.action_type === "edit_listing";
  const paused = s.global_paused ? "Global pause is on" : v.status !== "active" ? `Venture is ${v.status}` : role.paused ? "Agent role is paused" : null;
  const content = artifact ? JSON.parse(artifact.content) : null;
  const policy = { now: now(), ttlHours: s.approval_ttl_hours };
  const liveApproval = approvals.filter((a) => a.decision === "approved" && a.used_at === null).at(-1);
  const expired = liveApproval ? approvalExpired(liveApproval, policy) : false;
  const renewable = p.status === "approved" && approvalRenewable(p.id);
  const isYouTube = adapter?.key === "youtube_upload";
  const conn = adapter?.mode === "live" ? connectionState(adapter.connected, repo.getIntegration(isYouTube ? "youtube" : "roblox")) : null;
  const liveNote =
    adapter?.mode === "live"
      ? p.action_type === "schedule_post"
        ? "LIVE: this uploads the exact video shown below to your YouTube channel as a private video, scheduled to go public at the approved time, in category Howto & Style (or YOUTUBE_CATEGORY_ID) and declared not made for kids. You can still change or delete it in YouTube Studio before then."
        : p.action_type === "enable_purchase"
        ? purchaseKind(JSON.parse(p.payload)) === "game_pass"
          ? `LIVE: this creates a real Roblox game pass for sale at the approved price in universe ${roblox.universeId}. VentureOS then links it into the game project and rebuilds; ownership is checked on Roblox.`
          : "This approval is for a developer product, from before one-time items moved to game passes. VentureOS will refuse to run it; propose the item again as a game pass."
        : `LIVE: this publishes the bound build to Roblox place ${roblox.placeId} as a new Published version. It REPLACES the whole place with the generated project; anything built only in Studio is not in it.`
      : `Simulated: ${adapter?.name ?? "no adapter"} is not connected, so the outcome is recorded as a simulation.`;
  const planItems = repo.planItemsForProposal(p.id);

  return (
    <div>
      <Flash sp={sp} />
      <p className="small"><Link href="/approvals">Approvals</Link> / <Link href={`/ventures/${v.id}`}>{v.name}</Link> /</p>
      <div className="page-head">
        <div>
          <h1>{p.title} <Pill value={p.status} /></h1>
          <p className="muted small">
            Requested by {role.name} · {v.name} · <When iso={p.created_at} /> · from task <Link href={`/work/${task.id}`}>{task.brief}</Link>
          </p>
        </div>
      </div>

      <div className="grid g-main">
        <div className="stack">
          <section className="scope" aria-labelledby="scope-h">
            <h2 id="scope-h"><strong>Approval scope — exactly this, once</strong></h2>
            <p><strong>Action:</strong> {actionLabel}</p>
            <p>{p.scope}</p>
            <h3 style={{ marginTop: 10 }}>Exact action details</h3>
            <DataView value={JSON.parse(p.payload)} />
            <p style={{ marginTop: 10 }}>
              <strong>Expected cost:</strong> <Money minor={p.expected_cost_minor} currency={p.currency} unknown="Unknown" />{" "}
              <Pill value="estimated" label={artifactProvenanceLabel(artifact?.provenance)} />
            </p>
            <p className="small" style={{ marginTop: 8 }}>
              Approving does <em>not</em> authorize later publishing, other platforms, edits, spending, or any other action. The approval is single-use and
              bound to fingerprint <span className="mono">{p.payload_hash.slice(0, 12)}…</span>; any change needs a new approval.
            </p>
          </section>

          <LaunchEvidence p={p} />

          {p.status === "pending" && (
            <section className="card" aria-labelledby="dec-h">
              <h2 id="dec-h">Decision</h2>
              {v.status === "archived" && <p className="small" style={{ color: "var(--warn)" }}>This venture is archived. You can still record a decision; execution stays blocked.</p>}
              <form action={decideAction} style={{ marginBottom: 14 }}>
                <input type="hidden" name="proposalId" value={p.id} />
                <input type="hidden" name="decision" value="approved" />
                <ApproveButton live={adapter?.mode === "live"} note={liveNote} />
              </form>
              <p className="small muted" style={{ marginTop: -6, marginBottom: 14 }}>
                Approval runs the exact action immediately through the server checks (pauses, spend caps, IP review, fingerprint) and is valid for{" "}
                {s.approval_ttl_hours} hours if a check blocks it.
              </p>
              <form action={decideAction}>
                <input type="hidden" name="proposalId" value={p.id} />
                <label htmlFor="reason">Reason (required to reject or request changes)</label>
                <textarea id="reason" name="reason" maxLength={500} />
                <div className="row" style={{ marginTop: 8 }}>
                  <ConfirmButton className="danger" name="decision" value="rejected" message="Reject this proposal?">Reject</ConfirmButton>
                  <ConfirmButton name="decision" value="changes_requested">Request changes</ConfirmButton>
                </div>
              </form>
            </section>
          )}

          {p.status === "approved" && (
            <section className="card" aria-labelledby="ex-h">
              <h2 id="ex-h">Execute approved action</h2>
              {usedApproval ? (
                <>
                  <p className="small" style={{ color: "var(--warn)" }}>This approval has already been consumed by an execution attempt. It cannot be retried automatically to prevent duplicate external actions.</p>
                  {rejectedLongRobloxName ? (
                    <p className="small">Roblox rejected the product name because it exceeded 50 characters, so no product was created. This approval is used up; create a new proposal with a short item name.</p>
                  ) : <p className="small">{p.execution_result}</p>}
                  {p.action_type === "enable_purchase" && roblox.configured && !rejectedLongRobloxName && (
                    <form action={reconcileAction} style={{ marginTop: 8 }}>
                      <input type="hidden" name="proposalId" value={p.id} />
                      <button type="submit">Check outcome on Roblox (read-only)</button>
                      <p className="small muted">Lists the universe&apos;s game passes (developer products, for older proposals) and looks for this exact name. Nothing is re-sent.</p>
                    </form>
                  )}
                </>
              ) : (
                <>
              {paused && <p style={{ color: "var(--bad)" }}>Blocked: {paused}. Resume before executing.</p>}
              {liveApproval && (
                <p className="small" style={expired ? { color: "var(--bad)" } : undefined}>
                  {expired ? "Approval expired" : "Approval valid until"} <When iso={approvalExpiresAt(liveApproval.decided_at, s.approval_ttl_hours).toISOString()} />.
                </p>
              )}
              {renewable && (
                <form action={decideAction} style={{ marginBottom: 10 }}>
                  <input type="hidden" name="proposalId" value={p.id} />
                  <input type="hidden" name="decision" value="approved" />
                  <ApproveButton live={adapter?.mode === "live"} note={liveNote} label="Renew approval and run" />
                </form>
              )}
              {isListing && project?.ip_review !== "completed" && (
                <p style={{ color: "var(--warn)" }}>Trademark/copyright review is unresolved. Complete it on the <Link href={`/ventures/${v.id}`}>venture page</Link> before this can run.</p>
              )}
              <p className="small muted">The adapter re-checks for a matching, unused approval at execution time. {adapter?.connected ? "" : `${adapter?.name ?? "Adapter"} is not connected: this will be recorded as a simulated outcome, not a live action.`}</p>
              {p.action_type === "enable_purchase" && adapter?.mode === "live" && (
                <p className="small" style={{ color: "var(--warn)" }}>This live action creates a game pass configured for sale in the connected Roblox experience, at the approved price shown above. Players can buy it in-game only after a build that includes it is published.</p>
              )}
              {!renewable && <form action={executeAction}>
                <input type="hidden" name="proposalId" value={p.id} />
                <ConfirmButton className="primary" message={adapter?.mode === "live"
                  ? `Send this exact live action to ${adapter.name}?\n\n${p.title}\n\n${p.action_type === "schedule_post" ? "This will upload the approved video to YouTube, scheduled to publish at the approved time. The one-time approval is consumed before the upload; if the connection drops, check YouTube Studio before making a new proposal." : "This will create a Roblox game pass configured for sale at the approved price. The one-time approval will be consumed before the request; if Roblox times out, check Creator Hub before making a new proposal."}`
                  : `Run this exact action now?\n\n${p.title}\n\nDemo mode: it will be simulated and recorded as such.`}>
                  Execute ({adapter?.connected ? "live" : "simulated"})
                </ConfirmButton>
              </form>}
              <form action={decideAction} style={{ marginTop: 12 }}>
                <input type="hidden" name="proposalId" value={p.id} />
                <input type="hidden" name="decision" value="rejected" />
                <label htmlFor="withdraw-reason">Withdraw instead (it never ran)</label>
                <input id="withdraw-reason" name="reason" required minLength={3} placeholder="Reason, e.g. made before videos were rendered" />
                <button type="submit" style={{ marginTop: 6 }}>Withdraw approval</button>
              </form>
                </>
              )}
            </section>
          )}

          {p.status === "changes_requested" && (
            <section className="card">
              <h2>Changes requested</h2>
              <p className="small muted">Ask the same agent for a revised proposal. The revision gets its own approval; this one is marked superseded.</p>
              <form action={reviseAction}>
                <input type="hidden" name="proposalId" value={p.id} />
                <ConfirmButton
                  message={
                    task.provider_kind === "anthropic"
                      ? `Revise with the Anthropic API (${task.model ?? "model"})? This makes a new paid call, subject to the per-task cost limit.`
                      : undefined
                  }
                >
                  {task.provider_kind === "anthropic" ? "Ask agent to revise (Anthropic API, may cost money)" : "Ask agent to revise (demo provider)"}
                </ConfirmButton>
              </form>
            </section>
          )}

          {p.status === "executed" && (
            <section className="card">
              <h2>Outcome <Pill value={p.execution_mode ?? "simulated"} label={p.execution_mode === "live" ? "LIVE" : "SIMULATED — no live action"} /></h2>
              <p>{p.execution_result}</p>
              <p className="small">
                Outcome check:{" "}
                <Pill
                  value={p.outcome_verification === "verified" ? "pass" : p.outcome_verification === "failed" ? "fail" : p.outcome_verification === "simulated" ? "simulated" : "unverified"}
                  label={p.outcome_verification ?? "not checked"}
                />{" "}
                {p.outcome_check ?? "No outcome check was recorded for this action."}
              </p>
              <p className="small muted">Recorded <When iso={p.executed_at} /></p>
            </section>
          )}

          <section className="card">
            <h2>Artifact preview</h2>
            {artifact && content ? (
              <>
                <p><strong>{artifact.title}</strong> <ProviderPill kind={task.provider_kind} model={task.model} /></p>
                <p>{content.summary}</p>
                <details>
                  <summary className="small">Full artifact</summary>
                  <div style={{ marginTop: 8 }}><DataView value={content.body} /></div>
                </details>
              </>
            ) : (
              <p className="muted">Artifact not found.</p>
            )}
          </section>
        </div>

        <div className="stack">
          <section className="card">
            <h2>Connection</h2>
            <p>
              {adapter?.name ?? "No adapter"}{" "}
              {conn ? <Pill value={conn.state} label={conn.label} /> : <Pill value="not_connected" label="Not connected (demo adapter)" />}
            </p>
            <p className="small muted">
              {adapter?.mode === "live" && adapter.connected
                ? `${isYouTube ? "Signed in for YouTube uploads. Posts are never launched by autopilot; only your approval sends one." : `Configured for universe ${roblox.universeId}. A live request is sent only after a matching operator approval or an allowed company-autopilot decision.`}${conn?.state === "verified" ? "" : ` Run the read-only connection check in Settings to verify the ${isYouTube ? "sign-in" : "key"}.`}`
                : "No live integration is connected for this action. Executions are simulated and labeled as such."}
            </p>
          </section>
          <section className="card">
            <h2>Company loop notes</h2>
            {planItems.length === 0 ? (
              <p className="small muted">Started by hand from the venture page, not by a company cycle.</p>
            ) : (
              planItems.map((i) => (
                <div key={i.id} className="small" style={{ padding: "4px 0" }}>
                  <Pill value={i.state} /> {i.rationale}{" "}
                  <Link href={`/company?cycle=${i.cycle_id}`}>Open cycle</Link>
                </div>
              ))
            )}
          </section>
          {project && (
            <section className="card">
              <h2>Project</h2>
              <p>{project.name} <Pill value={project.status} /></p>
              {v.kind === "shop" && <p className="small">IP review: <Pill value={project.ip_review} /></p>}
            </section>
          )}
          <section className="card">
            <h2>Decision history</h2>
            {approvals.length === 0 ? (
              <p className="muted small">No decisions yet.</p>
            ) : (
              approvals.map((a) => (
                <div key={a.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
                  <div className="row between"><Pill value={a.decision} /><span className="small muted"><When iso={a.decided_at} /></span></div>
                  <div className="small">By {a.decision_source === "autopilot" ? "VentureOS autopilot" : a.operator_name}</div>
                  {a.reason && <div className="small">Reason: {a.reason}</div>}
                  <div className="small muted">
                    Fingerprint <span className="mono">{a.payload_hash.slice(0, 12)}…</span>
                    {a.decision === "approved" && (a.used_at ? <> · used <When iso={a.used_at} /></> : approvalExpired(a, policy) ? " · expired, unused" : " · unused")}
                  </div>
                </div>
              ))
            )}
            {p.supersedes_id && <p className="small" style={{ marginTop: 8 }}>Revises <Link href={`/approvals/${p.supersedes_id}`}>earlier proposal</Link>.</p>}
            {supersededBy && <p className="small" style={{ marginTop: 8 }}>Superseded by <Link href={`/approvals/${supersededBy.id}`}>revised proposal</Link>.</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
