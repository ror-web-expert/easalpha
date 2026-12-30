"use client";
// The running orders list (B of the canteen speed work, 22 Dec 2026; design: the left column of the New order screen
// and of the Orders page). Search, the four order types in a 2 by 2 grid with a count on each, "X of Y orders" and
// what they still owe, then one card per order with its token, amount, where it sits, its age in colour, its state
// tags, the waiter and a Quick Pay button. One component for the Orders page and the panel inside New order.
import { forwardRef, type ReactNode } from "react";
import { RefreshCw, Search, X } from "lucide-react";
import type { LocalOrder } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { ORDER_TYPE_LABELS, startingOrderType, TILL_ORDER_TYPES } from "@/lib/pos-rules";
import { type AgeThresholds, carriedOver, carriedOverLabel, DEFAULT_AGE, isPreparing, OPEN_STATUSES, orderAge, owesMoney } from "@/lib/order-views";
import { formatTime } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { SimplePill, statusBadge, typeBadgeClass, typeLabel } from "./simple-chrome";

export const ORDER_TYPES = TILL_ORDER_TYPES;

/** What an order is called on a card: its token, or its state and time for one the server never numbered. */
export const orderName = (o: Pick<LocalOrder, "label" | "status" | "created_at">) => (o.label && o.label !== "draft" ? o.label : `${o.status === "held" ? "Held" : "Draft"} ${formatTime(o.created_at)}`);

/** Search by token, till serial, table, customer, waiter or an item's name; a type narrows further. */
export function filterOrders(rows: readonly LocalOrder[], f: { q?: string; type?: string }): LocalOrder[] {
  const term = (f.q ?? "").trim().toLowerCase();
  const typed = f.type && f.type !== "all" ? f.type : null;
  return rows.filter((o) => {
    if (typed && startingOrderType(o.order_type) !== typed) return false; // an older walk-in order is found under Dine-in
    if (!term) return true;
    const fields = [o.label, o.till_serial, o.customer_name, o.table_code, o.waiter_name, o.guest_name, o.receipt_number, o.day_number];
    if (fields.some((v) => (v ?? "").toLowerCase().includes(term))) return true;
    // "#12" or "12" finds token 12; "t5" or "table 5" finds table 5.
    const bare = term.replace(/^#/, "");
    if (bare && (o.label ?? "").toLowerCase().replace(/^#/, "") === bare) return true;
    const table = term.match(/^(?:t|table\s*)(\w+)$/)?.[1];
    if (table && (o.table_code ?? "").toLowerCase() === table) return true;
    return o.lines.some((l) => l.status !== "cancelled" && l.name.toLowerCase().includes(term));
  });
}

/** Where the order sits: the table, or the counter, or the road. */
export function orderPlace(o: Pick<LocalOrder, "order_type" | "table_code">): string {
  if (o.table_code) return `Table ${o.table_code}`;
  if (o.order_type === "delivery") return "Delivery";
  if (o.order_type === "dine_in") return "No table";
  return "Counter";
}

export interface OrdersListProps {
  /** The orders this list may show, before the search and the type tabs. */
  rows: readonly LocalOrder[];
  unpaidMinor?: number;
  selectedId?: string | null;
  onSelect: (o: LocalOrder) => void;
  /** Quick Pay on a card: shown on every open order that owes money. */
  onQuickPay?: (o: LocalOrder) => void;
  onRefresh?: () => void; refreshing?: boolean; offline?: boolean;
  day: string; thresholds?: AgeThresholds; now?: number; currency?: string;
  type: string; onType: (t: string) => void;
  q: string; onQ: (q: string) => void;
  /** Enter in the search box: the first match (B4). */
  onEnter?: (first: LocalOrder | null) => void;
  /** The Orders page's own filters (date, state, cashier, waiter), drawn under the search. */
  extraFilters?: ReactNode;
  emptyText?: string;
  /** Inside the New order screen: tighter spacing. */
  compact?: boolean;
  className?: string;
  /** Tells apart the page's list and the panel's for tests and labels. */
  label?: string;
  /** Quick Pay on the cards: solid green, or outlined with the selected card solid (design review, 23 Dec 2026). */
  quickPayStyle?: "solid" | "outline";
}

export const OrdersList = forwardRef<HTMLInputElement, OrdersListProps>(function OrdersList(p, searchRef) {
  const thresholds = p.thresholds ?? DEFAULT_AGE;
  const now = p.now ?? Date.now();
  const bySearch = filterOrders(p.rows, { q: p.q });
  const shown = filterOrders(bySearch, { type: p.type });
  const counts = Object.fromEntries(ORDER_TYPES.map((t) => [t, bySearch.filter((o) => startingOrderType(o.order_type) === t).length])) as Record<string, number>;
  const unpaid = p.unpaidMinor ?? shown.filter(owesMoney).reduce((s, o) => s + (o.total_minor - o.paid_minor), 0);
  return (
    <nav aria-label={p.label ?? "Order list"} className={cn("flex min-h-0 flex-col gap-2.5", p.className)}>
      <div className="flex gap-2">
        <label className={cn("flex min-w-0 flex-1 items-center gap-2 rounded-[14px] border-2 border-pos-bar bg-high px-3 text-fg-muted", p.compact ? "min-h-11" : "min-h-12")}>
          <Search className="h-4.5 w-4.5 shrink-0" />
          <input ref={searchRef} type="search" value={p.q} onChange={(e) => p.onQ(e.target.value)} placeholder="Token, table, name, item" aria-label="Search orders"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-fg outline-none placeholder:text-fg-muted"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); p.onEnter?.(shown[0] ?? null); } }} />
          {p.q ? <button type="button" aria-label="Clear search" onClick={() => p.onQ("")} className="grid h-8 w-8 shrink-0 place-items-center rounded-full hover:bg-fg/8"><X className="h-4 w-4" /></button> : null}
        </label>
        {p.onRefresh ? (
          <button type="button" aria-label="Refresh" title={p.offline ? "Offline: the till's own list" : "Refresh from the server"} onClick={p.onRefresh} disabled={p.refreshing || p.offline}
            className={cn("grid shrink-0 place-items-center rounded-[14px] border border-border-strong bg-high text-fg hover:bg-muted disabled:opacity-40", p.compact ? "h-11 w-11" : "h-12 w-12")}>
            <RefreshCw className={cn("h-4.5 w-4.5", p.refreshing && "animate-spin")} />
          </button>
        ) : null}
      </div>
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Order type">
        {ORDER_TYPES.map((t) => {
          const on = p.type === t;
          return (
            <button key={t} type="button" aria-pressed={on} onClick={() => p.onType(on ? "all" : t)}
              className={cn("flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[13px] font-semibold transition", typeBadgeClass(t), on ? "ring-2 ring-pos-bar ring-offset-1" : "opacity-90 hover:opacity-100")}>
              <span className="truncate">{ORDER_TYPE_LABELS[t]}</span>
              <span className={cn("grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-xs font-bold tabular", counts[t] ? "bg-red-600 text-white" : "bg-black/10 text-fg-secondary")} data-testid={`type-count-${t}`}>{counts[t]}</span>
            </button>
          );
        })}
      </div>
      {p.extraFilters}
      <div className="flex items-center justify-between gap-2 px-0.5 text-[13px]">
        <span className="font-semibold text-fg" data-testid="orders-count">{shown.length} of {bySearch.length} order{bySearch.length === 1 ? "" : "s"}</span>
        <span className={cn("font-bold tabular", unpaid > 0 ? "text-red-700" : "text-fg-muted")} data-testid="orders-unpaid">{formatMoney(unpaid, p.currency)} unpaid</span>
      </div>
      <div data-testid="order-list-scroll" className="scrollbar-visible flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
        {shown.map((o) => {
          const current = p.selectedId === o.id;
          const open = OPEN_STATUSES.includes(o.status);
          const rejected = o.sync_status === "rejected";
          const age = orderAge(o, thresholds, now);
          const st = rejected ? { label: "Rejected", className: "bg-red-100 text-red-800" } : statusBadge(o.status, o.payment_status);
          const owes = !rejected && owesMoney(o);
          const pending = open && !rejected && isPreparing(o);
          return (
            <div key={o.id} className={cn("flex flex-col gap-1.5 rounded-2xl p-2.5 text-left transition", current ? "border-2 border-pos-bar bg-primary-soft" : "border border-border bg-high hover:border-border-strong")}>
              <button type="button" aria-current={current || undefined} onClick={() => p.onSelect(o)} className="flex flex-col gap-1 text-left">
                <span className="flex items-center gap-2">
                  <span className="text-lg font-bold leading-tight">{orderName(o)}</span>
                  {o.day_number ? <span className="truncate font-mono text-[11px] text-fg-muted" data-testid="row-day-number">{o.day_number}</span> : null}
                  <span className="ml-auto text-base font-bold tabular">{formatMoney(o.total_minor, p.currency)}</span>
                </span>
                <span className="flex items-center gap-1.5 text-[13px] text-fg-secondary">
                  <SimplePill className={cn("px-2 py-0.5 text-xs", typeBadgeClass(o.order_type))}>{typeLabel(o.order_type)}</SimplePill>
                  <span className="truncate">{orderPlace(o)}</span>
                  {open ? <span className={cn("ml-auto shrink-0 text-xs", age.className)} data-age={age.tone}>{age.label}</span> : <span className="ml-auto shrink-0 text-xs text-fg-muted">{formatTime(o.created_at)}</span>}
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  {pending ? <SimplePill className="bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Pending</SimplePill> : null}
                  {!open || ["ready", "served", "dispatched", "held", "draft"].includes(o.status) ? <SimplePill className={cn("px-2 py-0.5 text-xs", st.className)}>{st.label}</SimplePill> : null}
                  {open && !["held", "draft"].includes(o.status) ? (owes ? <SimplePill className="bg-rose-100 px-2 py-0.5 text-xs text-rose-800">{o.paid_minor > 0 ? "Part paid" : "Unpaid"}</SimplePill> : o.paid_minor > 0 || o.is_staff_meal ? <SimplePill className="bg-green-100 px-2 py-0.5 text-xs text-green-800">Paid</SimplePill> : null) : null}
                  {o.local_only ? <SimplePill className="bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Not synced</SimplePill> : null}
                  {carriedOver(o, p.day) ? <SimplePill className="bg-red-100 px-2 py-0.5 text-xs text-red-800">{carriedOverLabel(o, p.day)}</SimplePill> : null}
                  {o.waiter_name ? <span className="ml-auto truncate text-xs text-fg-muted">{o.waiter_name}</span> : o.customer_name ? <span className="ml-auto truncate text-xs text-fg-muted">{o.customer_name}</span> : null}
                </span>
              </button>
              {p.onQuickPay && open && owes && !["held", "draft"].includes(o.status) ? (
                <button type="button" onClick={() => p.onQuickPay!(o)} className={cn("min-h-11 w-full rounded-xl text-sm font-bold transition active:scale-[0.99]", p.quickPayStyle === "outline" && p.selectedId !== o.id ? "border-2 border-success bg-high text-success-ink hover:bg-success-soft" : "bg-success text-white hover:brightness-110")} data-testid={`quick-pay-${o.id}`}>
                  Quick Pay · {formatMoney(o.total_minor - o.paid_minor, p.currency)}
                </button>
              ) : null}
            </div>
          );
        })}
        {!shown.length ? <div className="rounded-2xl border border-border bg-high py-10 text-center text-sm text-fg-muted">{p.q.trim() ? `No orders match “${p.q.trim()}”.` : p.emptyText ?? "No open orders"}</div> : null}
      </div>
    </nav>
  );
});
