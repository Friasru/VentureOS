// View helpers that combine repo reads with domain rules.
import { listEntries, getSettings, listProposals, listProjects, type Venture } from "./repo";
import { expenseLine, shiftMonth, summarize, type FinancialSummary } from "@/domain/finance";
import type { MonthPoint } from "@/components/BarChart";

export function monthSummary(f: { month: string; ventureId?: string; projectId?: string; platform?: string }): FinancialSummary {
  return summarize(listEntries(f), getSettings().currency);
}

export function monthlySeries(endMonth: string, months: number, ventureId?: string): MonthPoint[] {
  const currency = getSettings().currency;
  const out: MonthPoint[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const m = shiftMonth(endMonth, -i);
    const s = summarize(listEntries({ month: m, ventureId }), currency);
    out.push({ month: m, revenue: s.lines.gross_revenue.total, expenses: expenseLine(s, ["refund", "fee", "direct_cost", "ad_spend", "other_expense"]).total });
  }
  return out;
}

export function ventureCounts(v: Venture) {
  return {
    activeProjects: listProjects(v.id).filter((p) => p.status === "active").length,
    pending: listProposals({ ventureId: v.id, status: "pending" }).length,
  };
}

