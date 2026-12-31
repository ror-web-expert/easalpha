"use client";
// Quick Pay (C of the canteen speed work, 22 Dec 2026): a popup over the selling screen that takes the money for a
// running order in one go, so a cashier never leaves the menu. Left: what is due, the items and the change. Right:
// the methods (Cash, Card, EasyPaisa, JazzCash, the rest under More), the cash received and the smart cash keys.
// Enter pays exact cash and completes; Escape closes. Discounts, tips and split bills stay on the full payment page,
// one tap away under "More options". The same payOrder as the payment page, with its idempotent payment ids, so a
// retry after a timeout or offline never charges twice.
import { useEffect, useMemo, useRef, useState } from "react";
import { Banknote, ChevronDown, ExternalLink } from "lucide-react";
import type { LocalOrder } from "@/lib/db";
import type { PaymentInput, PaymentMethod, Receipt } from "@/lib/types";
import { ApiError, errorMessage } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { smartCashAmounts } from "@/lib/bill";
import { attachDiscounts, lineAmount, lineExtras } from "@/lib/pricing";
import { defaultPaymentMethod, payableTotals, roundsCash, settingBool } from "@/lib/pos-rules";
import { moduleOn } from "@/lib/modules";
import { accountSummary } from "@/lib/pos-customers";
import { completeOrder, fetchFullOrder, localToCart, payOrder, regularPricing, TotalChangedError } from "@/lib/pos-actions";
import { isOnline } from "@/lib/sync";
import { OPEN_STATUSES } from "@/lib/order-views";
import { useCatalogStore } from "@/store/catalog";
import { useCustomerStore } from "@/store/customers";
import { useSyncStore } from "@/store/sync";
import { usePosCan } from "@/store/device";
import { toast } from "@/store/toast";
import { useApproval } from "@/components/approval";
import { Dialog, Input, MoneyInput } from "@/components/ui";
import { cn } from "@/lib/utils";
import { methodTileIcon } from "./payment-dialog";
import { OpenShiftStep } from "./open-shift-step";
import { typeLabel } from "./simple-chrome";
import { orderName } from "./orders-list";

export interface QuickPayResult { receipt: Receipt; change_minor: number; offline: boolean; local: LocalOrder; completed: boolean }

interface Props {
  order: LocalOrder | null;
  onClose: () => void;
  /** Paid (and completed when asked): the caller prints, drops the order from its list and moves the focus on. */
  onDone: (r: QuickPayResult) => void;
  /** "More options": the full payment page, for a discount, a tip or a split bill. */
  onMoreOptions?: (o: LocalOrder) => void;
}

const USES_KEY = "easalpha.quickpay.uses";
function readUses(): Record<string, number> { try { return JSON.parse(localStorage.getItem(USES_KEY) ?? "{}") as Record<string, number>; } catch { return {}; } }
function noteUse(code: string) { try { const u = readUses(); u[code] = (u[code] ?? 0) + 1; localStorage.setItem(USES_KEY, JSON.stringify(u)); } catch {} }

/** The four tiles: Cash first, then Card, EasyPaisa and JazzCash as the business has them, in the order this till uses them.
 *  khataOn: the Customer Accounts module. With it off Khata is not offered, as on the payment page (29 Dec 2026 review:
 *  Quick Pay listed Khata under More whatever the module said). */
export function quickPayTiles(methods: readonly PaymentMethod[], uses: Record<string, number> = {}, khataOn = true): { tiles: PaymentMethod[]; more: PaymentMethod[] } {
  const active = methods.filter((m) => m.active && !m.internal && (m.kind !== "khata" || khataOn));
  const is = (m: PaymentMethod, word: string) => `${m.code} ${m.name}`.toLowerCase().replace(/[\s_-]/g, "").includes(word);
  const cash = active.find((m) => m.kind === "cash");
  const card = active.find((m) => m.kind === "card");
  const easypaisa = active.find((m) => is(m, "easypaisa"));
  const jazzcash = active.find((m) => is(m, "jazzcash"));
  const picked = [cash, card, easypaisa, jazzcash].filter((m): m is PaymentMethod => !!m);
  const rest = active.filter((m) => !picked.includes(m));
  // Cash stays first; the other three follow by how often this till used them.
  const ordered = [...(cash ? [cash] : []), ...picked.filter((m) => m !== cash).sort((a, b) => (uses[b.code] ?? 0) - (uses[a.code] ?? 0))];
  return { tiles: ordered, more: rest };
}

export function QuickPay({ order: given, onClose, onDone, onMoreOptions }: Props) {
  // A3: an order the till knows from a summary row has no lines; they are fetched when the popup opens (online), and
  // until then the amount due is the row's total.
  const [fetched, setFetched] = useState<LocalOrder | null>(null);
  useEffect(() => {
    setFetched(null);
    if (!given || given.lines.length || !isOnline()) return;
    let live = true;
    fetchFullOrder(given.id).then((o) => { if (live && o && o.id === given.id) setFetched(o); }).catch(() => {});
    return () => { live = false; };
  }, [given?.id, given?.lines.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const order = fetched && given && fetched.id === given.id ? fetched : given;
  const allMethods = useCatalogStore((s) => s.paymentMethods);
  const catalog = useCatalogStore((s) => s.catalog);
  const shift = useCatalogStore((s) => s.shift);
  const status = useSyncStore((s) => s.status);
  const can = usePosCan();
  const { run, dialog: pinDialog } = useApproval();
  const settings = catalog?.business.settings;
  const currency = catalog?.business.currency;
  const offline = status === "offline";
  const [uses] = useState(readUses);
  const khataOn = moduleOn(settings, "customer_accounts");
  const { tiles, more } = useMemo(() => quickPayTiles(allMethods, uses, khataOn), [allMethods, uses, khataOn]);
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [tendered, setTendered] = useState(0);
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState<"paid" | "complete" | null>(null);
  const cashRef = useRef<HTMLInputElement>(null);
  // C8: a second Enter or tap in the same tick, before React has drawn the busy state, must not charge again.
  const inFlight = useRef(false);
  const open = !!order;

  // Each opening starts on Cash (or the store's default method) with an empty cash box and the focus in it.
  useEffect(() => {
    if (!order) return;
    const code = defaultPaymentMethod(settings, null);
    const all = [...tiles, ...more];
    setMethod(all.find((m) => m.code === code && !(offline && !m.works_offline)) ?? tiles.find((m) => m.kind === "cash") ?? tiles[0] ?? more[0] ?? null);
    setTendered(0); setReference(""); setShowMore(false); setBusy(null);
    const t = setTimeout(() => { cashRef.current?.focus(); cashRef.current?.select(); }, 30);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.id]);

  // An order read back from the server has no product discounts on its lines: they are put back as the sell screen does
  // on opening it. Without them Quick Pay asked for the price before the discount (found on 31 Dec 2026). A row without
  // its list of order discounts carries the whole discount on the order, where a line's own would count twice.
  const cart = useMemo(() => {
    if (!order) return null;
    const c = localToCart(order);
    return regularPricing(order.order_discounts ? { ...c, lines: attachDiscounts(c.lines, catalog) } : c);
  }, [order, catalog]);
  const isCash = method?.kind === "cash";
  // With no lines on the till the cart prices nothing: the row's total is what is owed.
  const totals = useMemo(() => (cart && cart.lines.length ? payableTotals(cart, { settings, cash: roundsCash([method?.code], allMethods) }) : null), [cart, settings, method, allMethods]);
  const paid = order?.paid_minor ?? 0;
  const due = Math.max(0, (totals?.total_minor ?? order?.total_minor ?? 0) - paid);
  const quick = useMemo(() => smartCashAmounts(due, currency), [due, currency]);
  const received = isCash ? (tendered || due) : due;
  const change = Math.max(0, received - due);
  const short = isCash && tendered > 0 && tendered < due;
  const needsRef = !!method?.needs_reference && !reference.trim();
  const khataNoCustomer = method?.kind === "khata" && !order?.customer_id;
  // 29 Dec 2026 review: Quick Pay had no credit limit check, so with no internet a khata sale past the customer's
  // limit (or for a customer who may not buy on account at all) was queued here while the payment page refuses it
  // (docs/FLOWS.md 7.3), and the server had to turn it down at sync, after the customer had left. The same check as
  // the payment page, on the till's saved copy of the customer: offline it stops the sale; online it only warns,
  // because the server has the live balance and decides.
  const account = useCustomerStore((s) => (order?.customer_id ? s.byId.get(order.customer_id) : undefined));
  const khataAccount = method?.kind === "khata" && account ? accountSummary(account, due, currency) : null;
  const khataOverOffline = offline && !!khataAccount?.over;
  const methodOffline = offline && !!method && !method.works_offline;
  const shiftBlocked = settingBool(settings, "pos.shift.required_for_cash", false) && !shift && isCash;
  const lines = order?.lines.filter((l) => l.status !== "cancelled") ?? [];
  const canPay = !!order && !!method && due > 0 && !short && !needsRef && !khataNoCustomer && !khataOverOffline && !methodOffline && !shiftBlocked && !busy;

  const pay = async (complete: boolean) => {
    if (!order || !cart || !method || !canPay || inFlight.current) return;
    inFlight.current = true;
    setBusy(complete ? "complete" : "paid");
    const payment: PaymentInput = { method_code: method.code, amount_minor: due, tendered_minor: isCash ? received : undefined, reference: reference.trim() || undefined };
    try {
      const managerPays = !can("payments.take");
      const r = await run((pin) => (managerPays && !pin
        ? Promise.reject(new ApiError("approval.required", "A manager's PIN approves taking this payment", 403, { permissions: ["payments.take"], labels: { "payments.take": "Take payment" } }))
        : payOrder(cart, [payment], 0, pin, { shownDue: due })), `Take payment for ${orderName(order)}`);
      noteUse(method.code);
      let local = r.local;
      // A full payment settles the order on the server (status paid: it leaves the running list; lines still cooking
      // stay on the kitchen display until bumped). "Paid + Complete" also closes an order a payment left open.
      let completed = !OPEN_STATUSES.includes(local.status);
      // "Paid + Complete": the server completes a paid order that is still open (the kitchen's view of it closes too).
      // Offline the payment is queued and the order completes when it syncs; nothing more can be done here.
      if (complete && !completed && !r.offline) {
        try { local = (await completeOrder(order.id)).local; completed = true; }
        catch (e) { toast.info(`${orderName(order)} paid`, `It could not be completed yet: ${errorMessage(e)}`); }
      }
      onDone({ receipt: r.receipt, change_minor: r.change_minor, offline: r.offline, local, completed });
    } catch (e) {
      if (e instanceof ApiError && e.code === "approval.cancelled") return;
      if (e instanceof TotalChangedError) toast.info("Total updated", `The amount due is now ${formatMoney(e.toMinor, currency)} (it was ${formatMoney(e.fromMinor, currency)}). Nothing was charged. Check it and pay again.`);
      else if (e instanceof ApiError && e.code === "order.closed") { toast.info("Already paid", `${orderName(order)} was already paid and closed.`); onClose(); }
      else toast.error("Payment failed", errorMessage(e));
    } finally { inFlight.current = false; setBusy(null); }
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || e.defaultPrevented) return;
    const target = e.target as HTMLElement;
    if (target.tagName === "BUTTON" || target.tagName === "A") return;
    e.preventDefault();
    void pay(true);
  };

  const tile = (m: PaymentMethod, i: number) => {
    const { icon, tint } = methodTileIcon(m, i);
    const off = offline && !m.works_offline;
    const sel = method?.id === m.id;
    return (
      <button key={m.id} type="button" aria-pressed={sel} disabled={off || !!busy} onClick={() => { setMethod(m); if (m.kind !== "cash") setTendered(0); setTimeout(() => cashRef.current?.focus(), 0); }} title={off ? `${m.name} needs the internet` : m.name}
        className={cn("flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl border-2 px-1 text-[13px] font-semibold transition disabled:opacity-40", sel ? "border-cta bg-orange-100/60" : "border-border bg-high hover:border-cta/50")}>
        <span className={cn("grid h-7 w-7 place-items-center rounded-lg [&_svg]:h-4 [&_svg]:w-4", tint)}>{icon}</span>
        <span className="truncate">{m.name}</span>
      </button>
    );
  };

  return (
    <>
      <Dialog open={open} onClose={onClose} tone="navy" icon={<Banknote className="h-6 w-6" />} size="xl" className="max-w-[860px]"
        title={order ? `Quick Pay · ${orderName(order)}` : "Quick Pay"}
        description={order ? <span className="flex items-center gap-2">{typeLabel(order.order_type)}{order.table_code ? ` · Table ${order.table_code}` : ""}{order.waiter_name ? ` · ${order.waiter_name}` : ""}</span> : undefined}>
        {order ? (
          <div className="grid gap-5 pb-4 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]" onKeyDown={onKey} data-testid="quick-pay">
            {/* Left: what is due, the items, the change */}
            <div className="flex min-h-0 flex-col gap-3">
              <div className="rounded-2xl bg-pos-bar p-4 text-white">
                <div className="text-xs font-bold uppercase tracking-wide text-white/70">Amount due</div>
                <div className="text-[40px] font-bold leading-none tabular" data-testid="quick-pay-due">{formatMoney(due, currency)}</div>
                {paid > 0 ? <div className="mt-1 text-sm text-white/75">Total {formatMoney(order.total_minor, currency)} · paid {formatMoney(paid, currency)}</div> : null}
              </div>
              <ul className="max-h-[200px] divide-y divide-border/60 overflow-y-auto rounded-2xl border border-border bg-high px-3" aria-label="Order items">
                {lines.length ? lines.map((l, i) => (
                  <li key={l.key ?? i} className="flex items-start justify-between gap-2 py-2 text-sm">
                    <span className="min-w-0"><span className="font-semibold">{l.quantity} × {l.name}</span>{lineExtras(l).length ? <span className="block text-xs text-fg-secondary">{lineExtras(l).map((m) => m.name).join(", ")}</span> : null}</span>
                    <span className="shrink-0 tabular">{formatMoney(lineAmount(l), currency)}</span>
                  </li>
                )) : <li className="py-3 text-sm text-fg-muted">{order.item_count ? `${order.item_count} item${order.item_count === 1 ? "" : "s"} (details not on this till)` : "No items"}</li>}
              </ul>
              <div className="flex flex-col gap-1 rounded-2xl border border-border bg-high px-4 py-2 text-sm">
                <div className="flex items-center justify-between"><span className="text-fg-secondary">Subtotal</span><span className="tabular">{formatMoney(order.subtotal_minor, currency)}</span></div>
                {order.tax_minor ? <div className="flex items-center justify-between"><span className="text-fg-secondary">Tax</span><span className="tabular">{formatMoney(order.tax_minor, currency)}</span></div> : null}
                {order.discount_minor ? <div className="flex items-center justify-between"><span className="text-fg-secondary">Discount</span><span className="tabular">-{formatMoney(order.discount_minor, currency)}</span></div> : null}
                <div className="flex items-center justify-between font-bold"><span>Total</span><span className="tabular">{formatMoney(totals?.total_minor ?? order.total_minor, currency)}</span></div>
                {paid ? <div className="flex items-center justify-between text-fg-secondary"><span>Paid</span><span className="tabular">-{formatMoney(paid, currency)}</span></div> : null}
              </div>
              <div className={cn("flex items-center justify-between rounded-2xl px-4 py-3", change > 0 ? "bg-green-100 text-green-900" : "bg-success-soft text-success-ink")} data-testid="quick-pay-change">
                <span className="text-[15px] font-bold">Change</span>
                <span className="text-[28px] font-bold leading-none tabular">{formatMoney(change, currency)}</span>
              </div>
              {onMoreOptions ? <button type="button" onClick={() => onMoreOptions(order)} className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold text-primary underline-offset-4 hover:underline"><ExternalLink className="h-4 w-4" /> More options: discount, tip, split payment</button> : null}
            </div>
            {/* Right: methods, cash received, quick keys */}
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-5 gap-2" data-testid="quick-pay-methods">
                {tiles.map(tile)}
                {more.length ? (
                  <button type="button" aria-expanded={showMore} onClick={() => setShowMore((v) => !v)}
                    className={cn("flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl border-2 px-1 text-[13px] font-semibold", method && more.includes(method) ? "border-cta bg-orange-100/60" : "border-border bg-high hover:border-cta/50")}>
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-slate-200 text-slate-700"><ChevronDown className={cn("h-4 w-4 transition", showMore && "rotate-180")} /></span>More
                  </button>
                ) : null}
              </div>
              {showMore && more.length ? <div className="grid grid-cols-4 gap-2" data-testid="quick-pay-more">{more.map((m, i) => tile(m, i + tiles.length))}</div> : null}
              {method?.kind === "khata" && khataNoCustomer ? <p className="rounded-xl bg-warning-soft/60 px-3 py-2 text-sm text-fg">Khata needs a customer on the order. Use More options to pick one.</p> : null}
              {khataAccount && account ? (
                <div className="space-y-1 rounded-xl border border-border bg-high px-3 py-2 text-sm" data-testid="quick-pay-account">
                  <div className="truncate"><span className="text-fg-secondary">On account of </span><span className="font-semibold">{account.name}</span></div>
                  <div className="text-fg-secondary">{[khataAccount.owes, khataAccount.limitText].filter(Boolean).join(" · ")}{khataAccount.afterText ? <> · <span className="font-medium text-fg">{khataAccount.afterText}</span></> : null}</div>
                  {khataAccount.overText ? <p className="font-semibold text-danger">{khataOverOffline ? `${khataAccount.overText.replace(/ The till will refuse it\.$/, "")} With no internet the till cannot put this on account: take another method, or use More options to put a smaller part on khata.` : khataAccount.overText}</p> : null}
                </div>
              ) : null}
              {shiftBlocked ? <OpenShiftStep /> : null}
              {isCash ? (
                <>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-bold uppercase tracking-wide text-fg-secondary">Cash received</span>
                    <MoneyInput ref={cashRef} large value={tendered} onChange={setTendered} aria-label="Cash received" placeholder={formatMoney(due, currency)}
                      className="h-14 rounded-2xl border-2 border-pos-bar/40 bg-high text-xl font-bold shadow-sm hover:border-pos-bar/70 focus-visible:border-cta focus-visible:shadow-[0_0_0_3px_var(--cta-soft)]" />
                    {short ? <span className="text-xs font-semibold text-danger">Less than the amount due. For a part payment use More options.</span> : <span className="text-xs text-fg-muted">Empty means exact cash. Enter pays and completes.</span>}
                  </label>
                  <div className="grid grid-cols-5 gap-2" data-testid="quick-pay-amounts">
                    {quick.map((v, i) => (
                      <button key={v} type="button" onClick={() => { setTendered(v); cashRef.current?.focus(); }} disabled={!!busy}
                        className={cn("flex min-h-[52px] flex-col items-center justify-center rounded-xl border-2 text-sm font-bold tabular transition", (tendered || due) === v ? "border-pos-bar bg-pos-bar text-white" : "border-border bg-high hover:border-pos-bar/60")}>
                        {i === 0 ? <span className="text-[10px] font-semibold uppercase opacity-70">Exact</span> : null}{formatMoney(v, currency)}
                      </button>
                    ))}
                  </div>
                </>
              ) : method ? (
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-bold uppercase tracking-wide text-fg-secondary">{method.needs_reference ? "Reference (required)" : "Reference"}</span>
                  <Input ref={cashRef} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Transaction id / last 4 digits" className="h-12 rounded-2xl border-2 border-pos-bar/40 bg-high text-base" />
                </label>
              ) : <p className="text-sm text-fg-muted">No payment methods. Add them in the admin.</p>}
              <div className="mt-auto grid grid-cols-[auto_1fr_1fr] gap-2 pt-1">
                <button type="button" onClick={onClose} disabled={!!busy} className="min-h-14 rounded-2xl border border-border-strong bg-high px-4 text-[15px] font-semibold text-fg hover:bg-muted disabled:opacity-50">Cancel<span className="ml-1 text-xs text-fg-muted">Esc</span></button>
                <button type="button" onClick={() => void pay(false)} disabled={!canPay} aria-busy={busy === "paid" || undefined} className="min-h-14 rounded-2xl border-2 border-pos-bar bg-high px-3 text-[15px] font-bold text-primary-ink hover:bg-primary-soft disabled:opacity-50">{busy === "paid" ? "Paying…" : "Mark as Paid"}</button>
                <button type="button" onClick={() => void pay(true)} disabled={!canPay} aria-busy={busy === "complete" || undefined} className="min-h-14 whitespace-nowrap rounded-2xl bg-success px-3 text-[15px] font-bold text-white hover:brightness-110 disabled:opacity-50">{busy === "complete" ? "Paying…" : <>Paid + Complete<span className="ml-1.5 text-xs font-semibold opacity-80">Enter</span></>}</button>
              </div>
            </div>
          </div>
        ) : null}
      </Dialog>
      {pinDialog}
    </>
  );
}
