import { formatMoney } from "@/domain/finance";

export interface MonthPoint {
  month: string;
  revenue: number;
  expenses: number | null; // null = includes unknown amounts
}

/** Revenue vs expenses per month. Unknown expenses are drawn as a hatched marker, not zero. */
export function BarChart({ data, currency }: { data: MonthPoint[]; currency: string }) {
  const W = 640, H = 200, pad = 28, gw = (W - pad * 2) / Math.max(data.length, 1);
  const max = Math.max(1, ...data.flatMap((d) => [d.revenue, d.expenses ?? 0]));
  const y = (v: number) => H - pad - (v / max) * (H - pad * 2);
  return (
    <figure style={{ margin: 0 }}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Monthly revenue and expenses">
        <defs>
          <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke="#e6b450" strokeWidth="2" />
          </pattern>
        </defs>
        <line x1={pad} x2={W - pad} y1={H - pad} y2={H - pad} stroke="#2a3545" />
        {data.map((d, i) => {
          const x = pad + i * gw + gw * 0.15, bw = gw * 0.3;
          return (
            <g key={d.month}>
              <rect x={x} y={y(d.revenue)} width={bw} height={H - pad - y(d.revenue)} fill="#6aa8ff" rx="2">
                <title>{`${d.month} revenue: ${formatMoney(d.revenue, currency)}`}</title>
              </rect>
              {d.expenses === null ? (
                <rect x={x + bw + 4} y={pad} width={bw} height={H - pad * 2} fill="url(#hatch)" opacity=".5">
                  <title>{`${d.month} expenses: incomplete data (unknown amounts)`}</title>
                </rect>
              ) : (
                <rect x={x + bw + 4} y={y(d.expenses)} width={bw} height={H - pad - y(d.expenses)} fill="#f07178" rx="2">
                  <title>{`${d.month} expenses: ${formatMoney(d.expenses, currency)}`}</title>
                </rect>
              )}
              <text x={x + bw} y={H - 8} textAnchor="middle">{d.month}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="legend">
        <span><i style={{ background: "#6aa8ff" }} />Gross revenue</span>
        <span><i style={{ background: "#f07178" }} />Refunds, fees &amp; expenses</span>
        <span><i style={{ background: "#e6b450" }} />Incomplete (unknown amounts)</span>
      </figcaption>
    </figure>
  );
}
