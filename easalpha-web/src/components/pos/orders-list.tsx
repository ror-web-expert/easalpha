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
import { type AgeThresholds, carriedOver, carriedOverLabel, DEFAULT_AGE, isPreparing, OPEN_STATUSES, orderAge, type OrderView, owesMoney } from "@/lib/order-views";
import { formatTime } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { SimplePill, statusBadge, typeBadgeClass, typeLabel } from "./simple-chrome";
import { useLiveStore } from "./live";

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

/** The Orders panel's filters inside the sell screen (owner's request, 31 Dec 2026): the payment state, and every waiter by name with their count. */
export function PanelFilters({ view, onView, waiter, onWaiter, waiters, dense }: { view: OrderView; onView: (v: OrderView) => void; waiter: string | null; onWaiter: (id: string | null) => void; waiters: readonly { id: string; name: string; count: number }[]; dense?: boolean }) {
  const cls = cn("w-full min-w-0 border border-border-strong bg-high px-2 font-semibold text-fg", dense ? "h-[var(--t-btn)] rounded-lg text-xs" : "min-h-11 rounded-xl text-[13px]");
  return (
    <div className="grid shrink-0 grid-cols-2 gap-[5px]">
      <select value={view} onChange={(e) => onView(e.target.value as OrderView)} aria-label="Order state" className={cls}>
        <option value="open">Open</option><option value="unpaid">Unpaid</option><option value="paid">Paid</option><option value="all">All</option>
      </select>
      <select value={waiter ?? ""} onChange={(e) => onWaiter(e.target.value || null)} aria-label="Waiter" className={cls}>
        <option value="">All waiters</option>
        {waiters.map((w) => <option key={w.id} value={w.id}>{w.name} · {w.count}</option>)}
      </select>
    </div>
  );
}

const DENSE_TAB = "flex h-[max(28px,var(--t-step))] items-center justify-between rounded-lg px-2.5 text-xs font-semibold whitespace-nowrap transition";

const DENSE_COUNT = "grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[11px] font-bold tabular";
const DenseCount = ({ n }: { n: number }) => <span className={cn(DENSE_COUNT, n ? "bg-red-600 text-white" : "bg-black/10")}>{n}</span>;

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
  /** The simple till's compact look (approved design, 31 Dec 2026); the classic till keeps its own. */
  dense?: boolean;
}

export const OrdersList = forwardRef<HTMLInputElement, OrdersListProps>(function OrdersList(p, searchRef) {
  const d = p.dense;
  const thresholds = p.thresholds ?? DEFAULT_AGE;
  const now = p.now ?? Date.now();
  const queue = useLiveStore((s) => s.pending);
  const answers = new Set(queue.map((o) => o.id)); // web and table orders waiting for Approve or Reject
  const bySearch = filterOrders(p.rows, { q: p.q });
  const shown = filterOrders(bySearch, { type: p.type });
  const counts = Object.fromEntries(ORDER_TYPES.map((t) => [t, bySearch.filter((o) => startingOrderType(o.order_type) === t).length])) as Record<string, number>;
  const unpaid = p.unpaidMinor ?? shown.filter(owesMoney).reduce((s, o) => s + (o.total_minor - o.paid_minor), 0);
  return (
    <nav aria-label={p.label ?? "Order list"} className={cn("flex min-h-0 flex-col", d ? "gap-[7px]" : "gap-2.5", p.className)}>
      <div className="flex gap-2">
        <label className={cn("flex min-w-0 flex-1 items-center gap-2 px-3", d ? "h-[var(--t-ctl)] rounded-[9px] border border-border-strong bg-page text-fg-secondary focus-within:border-teal-700" : cn("rounded-[14px] border-2 border-pos-bar bg-high text-fg-muted", p.compact ? "min-h-11" : "min-h-12"))}>
          <Search className="h-4.5 w-4.5 shrink-0" />
          <input ref={searchRef} type="search" value={p.q} onChange={(e) => p.onQ(e.target.value)} placeholder="Token, table, name, item" aria-label="Search orders"
            className={cn("min-w-0 flex-1 bg-transparent text-fg outline-none", d ? "text-[13px] placeholder:text-fg-secondary" : "text-[15px] placeholder:text-fg-muted")}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); p.onEnter?.(shown[0] ?? null); } }} />
          {p.q ? <button type="button" aria-label="Clear search" onClick={() => p.onQ("")} className="grid h-8 w-8 shrink-0 place-items-center rounded-full hover:bg-fg/8"><X className="h-4 w-4" /></button> : null}
        </label>
        {p.onRefresh ? (
          <button type="button" aria-label="Refresh" title={p.offline ? "Offline: the till's own list" : "Refresh from the server"} onClick={p.onRefresh} disabled={p.refreshing || p.offline}
            className={cn("grid shrink-0 place-items-center border border-border-strong bg-high text-fg hover:bg-muted disabled:opacity-40", d ? "h-[var(--t-ctl)] w-[var(--t-ctl)] rounded-[9px]" : cn("rounded-[14px]", p.compact ? "h-11 w-11" : "h-12 w-12"))}>
            <RefreshCw className={cn("h-4.5 w-4.5", p.refreshing && "animate-spin")} />
          </button>
        ) : null}
      </div>
      <div className={cn("grid", d ? "grid-cols-2 gap-[5px]" : "grid-cols-3 gap-1.5")} role="group" aria-label="Order type">
        {d ? (
          <button type="button" aria-pressed={p.type === "all"} onClick={() => p.onType("all")} className={cn(DENSE_TAB, p.type === "all" ? "bg-[#0b1f3a] text-white" : "border border-border bg-page text-fg")}>
            <span>All</span><DenseCount n={bySearch.length} />
          </button>
        ) : null}
        {ORDER_TYPES.map((t) => {
          const on = p.type === t;
          return (
            <button key={t} type="button" aria-pressed={on} onClick={() => p.onType(on ? "all" : t)}
              className={d ? cn(DENSE_TAB, typeBadgeClass(t), on && "ring-2 ring-teal-700") : cn("flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[13px] font-semibold transition", typeBadgeClass(t), on ? "ring-2 ring-pos-bar ring-offset-1" : "opacity-90 hover:opacity-100")}>
              <span className="truncate">{ORDER_TYPE_LABELS[t]}</span>
              <span className={d ? cn(DENSE_COUNT, counts[t] ? "bg-red-600 text-white" : "bg-black/10") : cn("grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-xs font-bold tabular", counts[t] ? "bg-red-600 text-white" : "bg-black/10 text-fg-secondary")} data-testid={`type-count-${t}`}>{counts[t]}</span>
            </button>
          );
        })}
      </div>
      {p.extraFilters}
      <div className={cn("flex items-center justify-between gap-2 px-0.5", d ? "text-xs" : "text-[13px]")}>
        <span className="font-semibold text-fg" data-testid="orders-count">{shown.length} of {bySearch.length} order{bySearch.length === 1 ? "" : "s"}</span>
        <span className={cn("font-bold tabular", unpaid > 0 ? "text-red-700 dark:text-red-300" : "text-fg-muted")} data-testid="orders-unpaid">{formatMoney(unpaid, p.currency)} unpaid</span>
      </div>
      <div data-testid="order-list-scroll" className={cn("scrollbar-visible flex min-h-0 flex-1 flex-col overflow-y-auto pr-1", d ? "gap-2.5" : "gap-2")}>
        {shown.map((o) => {
          const current = p.selectedId === o.id;
          const open = OPEN_STATUSES.includes(o.status);
          const rejected = o.sync_status === "rejected";
          const age = orderAge(o, thresholds, now);
          const st = rejected ? { label: "Rejected", className: "bg-red-100 text-red-800" } : statusBadge(o.status, o.payment_status);
          const owes = !rejected && owesMoney(o);
          const waiting = answers.has(o.id);
          const pending = open && !rejected && !waiting && isPreparing(o);
          return (
            <div key={o.id} className={cn("flex shrink-0 flex-col gap-1.5 text-left transition", d ? cn("rounded-[10px] border-2 px-2.5 py-2 shadow-sm", current ? "border-teal-700 bg-teal-50 dark:bg-teal-950" : "border-border-strong bg-page hover:border-fg-muted") : cn("rounded-2xl p-2.5", current ? "border-2 border-pos-bar bg-primary-soft" : "border border-border bg-high hover:border-border-strong"))}>
              <button type="button" aria-current={current || undefined} onClick={() => p.onSelect(o)} className="flex flex-col gap-1 text-left">
                <span className="flex items-center gap-2">
                  <span data-testid="order-name" className={cn("font-bold leading-tight", d ? "text-[15px]" : "text-lg")}>{orderName(o)}</span>
                  {o.day_number ? <span className="truncate font-mono text-[11px] text-fg-muted" data-testid="row-day-number">{o.day_number}</span> : null}
                  <span className={cn("ml-auto whitespace-nowrap font-bold tabular", d ? "text-sm" : "text-base")}>{formatMoney(o.total_minor, p.currency)}</span>
                </span>
                <span className={cn("flex items-center gap-1.5 text-fg-secondary", d ? "text-xs" : "text-[13px]")}>
                  <SimplePill className={cn("px-2 py-0.5 text-xs", typeBadgeClass(o.order_type))}>{typeLabel(o.order_type)}</SimplePill>
                  <span className="truncate">{[orderPlace(o), d ? o.waiter_name ?? o.customer_name : null].filter(Boolean).join(" · ")}</span>
                  {open ? <span className={cn("ml-auto shrink-0 text-xs", age.className)} data-age={age.tone}>{age.label}</span> : <span className="ml-auto shrink-0 text-xs text-fg-muted">{formatTime(o.created_at)}</span>}
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  {o.source === "online" ? <SimplePill className="bg-violet-100 px-2 py-0.5 text-xs text-violet-800">Web</SimplePill> : null}
                  {waiting ? <SimplePill className="bg-orange-100 px-2 py-0.5 text-xs text-orange-900">Approve or reject</SimplePill> : null}
                  {pending ? <SimplePill className="bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Preparing</SimplePill> : null}
                  {waiting && o.status === "draft" ? null : !open || ["ready", "served", "dispatched", "held", "draft"].includes(o.status) ? <SimplePill className={cn("px-2 py-0.5 text-xs", st.className)}>{st.label}</SimplePill> : null}
                  {open && !["held", "draft"].includes(o.status) ? (owes ? <SimplePill className="bg-rose-100 px-2 py-0.5 text-xs text-rose-800">{o.paid_minor > 0 ? "Part paid" : "Unpaid"}</SimplePill> : o.paid_minor > 0 || o.is_staff_meal ? <SimplePill className="bg-green-100 px-2 py-0.5 text-xs text-green-800">Paid</SimplePill> : null) : null}
                  {o.local_only ? <SimplePill className="bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Not synced</SimplePill> : null}
                  {carriedOver(o, p.day) ? <SimplePill className="bg-red-100 px-2 py-0.5 text-xs text-red-800">{d ? carriedOverLabel(o, p.day).replace("Carried over from", "From") : carriedOverLabel(o, p.day)}</SimplePill> : null}
                  {d ? null : o.waiter_name ? <span className="ml-auto truncate text-xs text-fg-muted">{o.waiter_name}</span> : o.customer_name ? <span className="ml-auto truncate text-xs text-fg-muted">{o.customer_name}</span> : null}
                </span>
              </button>
              {p.onQuickPay && open && owes && !["held", "draft"].includes(o.status) ? (
                <button type="button" onClick={() => p.onQuickPay!(o)} className={cn("w-full font-bold transition active:scale-[0.99]", d ? "h-[calc(var(--t-ctl)+2px)] rounded-lg text-[13px]" : "min-h-11 rounded-xl text-sm", p.quickPayStyle === "outline" && p.selectedId !== o.id ? (d ? "border-2 border-teal-700 bg-high text-teal-800 hover:bg-teal-50 dark:text-teal-300" : "border-2 border-success bg-high text-success-ink hover:bg-success-soft") : d ? "bg-teal-700 text-white hover:bg-teal-800" : "bg-success text-white hover:brightness-110")} data-testid={`quick-pay-${o.id}`}>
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
