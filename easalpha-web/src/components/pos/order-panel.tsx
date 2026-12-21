"use client";
import { Minus, Plus, Trash2, User, Users, Grid3X3, Utensils, ShoppingBag, Bike, Coffee, Pause, Send, Banknote, StickyNote, BadgePercent, Receipt, Lock, MapPin } from "lucide-react";
import type { Cart } from "@/store/cart";
import type { OrderType } from "@/lib/types";
import { lineAmount, lineTotals, type CartLine } from "@/lib/pricing";
import { billRows } from "@/lib/bill";
import { chargeDisplay, resolveServiceCharge, totalsWithCharges } from "@/lib/pos-charges";
import { discountRows } from "@/lib/pos-discounts";
import { SALES_PERMISSION } from "@/lib/pos-rules";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { Badge, Button } from "@/components/ui";

const TYPES: { value: OrderType; label: string; icon: React.ComponentType<{ className?: string }>; cls: string }[] = [
  { value: "dine_in", label: "Dine-in", icon: Utensils, cls: "data-[active=true]:bg-primary data-[active=true]:text-primary-fg" },
  { value: "takeaway", label: "Takeaway", icon: ShoppingBag, cls: "data-[active=true]:bg-accent data-[active=true]:text-accent-fg" },
  { value: "delivery", label: "Delivery", icon: Bike, cls: "data-[active=true]:bg-info data-[active=true]:text-info-fg" },
  { value: "walk_in", label: "Walk-in", icon: Coffee, cls: "data-[active=true]:bg-inverse data-[active=true]:text-inverse-fg" },
];

/** SPEC "Take Orders": a type the user may not take (SALES_WALKIN / SALES_TAKEAWAY / SALES_DELIVERY) is disabled, not hidden, so the row keeps its shape. */
export function OrderTypeSwitch({ value, onChange, allowed }: { value: OrderType; onChange: (t: OrderType) => void; allowed?: OrderType[] }) {
  return (
    <div className="grid grid-cols-4 overflow-hidden rounded-full border border-border-strong">
      {TYPES.map((t) => {
        const ok = !allowed || allowed.includes(t.value);
        return (
          <button key={t.value} data-active={value === t.value} disabled={!ok} onClick={() => ok && onChange(t.value)} title={ok ? t.label : `Needs the ${SALES_PERMISSION[t.value] ?? "orders.create"} permission`} className={cn("flex h-12 items-center justify-center gap-2 border-l border-border-strong text-sm font-medium tracking-[0.1px] text-fg transition-colors first:border-l-0 hover:bg-fg/8 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent", t.cls)}>
            <t.icon className="h-5 w-5" /><span className="hidden lg:inline">{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** One order-panel tool: icon, a full word (or the chosen name), and the key that opens it. Filled when something is chosen. */
function ToolButton({ icon: Icon, label, hint, active, missing, tone = "primary", onClick, title }: { icon: React.ComponentType<{ className?: string }>; label: React.ReactNode; hint?: string; active?: boolean; missing?: boolean; tone?: "primary" | "accent"; onClick: () => void; title?: string }) {
  return (
    <button type="button" onClick={onClick} title={title} className={cn(
      "flex h-11 min-w-0 items-center gap-2 rounded-lg border bg-card px-2.5 text-sm font-medium transition-colors",
      active ? (tone === "accent" ? "border-accent bg-accent-soft text-accent-ink" : "border-primary bg-primary-soft text-primary-ink") : missing ? "border-dashed border-danger text-danger hover:bg-danger-soft" : "text-fg hover:bg-muted",
    )}>
      <Icon className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      {hint ? <span className={cn("shrink-0 rounded border px-1 font-mono text-[10px] leading-4", active ? "border-current/30 opacity-70" : "border-border bg-muted text-fg-muted")}>{hint}</span> : null}
    </button>
  );
}

interface Props {
  cart: Cart; currency?: string; settings?: Record<string, unknown>;
  onQty: (key: string, q: number) => void; onEditLine: (l: CartLine) => void; onOverride: (l: CartLine) => void; onRemove: (key: string) => void;
  onCustomer: () => void; onTable: () => void; onNotes: () => void; onStaffMeal: () => void;
  /** The waiter who took the order (F6); waiterRequired marks the button red while none is picked (docs/WAITER-ORDERS-PLAN-2026-12.md). */
  onWaiter?: () => void; waiterRequired?: boolean;
  onHold: () => void; onSend: () => void; onPay: () => void; onNew: () => void; busy?: boolean; canOverride: boolean; /** The role lacks prices.override: a manager PIN is asked for on save. */ overrideNeedsPin?: boolean; /** Opens the bill preview (review 3.10). */ onPreview?: () => void;
  /** SPEC "Editing a Reopened Order": false hides the remove-line control (DELETE_ORDER_ITEM) or the quantity-decrease control (MODIFY_REOPEN_DECREASE_QTY). */
  canRemove?: boolean; canDecrease?: boolean;
  /** SPEC "Direct Unpaid Orders": when given, a button that places (or completes) the order without the payment screen. */
  onPlaceUnpaid?: () => void; unpaidLabel?: string;
  /** T3/F3: a delivery order's address and zone; opens the address picker. */
  onAddress?: () => void;
  /** Simple mode phase 4 (docs/simple-mode/screens/08-customer-in-cart.html): the customer search lives inside the
   *  cart; this node replaces the Customer button. */
  inlineCustomer?: React.ReactNode;
}

export function OrderPanel({ cart, currency, settings, onQty, onEditLine, onOverride, onRemove, onCustomer, onTable, onWaiter, waiterRequired, onNotes, onStaffMeal, onHold, onSend, onPay, onNew, busy, canOverride, overrideNeedsPin, onPreview, canRemove = true, canDecrease = true, onPlaceUnpaid, unpaidLabel, onAddress, inlineCustomer }: Props) {
  // SPEC Charges: the same totals as the payment page, with the charges in force on this order, plus the cash rounding
  // and tips earlier payments stored (the server keeps both in the order's total).
  const t = totalsWithCharges(cart.lines, cart, { settings, staffMeal: cart.is_staff_meal, discount_minor: cart.discount_minor, rounding_minor: cart.rounding_minor, tip_minor: cart.tip_minor });
  const empty = cart.lines.length === 0;
  const paid = cart.paid_minor ?? 0;
  const due = Math.max(0, t.total_minor - paid);
  const reopened = !!cart.reopened;
  return (
    <div className="flex h-full flex-col bg-pos-panel">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <div className="min-w-0">
          <div className="truncate font-semibold">
            {/* The server labels an order "draft" until it is placed; the cashier reads that as a new order. */}
            {cart.label && cart.label !== "draft" ? cart.label : "New order"}
            {cart.saved ? <Badge className="ml-2" variant={cart.local_only ? "warning" : "primary"}>{cart.local_only ? "on till" : cart.status === "draft" ? "not placed" : cart.status}</Badge> : null}
            {reopened ? <Badge className="ml-1" variant="warning">reopened{cart.reopen_count && cart.reopen_count > 1 ? ` ×${cart.reopen_count}` : ""}</Badge> : null}
            {cart.is_staff_meal ? <Badge className="ml-1" variant="accent" title={cart.staff_meal_reason ? `Staff meal: ${cart.staff_meal_reason}` : "Staff meal"}>staff meal</Badge> : null}
          </div>
          <div className="truncate text-xs text-fg-muted">{cart.lines.reduce((s, l) => s + l.quantity, 0)} items{paid ? ` · paid ${formatMoney(paid, currency)}` : ""}</div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {onPreview ? <Button variant="ghost" size="sm" onClick={onPreview} disabled={!cart.lines.length} title="See the bill as it will print"><Receipt className="h-4 w-4" /> Bill</Button> : null}
          <Button variant="ghost" size="sm" onClick={onNew} title="New order (F1)">New</Button>
        </div>
      </div>
      {/* Two rows of full words (owner, 8 Dec 2026: "Cust..." and "Wait..." were truncated): who the order is for and who
          took it on the first, where and how on the second. A row with one button fills the width. */}
      <div className="space-y-1.5 border-b p-2">
        {inlineCustomer}
        <div className={cn("grid gap-1.5", !inlineCustomer && onWaiter ? "grid-cols-2" : "grid-cols-1")}>
          {!inlineCustomer ? <ToolButton icon={User} label={cart.customer?.name ?? "Customer"} hint="F3" active={!!cart.customer} onClick={onCustomer} title="Customer (F3)" /> : null}
          {onWaiter ? <ToolButton icon={Users} label={cart.waiter_name ?? "Waiter"} hint="F6" active={!!cart.waiter_id} missing={waiterRequired && !cart.waiter_id} onClick={onWaiter} title={waiterRequired && !cart.waiter_id ? "This order needs the waiter who took it (F6)" : "Waiter who took the order (F6)"} /> : null}
        </div>
        <div className={cn("grid gap-1.5", cart.order_type === "dine_in" ? "grid-cols-3" : "grid-cols-2")}>
          {cart.order_type === "dine_in" ? <ToolButton icon={Grid3X3} label={cart.table_code ?? "Table"} active={!!cart.table_id} onClick={onTable} title="Table" /> : null}
          <ToolButton icon={StickyNote} label="Notes" active={!!cart.notes} onClick={onNotes} title="Order notes" />
          <ToolButton icon={BadgePercent} label={<>Staff<span className="hidden xl:inline"> meal</span></>} active={cart.is_staff_meal} tone="accent" onClick={onStaffMeal} title={cart.is_staff_meal ? "Staff meal is on: tap to charge this order normally" : "Staff meal: the bill shows a Staff meal line and the total becomes zero"} />
        </div>
      </div>
      {cart.order_type === "delivery" && onAddress ? (
        <div className="border-b px-2 pb-2">
          <button onClick={onAddress} className={cn("flex min-h-11 w-full items-center gap-1.5 rounded-md border px-2 text-left text-sm", cart.address_id || cart.address_text ? "border-primary bg-primary-soft" : "border-dashed hover:bg-muted")} title="Where this delivery goes">
            <MapPin className="h-4 w-4 shrink-0" />
            {/* A saved address, or the one a website guest typed (they have none saved). */}
            <span className="min-w-0 flex-1 truncate">{cart.address_text || "Delivery address"}</span>
            {cart.address_id && cart.zone_name ? <Badge variant="info">{cart.zone_name}</Badge> : null}
          </button>
        </div>
      ) : null}
      <ul className="flex-1 overflow-y-auto">
        {empty ? <li className="px-4 py-12 text-center text-fg-muted">Tap items to add them. F2 searches.</li> : null}
        {reopened && (!canRemove || !canDecrease) ? <li className="px-3 py-2 text-xs text-fg-secondary">Reopened order: {!canRemove && !canDecrease ? "lines cannot be removed or reduced" : !canRemove ? "lines cannot be removed" : "quantities cannot be reduced"} with your permissions.</li> : null}
        {cart.lines.map((l) => {
          const lt = lineTotals(l);
          return (
            <li key={l.key} className="border-b px-3 py-2">
              <div className="flex items-start gap-2">
                <button className="min-w-0 flex-1 text-left" onClick={() => onEditLine(l)}>
                  <div className="font-semibold leading-tight">{l.name}{l.sent ? <Badge className="ml-1" variant="info">sent</Badge> : null}</div>
                  {l.modifiers.length ? <div className="text-xs text-fg-secondary">{l.modifiers.map((m) => m.name).join(", ")}</div> : null}
                  {l.notes ? <div className="text-xs italic text-fg-secondary">“{l.notes}”</div> : null}
                  <div className="text-xs text-fg-muted">
                    {l.price_override_minor != null ? <span className="text-warning">override </span> : null}{formatMoney(l.price_override_minor ?? l.unit_price_minor, currency)}{lt.modifiers_minor ? ` + ${formatMoney(lt.modifiers_minor, currency)}` : ""} each
                    {lt.line_discount_minor ? <span className="text-success"> · {l.discount_type === "percent" ? `${Number(l.discount_value)}% off` : "discount"} -{formatMoney(lt.line_discount_minor, currency)}</span> : null}
                  </div>
                </button>
                {/* Unit price times quantity: the lines add up to the subtotal; discounts and tax are summary lines. */}
                <div className="text-right font-semibold tabular">{formatMoney(lineAmount(l), currency)}</div>
              </div>
              <div className="mt-1 flex items-center gap-1">
                {canDecrease ? <button className="grid h-11 w-11 place-items-center rounded-md border disabled:opacity-40" onClick={() => onQty(l.key, l.quantity - 1)} disabled={!canRemove && l.quantity <= 1} aria-label="Less"><Minus className="h-4 w-4" /></button> : null}
                <span className="w-10 text-center text-lg font-semibold tabular">{l.quantity}</span>
                <button className="grid h-11 w-11 place-items-center rounded-md border" onClick={() => onQty(l.key, l.quantity + 1)} aria-label="More"><Plus className="h-4 w-4" /></button>
                <div className="flex-1" />
                {/* Review 3.8: a price override says what it does; without prices.override it shows the lock, because the
                    till asks for a manager PIN when the order is saved. */}
                {canOverride && !l.open_item ? <button className="flex h-11 items-center gap-1 rounded-md border px-2.5 text-xs font-medium" onClick={() => onOverride(l)} title={overrideNeedsPin ? "Needs a manager PIN when the order is saved" : "Set a different price for this line"}>{overrideNeedsPin ? <Lock className="h-3.5 w-3.5" aria-label="Manager PIN" /> : null}Change price</button> : null}
                {canRemove ? <button className="grid h-11 w-11 place-items-center rounded-md text-danger hover:bg-danger-soft" onClick={() => onRemove(l.key)} aria-label="Remove"><Trash2 className="h-4 w-4" /></button> : null}
              </div>
            </li>
          );
        })}
      </ul>
      {/* Short screens (a 1024 x 600 tablet): the breakdown folds away and the three buttons share one row, so the
          order list keeps room for several lines instead of one. The total and every button stay. */}
      <div className="border-t p-3 [@media(max-height:700px)]:py-2">
        <div className="space-y-0.5 text-sm text-fg-secondary [@media(max-height:700px)]:hidden">
          {/* One bill block for every surface (lib/bill.ts): Subtotal, each discount (voucher with its code, loyalty, the
              automatic regular discount, item discounts), charges, exclusive tax, tip and a Rounding line when the shown
              figures need it, so the block always adds up to the total by hand. */}
          {billRows({ ...t, is_staff_meal: cart.is_staff_meal, discounts: discountRows(cart.discounts, t.discount_minor), service_charge_label: `Service charge ${chargeDisplay(resolveServiceCharge(cart, settings), currency)}`.trim(), delivery_label: cart.zone_name && cart.address_id ? `Delivery (${cart.zone_name})` : "Delivery" }, currency).map((r) => (
            <div key={r.key} className={cn("flex justify-between gap-2", r.info && "text-xs text-fg-muted")}><span className="truncate">{r.label}</span><span className="shrink-0 tabular">{r.amount_minor < 0 ? `-${formatMoney(-r.amount_minor, currency)}` : formatMoney(r.amount_minor, currency)}</span></div>
          ))}
          {paid ? <div className="flex justify-between"><span>Total</span><span className="tabular">{formatMoney(t.total_minor, currency)}</span></div> : null}
          {paid ? <div className="flex justify-between"><span>Paid</span><span className="tabular">-{formatMoney(paid, currency)}</span></div> : null}
        </div>
        <div className="mt-1 flex items-baseline justify-between [@media(max-height:700px)]:mt-0"><span className="text-lg font-semibold">{paid ? "Due" : "Total"}</span><span className="text-3xl font-bold tabular [@media(max-height:700px)]:text-2xl">{formatMoney(paid ? due : t.total_minor, currency)}</span></div>
        <div className="mt-3 grid grid-cols-2 gap-2 [@media(max-height:700px)]:mt-2 [@media(max-height:700px)]:grid-cols-3">
          {reopened ? (
            <Button variant="secondary" size="lg" className="col-span-2 [@media(max-height:700px)]:col-span-1" onClick={onSend} disabled={empty || busy}><Send className="h-5 w-5" /> Save<span className="[@media(max-height:700px)]:hidden"> changes (F5)</span></Button>
          ) : (
            <>
              <Button variant="secondary" size="lg" onClick={onHold} disabled={empty || busy} title="Hold (F4)"><Pause className="h-5 w-5" /> Hold<span className="[@media(max-height:700px)]:hidden"> (F4)</span></Button>
              <Button variant="secondary" size="lg" onClick={onSend} disabled={empty || busy} title="Kitchen (F5)"><Send className="h-5 w-5" /> Kitchen<span className="[@media(max-height:700px)]:hidden"> (F5)</span></Button>
            </>
          )}
          {/* Short screens: drawn after Pay, so Hold, Kitchen and Pay share the first row and this one spans the second. */}
          {onPlaceUnpaid && !reopened ? <Button variant="secondary" size="lg" className="col-span-2 [@media(max-height:700px)]:order-last [@media(max-height:700px)]:col-span-3" onClick={onPlaceUnpaid} disabled={empty || busy} title="Skips the payment screen (Direct Unpaid Orders)"><Receipt className="h-5 w-5" /> {unpaidLabel ?? "Place unpaid"}</Button> : null}
          <Button size="xl" className={cn("col-span-2 h-14 text-lg [@media(max-height:700px)]:h-12", reopened ? "[@media(max-height:700px)]:col-span-2" : "[@media(max-height:700px)]:col-span-1")} onClick={onPay} disabled={empty || busy} loading={busy} title={reopened ? "Save and pay (F8)" : "Pay (F8)"}><Banknote className="h-6 w-6" /> {reopened ? "Save and pay" : "Pay"}<span className="[@media(max-height:700px)]:hidden"> (F8)</span></Button>
        </div>
      </div>
    </div>
  );
}
