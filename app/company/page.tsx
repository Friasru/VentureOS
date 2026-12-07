import Link from "next/link";
import { ready } from "@/server/db";
import * as repo from "@/server/repo";
import { Empty, Flash, Pill, When } from "@/components/ui";
import { ConfirmButton } from "@/components/ConfirmButton";
import { runCycleAction } from "@/server/actions";
import { formatMoney } from "@/domain/finance";
import type { Expected } from "@/domain/planner";
import { anthropicStatus } from "@/agents/registry";
import { companyProvider } from "@/server/company";

const STEP_LABEL: Record<repo.PlanItem["step"], string> = {
  task: "Agent task",
  build: "Build",
  start_project: "Start project",
  wait: "Waiting",
  blocker: "Blocker",
};

function itemLink(i: repo.PlanItem): { href: string; label: string } | null {
  if (i.proposal_id) return { href: `/approvals/${i.proposal_id}`, label: "Open approval" };
  if (i.task_id) return { href: `/work/${i.task_id}`, label: "Open task" };
  if (i.step === "build" || i.step === "blocker" || i.step === "start_project") return { href: `/ventures/${i.venture_id}${i.step === "blocker" ? "#blockers" : "#build"}`, label: "Open venture" };
  return null;
}

export default async function Company({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await ready();
  const sp = await searchParams;
  const s = repo.getSettings();
  const ai = anthropicStatus();
  const provider = companyProvider();
  const cycles = repo.listCycles(15);
  const lastAutopilot = repo.latestCycleForTrigger("autopilot");
  const nextAutopilotAt = lastAutopilot
    ? new Date(Date.parse(lastAutopilot.started_at) + 24 * 60 * 60 * 1000).toISOString()
    : null;
  const cycle = (sp.cycle && repo.getCycle(sp.cycle)) || cycles[0];
  const items = cycle ? repo.planItemsFor(cycle.id) : [];
  const ventures = new Map(repo.listVentures(true).map((v) => [v.id, v]));
  const roles = new Map(repo.listRoles().map((r) => [r.id, r.name]));
  const inputs = cycle ? (JSON.parse(cycle.inputs) as { gap?: string; ventures?: { id: string; name: string; runRate: { minor: number | null; basis: string } }[] }) : null;
  const byVenture = new Map<string, repo.PlanItem[]>();
  for (const i of items) byVenture.set(i.venture_id, [...(byVenture.get(i.venture_id) ?? []), i]);
  const running = cycles.some((c) => c.status === "running");

  return (
    <div>
      <Flash sp={sp} />
      <div className="page-head">
        <div>
          <h1>Company operating loop</h1>
          <p className="muted small">
            The worker loop starts itself on app use and runs at most once every 24 hours while the server is running. It reads the goal and results, plans
            work per venture, then researches, drafts and builds within the configured limits. The manual button is only for an extra cycle.
          </p>
          <p className="small muted">
            {s.global_paused
              ? "Autopilot is paused. Resume work to let the next due cycle start."
              : nextAutopilotAt
                ? <>Next automatic cycle <When iso={nextAutopilotAt} /> (or sooner after the 24-hour mark when the app is open).</>
                : "The first automatic cycle starts when VentureOS is opened."}
          </p>
        </div>
        <form action={runCycleAction}>
          <ConfirmButton
            className="primary"
            disabled={running || !!s.global_paused}
            message={`Run one company cycle now?\n\nUp to ${s.cycle_task_limit} internal step(s). ${provider.key === "anthropic" ? `The ${ai.model} agent will be used, within the monthly AI cap and at most $${(s.cycle_task_limit * s.ai_task_cost_limit_usd_micros / 1_000_000).toFixed(2)} for this cycle (${s.cycle_task_limit} steps × per-task limit).` : `The free demo agent will be used. ${provider.note ?? "No Anthropic API key is configured."}`} External actions are held for review or upload.`}
          >
            {running ? "Cycle running…" : "Run extra cycle now"}
          </ConfirmButton>
        </form>
      </div>
      {s.global_paused ? <div className="flash error">Global pause is on. A cycle would stop before running anything.</div> : null}

      <div className="grid g-main">
        <div className="stack">
          {!cycle ? (
            <section className="card">
              <Empty>No cycle has run yet. Run one to see the plan, the reasons and the results.</Empty>
            </section>
          ) : (
            <>
              <section className="card" aria-labelledby="cyc-h">
                <div className="row between">
                  <h2 id="cyc-h">
                    Cycle <When iso={cycle.started_at} /> <Pill value={cycle.status} />
                  </h2>
                  <span className="small muted">{cycle.trigger === "operator" ? "Started by you" : cycle.trigger}</span>
                </div>
                <p>{cycle.summary || "In progress…"}</p>
                {cycle.stop_reason && <p className="small" style={{ color: "var(--warn)" }}>Stop reason: {cycle.stop_reason}</p>}
                {inputs?.ventures && (
                  <p className="small muted">
                    Revenue basis:{" "}
                    {inputs.ventures
                      .map((v) => `${v.name}: ${v.runRate.minor === null ? "no verified basis" : `${formatMoney(v.runRate.minor, s.currency)}/month (actual)`}`)
                      .join(" · ")}
                  </p>
                )}
              </section>

              {[...byVenture.entries()].map(([vid, list]) => {
                const v = ventures.get(vid);
                return (
                  <section key={vid} className="card" aria-labelledby={`v-${vid}`}>
                    <h2 id={`v-${vid}`}>
                      <Link href={`/ventures/${vid}`}>{v?.name ?? vid}</Link>
                    </h2>
                    <ol className="plan-list">
                      {list.map((i) => {
                        const exp = JSON.parse(i.expected) as Partial<Expected>;
                        const link = itemLink(i);
                        return (
                          <li key={i.id} className="plan-item">
                            <div className="row">
                              <Pill value={i.state} />
                              <span className="pill muted">{STEP_LABEL[i.step]}</span>
                              <strong>{i.title}</strong>
                              {i.agent_role_id && <span className="small muted">· {roles.get(i.agent_role_id)}</span>}
                            </div>
                            <div className="small">
                              <strong>Why:</strong> {i.rationale}
                            </div>
                            {i.step !== "blocker" && (
                              <div className="plan-meta">
                              <strong>Expected:</strong> revenue {exp.revenueMinor == null ? "not estimated" : formatMoney(exp.revenueMinor, s.currency)} ({exp.basis}) · cost{" "}
                              {exp.costMinor == null ? "metered in USD" : formatMoney(exp.costMinor, s.currency)} ({exp.costBasis}) · uncertainty {exp.uncertainty} · risk: {exp.risk}
                              </div>
                            )}
                            {i.actual && (
                              <div className="small">
                                <strong>What happened:</strong> {i.actual}
                              </div>
                            )}
                            {i.blocker && i.step !== "blocker" && (
                              <div className="small" style={{ color: "var(--warn)" }}>
                                <strong>Needs:</strong> {i.blocker}
                              </div>
                            )}
                            {link && (
                              <div className="small">
                                <Link href={link.href}>{link.label}</Link>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  </section>
                );
              })}
            </>
          )}
        </div>

        <div className="stack">
          <section className="card">
            <h2>Limits for each cycle</h2>
            <ul className="clean small">
              <li>Up to {s.cycle_task_limit} internal step(s) per cycle</li>
              <li>{provider.key === "anthropic" ? `${ai.model} agent within the monthly AI cap; cycle worst case ${formatMoney(s.cycle_task_limit * s.ai_task_cost_limit_usd_micros / 10000, "USD")} based on per-task caps` : `Free demo agent. ${provider.note ?? "Connect Anthropic for live agent work."}`}</li>
              <li>Approvals expire after {s.approval_ttl_hours} h</li>
              <li>Company spend cap: {s.global_monthly_spend_cap_minor === null ? "none (per-venture caps still apply)" : `${formatMoney(s.global_monthly_spend_cap_minor, s.currency)}/month`}</li>
              <li>Failed steps are not retried automatically</li>
            </ul>
            <p className="small">
              <Link href="/settings#limits">Change limits</Link>
            </p>
          </section>
          <section className="card">
            <h2>History</h2>
            {cycles.length === 0 ? (
              <Empty>No cycles yet.</Empty>
            ) : (
              <ul className="clean small">
                {cycles.map((c) => (
                  <li key={c.id} style={{ padding: "6px 0", borderBottom: "1px solid var(--border)" }}>
                    <Link href={`/company?cycle=${c.id}`} aria-current={c.id === cycle?.id ? "page" : undefined}>
                      <When iso={c.started_at} />
                    </Link>{" "}
                    <Pill value={c.status} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
