import type { LocalOrder } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { settingValue } from "@/lib/pricing";

/**
 * The simple till's order views (22 Dec 2026, at the owner's request): the Home quick actions count Preparing, Unpaid
 * and Paid, and open the Orders screen on that view (/pos/orders?show=…). One set of rules for both, so a count on
 * Home is always the number of rows the Orders screen lists.
 */

/** An order still being worked on: on the till, or sent and not completed yet. */
export const OPEN_STATUSES = ["draft", "held", "placed", "preparing", "ready", "served", "dispatched"];

export type OrderView = "open" | "preparing" | "unpaid" | "paid" | "all";
export const ORDER_VIEWS: readonly OrderView[] = ["open", "preparing", "unpaid", "paid", "all"];
/** The view a ?show= value names; anything else is Open, the screen's usual start. */
export const orderView = (v: string | null | undefined): OrderView => (ORDER_VIEWS.includes(v as OrderView) ? (v as OrderView) : "open");

type Row = Pick<LocalOrder, "status" | "sync_status" | "total_minor" | "paid_minor" | "cooking">;
/** A sale the server refused is no money of the business: it is counted nowhere but All. */
const refused = (o: Row) => o.sync_status === "rejected";

/**
 * In the kitchen: placed and not ready yet, or with a line still being made in any later status, such as a walk-in
 * paid at once or items added to an order the kitchen had made (the server's Order.in_kitchen; review of 22 Dec 2026).
 * A paid one is also under Paid. The server says cooking only where a kitchen screen bumps orders.
 */
export const isPreparing = (o: Row) => !refused(o) && (["placed", "preparing"].includes(o.status) || (!!o.cooking && ["ready", "served", "dispatched", "paid", "closed"].includes(o.status)));
/**
 * Money still due: an order sent to the kitchen or completed that was not paid in full, whether it is still open
 * ("Unpaid, pay later") or was completed unpaid. A draft or held order is not a sale yet; a voided or refunded one owes nothing.
 */
export const owesMoney = (o: Row) => !refused(o) && !["draft", "held", "voided", "refunded"].includes(o.status) && o.total_minor > 0 && o.paid_minor < o.total_minor;
/** Completed (or refunded) with nothing left to pay: an order completed unpaid is under Unpaid, never under Paid. */
export const isPaidUp = (o: Row) => !refused(o) && ["paid", "closed", "refunded"].includes(o.status) && !owesMoney(o);

export function inView(o: Row, view: OrderView): boolean {
  if (view === "open") return OPEN_STATUSES.includes(o.status);
  if (view === "preparing") return isPreparing(o);
  if (view === "unpaid") return owesMoney(o);
  if (view === "paid") return isPaidUp(o);
  return true;
}

/** What is still due on the orders that owe money. */
export const amountDue = (rows: readonly Row[]) => rows.filter(owesMoney).reduce((s, o) => s + (o.total_minor - o.paid_minor), 0);

/** The Waiters screen's cards (owner's request, 22 Dec 2026). */
export interface WaiterCard { id: string; name: string; role: string | null; open: number; openMinor: number; done: number }

/** The cards: every active order taker of the branch, and anyone else who took an order today; the busiest first. */
export function waiterCards(orders: readonly LocalOrder[], takers: readonly { id: string; name: string; role: string | null }[]): WaiterCard[] {
  const cards = new Map<string, WaiterCard>(takers.map((t) => [t.id, { id: t.id, name: t.name, role: t.role, open: 0, openMinor: 0, done: 0 }]));
  for (const o of orders) {
    if (!o.waiter_id || o.sync_status === "rejected") continue;
    const c = cards.get(o.waiter_id) ?? { id: o.waiter_id, name: o.waiter_name ?? "Waiter", role: null, open: 0, openMinor: 0, done: 0 };
    if (OPEN_STATUSES.includes(o.status)) { c.open++; c.openMinor += o.total_minor; }
    else if (isPaidUp(o)) c.done++;
    cards.set(o.waiter_id, c);
  }
  return [...cards.values()].sort((a, b) => b.open - a.open || a.name.localeCompare(b.name));
}

/** The waiter filter's names: every active order taker, and anyone else on the orders, each with the count of the orders listed. */
export function waiterCounts(rows: readonly Pick<LocalOrder, "waiter_id" | "waiter_name">[], takers: readonly { id: string; name: string }[]): { id: string; name: string; count: number }[] {
  const m = new Map(takers.map((t) => [t.id, { id: t.id, name: t.name, count: 0 }]));
  for (const o of rows) {
    if (!o.waiter_id) continue;
    const e = m.get(o.waiter_id) ?? { id: o.waiter_id, name: o.waiter_name ?? "Waiter", count: 0 };
    e.count++;
    m.set(o.waiter_id, e);
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// ---- Order age (A7 of the canteen speed work, 22 Dec 2026) ----

/** How long an order may wait before its age turns amber, then red; Settings, Point of Sale, Order Behavior. */
export interface AgeThresholds { amber: number; red: number }
export const DEFAULT_AGE: AgeThresholds = { amber: 10, red: 20 };

function minutesSetting(settings: Record<string, unknown> | null | undefined, key: string, fallback: number): number {
  const n = Number(settingValue<unknown>(settings, key, fallback));
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
}

export function ageThresholds(settings: Record<string, unknown> | null | undefined): AgeThresholds {
  const amber = minutesSetting(settings, "pos.orders.age_amber_minutes", DEFAULT_AGE.amber);
  const red = Math.max(amber, minutesSetting(settings, "pos.orders.age_red_minutes", DEFAULT_AGE.red));
  return { amber, red };
}

export type AgeTone = "normal" | "amber" | "red";
export interface OrderAge { minutes: number; label: string; tone: AgeTone; className: string }

const AGE_CLASS: Record<AgeTone, string> = { normal: "text-fg-muted", amber: "text-amber-700 dark:text-amber-300 font-semibold", red: "text-red-700 dark:text-red-300 font-semibold" };

/** Minutes since the order was taken, as a short label ("just now", "12 min", "1 h 05 min") with its colour. */
export function orderAge(o: Pick<LocalOrder, "created_at" | "client_created_at">, thresholds: AgeThresholds = DEFAULT_AGE, now: number = Date.now()): OrderAge {
  const since = new Date(o.client_created_at ?? o.created_at).getTime();
  const minutes = Math.max(0, Math.round((now - since) / 60000));
  const tone: AgeTone = minutes >= thresholds.red ? "red" : minutes >= thresholds.amber ? "amber" : "normal";
  const label = minutes < 1 ? "just now" : minutes < 60 ? `${minutes} min` : minutes < 24 * 60 ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} min` : `${Math.floor(minutes / (24 * 60))} d ${Math.floor((minutes % (24 * 60)) / 60)} h`;
  return { minutes, label, tone, className: AGE_CLASS[tone] };
}

/** An order still open from an earlier business day: it stays on the list, clearly tagged, until it is completed or cancelled. */
export const carriedOver = (o: Pick<LocalOrder, "status" | "business_day">, today: string) => OPEN_STATUSES.includes(o.status) && !!o.business_day && o.business_day < today;
/** Says which day the order is from: "yesterday" only when it was, else the date. */
export function carriedOverLabel(o: Pick<LocalOrder, "business_day">, today: string): string {
  const days = Math.round((Date.parse(today) - Date.parse(o.business_day)) / 86_400_000);
  return `Carried over from ${days === 1 ? "yesterday" : formatDate(o.business_day)}`;
}
