// The simple Home's two tools (31 Dec 2026): the cashier's day as text for WhatsApp, and the calculator's arithmetic.
import { formatDate } from "./dates";
import { formatMoney } from "./money";
import type { MyTill } from "./types";

const methodName = (code: string) => code.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export interface DayRow { label: string; value: string }
/** The rows of the Daily Sales popup, its slip and its WhatsApp message: one list, so the three never differ. */
export function dayRows(t: MyTill, currency?: string): DayRow[] {
  const m = (v: number) => (v < 0 ? `-${formatMoney(-v, currency)}` : formatMoney(v, currency));
  const refunds = t.refunds_by_method ?? {};
  const methods = [...new Set([...Object.keys(t.by_method ?? {}), ...Object.keys(refunds)])].filter((k) => t.by_method?.[k] || refunds[k]);
  return [
    { label: "Orders taken", value: String(t.orders_taken_today) },
    { label: "Payments", value: String(t.payments_today) },
    { label: "Collected", value: m(t.collected_today_minor) },
    ...methods.flatMap((k) => [{ label: methodName(k), value: m(t.by_method?.[k] ?? 0) }, ...(refunds[k] ? [{ label: `${methodName(k)} refunded`, value: m(-Math.abs(refunds[k])) }] : [])]),
    { label: "In my drawer", value: m(t.drawer_balance_minor) },
  ];
}
export function dayText(t: MyTill, who: { business?: string; cashier?: string }, currency?: string): string {
  return [`*${who.business ?? "Daily sales"}*`, `Daily sales, ${formatDate(t.business_day)}`, who.cashier ? `Cashier: ${who.cashier}` : null, "", ...dayRows(t, currency).map((r) => `${r.label}: ${r.value}`)].filter((x): x is string => x !== null).join("\n");
}

/** A pocket calculator: it works from left to right, as the one on the counter does. */
export interface Calc { shown: string; held: number | null; op: string | null; fresh: boolean }
export const CALC_START: Calc = { shown: "0", held: null, op: null, fresh: true };
const tidy = (n: number) => (Number.isFinite(n) ? String(Number(n.toPrecision(12))) : "Error");
const work = (a: number, op: string, b: number) => (op === "+" ? a + b : op === "-" ? a - b : op === "×" ? a * b : a / b);
export function calcPress(c: Calc, key: string): Calc {
  if (key === "C" || c.shown === "Error") return /^\d$/.test(key) ? { ...CALC_START, shown: key, fresh: false } : CALC_START;
  if (/^\d$/.test(key)) return { ...c, shown: c.fresh || c.shown === "0" ? key : c.shown.length < 12 ? c.shown + key : c.shown, fresh: false };
  if (key === ".") return c.fresh ? { ...c, shown: "0.", fresh: false } : c.shown.includes(".") ? c : { ...c, shown: `${c.shown}.` };
  if (key === "⌫") return c.fresh ? c : { ...c, shown: c.shown.length > 1 ? c.shown.slice(0, -1) : "0" };
  const now = Number(c.shown);
  // As on a counter calculator: 500 + 10 % adds 10% of 500; anywhere else % is a hundredth.
  if (key === "%") return { ...c, shown: tidy(c.held !== null && (c.op === "+" || c.op === "-") ? (c.held * now) / 100 : now / 100), fresh: false };
  if (key === "=") return c.op && c.held !== null ? { shown: tidy(work(c.held, c.op, now)), held: null, op: null, fresh: true } : { ...c, fresh: true };
  // An operator pressed right after another replaces it.
  if (c.op && c.held !== null && !c.fresh) { const r = tidy(work(c.held, c.op, now)); return r === "Error" ? { ...CALC_START, shown: r } : { shown: r, held: Number(r), op: key, fresh: true }; }
  return { ...c, held: now, op: key, fresh: true };
}
