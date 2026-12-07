import Link from "next/link";
import { ready } from "@/server/db";
import * as repo from "@/server/repo";
import { monthSummary, monthlySeries } from "@/server/views";
import { OfficeScene, type OfficeRoom } from "@/components/office/OfficeScene";
import { asStatus } from "@/components/office/model";
import { FinancialPanel } from "@/components/FinancialPanel";
import { BarChart } from "@/components/BarChart";
import { Empty, Flash, Money, Prov, When } from "@/components/ui";
import { runCycleAction, settingsAction } from "@/server/actions";
import { blockersFor } from "@/server/company";
import { ConfirmButton } from "@/components/ConfirmButton";
import { Pill } from "@/components/ui";
import { formatMoney, targetProgress } from "@/domain/finance";
import { ACTION_TYPES } from "@/domain/rules";
import { anthropicStatus } from "@/agents/registry";

export default async function Overview({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await ready();
  const sp = await searchParams;
  const s = repo.getSettings();
  const ai = anthropicStatus();
  const total = monthSummary({ month: s.reporting_month });
  const ventures = repo.listVentures();
  const pending = repo.listProposals({ status: "pending" });
  const activity = repo.listActivity({ limit: 10 });
  const vName = new Map(repo.listVentures(true).map((v) => [v.id, v.name]));
  const latest = repo.latestTaskByRole();
  const progress = targetProgress(total.net, s.monthly_target_minor);
  const cycle = repo.listCycles(1)[0];
  const cycleItems = cycle ? repo.planItemsFor(cycle.id) : [];
  const openItems = repo.openPlanItems();
  const attention = openItems.filter((i) => i.state === "needs_attention" || i.state === "failed");
  const rooms: OfficeRoom[] = ventures.map((v) => {
    const fs = monthSummary({ month: s.reporting_month, ventureId: v.id });
    return {
      id: v.id,
      name: v.name,
      kind: v.kind,
      status: v.status,
      pending: pending.filter((p) => p.venture_id === v.id).length,
      net: fs.net,
      netProvenance: fs.netProvenance,
      activeProject: repo.listProjects(v.id).find((p) => p.status === "active")?.name ?? null,
      blockers: v.status === "active" ? blockersFor(v).length : 0,
      agents: repo.listRoles(v.id).map((r) => {
        const t = latest.get(r.id);
        return { id: r.id, name: r.name, status: asStatus(repo.agentStatus(r, v, !!s.global_paused, t)), taskId: t?.id ?? null, taskBrief: t?.brief ?? null };
      }),
    };
  });

  return (
    <div>
      <Flash sp={sp} />
      <div className="page-head">
        <div>
          <h1>Agency overview</h1>
          <p className="muted small">
            Reporting month <strong>{s.reporting_month}</strong> · {s.currency} · target {formatMoney(s.monthly_target_minor, s.currency)} net profit. Select the goal board, an
            agent, a work area or an approval tray to open its details.
          </p>
        </div>
        <form action={settingsAction} className="row" aria-label="Edit monthly target">
          <input type="hidden" name="currency" value={s.currency} />
          <input type="hidden" name="reportingMonth" value={s.reporting_month} />
          <input type="hidden" name="timezone" value={s.timezone} />
          <label htmlFor="target" style={{ margin: 0 }}>Monthly target ({s.currency})</label>
          <input id="target" name="target" defaultValue={(s.monthly_target_minor / 100).toFixed(2)} style={{ width: 120 }} inputMode="decimal" />
          <button type="submit">Save target</button>
        </form>
      </div>

      <OfficeScene
        goal={{
          month: s.reporting_month,
          currency: s.currency,
          targetMinor: s.monthly_target_minor,
          net: total.net,
          knownSubtotal: total.knownSubtotal,
          unknownCount: total.unknownCount,
          provenance: total.netProvenance,
          ratio: progress.ratio,
          over: progress.over,
        }}
        rooms={rooms}
        pending={pending.length}
        globalPaused={!!s.global_paused}
      />

      <section className="card" style={{ marginTop: 16 }} aria-labelledby="loop-h">
        <div className="row between">
          <h2 id="loop-h">What the company is doing</h2>
          <div className="row">
            <Link href="/company" className="small">Open company loop</Link>
            <form action={runCycleAction}>
              <ConfirmButton
                className="primary"
                disabled={!!s.global_paused}
                message={`Run one company cycle now?\n\nUp to ${s.cycle_task_limit} internal step(s). ${ai.configured ? `The connected ${ai.model} agent will be used. Model spend is capped at $${(s.cycle_task_limit * s.ai_task_cost_limit_usd_micros / 1_000_000).toFixed(2)} worst case for this cycle (${s.cycle_task_limit} steps × per-task limit).` : "The demo provider will be used because no Anthropic API key is configured."} External actions are not published by this cycle.`}
              >
                Run extra cycle now
              </ConfirmButton>
            </form>
          </div>
        </div>
        {!cycle ? (
          <Empty>No company cycle has run yet. A cycle plans each venture&apos;s next steps, explains why, and runs the internal ones.</Empty>
        ) : (
          <>
            <p className="small">
              Last cycle <When iso={cycle.started_at} /> <Pill value={cycle.status} /> · {cycle.summary}
            </p>
            <ul className="clean small">
              {cycleItems
                .filter((i) => i.step !== "blocker")
                .slice(0, 6)
                .map((i) => (
                  <li key={i.id} style={{ padding: "3px 0" }}>
                    <Pill value={i.state} /> {i.proposal_id ? <Link href={`/approvals/${i.proposal_id}`}>{i.title}</Link> : i.task_id ? <Link href={`/work/${i.task_id}`}>{i.title}</Link> : i.title}
                    <span className="muted"> · {vName.get(i.venture_id)}</span>
                  </li>
                ))}
            </ul>
          </>
        )}
        {attention.length > 0 && (
          <p className="small" style={{ color: "var(--warn)", marginTop: 8 }}>
            {attention.length} item{attention.length === 1 ? "" : "s"} need{attention.length === 1 ? "s" : ""} your attention. <Link href="/company">Review</Link>
          </p>
        )}
      </section>

      <h2>Details</h2>
      <div className="grid g-main">
        <section className="card" aria-labelledby="fin-h">
          <h2 id="fin-h">All ventures — {s.reporting_month}</h2>
          <FinancialPanel s={total} period={s.reporting_month} targetMinor={s.monthly_target_minor} />
          <p className="small muted" style={{ marginTop: 8 }}>The target is a planning metric. It is not a forecast, guarantee or spending authorization.</p>
        </section>
        <section className="card" aria-labelledby="ap-h">
          <div className="row between">
            <h2 id="ap-h">Pending approvals</h2>
            <Link href="/approvals?status=pending" className="small">Open inbox</Link>
          </div>
          {pending.length === 0 ? (
            <Empty>Nothing waiting for a decision.</Empty>
          ) : (
            <ul className="clean" style={{ listStyle: "none", padding: 0 }}>
              {pending.slice(0, 6).map((p) => (
                <li key={p.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
                  <Link href={`/approvals/${p.id}`}>{p.title}</Link>
                  <div className="small muted">
                    {vName.get(p.venture_id)} · {ACTION_TYPES[p.action_type as keyof typeof ACTION_TYPES] ?? p.action_type} · cost{" "}
                    <Money minor={p.expected_cost_minor} currency={p.currency} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card" style={{ marginTop: 16 }} aria-labelledby="tr-h">
        <div className="row between">
          <h2 id="tr-h">Revenue and expenses, last 6 months ({s.currency})</h2>
          <Prov p={total.netProvenance} />
        </div>
        <BarChart data={monthlySeries(s.reporting_month, 6)} currency={s.currency} />
      </section>

      <section className="card" style={{ marginTop: 16 }} aria-labelledby="act-h">
        <div className="row between">
          <h2 id="act-h">Recent work and changes</h2>
          <Link href="/activity" className="small">All activity</Link>
        </div>
        {activity.length === 0 ? (
          <Empty>No activity yet.</Empty>
        ) : (
          activity.map((e) => (
            <div key={e.id} className="event">
              <span className="small muted"><When iso={e.ts} /></span>
              <span>
                {e.summary}
                <span className="small muted"> · {e.actor}{e.venture_id ? ` · ${vName.get(e.venture_id)}` : ""}</span>
              </span>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
