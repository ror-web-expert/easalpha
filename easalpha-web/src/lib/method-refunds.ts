// Refunds per payment method (30 Dec 2026, the client's report: "refunds are not properly separated by payment
// method"). Every table of money per method showed what the method took and nothing of what went back through it. The
// server now sends the refunds beside it (Refund.by_method_code); these rows are what every screen and printout
// shows: collected, refunded and what the method keeps.
export type MethodMap = Record<string, number> | null | undefined;
export interface MethodNetRow { code: string; collected_minor: number; refunds_minor: number; net_minor: number }

const n = (v: unknown) => Number(v) || 0;

/** True when any method gave money back: only then is there anything to add to a by-method list. */
export const hasMethodRefunds = (refunds: MethodMap): boolean => Object.values(refunds ?? {}).some((v) => n(v) !== 0);

/** One row per method that took money or gave it back, the biggest taker first; a method that only refunded is last. */
export function methodNetRows(collected: MethodMap, refunds: MethodMap): MethodNetRow[] {
  const codes = [...new Set([...Object.keys(collected ?? {}), ...Object.keys(refunds ?? {}).filter((k) => n(refunds?.[k]) !== 0)])];
  return codes
    .map((code) => ({ code, collected_minor: n(collected?.[code]), refunds_minor: n(refunds?.[code]), net_minor: n(collected?.[code]) - n(refunds?.[code]) }))
    .sort((a, b) => b.collected_minor - a.collected_minor || a.code.localeCompare(b.code));
}

/** The totals row under the methods. */
export function methodNetTotals(rows: MethodNetRow[]): Omit<MethodNetRow, "code"> {
  return rows.reduce((t, r) => ({ collected_minor: t.collected_minor + r.collected_minor, refunds_minor: t.refunds_minor + r.refunds_minor, net_minor: t.net_minor + r.net_minor }), { collected_minor: 0, refunds_minor: 0, net_minor: 0 });
}

/** "Cash Rs 422 (Rs 522 less Rs 100 refunded)": one method on one line, for a PDF cell or a chip. */
export function methodNetText(row: MethodNetRow, label: string, money: (minor: number) => string): string {
  return row.refunds_minor ? `${label} ${money(row.net_minor)} (${money(row.collected_minor)} less ${money(row.refunds_minor)} refunded)` : `${label} ${money(row.collected_minor)}`;
}
