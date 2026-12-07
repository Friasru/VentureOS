import Link from "next/link";
import { ready } from "@/server/db";
import * as repo from "@/server/repo";
import { Flash, Pill, When } from "@/components/ui";
import { ConfirmButton } from "@/components/ConfirmButton";
import { agentPauseAction, aiCostLimitAction, checkConnectionAction, globalPauseAction, limitsAction, settingsAction, spendCapAction, ventureStatusAction } from "@/server/actions";
import { connectionState } from "@/server/health";
import { robloxTestConfig } from "@/adapters/robloxTest";
import { anthropicStatus } from "@/agents/registry";
import { MAX_TOKENS, PRICES, formatUsd } from "@/agents/anthropic";
import { robloxIntegrationStatus } from "@/adapters";
import { youtubeConfig } from "@/adapters/youtube";
import { youtubeTrendsAvailable } from "@/adapters/youtubeTrends";

export default async function Settings({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await ready();
  const sp = await searchParams;
  const s = repo.getSettings();
  const ventures = repo.listVentures();
  const integrations = repo.listIntegrations();
  const ai = anthropicStatus();
  const price = PRICES[ai.model];
  const roblox = robloxIntegrationStatus();
  const conn = (key: string, configured: boolean) => connectionState(configured, integrations.find((i) => i.key === key));
  const aiConn = conn("anthropic", ai.configured);
  const rbxConn = conn("roblox", roblox.configured);
  const youtube = youtubeConfig();
  const ytConn = conn("youtube", youtube.configured);

  return (
    <div>
      <Flash sp={sp} />
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="muted">Operator: {s.operator_name} · last updated <When iso={s.updated_at} /></p>
        </div>
      </div>

      <div className="grid g2">
        <form action={settingsAction} className="card">
          <h2>Reporting &amp; target</h2>
          <div className="fields">
            <div>
              <label htmlFor="target">Monthly net profit target</label>
              <input id="target" name="target" required inputMode="decimal" defaultValue={(s.monthly_target_minor / 100).toFixed(2)} />
            </div>
            <div>
              <label htmlFor="currency">Currency (ISO code)</label>
              <input id="currency" name="currency" required maxLength={3} defaultValue={s.currency} />
            </div>
            <div>
              <label htmlFor="reportingMonth">Reporting month</label>
              <input id="reportingMonth" name="reportingMonth" type="month" required defaultValue={s.reporting_month} />
            </div>
            <div>
              <label htmlFor="timezone">Timezone (IANA)</label>
              <input id="timezone" name="timezone" required defaultValue={s.timezone} />
            </div>
          </div>
          <p className="small muted" style={{ marginTop: 10 }}>
            The target is a planning metric. It never raises budgets, increases risk or relaxes approvals. Changing currency does not convert existing
            entries; entries in other currencies are excluded from totals and flagged.
          </p>
          <button type="submit" className="primary">Save settings</button>
        </form>

        <section className="card">
          <h2>Pause controls</h2>
          <form action={globalPauseAction} className="row between" style={{ marginBottom: 12 }}>
            <span>Global pause <Pill value={s.global_paused ? "paused" : "active"} label={s.global_paused ? "ON" : "off"} /></span>
            <input type="hidden" name="paused" value={s.global_paused ? "0" : "1"} />
            <ConfirmButton className={s.global_paused ? "ok" : "danger"} message={s.global_paused ? undefined : "Pause all new work? History is kept; nothing in progress is cancelled or reversed."}>
              {s.global_paused ? "Resume all" : "Pause all"}
            </ConfirmButton>
          </form>
          <p className="small muted">A pause stops new tasks and executions. It preserves history and does not cancel or reverse anything already done.</p>
          {ventures.map((v) => (
            <div key={v.id} style={{ padding: "8px 0", borderTop: "1px solid var(--border)" }}>
              <form action={ventureStatusAction} className="row between">
                <span><Link href={`/ventures/${v.id}`}>{v.name}</Link> <Pill value={v.status} /></span>
                <input type="hidden" name="ventureId" value={v.id} />
                <input type="hidden" name="status" value={v.status === "paused" ? "active" : "paused"} />
                <ConfirmButton message={v.status === "paused" ? undefined : `Pause ${v.name}?`}>{v.status === "paused" ? "Resume" : "Pause"}</ConfirmButton>
              </form>
              <div className="row small" style={{ marginTop: 6 }}>
                {repo.listRoles(v.id).map((r) => (
                  <form key={r.id} action={agentPauseAction}>
                    <input type="hidden" name="roleId" value={r.id} />
                    <input type="hidden" name="paused" value={r.paused ? "0" : "1"} />
                    <button type="submit" title={r.paused ? `Resume ${r.name}` : `Pause ${r.name}`}>
                      {r.name}: {r.paused ? "paused — resume" : "pause"}
                    </button>
                  </form>
                ))}
              </div>
            </div>
          ))}
        </section>

        <form action={limitsAction} className="card" id="limits">
          <h2>Operating limits</h2>
          <div className="fields">
            <div>
              <label htmlFor="approvalTtlHours">Approval validity (hours)</label>
              <input id="approvalTtlHours" name="approvalTtlHours" required inputMode="numeric" defaultValue={s.approval_ttl_hours} />
            </div>
            <div>
              <label htmlFor="cycleTaskLimit">Steps per company cycle</label>
              <input id="cycleTaskLimit" name="cycleTaskLimit" required inputMode="numeric" defaultValue={s.cycle_task_limit} />
            </div>
            <div>
              <label htmlFor="maxTaskAttempts">Attempts per agent task</label>
              <input id="maxTaskAttempts" name="maxTaskAttempts" required inputMode="numeric" defaultValue={s.max_task_attempts} />
            </div>
            <div>
              <label htmlFor="maxTaskSeconds">Time per agent task (seconds)</label>
              <input id="maxTaskSeconds" name="maxTaskSeconds" required inputMode="numeric" defaultValue={s.max_task_seconds} />
            </div>
            <div>
              <label htmlFor="globalCap">Company spend cap ({s.currency} / month, blank = none)</label>
              <input id="globalCap" name="globalCap" inputMode="decimal" defaultValue={s.global_monthly_spend_cap_minor === null ? "" : (s.global_monthly_spend_cap_minor / 100).toFixed(2)} />
            </div>
            <div>
              <label htmlFor="aiMonthlyCap">Monthly AI spend cap for the company loop (USD, blank = paid agents off)</label>
              <input id="aiMonthlyCap" name="aiMonthlyCap" inputMode="decimal" defaultValue={s.ai_monthly_cap_usd_micros === null ? "" : (s.ai_monthly_cap_usd_micros / 1e6).toFixed(2)} />
            </div>
            <div>
              <label htmlFor="autopilotLive">
                <input id="autopilotLive" name="autopilotLive" type="checkbox" defaultChecked={!!s.autopilot_live_actions} /> Autopilot may run live and paid actions
              </label>
            </div>
          </div>
          <p className="small muted" style={{ marginTop: 10 }}>
            An approval stops authorizing anything after this many hours, or as soon as the action changes. The company cap applies across all
            ventures on top of each venture&apos;s cap; unknown spend blocks spend actions. A cycle never starts more internal steps than the step limit
            (0 = plan only). Each agent task stops retrying at the attempt or time limit; paid model spend for all attempts together stays under the
            per-task cost limit. The company loop uses the paid AI model only while a monthly AI cap is set and has room for one more task at the
            per-task limit; each paid task&apos;s cost is recorded as an estimated expense, so it lowers profit. With &quot;Autopilot may run live and paid
            actions&quot; off (the default), anything that would reach a live platform or spend money waits in Approvals for you. With it on, autopilot runs
            those itself, and a paid action still needs both the company cap and that venture&apos;s cap set and an exact cost.
          </p>
          <button type="submit" className="primary">Save limits</button>
        </form>

        <section className="card">
          <h2>Venture spend caps ({s.currency} / month)</h2>
          <p className="small muted">Checked when an approved action with a cost runs. Unknown costs on spend actions are blocked, never assumed zero. Blank = no cap.</p>
          {ventures.map((v) => {
            const cap = repo.getSpendCap(v.id);
            return (
              <form key={v.id} action={spendCapAction} className="row" style={{ marginTop: 8 }}>
                <input type="hidden" name="ventureId" value={v.id} />
                <label htmlFor={`cap-${v.id}`} style={{ margin: 0, minWidth: 160 }}>{v.name}</label>
                <input id={`cap-${v.id}`} name="cap" inputMode="decimal" defaultValue={cap?.monthly_cap_minor == null ? "" : (cap.monthly_cap_minor / 100).toFixed(2)} style={{ width: 140 }} />
                {cap && cap.currency !== s.currency && <span className="pill warn">set in {cap.currency}</span>}
                <button type="submit">Save</button>
              </form>
            );
          })}
        </section>

        <form action={aiCostLimitAction} className="card">
          <h2>Anthropic API (all agent roles)</h2>
          <p className="small">
            Status: <Pill value={aiConn.state} label={aiConn.label} /> · model{" "}
            <span className="mono">{ai.model}</span>
            {price ? ` · list price $${price.input}/$${price.output} per million input/output tokens` : " · no known price: calls will be blocked"}
          </p>
          <div className="field">
            <label htmlFor="limit">Per-task cost limit (USD)</label>
            <input id="limit" name="limit" required inputMode="decimal" defaultValue={(s.ai_task_cost_limit_usd_micros / 1_000_000).toFixed(2)} />
          </div>
          <p className="small muted">
            Before each call, the worst case (counted input tokens + {MAX_TOKENS.toLocaleString("en-US")} output tokens at list price
            {price ? `, about ${formatUsd(Math.ceil(MAX_TOKENS * price.output))} for the output alone` : ""}) must fit under this limit. If it does not, or the cost cannot be
            computed, the task is recorded as blocked and no call is made. 0 blocks every call. The demo provider is always free.
          </p>
          <button type="submit" className="primary">Save limit</button>
        </form>

        <section className="card table-wrap">
          <h2>Connections</h2>
          <table>
            <thead><tr><th>Integration</th><th>Status</th><th>Credential</th><th><span className="sr-only">Check</span></th></tr></thead>
            <tbody>
              {integrations.map((i) => (
                <tr key={i.id}>
                  <td>{i.name}<div className="small muted">{i.category} · {i.note}</div></td>
                  <td>
                    {i.key === "youtube" ? (
                      <>
                        <Pill value={ytConn.state} label={ytConn.label} />
                        {i.last_checked_at && <div className="small muted">Checked <When iso={i.last_checked_at} /></div>}
                        {i.check_message && <div className="small muted">{i.check_message}</div>}
                      </>
                    ) : i.key === "roblox" || i.key === "anthropic" || i.key === "youtube_trends" ? (
                      <>
                        <Pill
                          value={i.key === "youtube_trends" ? i.status : (i.key === "roblox" ? rbxConn : aiConn).state}
                          label={i.key === "youtube_trends" ? (i.status === "connected" ? "Verified by chart import" : i.status === "error" ? "Last import failed" : youtubeTrendsAvailable() ? "Configured · not imported" : "Not configured") : (i.key === "roblox" ? rbxConn : aiConn).label}
                        />
                        {i.last_checked_at && <div className="small muted">Checked <When iso={i.last_checked_at} /></div>}
                        {i.check_message && <div className="small muted">{i.check_message}</div>}
                      </>
                    ) : (
                      <Pill value={i.status} />
                    )}
                  </td>
                  <td className="small">
                          {i.key === "youtube_trends" ? (
                            <>
                              <span className="mono">YOUTUBE_API_KEY · YOUTUBE_TRENDS_REGION</span>
                              <div className="muted">{process.env.YOUTUBE_API_KEY ? "Variable is set (value never shown); read-only trend research" : youtubeTrendsAvailable() ? "Using the YouTube sign-in (read-only scope) for the popular chart." : "Not set. Configure it, or sign in to YouTube, to refresh live video popularity signals."}</div>
                            </>
                          ) : i.key === "roblox" ? (
                      <>
                        <span className="mono">ROBLOX_OPEN_CLOUD_API_KEY</span>
                        <div className="muted">{roblox.hasApiKey ? "Variable is set (value never shown)" : "Not set"}</div>
                        <span className="mono">ROBLOX_UNIVERSE_ID</span>
                        <div className="muted">{roblox.universeId ? `Target universe ${roblox.universeId}` : "Not set or invalid"}</div>
                      </>
                    ) : i.key === "youtube" ? (
                      <>
                        <span className="mono">YOUTUBE_CLIENT_ID · YOUTUBE_CLIENT_SECRET · YOUTUBE_REFRESH_TOKEN</span>
                        <div className="muted">{youtube.configured ? "Configured (values never shown). Approved YouTube posts upload the reviewed video." : youtube.problem}</div>
                      </>
                    ) : i.key === "roblox_test" ? (
                      <>
                        <span className="mono">ROBLOX_TEST_API_KEY · ROBLOX_TEST_UNIVERSE_ID · ROBLOX_TEST_PLACE_ID</span>
                        <div className="muted">{robloxTestConfig().configured ? "Configured (values never shown). Used on each build." : robloxTestConfig().problem}</div>
                      </>
                    ) : i.env_var ? (
                      <>
                        <span className="mono">{i.env_var}</span>
                        <div className="muted">
                          {i.key === "anthropic"
                            ? process.env[i.env_var]
                              ? "Variable is set (value never shown)"
                              : "Not set"
                            : process.env[i.env_var]
                              ? "Variable is set, but no adapter is implemented — not connected"
                              : "Not set"}
                        </div>
                      </>
                    ) : (
                      <span className="muted">None needed</span>
                    )}
                  </td>
                  <td>
                    {(i.key === "roblox" && roblox.configured) || (i.key === "anthropic" && ai.configured) || (i.key === "youtube" && youtube.configured) ? (
                      <form action={checkConnectionAction}>
                        <input type="hidden" name="key" value={i.key} />
                        <button type="submit" title={`Read-only check of ${i.name}`}>Check now</button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="small muted" style={{ marginTop: 8 }}>
            Credentials are configured only through environment variables (see <span className="mono">.env.example</span>). Values are never shown, stored in the
            database or written to activity. Roblox needs a key scoped to the configured universe: <span className="mono">game-pass:write</span> to create game passes, <span className="mono">game-pass:read</span> for outcome checks (<span className="mono">developer-product:read</span> only to check older developer-product proposals), and <span className="mono">universe-places</span> write plus <span className="mono">ROBLOX_PLACE_ID</span> to publish builds. &quot;Verified&quot; means the last read-only check succeeded (GET universe and game pass list for Roblox; a model lookup for Anthropic). Write permissions are proven only by an approved action.
          </p>
        </section>
      </div>
    </div>
  );
}
