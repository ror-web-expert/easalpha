"use client";
// Everything a cashier does to an order that exists (D of the canteen speed work, 22 Dec 2026), in one hook the
// Orders page and the order detail inside New order share: print the bill, print the token, switch the type, reopen,
// cancel (today's Void, with its reason and PIN rules), complete, refund. Each action reports what it did through a
// toast, and the hook renders the dialogs the actions need.
import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { LocalOrder } from "@/lib/db";
import type { Cart } from "@/store/cart";
import type { OrderType, Receipt } from "@/lib/types";
import { api, ApiError, errorMessage } from "@/lib/api";
import { buildLocalReceipt, completeOrder, fetchReceipt, localToCart, refundOrder, reopenOrder, saveOrder, voidOrder } from "@/lib/pos-actions";
import { repriceLines, lineExtras } from "@/lib/pricing";
import { OPEN_STATUSES } from "@/lib/order-views";
import { ORDER_TYPE_LABELS, printsFor } from "@/lib/pos-rules";
import { defaultRefundMethod } from "@/lib/refund-method";
import { overpaidMinor, refundCanRestock, refundDoneNote, refundOffer, RESTOCK_HINT, RESTOCK_OFF_LABEL, RESTOCK_ON_LABEL } from "@/lib/refunds";
import { hasPrinter, orderSlipLines, paymentSlipLines, printJob, receiptLines, toastPrintFailed, type SlipItem, type SlipOrder } from "@/lib/print";
import { reprintSlip } from "@/lib/order-slip";
import { clearUnprinted, unprintedFor } from "@/lib/held-slips";
import { isOnline } from "@/lib/sync";
import { formatMoney } from "@/lib/money";
import { uuid } from "@/lib/utils";
import { useCatalogStore } from "@/store/catalog";
import { useCustomerStore } from "@/store/customers";
import { toast } from "@/store/toast";
import { useApproval } from "@/components/approval";
import { Button, Dialog, Field, Input, MoneyInput, Select, Switch } from "@/components/ui";
import { ReasonDialog } from "./dialogs";
import { orderName } from "./orders-list";

export const VOID_REASONS = ["Customer left", "Wrong order", "Duplicate", "Kitchen error", "Test order"];
export const isRejected = (o: LocalOrder) => o.sync_status === "rejected";
/** Open, sent, on the server and paid its total with nothing above it to give back: nothing is left to take, so it completes from here (QA T5). */
export const finishable = (o: LocalOrder) => OPEN_STATUSES.includes(o.status) && !["draft", "held"].includes(o.status) && !o.local_only && !isRejected(o) && o.paid_minor > 0 && o.paid_minor >= o.total_minor && overpaidMinor(o) === 0;
export const activeLines = (o: LocalOrder) => o.lines.filter((l) => l.status !== "cancelled");
export const slipOrder = (o: LocalOrder): SlipOrder => ({ label: o.label && o.label !== "draft" ? o.label : null, order_type: o.order_type, table_code: o.table_code, waiter_name: o.waiter_name, cashier_name: o.cashier_name, guest_name: o.guest_name, customer_name: o.customer_name });
const slipItems = (o: LocalOrder): SlipItem[] => activeLines(o).map((l) => ({ quantity: l.quantity, name: l.name, notes: l.notes, modifiers: lineExtras(l) }));
/** The first kitchen batch's time: every line sent noticeably later is an add-on. */
const firstSentAt = (o: LocalOrder) => activeLines(o).map((l) => l.sent_at).filter((x): x is string => !!x).sort()[0] ?? null;
export const isAddon = (o: LocalOrder, l: LocalOrder["lines"][number]) => { const f = firstSentAt(o); return !!(f && l.sent_at && new Date(l.sent_at).getTime() - new Date(f).getTime() > 60_000); };

/** Tells the server what left the printer, for the order's history. Never in the way: offline or refused, the paper is out. */
export function notePrinted(o: LocalOrder, paper: "bill" | "receipt" | "token" | "update") {
  if (o.local_only || !isOnline()) return;
  void Promise.resolve(api(`/orders/${o.id}/receipt/printed`, { method: "POST", auth: "pos", body: { paper } })).catch(() => {});
}

/** The people whose accounts a bill was split on, each with what went on their account. */
type Payer = { id: string; name: string; amount_minor: number };
function khataPayers(o: LocalOrder | null): Payer[] {
  if (!o) return [];
  const khata = new Set((useCatalogStore.getState().paymentMethods ?? []).filter((m) => m.kind === "khata").map((m) => m.code).concat("khata"));
  const out = new Map<string, { id: string; name: string; amount_minor: number }>();
  for (const p of o.payments) {
    if (!khata.has(p.method_code)) continue;
    const id = p.customer_id ?? o.customer_id;
    if (!id) continue;
    const name = p.customer_name ?? (id === o.customer_id ? o.customer_name ?? "Customer" : useCustomerStore.getState().byId.get(id)?.name ?? "Customer");
    const cur = out.get(id);
    out.set(id, { id, name, amount_minor: (cur?.amount_minor ?? 0) + p.amount_minor });
  }
  return [...out.values()];
}

export interface OrderActionsOpts {
  /** The order changed or went away: the caller rereads its list. */
  onChanged?: () => void;
  /** The order as it is after an action that kept it on screen (a refund of the excess, a type switch): the detail shows this copy at once. */
  onUpdated?: (o: LocalOrder) => void;
  /** The order is gone from the open list (cancelled, completed): the caller drops its selection. */
  onCleared?: (o: LocalOrder) => void;
  /** The order came back as a cart to edit (reopen). */
  onReopened?: (cart: Cart, o: LocalOrder) => void;
  /** A receipt to show on screen (complete, print bill when no printer is reachable). */
  onReceipt?: (r: Receipt) => void;
  /** The order's full detail is not on the till: fetch it before an action that needs the lines. */
  withLines?: (o: LocalOrder) => Promise<LocalOrder>;
  /** The simple till prints the payment slip on completion. */
  simple?: boolean;
}

export type OrderAction = "print" | "token" | "type" | "reopen" | "cancel" | "complete" | "refund";

export function useOrderActions(opts: OrderActionsOpts = {}) {
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  const businessName = useCatalogStore((s) => s.catalog?.business.name);
  const stations = useCatalogStore((s) => s.catalog?.stations);
  const currency = useCatalogStore((s) => s.catalog?.business.currency);
  const allMethods = useCatalogStore((s) => s.paymentMethods);
  const [accounts, setAccounts] = useState<{ order: string; list: Payer[] } | null>(null);
  const methods = useMemo(() => allMethods.filter((m) => !m.internal), [allMethods]);
  const { run, dialog: pinDialog } = useApproval();
  const [busy, setBusy] = useState<OrderAction | null>(null);
  const [voiding, setVoiding] = useState<LocalOrder | null>(null);
  const [refund, setRefund] = useState<{ o: LocalOrder; id: string; amount: number; method: string; reason: string; customer_id?: string; restock?: boolean } | null>(null);
  const withLines = useCallback(async (o: LocalOrder) => (o.lines.length || !opts.withLines ? o : opts.withLines(o).catch(() => o)), [opts]);

  const guard = useCallback(async <T,>(what: OrderAction, fn: () => Promise<T>): Promise<T | undefined> => {
    if (busy) return undefined;
    setBusy(what);
    try { return await fn(); } finally { setBusy(null); }
  }, [busy]);

  /**
   * The customer's bill. A paid order prints its receipt (a reprint once it has one); an open order prints the bill
   * as it stands, from the till's copy, so the customer can check it before paying. `prices: false` prints the items
   * only (a copy for the counter or a guest), on the receipt printer.
   */
  const printBill = useCallback((o0: LocalOrder, o2: { reprint?: boolean; prices?: boolean } = {}) => guard("print", async () => {
    const o = await withLines(o0);
    try {
      if (o2.prices === false) {
        const r = await printJob({ role: "receipt", lines: orderSlipLines(slipOrder(o), slipItems(o), { settings, businessName, title: "ORDER" }) }, { settings });
        if (!r.ok) toastPrintFailed("Could not print", r); else toast.success("Printed without prices");
        return;
      }
      const settled = ["paid", "closed", "refunded"].includes(o.status) && !isRejected(o);
      const receipt = settled ? await run((pin) => fetchReceipt(o.id, !!o2.reprint).then((x) => { void pin; return x; }), "Reprint receipt") : buildLocalReceipt(o);
      if (hasPrinter(settings)) {
        const res = await printJob({ role: "receipt", lines: receiptLines(receipt, { settings }) }, { settings });
        if (!res.ok) toastPrintFailed("Could not print", res); else { notePrinted(o, settled ? "receipt" : "bill"); toast.success(settled ? (o2.reprint ? "Receipt reprinted" : "Receipt printed") : "Bill printed"); }
      } else opts.onReceipt?.(receipt);
    } catch (e) { if (!(e instanceof ApiError && e.code === "approval.cancelled")) toast.error("Could not print the bill", errorMessage(e)); }
  }), [guard, withLines, settings, businessName, run, opts]);

  /**
   * The token slip for the cashier (the whole order, token number big, no prices), or again, or one slip per kitchen
   * station with only that station's items. What a save sent to the kitchen with no slip (held-slips) rides on the
   * whole-order slip and its note is cleared once it has printed.
   */
  const printToken = useCallback((o0: LocalOrder, o2: { reprint?: boolean; perStation?: boolean } = {}) => guard("token", async () => {
    const o = await withLines(o0);
    const lines = activeLines(o);
    if (!lines.length) { toast.error("No items", "This order has no items on this till to print."); return; }
    if (o2.perStation) {
      const groups = new Map<string | null, typeof lines>();
      for (const l of lines) { const k = l.station_id ?? null; groups.set(k, [...(groups.get(k) ?? []), l]); }
      let ok = true;
      for (const [sid, ls] of groups) {
        const name = sid ? stations?.find((s) => s.id === sid)?.name ?? "Station" : groups.size > 1 ? "No station" : null;
        const r = await printJob({ role: "kitchen", lines: orderSlipLines(slipOrder(o), ls.map((l) => ({ quantity: l.quantity, name: l.name, notes: l.notes, modifiers: lineExtras(l) })), { settings, businessName, station: name, title: "TOKEN", totalItems: lines.reduce((s2, l) => s2 + l.quantity, 0) }) }, { settings });
        if (!r.ok) { ok = false; toastPrintFailed("Could not print the station slip", r); break; }
      }
      if (ok) toast.success(groups.size === 1 ? "Token printed" : `${groups.size} station slips printed`);
      return;
    }
    // Token: the latest add-on round when the order has one, else the whole order; a reprint is always the whole order.
    // What saves sent to the kitchen with no slip (held-slips) rides on it, and the note clears once it printed, so Pay
    // does not print it again. A line that replaced one on paper says so (review of 22 Dec 2026).
    const addons = lines.filter((l) => isAddon(o, l));
    const items = o2.reprint ? slipItems(o) : reprintSlip(lines, unprintedFor(o.id), addons.length ? addons : lines);
    if (!items.length) { clearUnprinted(o.id); toast.info("Nothing new for the kitchen", "The kitchen has these items on paper already."); return; }
    const changed = items.some((it) => it.instead?.length);
    const r = await printJob({ role: "kitchen", lines: orderSlipLines(slipOrder(o), items, { settings, businessName, title: "TOKEN", addon: !o2.reprint && (addons.length > 0 || changed), totalItems: lines.reduce((s2, l) => s2 + l.quantity, 0) }) }, { settings });
    if (r.ok) { clearUnprinted(o.id); notePrinted(o, !o2.reprint && (addons.length > 0 || changed) ? "update" : "token"); toast.success(o2.reprint ? "Token reprinted" : "Token printed"); }
    else toastPrintFailed("Could not print the token", r);
  }), [guard, withLines, settings, businessName, stations]);

  /** Takeaway or Delivery: the order's type changes and its lines take that type's prices; a delivery may need a customer. */
  const switchType = useCallback((o0: LocalOrder, t: OrderType) => guard("type", async () => {
    const o = await withLines(o0);
    const catalog = useCatalogStore.getState().catalog;
    const cart = localToCart(o);
    const next: Cart = { ...cart, order_type: t, lines: repriceLines(cart.lines, t, catalog, catalog?.branch?.id), table_id: t === "dine_in" ? cart.table_id : null, table_code: t === "dine_in" ? cart.table_code : null, service_charge_percent: undefined, service_charge_fixed_minor: undefined, delivery_charge_percent: undefined, delivery_charge_minor: undefined };
    try {
      const r = await run((pin) => saveOrder(next, { approver_pin: pin }), `${orderName(o)} as ${ORDER_TYPE_LABELS[t]}`);
      toast.success(`${orderName(o)} is now ${ORDER_TYPE_LABELS[t]}${r.offline ? " (on the till; syncs later)" : ""}`);
      opts.onChanged?.();
      if (r.local) opts.onUpdated?.(r.local);
    } catch (e) {
      if (e instanceof ApiError && e.code === "approval.cancelled") return;
      toast.error(`Could not switch to ${ORDER_TYPE_LABELS[t]}`, e instanceof ApiError && e.code === "customer.required" ? "A delivery needs a customer: open the order with Add items and pick one (F3)." : errorMessage(e));
    }
  }), [guard, withLines, run, opts]);

  /** SPEC reopen flow (REOPEN_ORDER): a completed order comes back open, as a cart to edit; a manager's PIN for roles without it. */
  const reopen = useCallback((o: LocalOrder) => guard("reopen", async () => {
    if (!isOnline()) { toast.error("Needs the internet", "Reopening an order is never queued."); return; }
    try {
      const c = await run((pin) => reopenOrder(o.id, pin), `Reopen ${orderName(o)}`);
      toast.info(`${c.label} reopened`, "Make the changes, save them, then take payment to complete it again.");
      opts.onChanged?.();
      opts.onReopened?.(c, o);
    } catch (e) { if (!(e instanceof ApiError && e.code === "approval.cancelled")) toast.error("Could not reopen", errorMessage(e)); }
  }), [guard, run, opts]);

  /** Cancel (today's Void): the reason dialog, then the server with a manager's PIN when the role cannot void. */
  const cancel = useCallback((o: LocalOrder) => setVoiding(o), []);
  const doVoid = useCallback(async (reason: string) => {
    const o = voiding;
    if (!o) return;
    await guard("cancel", async () => {
      try {
        const r = await run((pin) => voidOrder(o.id, reason, pin), `Cancel ${orderName(o)}`);
        toast.success(r.offline ? "Cancelled on till; syncs later" : `${orderName(o)} cancelled`);
        setVoiding(null);
        opts.onChanged?.();
        opts.onCleared?.(o);
      } catch (e) { if (!(e instanceof ApiError && e.code === "approval.cancelled")) toast.error("Could not cancel", errorMessage(e)); }
    });
  }, [voiding, guard, run, opts]);

  /** An open order paid in full: completed here, its receipt shown or the payment slip printed (QA T5). */
  const complete = useCallback((o: LocalOrder) => guard("complete", async () => {
    try {
      // Discounts above the limit that nobody approved need a manager's PIN here: the dialog asks, as for a refund.
      const r = await run((pin) => (pin ? completeOrder(o.id, pin) : completeOrder(o.id)), `Complete ${orderName(o)}`);
      toast.success(`${orderName(r.local)} completed`);
      if (opts.simple && hasPrinter(settings) && printsFor(settings, "receipt", o.order_type)) void printJob({ role: "receipt", lines: paymentSlipLines(r.receipt, { settings }) }, { settings }).then((res) => { if (!res.ok) toastPrintFailed("Could not print the payment slip", res); });
      else opts.onReceipt?.(r.receipt);
      opts.onChanged?.();
      opts.onCleared?.(o);
    } catch (e) { if (!(e instanceof ApiError && e.code === "approval.cancelled")) toast.error("Could not complete", errorMessage(e)); }
  }), [guard, run, settings, opts]);

  /** Refund (QA T11): the dialog, then the server with a manager's PIN when the role cannot refund. */
  const refundFor = useCallback((o: LocalOrder) => (isRejected(o) ? null : refundOffer(o)), []);
  const openRefund = useCallback((o: LocalOrder) => {
    const offer = refundFor(o);
    if (!offer) return;
    // What each account still carries comes from the server (finding 11 of the audit of 30 Dec 2026: the form offered the
    // first shares again after one had gone back); until it answers, the shares the till knows are shown.
    setAccounts(null);
    void api<{ refund_accounts?: { customer_id: string; name: string; amount_minor: number }[] }>(`/orders/${o.id}`, { auth: "pos" }).then((full) => {
      if (full.refund_accounts) setAccounts({ order: o.id, list: full.refund_accounts.map((a) => ({ id: a.customer_id, name: a.name, amount_minor: a.amount_minor })) });
    }).catch(() => {});
    setRefund({ o, id: uuid(), amount: offer.amount_minor, method: defaultRefundMethod(o.payment_method_summary, methods, o.payments), reason: "" });
  }, [refundFor, methods]);
  const doRefund = useCallback(async () => {
    const r0 = refund;
    if (!r0) return;
    await guard("refund", async () => {
      try {
        const r = await run((pin) => refundOrder(r0.o.id, r0.amount, r0.method, r0.reason, pin, r0.id, methods.find((m) => m.code === r0.method)?.kind === "khata" ? r0.customer_id : undefined, !!r0.restock && refundCanRestock(r0.o, r0.amount)), `Refund ${formatMoney(r0.amount, currency)} of ${orderName(r0.o)}`);
        toast.success("Refund recorded", refundDoneNote(r.stock_action));
        setRefund(null);
        opts.onChanged?.();
        // The excess of an open order went back: it is paid in full now and Complete is offered; else the order is settled.
        if (refundFor(r0.o)?.excess && finishable(r.local)) opts.onUpdated?.(r.local);
        else opts.onCleared?.(r0.o);
      } catch (e) { if (!(e instanceof ApiError && e.code === "approval.cancelled")) toast.error("Could not refund", errorMessage(e)); }
    });
  }, [refund, guard, run, methods, currency, opts, refundFor]);

  const refundable = refund ? refundFor(refund.o) : null;
  const payers = refund && accounts?.order === refund.o.id ? accounts.list : khataPayers(refund?.o ?? null);
  const payerLeft = payers.find((p) => p.id === refund?.customer_id)?.amount_minor;
  const dialogs: ReactNode = (
    <>
      <ReasonDialog open={!!voiding} onClose={() => setVoiding(null)} onConfirm={(reason) => void doVoid(reason)} title={`Cancel ${voiding ? orderName(voiding) : ""}`} description="Reason is required. A manager PIN is asked for if your role cannot cancel orders." confirmLabel="Cancel order" loading={busy === "cancel"} presets={VOID_REASONS} />
      <Dialog open={!!refund} onClose={() => setRefund(null)} title={`Refund ${refund ? orderName(refund.o) : ""}`} description={refundable?.excess ? "What was paid above the new total goes back first; then Complete closes the order. A manager PIN is asked for if your role cannot refund." : "A manager PIN is asked for if your role cannot refund. Logged with both names."} size="sm"
        footer={<><Button variant="secondary" onClick={() => setRefund(null)}>Cancel</Button><Button variant="destructive" loading={busy === "refund"} disabled={!refund?.reason.trim() || !refund?.amount || (payerLeft !== undefined && methods.find((m) => m.code === refund.method)?.kind === "khata" && refund.amount > payerLeft)} onClick={() => void doRefund()}>Refund {formatMoney(refund?.amount, currency)}</Button></>}>
        {refund ? <div className="space-y-3">
          <Field label="Amount"><MoneyInput value={refund.amount} onChange={(v) => setRefund({ ...refund, amount: Math.min(v, refundable?.amount_minor ?? v) })} className="h-12 text-lg" /></Field>
          <Field label="Method">
            <Select value={refund.method} onChange={(e) => setRefund({ ...refund, method: e.target.value })} className="h-12">{methods.map((m) => <option key={m.id} value={m.code}>{m.name}</option>)}</Select>
          </Field>
          {methods.find((m) => m.code === refund.method)?.kind === "khata" && payers.length > 1 ? (
            <Field label="Whose account">
              <Select value={refund.customer_id ?? ""} onChange={(e) => { const left = payers.find((p) => p.id === e.target.value)?.amount_minor; setRefund({ ...refund, customer_id: e.target.value || undefined, amount: left === undefined ? refund.amount : Math.min(refund.amount, left) }); }} className="h-12">
                <option value="">Choose the account</option>
                {payers.map((p) => <option key={p.id} value={p.id}>{p.name} · {formatMoney(p.amount_minor, currency)} left on account</option>)}
              </Select>
            </Field>
          ) : null}
          <Field label="Reason"><Input value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} className="h-12" /></Field>
          {refundCanRestock(refund.o, refund.amount) ? (
            <Field label="Stock" hint={RESTOCK_HINT}>
              <Switch checked={!!refund.restock} onChange={(v) => setRefund({ ...refund, restock: v })} label={refund.restock ? RESTOCK_ON_LABEL : RESTOCK_OFF_LABEL} />
            </Field>
          ) : null}
        </div> : null}
      </Dialog>
      {pinDialog}
    </>
  );

  return { busy, printBill, printToken, switchType, reopen, cancel, complete, refund: openRefund, refundFor, dialogs };
}

export type OrderActions = ReturnType<typeof useOrderActions>;
