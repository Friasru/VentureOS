// The overview's pixel-art agency floor. Pure presentation: every value comes from existing
// repo/finance calculations, and every element is a plain link to an existing page.
import Link from "next/link";
import { formatMoney, type ProvenanceLabel } from "@/domain/finance";
import type { VentureKind } from "@/domain/rules";
import { AGENT, AGENT_LOOKS, BUBBLE, MAILBOX, MONITOR, PROPS, Pixels, Sprite, StatusIcon, TRAY, TRAY_EMPTY } from "./pixel";
import { MotionToggle } from "./MotionToggle";
import { LiveRefresh } from "./LiveRefresh";
import { PROV_TAG, PX, STATUS_META, agentHref, approvalsHref, goalHref, progressBlocks, roomHref, type AgentStatus } from "./model";

export interface OfficeAgent {
  id: string;
  name: string;
  status: AgentStatus;
  taskId: string | null;
  taskBrief: string | null;
}
export interface OfficeRoom {
  id: string;
  name: string;
  kind: VentureKind;
  status: "active" | "paused" | "archived";
  pending: number;
  net: number | null;
  netProvenance: ProvenanceLabel;
  activeProject: string | null;
  agents: OfficeAgent[];
  /** Missing connections / human steps from the latest company cycle. */
  blockers: number;
}
export interface OfficeGoal {
  month: string;
  currency: string;
  targetMinor: number;
  net: number | null;
  knownSubtotal: number;
  unknownCount: number;
  provenance: ProvenanceLabel;
  ratio: number | null;
  over: number | null;
}

const KIND_LABEL: Record<VentureKind, string> = { video: "Video studio", roblox: "Roblox game studio", shop: "Online shop" };

function ProvTag({ p }: { p: ProvenanceLabel }) {
  const t = PROV_TAG[p];
  return (
    <span className="px-tag" style={{ color: t.color, borderColor: t.color }}>
      <span aria-hidden="true">{t.glyph}</span> {t.text}
    </span>
  );
}

function GoalBoard({ g, pending, globalPaused }: { g: OfficeGoal; pending: number; globalPaused: boolean }) {
  const money = (m: number) => formatMoney(m, g.currency);
  const blocks = progressBlocks(g.ratio);
  const pct = g.ratio === null ? null : Math.round(g.ratio * 100);
  const status =
    g.targetMinor <= 0
      ? "No target set"
      : g.net === null
        ? `Progress unavailable: ${g.unknownCount} unknown amount${g.unknownCount === 1 ? "" : "s"}`
        : `${pct}% of target${g.over ? ` · ${money(g.over)} above target` : ""}`;
  const netText = g.net === null ? "Incomplete data" : money(g.net);
  const label = `Monthly net profit goal for ${g.month}. Net profit: ${netText} (${PROV_TAG[g.provenance].text}). Target: ${money(g.targetMinor)}. ${status}. Open performance.`;
  return (
    <div className="goal-wrap">
      <Link href={goalHref(g.month)} className="goal-board" aria-label={label} title="Open performance for this month">
        <div className="gb-title">Monthly net profit goal</div>
        <div className="gb-meta">
          {g.month} · {g.currency}
        </div>
        <div className="gb-row">
          <div>
            <div className="gb-k">Net profit</div>
            <div className={`gb-big ${g.net === null ? "gb-warn" : g.net < 0 ? "gb-neg" : ""}`}>{netText}</div>
            <ProvTag p={g.provenance} />
          </div>
          <div className="gb-target">
            <div className="gb-k">Target</div>
            <div className="gb-mid">{money(g.targetMinor)}</div>
            <span className="px-tag" style={{ color: PX.silver, borderColor: PX.silver }}>
              Planning target
            </span>
          </div>
        </div>
        <div className="gb-bar" aria-hidden="true">
          {Array.from({ length: 20 }, (_, i) => (
            <span key={i} className={i < blocks ? "on" : ""} />
          ))}
        </div>
        <div className="gb-status">{status}</div>
        {g.net === null && g.unknownCount > 0 && (
          <div className="gb-note">Known items subtotal {money(g.knownSubtotal)}. This is not net profit.</div>
        )}
        <div className="gb-foot">A planning metric, not a forecast or a spending authorization.</div>
      </Link>
      <div className="goal-under">
        <Link href={approvalsHref()} className={`mailbox ${pending ? "has" : ""}`} title="Open pending approvals">
          <Sprite rows={MAILBOX} palette={{ R: pending ? PX.red : PX.slate, W: PX.white, L: PX.silver }} scale={3} />
          <span>
            <strong>{pending}</strong> pending approval{pending === 1 ? "" : "s"}
          </span>
        </Link>
        {globalPaused && (
          <span className="px-chip px-chip-warn">
            <span aria-hidden="true">‖</span> Global pause on
          </span>
        )}
      </div>
    </div>
  );
}

function Station({ a, look }: { a: OfficeAgent; look: (typeof AGENT_LOOKS)[number] }) {
  const meta = STATUS_META[a.status];
  const grey = a.status === "paused";
  const palette = {
    H: grey ? PX.slate : look.H,
    T: grey ? PX.silver : look.T,
    D: grey ? PX.slate : look.D,
    S: PX.skin,
    E: PX.ink,
  };
  const label = `${a.name}: ${meta.label}. ${a.taskBrief ? `Last task: ${a.taskBrief}.` : "No tasks yet."} Open ${a.taskId ? "task" : "task history"}.`;
  return (
    <Link href={agentHref(a.id, a.taskId)} className={`station st-${a.status}`} aria-label={label} title={label}>
      <svg className="px" viewBox="0 0 24 25" width={96} height={100} shapeRendering="crispEdges" aria-hidden="true" focusable="false">
        <Pixels rows={AGENT} palette={palette} x={2} y={7} className="body" />
        <rect x={0} y={15} width={24} height={2} fill={PX.wood} />
        <rect x={0} y={17} width={24} height={5} fill={PX.woodDark} />
        <rect x={1} y={22} width={2} height={3} fill={PX.woodDark} />
        <rect x={21} y={22} width={2} height={3} fill={PX.woodDark} />
        <g className="hands">
          <rect className="hand-l" x={4} y={15} width={2} height={1} fill={PX.skin} />
          <rect className="hand-r" x={10} y={15} width={2} height={1} fill={PX.skin} />
        </g>
        <Pixels rows={MONITOR} palette={{ B: PX.dark, x: meta.screen }} x={15} y={7} className="screen" />
        {a.status === "working" && (
          <g className="code" fill={PX.navy}>
            <rect x={16} y={8} width={4} height={1} />
            <rect x={16} y={9} width={3} height={1} />
            <rect x={17} y={10} width={4} height={1} />
            <rect x={16} y={11} width={2} height={1} />
          </g>
        )}
        <g className="bubble">
          <Pixels rows={BUBBLE} palette={{ W: PX.white, F: PX.ink }} x={13} y={0} />
          <Pixels rows={meta.icon} palette={{ "#": meta.color }} x={14} y={1} />
        </g>
      </svg>
      <span className="st-name">{a.name}</span>
      <span className="st-badge" style={{ color: meta.color, borderColor: meta.color }}>
        <StatusIcon icon={meta.icon} color={meta.color} scale={2} />
        {meta.label}
      </span>
    </Link>
  );
}

function Room({ r, month, currency }: { r: OfficeRoom; month: string; currency: string }) {
  const nameId = `room-${r.id}`;
  return (
    <article className={`room room-${r.kind} ${r.status !== "active" ? "room-paused" : ""}`} aria-labelledby={nameId}>
      <div className="room-wall">
        <Link href={roomHref(r.id)} className="room-sign" title={`Open ${r.name}`}>
          <span id={nameId} className="rs-name">{r.name}</span>
          <span className="rs-kind">{KIND_LABEL[r.kind]}</span>
        </Link>
        <span className="room-props" aria-hidden="true">
          {PROPS[r.kind].map((p) => (
            <Sprite key={p.label} rows={p.rows} palette={p.palette} scale={3} />
          ))}
        </span>
        <Link href={approvalsHref(r.id)} className={`tray ${r.pending ? "has" : ""}`} title={`Pending approvals for ${r.name}`}>
          <Sprite rows={r.pending ? TRAY : TRAY_EMPTY} palette={{ P: PX.white, W: PX.silver }} scale={3} />
          <span>
            <strong>{r.pending}</strong> pending
          </span>
        </Link>
      </div>
      {r.status !== "active" && (
        <div className="room-banner">
          <span aria-hidden="true">‖</span> Venture {r.status}
        </div>
      )}
      {r.blockers > 0 && (
        <Link href={`${roomHref(r.id)}#blockers`} className="room-banner room-blockers" title={`Open blockers for ${r.name}`}>
          <span aria-hidden="true">!</span> {r.blockers} blocker{r.blockers === 1 ? "" : "s"}: missing connection or human step
        </Link>
      )}
      <div className="room-floor">
        {r.agents.length === 0 ? (
          <p className="px-empty">No agent roles.</p>
        ) : (
          r.agents.map((a, i) => <Station key={a.id} a={a} look={AGENT_LOOKS[i % AGENT_LOOKS.length]} />)
        )}
      </div>
      <Link href={roomHref(r.id)} className="room-foot">
        <span>
          Net {month}: <strong>{r.net === null ? "Incomplete data" : formatMoney(r.net, currency)}</strong>
        </span>
        <ProvTag p={r.netProvenance} />
        <span className="rf-proj">{r.activeProject ? `Active: ${r.activeProject}` : "No active project"}</span>
      </Link>
    </article>
  );
}

export function OfficeScene({ goal, rooms, pending, globalPaused }: { goal: OfficeGoal; rooms: OfficeRoom[]; pending: number; globalPaused: boolean }) {
  return (
    <section className="office" aria-labelledby="office-h">
      <LiveRefresh active={rooms.some((r) => r.agents.some((a) => a.status === "working" || a.status === "queued"))} />
      <h2 id="office-h" className="sr-only">
        Agency floor
      </h2>
      <div className="office-top">
        <GoalBoard g={goal} pending={pending} globalPaused={globalPaused} />
        <aside className="office-legend" aria-label="Agent status legend">
          <div className="ol-title">Agent states</div>
          <ul>
            {(Object.keys(STATUS_META) as AgentStatus[]).map((k) => (
              <li key={k} style={{ color: STATUS_META[k].color }}>
                <StatusIcon icon={STATUS_META[k].icon} color={STATUS_META[k].color} scale={2} />
                <span>{STATUS_META[k].label}</span>
              </li>
            ))}
          </ul>
          <MotionToggle />
        </aside>
      </div>
      <div className="rooms">
        {rooms.length === 0 ? (
          <Link href="/ventures" className="room room-empty">
            Empty office. Create a venture to open a work area.
          </Link>
        ) : (
          rooms.map((r) => <Room key={r.id} r={r} month={goal.month} currency={goal.currency} />)
        )}
      </div>
    </section>
  );
}
