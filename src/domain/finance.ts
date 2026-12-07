// Pure financial rules. Amounts are integer minor units; null means unknown.
// net profit = gross revenue - refunds - fees - direct costs - other recorded expenses

export const ENTRY_TYPES = ["gross_revenue", "refund", "fee", "direct_cost", "ad_spend", "other_expense"] as const;
export type EntryType = (typeof ENTRY_TYPES)[number];
export const PROVENANCES = ["actual", "estimated", "demo"] as const;
export type Provenance = (typeof PROVENANCES)[number];
export type ProvenanceLabel = Provenance | "mixed" | "none";

export const ENTRY_TYPE_LABELS: Record<EntryType, string> = {
  gross_revenue: "Gross revenue",
  refund: "Refunds",
  fee: "Platform & payment fees",
  direct_cost: "Direct product / production costs",
  ad_spend: "Advertising",
  other_expense: "Other expenses",
};

export interface EntryLike {
  type: EntryType;
  amount_minor: number | null;
  currency: string;
  provenance: Provenance;
}

export interface LineTotal {
  total: number; // sum of known amounts only
  count: number;
  unknownCount: number;
  provenance: ProvenanceLabel;
}

export interface FinancialSummary {
  currency: string;
  lines: Record<EntryType, LineTotal>;
  /** null when any contributing entry is unknown */
  net: number | null;
  /** subtotal of known items; only meaningful to display alongside "incomplete" */
  knownSubtotal: number;
  unknownCount: number;
  netProvenance: ProvenanceLabel;
  /** entries in another currency are excluded, never converted silently */
  excludedOtherCurrency: number;
  entryCount: number;
}

export function provenanceOf(set: Set<Provenance>): ProvenanceLabel {
  if (set.size === 0) return "none";
  if (set.size > 1) return "mixed";
  return [...set][0];
}

export function summarize(entries: EntryLike[], currency: string): FinancialSummary {
  const lines = {} as Record<EntryType, LineTotal>;
  const sets = {} as Record<EntryType, Set<Provenance>>;
  for (const t of ENTRY_TYPES) {
    lines[t] = { total: 0, count: 0, unknownCount: 0, provenance: "none" };
    sets[t] = new Set();
  }
  const all = new Set<Provenance>();
  let excluded = 0;
  for (const e of entries) {
    if (e.currency !== currency) {
      excluded++;
      continue;
    }
    const line = lines[e.type];
    line.count++;
    sets[e.type].add(e.provenance);
    all.add(e.provenance);
    if (e.amount_minor === null) line.unknownCount++;
    else line.total += e.amount_minor;
  }
  for (const t of ENTRY_TYPES) lines[t].provenance = provenanceOf(sets[t]);

  const deductions = ENTRY_TYPES.filter((t) => t !== "gross_revenue").reduce((s, t) => s + lines[t].total, 0);
  const knownSubtotal = lines.gross_revenue.total - deductions;
  const unknownCount = ENTRY_TYPES.reduce((s, t) => s + lines[t].unknownCount, 0);
  return {
    currency,
    lines,
    net: unknownCount > 0 ? null : knownSubtotal,
    knownSubtotal,
    unknownCount,
    netProvenance: provenanceOf(all),
    excludedOtherCurrency: excluded,
    entryCount: entries.length - excluded,
  };
}

/** Expenses for display = fees + refunds + direct + ads + other (null if any unknown). */
export function expenseLine(s: FinancialSummary, types: EntryType[]): { total: number | null; provenance: ProvenanceLabel } {
  const unknown = types.some((t) => s.lines[t].unknownCount > 0);
  const total = types.reduce((sum, t) => sum + s.lines[t].total, 0);
  const provs = new Set<Provenance>();
  for (const t of types) {
    const p = s.lines[t].provenance;
    if (p === "mixed") {
      provs.add("actual");
      provs.add("estimated");
    } else if (p !== "none") provs.add(p);
  }
  return { total: unknown ? null : total, provenance: provenanceOf(provs) };
}

/** Target progress. A target is a planning metric only; this never feeds budgets or approvals. */
export function targetProgress(net: number | null, targetMinor: number): { ratio: number | null; over: number | null } {
  if (net === null || targetMinor <= 0) return { ratio: null, over: null };
  return { ratio: net / targetMinor, over: net > targetMinor ? net - targetMinor : 0 };
}

export function formatMoney(minor: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(minor / 100);
  } catch {
    return `${(minor / 100).toFixed(2)} ${currency}`;
  }
}

export function parseMoneyToMinor(input: string): number | null {
  const s = input.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(parseFloat(s) * 100);
}

export function monthBounds(month: string): { start: string; end: string } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, "0")}` };
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
