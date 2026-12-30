"use client";
// The order detail (D of the canteen speed work, 22 Dec 2026): one screen for an order everywhere it is opened, in the
// middle of New order and on the Orders page. The header names the order; under it one row of seven buttons that
// never moves (Print, Token, Takeaway, Delivery, Reopen, Cancel, Complete; a button that does not apply is disabled
// with a tooltip, never hidden), then Add items and Take payment, four tiles, and the items beside the customer, the
// payment summary and the history.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Ban, Bike, CheckCircle2, ChevronDown, ChevronLeft, Plus, Printer, ShoppingBag, Ticket, Unlock, type LucideIcon } from "lucide-react";
import type { LocalOrder } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { formatDateTime, formatTime } from "@/lib/dates";
import { lineAmount, lineExtras } from "@/lib/pricing";
import { overpaidMinor } from "@/lib/refunds";
import { type AgeThresholds, carriedOver, carriedOverLabel, DEFAULT_AGE, OPEN_STATUSES, orderAge, owesMoney } from "@/lib/order-views";
import { isOnline } from "@/lib/sync";
import { cn } from "@/lib/utils";
import { SimplePill, statusBadge, typeBadgeClass, typeLabel } from "./simple-chrome";
import { ActionButton } from "./action-button";
import { activeLines, isAddon, isRejected, type OrderActions } from "./use-order-actions";
import { orderName } from "./orders-list";

export interface OrderDetailProps {
  order: LocalOrder;
  actions: OrderActions;
  /** The "Menu" back button (Esc) inside New order; the Orders page has none. */
  onBack?: () => void;
  onAddItems: (o: LocalOrder) => void;
  /** Take payment (F8), and Complete on an order that still owes money (the owner's rule: Complete pays and marks paid). */
  onTakePayment: (o: LocalOrder, complete: boolean) => void;
  can: (...codes: string[]) => boolean;
  currency?: string; day: string; thresholds?: AgeThresholds; now?: number;
  loadingLines?: boolean;
  className?: string;
  /** Colour scheme of the action row (design review, 23 Dec 2026): "arfa" copies the ArfaPOS fills, "calm" keeps colour for Cancel and Complete only, "navy" tints the rest in EasAlpha's navy. */
  palette?: Palette;
}

export type Palette = "arfa" | "calm" | "navy";
export const PALETTE_KEY = "easalpha.pos.palette";
export function readPalette(): Palette { try { const v = localStorage.getItem(PALETTE_KEY); return v === "calm" || v === "navy" ? v : "arfa"; } catch { return "arfa"; } }
const PALETTES: Record<Palette, { print: string; token: string; takeaway: string; delivery: string; reopenOn: string; reopenOff: string; cancel: string; complete: string; addItems: string; takePayment: string; tileTotal: string; icon: Partial<Record<"print" | "token" | "takeaway" | "delivery" | "reopen", string>> }> = {
  arfa: { print: "bg-info text-white", token: "bg-danger text-white", takeaway: "bg-cta text-white", delivery: "bg-info text-white", reopenOn: "bg-info text-white", reopenOff: "bg-slate-400 text-white", cancel: "bg-red-800 text-white", complete: "bg-success text-white", addItems: "bg-cta text-white", takePayment: "bg-pos-bar text-white", tileTotal: "bg-pos-bar text-white", icon: {} },
  calm: { print: "border border-border-strong bg-high text-fg hover:bg-muted", token: "border border-border-strong bg-high text-fg hover:bg-muted", takeaway: "border border-border-strong bg-high text-fg hover:bg-muted", delivery: "border border-border-strong bg-high text-fg hover:bg-muted", reopenOn: "border border-border-strong bg-high text-fg hover:bg-muted", reopenOff: "border border-border bg-high text-fg", cancel: "bg-red-800 text-white", complete: "bg-success text-white", addItems: "border-2 border-cta bg-high text-cta-ink hover:bg-cta-soft", takePayment: "bg-pos-bar text-white", tileTotal: "bg-page text-fg", icon: { print: "text-info", token: "text-danger", takeaway: "text-cta", delivery: "text-info", reopen: "text-fg-muted" } },
  navy: { print: "bg-primary-soft text-primary-ink hover:brightness-95", token: "bg-primary-soft text-primary-ink hover:brightness-95", takeaway: "bg-primary-soft text-primary-ink hover:brightness-95", delivery: "bg-primary-soft text-primary-ink hover:brightness-95", reopenOn: "bg-primary-soft text-primary-ink hover:brightness-95", reopenOff: "bg-muted text-fg-muted", cancel: "bg-red-800 text-white", complete: "bg-success text-white", addItems: "bg-cta text-white", takePayment: "bg-pos-bar text-white", tileTotal: "bg-pos-bar text-white", icon: {} },
};

/** A main action with a small arrow beside it that opens two more (Print and Token). */
function SplitButton({ icon: Icon, label, tone, iconClass, onMain, items, disabled, hint, busy, testId }: { icon: LucideIcon; label: string; tone: string; iconClass?: string; onMain: () => void | Promise<unknown>; items: { label: string; onSelect: () => void; disabled?: boolean; hint?: string }[]; disabled?: boolean; hint?: string; busy?: boolean; testId: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key, true); };
  }, [open]);
  return (
    <div ref={root} className={cn("relative flex min-h-12 min-w-0 overflow-visible rounded-xl", tone, disabled && "opacity-40")} data-testid={testId}>
      <ActionButton onClick={onMain} disabled={disabled} hint={hint} loading={busy} className="min-h-12 min-w-0 flex-1 flex-col gap-0.5 rounded-r-none rounded-l-xl px-0.5 text-[10px] leading-tight tracking-tight text-inherit disabled:opacity-100 xl:text-[11px] xl:tracking-normal 2xl:flex-row 2xl:gap-1.5 2xl:px-1 2xl:text-sm">
        <Icon className={cn("h-4.5 w-4.5 shrink-0", iconClass)} /><span className="truncate">{label}</span>
      </ActionButton>
      <button type="button" aria-label={`${label} options`} aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen((v) => !v)}
        className="grid w-5 shrink-0 place-items-center rounded-r-xl border-l border-current/25 hover:brightness-95 disabled:pointer-events-none xl:w-7"><ChevronDown className={cn("h-4 w-4 transition", open && "rotate-180")} /></button>
      {open ? (
        <div role="menu" className="absolute left-0 top-full z-30 mt-1 min-w-52 rounded-xl border border-border bg-high p-1 text-fg shadow-[var(--shadow-pop)]">
          {items.map((it) => (
            <button key={it.label} type="button" role="menuitem" disabled={it.disabled} title={it.disabled ? it.hint : undefined} onClick={() => { setOpen(false); it.onSelect(); }}
              className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm font-semibold hover:bg-fg/8 disabled:opacity-40">{it.label}</button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Tile({ label, value, className, testId }: { label: string; value: ReactNode; className?: string; testId?: string }) {
  return <div className={cn("min-w-0 rounded-[14px] px-3.5 py-3", className ?? "bg-page")} data-testid={testId}><div className="text-xs opacity-80">{label}</div><div className="truncate text-sm font-bold xl:text-[15px]">{value}</div></div>;
}

/** The Order history cards: placed with its first items, then each add-on round, from the lines' own times. */
export function orderHistory(o: LocalOrder): { at: string; text: string; addon: boolean }[] {
  const lines = activeLines(o);
  const first = lines.length ? lines.filter((l) => !isAddon(o, l)).reduce((s2, l) => s2 + l.quantity, 0) : o.item_count;
  const events = [{ at: o.client_created_at ?? o.created_at, text: first == null ? "Order placed." : `Order placed with ${first} item${first === 1 ? "" : "s"}.`, addon: false }];
  const rounds = new Map<string, number>();
  for (const l of lines) if (isAddon(o, l) && l.sent_at) { const k = formatTime(l.sent_at); rounds.set(k, (rounds.get(k) ?? 0) + l.quantity); }
  for (const [at, n] of rounds) events.push({ at, text: `${n} item${n === 1 ? "" : "s"} added. Add-on slip printed.`, addon: true });
  if (o.reopened_at) events.push({ at: o.reopened_at, text: "Order reopened.", addon: false });
  return events;
}

export function OrderDetail({ order: o, actions, onBack, onAddItems, onTakePayment, can, currency, day, thresholds = DEFAULT_AGE, now = Date.now(), loadingLines, className, palette = "arfa" }: OrderDetailProps) {
  const P = PALETTES[palette];
  const open = OPEN_STATUSES.includes(o.status);
  const sent = open && !["draft", "held"].includes(o.status);
  const rejected = isRejected(o);
  const settled = ["paid", "closed", "refunded"].includes(o.status) && !rejected;
  const lines = activeLines(o);
  const owes = !rejected && owesMoney(o);
  // Above its total by what it still holds, not by money a part refund already gave back (29 Dec 2026 review).
  const overpaid = overpaidMinor(o) > 0;
  const paidFull = o.paid_minor > 0 && o.paid_minor >= o.total_minor && !overpaid;
  const st = rejected ? { label: "Rejected", className: "bg-red-100 text-red-800" } : statusBadge(o.status, o.payment_status);
  const pay = rejected ? { label: "Rejected", cls: "bg-red-100 text-red-800" } : o.payment_status === "paid" || (!owes && o.paid_minor > 0) ? { label: "Paid", cls: "bg-green-100 text-green-800" } : o.payment_status === "partial" || (owes && o.paid_minor > 0) ? { label: "Part paid", cls: "bg-amber-100 text-amber-800" } : o.payment_status === "refunded" ? { label: "Refunded", cls: "bg-rose-100 text-rose-800" } : o.is_staff_meal ? { label: "Staff meal", cls: "bg-green-100 text-green-800" } : { label: "Unpaid", cls: "bg-amber-100 text-amber-800" };
  const itemCount = lines.length ? lines.reduce((s, l) => s + l.quantity, 0) : o.item_count;
  const stationsOnLines = new Set(lines.map((l) => l.station_id).filter(Boolean)).size;
  const busy = actions.busy;
  const age = orderAge(o, thresholds, now);
  const discount = o.discount_minor ?? 0;
  const charges = (o.service_charge_minor ?? 0) + (o.delivery_charge_minor ?? 0);
  const canPrint = lines.length > 0 || settled;
  const btn = "min-h-12 min-w-0 flex-col gap-0.5 px-0.5 text-[10px] leading-tight tracking-tight disabled:opacity-40 xl:text-[11px] xl:tracking-normal 2xl:flex-row 2xl:gap-1.5 2xl:px-1 2xl:text-sm";

  return (
    <div className={cn("flex min-h-0 flex-col gap-3.5", className)} data-testid="order-detail">
      <div className="flex flex-wrap items-center gap-2">
        {onBack ? <button type="button" onClick={onBack} className="flex h-11 items-center gap-0.5 rounded-xl border border-border-strong bg-high pl-1.5 pr-3 text-sm font-semibold hover:bg-muted" title="Back to the menu (Esc)"><ChevronLeft className="h-5 w-5" /> Menu<span className="ml-1 text-xs text-fg-muted">Esc</span></button> : null}
        <h2 className="text-[26px] font-bold leading-none">{orderName(o)}</h2>
        {/* #6 starts again every day: the number with its day says which day's #6 this is (owner's request, 30 Dec 2026). */}
        {o.day_number ? <span className="font-mono text-sm font-semibold tabular text-fg-secondary" data-testid="order-day-number" title="Order number with its day">{o.day_number}</span> : null}
        <SimplePill className={st.className}>{st.label}</SimplePill>
        <SimplePill className={typeBadgeClass(o.order_type)}>{typeLabel(o.order_type)}</SimplePill>
        {o.table_code ? <SimplePill className="bg-blue-100 text-blue-900">Table {o.table_code}</SimplePill> : null}
        {o.local_only ? <SimplePill className="bg-amber-100 text-amber-800">Not synced</SimplePill> : null}
        {carriedOver(o, day) ? <SimplePill className="bg-red-100 text-red-800">{carriedOverLabel(o, day)}</SimplePill> : null}
        <span className="ml-auto text-sm text-fg-secondary">{formatDateTime(o.client_created_at ?? o.created_at)}{open ? <> · <span className={age.className}>{age.label}</span></> : null}</span>
      </div>
      {/* The seven buttons: one row, always, in this order and colour. */}
      <div className="grid grid-cols-7 gap-1 xl:gap-1.5" role="toolbar" aria-label="Order actions" data-testid="seven-buttons">
        <SplitButton testId="btn-print" icon={Printer} label="Print" tone={P.print} iconClass={P.icon.print} busy={busy === "print"} disabled={!canPrint} hint="Nothing to print yet"
          onMain={() => actions.printBill(o)} items={[
            { label: "Reprint", onSelect: () => void actions.printBill(o, { reprint: true }), disabled: !settled, hint: "A reprint needs a paid receipt" },
            { label: "Print without prices", onSelect: () => void actions.printBill(o, { prices: false }), disabled: !lines.length, hint: "No items on this till" },
          ]} />
        <SplitButton testId="btn-token" icon={Ticket} label="Token" tone={P.token} iconClass={P.icon.token} busy={busy === "token"} disabled={!lines.length} hint="No items on this till to print"
          onMain={() => actions.printToken(o)} items={[
            { label: "Reprint token", onSelect: () => void actions.printToken(o, { reprint: true }) },
            { label: "Print per station", onSelect: () => void actions.printToken(o, { perStation: true }), disabled: !stationsOnLines, hint: "No kitchen stations on these items" },
          ]} />
        <ActionButton data-testid="btn-takeaway" onClick={() => actions.switchType(o, "takeaway")} loading={busy === "type"} disabled={!sent || rejected || o.order_type === "takeaway"} hint={o.order_type === "takeaway" ? "Already a takeaway" : "Only an open order can change type"} className={cn(btn, P.takeaway)}><ShoppingBag className={cn("h-4.5 w-4.5 shrink-0", P.icon.takeaway)} /><span className="truncate">Takeaway</span></ActionButton>
        <ActionButton data-testid="btn-delivery" onClick={() => actions.switchType(o, "delivery")} loading={busy === "type"} disabled={!sent || rejected || o.order_type === "delivery"} hint={o.order_type === "delivery" ? "Already a delivery" : "Only an open order can change type"} className={cn(btn, P.delivery)}><Bike className={cn("h-4.5 w-4.5 shrink-0", P.icon.delivery)} /><span className="truncate">Delivery</span></ActionButton>
        <ActionButton data-testid="btn-reopen" onClick={() => actions.reopen(o)} loading={busy === "reopen"} disabled={!settled || o.local_only || o.status === "refunded"} hint={open ? "Reopen is for a completed or paid order" : "This order cannot be reopened"} title={can("REOPEN_ORDER") ? "Reopen this completed order for editing" : "Reopen this completed order for editing: a manager's PIN approves it"} className={cn(btn, settled && !o.local_only && o.status !== "refunded" ? P.reopenOn : P.reopenOff)}><Unlock className={cn("h-4.5 w-4.5 shrink-0", P.icon.reopen)} /><span className="truncate">Reopen</span></ActionButton>
        <ActionButton data-testid="btn-cancel" onClick={() => actions.cancel(o)} loading={busy === "cancel"} disabled={!open} hint="Only an open order can be cancelled" className={cn(btn, P.cancel)}><Ban className="h-4.5 w-4.5 shrink-0" /><span className="truncate">Cancel</span></ActionButton>
        <ActionButton data-testid="btn-complete" onClick={() => (paidFull || o.is_staff_meal ? actions.complete(o) : onTakePayment(o, true))} loading={busy === "complete"} disabled={!sent || rejected || o.local_only || overpaid} hint={!open ? "Already completed" : o.local_only ? "Waits for the order to sync" : overpaid ? "Refund what was paid above the total first" : "Send the order first"} title={owes ? "Take the payment and complete the order" : "Mark the order complete"} className={cn(btn, P.complete)}><CheckCircle2 className="h-4.5 w-4.5 shrink-0" /><span className="truncate">Complete</span></ActionButton>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <ActionButton data-testid="btn-add-items" onClick={() => onAddItems(o)} disabled={!open || rejected} hint="Only an open order takes more items" className={cn("min-h-[52px] text-[15px]", P.addItems)}><Plus className="h-5 w-5" /> {o.status === "held" ? "Recall" : "Add items"}</ActionButton>
        <ActionButton data-testid="btn-take-payment" onClick={() => onTakePayment(o, false)} disabled={!sent || !owes} hint={!open ? "Already completed" : !owes ? "Nothing left to pay" : "Send the order first"} className={cn("min-h-[52px] text-[15px]", P.takePayment)}>Take payment<span className="ml-1 rounded border border-white/40 px-1 font-mono text-[10px] leading-4 opacity-80">F8</span></ActionButton>
      </div>
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Tile label="Cashier" value={o.cashier_name ?? o.waiter_name ?? "—"} testId="tile-cashier" />
        <Tile label="Total" value={<span className="tabular">{formatMoney(o.total_minor, currency)}</span>} className={P.tileTotal} testId="tile-total" />
        <Tile label="Payment" value={pay.label} className={pay.cls} testId="tile-payment" />
        <Tile label="Items" value={itemCount == null ? "?" : itemCount} testId="tile-items" />
      </div>
      <div className="grid min-h-0 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section className="flex min-h-0 flex-col gap-2">
          <h3 className="text-[15px] font-bold">Order items</h3>
          {lines.length ? (
            <ul className="divide-y divide-border/60 rounded-2xl border border-border bg-high px-3" aria-label="Order items">
              {lines.map((l, i) => {
                const addon = isAddon(o, l);
                const unit = l.price_override_minor ?? l.unit_price_minor;
                return (
                  <li key={l.key ?? i} className={cn("flex items-start justify-between gap-3 py-2.5", addon && "bg-cta-soft/60 -mx-3 px-3")}>
                    <span className="min-w-0">
                      <span className="block text-[15px] font-semibold leading-tight">{l.name}{addon ? <span className="ml-2 rounded-full bg-cta px-2 py-0.5 align-middle text-[10px] font-bold text-white">Add-on</span> : null}</span>
                      {lineExtras(l).length ? <span className="block text-xs text-fg-secondary">{lineExtras(l).map((m) => m.name).join(", ")}</span> : null}
                      {l.notes ? <span className="block text-xs italic text-fg-secondary">{l.notes}</span> : null}
                      <span className="block text-xs text-fg-muted tabular">{l.quantity} × {formatMoney(unit, currency)}</span>
                    </span>
                    <span className="shrink-0 text-[15px] font-semibold tabular">{formatMoney(lineAmount(l), currency)}</span>
                  </li>
                );
              })}
            </ul>
          ) : <p className="rounded-2xl border border-border bg-high px-3 py-4 text-sm text-fg-muted">{loadingLines ? "Loading items…" : "Line details not cached on this till."}</p>}
        </section>
        <div className="flex flex-col gap-3">
          <section className="rounded-2xl border border-border bg-high p-3">
            <h3 className="text-[15px] font-bold">Customer</h3>
            <p className="mt-1 text-sm">{o.customer_name ?? o.guest_name ?? "Walk-in"}{o.customer_phone ? <span className="block text-xs text-fg-muted">{o.customer_phone}</span> : null}</p>
            {o.waiter_name ? <p className="mt-1 text-xs text-fg-muted">Waiter {o.waiter_name}</p> : null}
            {o.address_text ? <p className="mt-1 text-xs text-fg-muted">{o.address_text}</p> : null}
            {o.notes ? <p className="mt-1 text-xs italic text-fg-secondary">“{o.notes}”</p> : null}
          </section>
          <section className="rounded-2xl border border-border bg-high p-3" aria-label="Payment summary">
            <h3 className="text-[15px] font-bold">Payment summary</h3>
            <dl className="mt-1 space-y-1 text-sm">
              <div className="flex justify-between"><dt className="text-fg-secondary">Subtotal</dt><dd className="tabular">{formatMoney(o.subtotal_minor, currency)}</dd></div>
              {discount ? <div className="flex justify-between"><dt className="text-fg-secondary">Discount</dt><dd className="tabular">-{formatMoney(discount, currency)}</dd></div> : null}
              {charges ? <div className="flex justify-between"><dt className="text-fg-secondary">Charges</dt><dd className="tabular">{formatMoney(charges, currency)}</dd></div> : null}
              {o.tax_minor ? <div className="flex justify-between"><dt className="text-fg-secondary">Tax</dt><dd className="tabular">{formatMoney(o.tax_minor, currency)}</dd></div> : null}
              {o.tip_minor ? <div className="flex justify-between"><dt className="text-fg-secondary">Tip</dt><dd className="tabular">{formatMoney(o.tip_minor, currency)}</dd></div> : null}
              <div className="flex justify-between border-t border-border pt-1 text-[15px] font-bold"><dt>Total</dt><dd className="tabular">{formatMoney(o.total_minor, currency)}</dd></div>
              {o.paid_minor ? <div className="flex justify-between"><dt className="text-fg-secondary">Paid{o.payment_method_summary ? ` (${o.payment_method_summary.split(",").map((x) => x.split(":")[0]).join(", ")})` : ""}</dt><dd className="tabular">{formatMoney(o.paid_minor, currency)}</dd></div> : null}
              {owes ? <div className="flex justify-between font-bold text-red-700"><dt>Due</dt><dd className="tabular">{formatMoney(o.total_minor - o.paid_minor, currency)}</dd></div> : null}
            </dl>
            {actions.refundFor(o) ? <ActionButton onClick={() => actions.refund(o)} loading={busy === "refund"} className="mt-2 w-full border border-border-strong bg-high text-fg">{actions.refundFor(o)?.excess ? "Refund overpaid" : "Refund"}</ActionButton> : null}
          </section>
          <section className="rounded-2xl border border-border bg-high p-3">
            <h3 className="text-[15px] font-bold">Order history</h3>
            <ul className="mt-1 space-y-1.5">
              {orderHistory(o).map((e, i) => <li key={i} className={cn("flex gap-2 text-sm", e.addon && "text-cta-ink")}><span className="shrink-0 font-semibold">{e.addon ? e.at : formatTime(e.at)}</span><span>{e.text}</span></li>)}
              {o.void_reason ? <li className="flex gap-2 text-sm text-danger-ink"><span className="shrink-0 font-semibold">Cancelled</span><span>{o.void_reason}</span></li> : null}
              {rejected ? <li className="flex gap-2 text-sm text-danger-ink"><span className="shrink-0 font-semibold">Rejected</span><span>{o.sync_error ?? "The server refused it. See Attention."}</span></li> : null}
            </ul>
          </section>
        </div>
      </div>
      {!isOnline() && settled ? <p className="text-xs text-fg-muted">Offline: Reopen needs the internet.</p> : null}
    </div>
  );
}
