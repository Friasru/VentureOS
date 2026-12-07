import { ENTRY_TYPE_LABELS, expenseLine, formatMoney, targetProgress, type FinancialSummary } from "@/domain/finance";
import { Money, Prov } from "./ui";

/** Financial lines shown separately with provenance, per the net-profit definition. */
export function FinancialPanel({ s, period, targetMinor, compact }: { s: FinancialSummary; period: string; targetMinor?: number; compact?: boolean }) {
  const c = s.currency;
  const adsOther = expenseLine(s, ["ad_spend", "other_expense"]);
  const progress = targetMinor !== undefined ? targetProgress(s.net, targetMinor) : null;
  const line = (label: string, minor: number | null, prov: Parameters<typeof Prov>[0]["p"], neg = false, unknownCount = 0) => (
    <div className="fin-line">
      <span>{label}</span>
      <span className="row">
        {unknownCount > 0 && minor !== null ? <span className="pill warn">+{unknownCount} unknown</span> : null}
        <Money minor={minor === null ? null : neg ? -minor : minor} currency={c} />
        <Prov p={prov} />
      </span>
    </div>
  );
  const L = s.lines;
  return (
    <div>
      <p className="muted small">
        {period} · {c} · net profit = gross revenue − refunds − fees − direct costs − other recorded expenses
      </p>
      {s.entryCount === 0 ? (
        <div className="empty">
          No financial entries in {c} for this period.
          {s.excludedOtherCurrency > 0 && ` ${s.excludedOtherCurrency} entr${s.excludedOtherCurrency === 1 ? "y" : "ies"} in another currency excluded (no conversion applied).`}
        </div>
      ) : (
        <>
          {line(ENTRY_TYPE_LABELS.gross_revenue, L.gross_revenue.unknownCount ? null : L.gross_revenue.total, L.gross_revenue.provenance)}
          {line(ENTRY_TYPE_LABELS.refund, L.refund.unknownCount ? null : L.refund.total, L.refund.provenance, true)}
          {line(ENTRY_TYPE_LABELS.fee, L.fee.unknownCount ? null : L.fee.total, L.fee.provenance, true)}
          {line(ENTRY_TYPE_LABELS.direct_cost, L.direct_cost.unknownCount ? null : L.direct_cost.total, L.direct_cost.provenance, true)}
          {line("Advertising & other expenses", adsOther.total, adsOther.provenance, true)}
          <div className="fin-line" style={{ borderTop: "1px solid var(--border)", marginTop: 4, paddingTop: 10 }}>
            <strong>Net profit</strong>
            <span className="row">
              {s.net === null ? (
                <span className="pill warn">Incomplete data — {s.unknownCount} unknown amount(s)</span>
              ) : (
                <span className="fin-total">{formatMoney(s.net, c)}</span>
              )}
              <Prov p={s.netProvenance} />
            </span>
          </div>
          {s.net === null && (
            <p className="small muted">
              Subtotal of known items only: {formatMoney(s.knownSubtotal, c)}. This is not net profit; unknown amounts are not treated as zero.
            </p>
          )}
          {s.excludedOtherCurrency > 0 && (
            <p className="small" style={{ color: "var(--warn)" }}>
              {s.excludedOtherCurrency} entr{s.excludedOtherCurrency === 1 ? "y" : "ies"} in another currency excluded (no conversion applied).
            </p>
          )}
        </>
      )}
      {progress && targetMinor !== undefined && !compact && (
        <div style={{ marginTop: 12 }}>
          <div className="row between small">
            <span>Target progress (planning metric, not a forecast)</span>
            <span>
              {progress.ratio === null
                ? targetMinor <= 0
                  ? "No target set"
                  : "Cannot compute — net profit incomplete"
                : `${Math.round(progress.ratio * 100)}% of ${formatMoney(targetMinor, c)}`}
            </span>
          </div>
          <div className="progress" aria-hidden="true">
            <div style={{ width: `${Math.max(0, Math.min(100, (progress.ratio ?? 0) * 100))}%` }} />
          </div>
          {progress.over ? <p className="small" style={{ color: "var(--ok)", marginTop: 6 }}>Above target by {formatMoney(progress.over, c)}.</p> : null}
        </div>
      )}
    </div>
  );
}
