"use client";
// Till actions. Each one saves locally first and talks to the server when it can; otherwise it queues a sync record.
import { api, ApiError } from "@/lib/api";
import { db, type LocalOrder, type LocalPayment } from "@/lib/db";
import { enqueue, isOnline, isQueued, noteNetworkFailure, patchQueued, probeHealth, processQueue, reachabilityUnknown, refreshCounts } from "@/lib/sync";
import { allocatedLineTotals, labelPrice, lineExtras, lineTotals, taxEnabled, toLineInput, type CartLine } from "@/lib/pricing";
import { isCashCode, payableTotals, reconcilePayments, roundsCash, serverDueForPayment } from "@/lib/pos-rules";
import { deliveryChargeFields, resolveDeliveryCharge, resolveServiceCharge, serviceChargeFields, totalsWithCharges } from "@/lib/pos-charges";
import { businessDayFor } from "@/lib/business-day";
import { dealChoicesFromParts, dealContents } from "@/lib/deal-choices";
import { kitchenLines, sentBySave } from "@/lib/order-slip";
import { noteUnprinted, unprintedFor } from "@/lib/held-slips";
import { uuid } from "@/lib/utils";
import { backupSettled, saveShiftBackup } from "@/lib/till-backup";
import { tellDesktopShiftClosed } from "@/lib/desktop-shell";
import { useCartStore, type Cart } from "@/store/cart";
import { useCatalogStore } from "@/store/catalog";
import { useDeviceStore } from "@/store/device";
import { useSyncStore, type OpenCounts } from "@/store/sync";
import { useCustomerStore } from "@/store/customers";
import { rememberRecentCustomer, readRecentCustomers } from "@/lib/pos-customers";
import { saleTime, withRegularDiscount } from "@/lib/pos-regular";
import { heldMinor } from "@/lib/refunds";
import { publicTaxRegistration, receiptBranding } from "@/lib/receipt-format";
import type { HeaderPills, Order, OrderInput, PaymentInput, PaymentResult, Receipt, Shift, ZReport, CashMovement } from "@/lib/types";
import { OPEN_STATUSES } from "@/lib/types";

/** A network error (no answer, a timeout). Noting it keeps isOnline() false for 30 s, so the next action goes offline at once instead of waiting again. */
const isNetwork = (e: unknown) => { const net = e instanceof ApiError && e.isNetwork; if (net) noteNetworkFailure(); return net; };

/** How long a payment waits on the queue push, then on the pre-payment save, before it goes the offline way (review item 15). */
const QUEUE_WAIT_MS = 8000;
const SAVE_TIMEOUT_MS = 8000;
/** How long a save waits for a push of the same order that is in flight before it tells the cashier to press again. */
const PUSH_WAIT_MS = 8000;
const withTimeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<undefined>((resolve) => setTimeout(resolve, ms))]);

/** True once the queued record `id` is no longer being pushed (or has left the queue), false if it still is after `ms`. */
async function pushSettled(id: string, ms: number): Promise<boolean> {
  const until = Date.now() + ms;
  for (;;) {
    const row = await db.queue.get(id);
    if (!row || row.status !== "sending") return true;
    if (Date.now() >= until) return false;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

/** True when a queued order reached the server after the cart was loaded: its push was accepted (markSynced). */
async function reachedServer(id: string): Promise<boolean> {
  const o = await db.orders.get(id);
  return !!o && !o.local_only && o.sync_status !== "rejected";
}

/**
 * An edit of this order that has not reached the server: an update still queued, or one the server refused (Attention).
 * While there is one, the till's stored copy is its own, not the server's (orders-money#0, web-till#1).
 */
async function editPending(id: string): Promise<boolean> {
  return (await isQueued(id)) || !!(await db.attention.get(id));
}

/**
 * A queued update of an order that an online save has just overtaken: the save sent the whole order as the till shows
 * it, so the update replayed later would only put back older lines or be refused on the paid order, flagging it
 * Rejected. A completion it carries (a staff meal closed offline), or one being pushed right now, stays.
 */
async function dropSupersededUpdate(id: string) {
  const row = await db.queue.get(id);
  if (row?.type !== "order_update" || row.status !== "pending" || row.payload.complete) return;
  await db.queue.delete(id);
  await backupSettled([row]);
  await refreshCounts();
}

/**
 * True when the till's copy of a server order does not hold the order's lines as they are now: it knows the order
 * only from the Orders list (an order from a waiter's tablet, the QR menu or another till comes with its totals and
 * its count of items, no lines), or it read the lines before more were added. The totals of such a copy are the
 * server's; its lines cannot price the order, and an edit built on them does not know what the order holds. An order
 * the till made or has edited since (still queued, or in Attention) is the till's own and is not one of these.
 */
async function linesNotHeld(o: LocalOrder): Promise<boolean> {
  if (o.local_only || (await editPending(o.id))) return false;
  const live = o.lines.filter((l) => l.status !== "cancelled").length;
  return o.item_count != null ? o.item_count !== live : live === 0 && o.total_minor > 0;
}

/** Which step of payOrder failed, for the message on the till: a save or a completion that fails is not a failed payment. */
export type PayStep = "save" | "complete" | "payment";
const failedAt = (e: unknown, step: PayStep) => { if (e && typeof e === "object") (e as { step?: PayStep }).step = step; return e; };
export const payStep = (e: unknown): PayStep => (e && typeof e === "object" ? (e as { step?: PayStep }).step ?? "payment" : "payment");

function ctx() {
  const d = useDeviceStore.getState();
  const c = useCatalogStore.getState();
  return {
    device: d.device, branch: d.branch ?? c.catalog?.branch ?? null, session: d.session, membershipId: d.session?.membership?.id ?? null,
    cashier: d.session?.user?.name ?? null, settings: c.catalog?.business.settings ?? d.business?.settings ?? {}, catalog: c.catalog,
  };
}

/**
 * The label of an order saved offline (T1-001). The counter is read and bumped in one read-write transaction:
 * IndexedDB runs those one after another, so two quick offline saves (a double tap, a second tab) never share a label.
 */
async function nextTillSerial(): Promise<string> {
  const code = ctx().device?.code ?? "T1";
  const n = await db.transaction("rw", db.kv, async () => {
    const next = (((await db.kv.get("till_serial_seq"))?.value as number | undefined) ?? 0) + 1;
    await db.kv.put({ key: "till_serial_seq", value: next });
    return next;
  });
  return `${code}-${String(n).padStart(3, "0")}`;
}

/**
 * The cart priced as the server will price it, regular customer discount included. Online the server adds that
 * discount when the order is saved (the payment screen saves first), so the till only works it out itself while it is
 * offline or the order is still waiting in the queue: otherwise a khata sale would be put on account at the full price
 * and the server would refuse it as more than the amount due.
 */
export function regularPricing(input: Cart): Cart {
  const cart = withoutLeftDiscounts(input);
  const { settings, catalog } = ctx();
  const offline = !isOnline() || useSyncStore.getState().status === "offline";
  const saved = cart.customer ? useCustomerStore.getState().byId.get(cart.customer.id) : undefined;
  const customer = cart.customer ? { id: cart.customer.id, is_walk_in: saved?.is_walk_in ?? cart.customer.is_walk_in ?? false, last_order_at: saved?.last_order_at ?? cart.customer.last_order_at ?? null } : null;
  const categories = new Map((catalog?.products ?? []).map((p) => [p.id, p.category_id]));
  return withRegularDiscount(cart, { apply: offline || cart.local_only, customer, tiers: catalog?.regular_discount_tiers, settings, at: saleTime(cart), categoryOf: (id) => categories.get(id) });
}

/**
 * The cart without the discounts of lines no longer on the order. The server leaves a line's discount out of the total
 * once that line is off the order (Orders::Pricing), as when it is given another size, which makes it a new line: still
 * taken off here, the till showed and charged less than the server's total, and stopped the payment (review of 22 Dec
 * 2026). Set back to the line it was, the discount counts again, as on the server.
 */
export function withoutLeftDiscounts(cart: Cart): Cart {
  const rows = cart.discounts ?? [];
  const ids = new Set(cart.lines.filter((l) => l.status !== "cancelled").map((l) => l.id).filter(Boolean));
  const left = rows.filter((d) => d.order_item_id && !ids.has(d.order_item_id));
  if (!left.length) return cart;
  const gone = left.reduce((s, d) => s + (d.amount_minor || 0), 0);
  return { ...cart, discounts: rows.filter((d) => !left.includes(d)), discount_minor: Math.max(0, (cart.discount_minor ?? 0) - gone) || undefined };
}

export function cartToLocal(input: Cart, status: string, extra: Partial<LocalOrder> = {}): LocalOrder {
  const { settings, membershipId, cashier, branch } = ctx();
  const cart = regularPricing(input);
  const t = totalsWithCharges(cart.lines, cart, { settings, staffMeal: cart.is_staff_meal, tip_minor: extra.tip_minor ?? cart.tip_minor, rounding_minor: extra.rounding_minor ?? cart.rounding_minor, discount_minor: cart.discount_minor });
  const now = new Date().toISOString();
  return {
    id: cart.id, serial: null, till_serial: null, label: cart.label ?? "draft", status, payment_status: "unpaid", order_type: cart.order_type, table_id: cart.table_id, table_code: cart.table_code,
    guest_name: cart.guest_name || null, covers: cart.covers, customer_id: cart.customer?.id ?? null, customer_name: cart.customer?.name ?? null, customer_phone: cart.customer?.phone ?? null,
    notes: cart.notes || null, is_staff_meal: cart.is_staff_meal, staff_meal_reason: cart.staff_meal_reason || null, lines: kitchenLines(cart.lines, status, now),
    subtotal_minor: t.subtotal_minor, discount_minor: t.discount_minor, service_charge_minor: t.service_charge_minor, tax_minor: t.tax_minor, rounding_minor: t.rounding_minor, cash_rounding_minor: t.cash_rounding_minor ?? 0, tip_minor: t.tip_minor, total_minor: t.total_minor,
    paid_minor: 0, payments: [], receipt_number: null, void_reason: null, membership_id: membershipId, cashier_name: cashier, business_day: businessDayFor(branch?.day_end_time),
    client_created_at: cart.client_created_at, created_at: now, updated_at: now, local_only: true, open: OPEN_STATUSES.includes(status as never) ? 1 : 0,
    delivery_charge_minor: t.delivery_charge_minor, address_id: cart.address_id ?? null, address_text: cart.address_text ?? null, zone_name: cart.zone_name ?? null,
    ...chargeFields(cart), tax_choice: cart.tax_choice ?? null, tax_rate_id: cart.tax_rate_id ?? null, regular_discount_removed_at: cart.regular_discount_removed_at ?? null,
    waiter_id: cart.waiter_id ?? null, waiter_name: cart.waiter_name ?? null,
    // Kept so the order opens again with its discount lines (the till's own regular discount among them) and not twice.
    order_discounts: cart.discounts?.map((d) => ({ id: d.id, kind: d.kind, value: Number(d.value), amount_minor: d.amount_minor, reason: d.reason, order_item_id: d.order_item_id })),
    ...extra,
  };
}

/**
 * The till's copy of a server order. A summary row (GET /orders) has no items, discounts, charge settings, tax choice
 * or staff-meal reason: what the till already holds of those is kept, never blanked (review R2: a receipt scan stored
 * the summary row and emptied the cached lines).
 */
export function serverToLocal(o: Order, prev?: LocalOrder | null): LocalOrder {
  const full = Array.isArray(o.items);
  // T3/F3: the server names the delivery's address (an older one sends no key: the till's own stays). Its text (a
  // saved address, or what a website guest typed) comes from the full order, or stays from the till while the address
  // is the same one; the zone the till quoted stays with its address.
  const addressId = "address_id" in o ? o.address_id ?? null : prev?.address_id ?? null;
  const sameAddress = (prev?.address_id ?? null) === addressId;
  const addressText = full && "address_text" in o ? o.address_text ?? null : sameAddress ? prev?.address_text ?? null : null;
  const lines: CartLine[] = full ? o.items.map((i) => ({
    key: i.id, id: i.id, product_id: i.product_id ?? undefined, variant_id: i.variant_id, deal_id: i.deal_id ?? undefined, deal_choices: i.deal_id ? dealChoicesFromParts(i.deal_components) : undefined, deal_contents: i.deal_id ? dealContents(i.deal_components) : undefined, name: i.name, unit_price_minor: i.unit_price_minor, quantity: Number(i.quantity),
    notes: i.notes, modifiers: (i.modifiers ?? []).map((m) => ({ modifier_id: m.modifier_id ?? "", name: m.name, price_minor: m.price_minor, quantity: Number(m.quantity) })),
    open_item: i.open_item ? { name: i.name, price_minor: i.unit_price_minor } : undefined, price_override_minor: i.price_overridden ? i.unit_price_minor : null,
    tax_rate: i.tax_rate, tax_inclusive: i.tax_inclusive, station_id: i.station_id, status: i.status, sent: !!i.sent_at, sent_at: i.sent_at, label_price_minor: i.label_price_minor ?? null,
    // The server's quantity on a sent line is what the kitchen has (a raise there sent the kitchen the change).
    sent_quantity: i.sent_at ? Number(i.quantity) : null,
  })) : prev?.lines ?? [];
  return {
    source: o.source ?? prev?.source ?? null,
    id: o.id, serial: o.serial, till_serial: o.till_serial, label: o.label, day_number: o.day_number ?? prev?.day_number ?? null, status: o.status, payment_status: o.payment_status, order_type: o.order_type, table_id: o.table_id, table_code: o.table_code,
    guest_name: o.guest_name, covers: o.covers, customer_id: o.customer_id, customer_name: o.customer_name ?? prev?.customer_name ?? null, customer_phone: o.customer_phone ?? prev?.customer_phone ?? null, notes: o.notes,
    is_staff_meal: o.is_staff_meal, staff_meal_reason: (full ? o.staff_meal_reason : o.is_staff_meal ? prev?.staff_meal_reason : null) ?? null, lines, subtotal_minor: o.subtotal_minor, discount_minor: o.discount_minor, service_charge_minor: o.service_charge_minor,
    tax_minor: o.tax_minor, rounding_minor: o.rounding_minor, cash_rounding_minor: o.cash_rounding_minor ?? o.rounding_minor, tip_minor: o.tip_minor, total_minor: o.total_minor, paid_minor: o.paid_minor, settled_refunds_minor: o.settled_refunds_minor ?? (full ? 0 : prev?.settled_refunds_minor ?? 0), payments: prev?.payments ?? [], payment_method_summary: o.payment_method_summary ?? prev?.payment_method_summary ?? null, receipt_number: o.receipt_number,
    ready_at: o.ready_at ?? null, kitchen_auto: o.kitchen_auto ?? null, kitchen_late_at: o.kitchen_late_at ?? null, void_reason: o.void_reason, story: o.story?.events ?? prev?.story, membership_id: o.taken_by_membership_id, cashier_name: o.cashier_name ?? prev?.cashier_name ?? null, business_day: o.business_day, client_created_at: o.client_created_at ?? o.created_at,
    // The waiter as the server has it; an older server (no key) leaves the till's own.
    waiter_id: "waiter_membership_id" in o ? o.waiter_membership_id ?? null : prev?.waiter_id ?? null, waiter_name: "waiter_membership_id" in o ? o.waiter_name ?? null : prev?.waiter_name ?? null,
    created_at: o.created_at, updated_at: o.updated_at, local_only: false, open: OPEN_STATUSES.includes(o.status) ? 1 : 0,
    delivery_charge_minor: o.delivery_charge_minor ?? 0, address_id: addressId,
    address_text: addressText, zone_name: addressId && sameAddress ? prev?.zone_name ?? null : null,
    service_charge_percent: (full ? o.service_charge_percent : prev?.service_charge_percent) ?? null, service_charge_fixed_minor: (full ? o.service_charge_fixed_minor : prev?.service_charge_fixed_minor) ?? 0,
    delivery_charge_percent: (full ? o.delivery_charge_percent : prev?.delivery_charge_percent) ?? 0,
    tax_choice: (full ? o.tax_choice : prev?.tax_choice) ?? null, tax_rate_id: (full ? o.tax_rate_id : prev?.tax_rate_id) ?? null,
    order_discounts: o.discounts ? o.discounts.map((d) => ({ id: d.id, kind: d.kind, value: Number(d.value), amount_minor: d.amount_minor, reason: d.reason, order_item_id: d.order_item_id })) : prev?.order_discounts,
    // The Orders cards read "? items" for every order known only from a summary row (roles QA, 6 Nov 2026).
    item_count: o.item_count ?? (full ? lines.filter((l) => l.status !== "cancelled").length : prev?.item_count) ?? null,
    // Still in the kitchen (simple till's Preparing): the server says so; else the full order's lines; else as it was.
    cooking: typeof o.cooking === "boolean" ? o.cooking : full ? lines.some((l) => l.status === "sent" || l.status === "preparing") : prev?.cooking ?? null,
    reopened_at: o.reopened_at ?? null, reopen_count: o.reopen_count ?? 0,
    // Only the full order says it; a summary row keeps what the till knew (L3, item 9).
    regular_discount_removed_at: (full ? o.regular_discount_removed_at : prev?.regular_discount_removed_at) ?? null,
  };
}

/**
 * The order-level discount the cart carries (loyalty, voucher, regular, promotion, percent, fixed lines). The server's
 * discount_minor also holds the product discounts, which the cart re-derives from its lines, so only the lines count here.
 */
function orderLevelDiscount(o: LocalOrder): number | undefined {
  if (!o.order_discounts) return o.discount_minor || undefined;
  const sum = o.order_discounts.reduce((s, d) => s + (d.amount_minor || 0), 0);
  return sum || undefined;
}

/**
 * The stored order's discount beyond what its own lines carry. Lines the till stored carry their product discounts
 * (discount_minor holds both); lines from the server carry none (its discount_minor is the whole discount).
 */
function orderLevelPool(o: LocalOrder): number {
  const onLines = o.lines.filter((l) => l.status !== "cancelled").reduce((s, l) => s + lineTotals(l).line_discount_minor, 0);
  return Math.max(0, o.discount_minor - onLines);
}

/**
 * True when the cart holds something the stored copy of the order does not have yet: lines, type, customer, table,
 * notes, guest, covers, the staff-meal flag, the address or a charge. When nothing changed a payment needs no save first.
 */
function unsavedChanges(cart: Cart, stored: LocalOrder | undefined): boolean {
  if (!stored) return true;
  const lines = (ls: CartLine[]) => JSON.stringify(ls.filter((l) => l.status !== "cancelled").map(toLineInput));
  const differs = (a: unknown, b: unknown) => (a ?? null) !== (b ?? null);
  return lines(cart.lines) !== lines(stored.lines) || cart.order_type !== stored.order_type || differs(cart.customer?.id, stored.customer_id)
    || differs(cart.table_id, stored.table_id) || differs(cart.notes || null, stored.notes) || differs(cart.guest_name || null, stored.guest_name) || differs(cart.covers, stored.covers)
    || !!cart.is_staff_meal !== !!stored.is_staff_meal || differs(cart.address_id, stored.address_id)
    || differs(cart.service_charge_percent, stored.service_charge_percent) || differs(cart.service_charge_fixed_minor, stored.service_charge_fixed_minor)
    || differs(cart.delivery_charge_percent, stored.delivery_charge_percent) || (cart.delivery_charge_minor ?? 0) !== (stored.delivery_charge_minor ?? 0);
}

export function localToCart(o: LocalOrder): Cart {
  return {
    id: o.id, saved: true, local_only: o.local_only, status: o.status, order_type: o.order_type as Cart["order_type"], lines: o.lines.filter((l) => l.status !== "cancelled"),
    customer: o.customer_id ? { id: o.customer_id, name: o.customer_name ?? "Customer", phone: o.customer_phone } : null, table_id: o.table_id, table_code: o.table_code,
    guest_name: o.guest_name ?? "", covers: o.covers, notes: o.notes ?? "", is_staff_meal: o.is_staff_meal, staff_meal_reason: o.staff_meal_reason ?? "", label: o.label, client_created_at: o.client_created_at,
    discount_minor: orderLevelDiscount(o), discounts: o.order_discounts, delivery_charge_minor: o.delivery_charge_minor || undefined, address_id: o.address_id ?? null,
    address_text: o.address_text ?? null, zone_name: o.zone_name ?? null,
    paid_minor: o.paid_minor || undefined, rounding_minor: (o.cash_rounding_minor ?? o.rounding_minor) || undefined, tip_minor: o.tip_minor || undefined,
    service_charge_percent: o.service_charge_percent ?? undefined, service_charge_fixed_minor: o.service_charge_fixed_minor ?? undefined, delivery_charge_percent: o.delivery_charge_percent ?? undefined,
    tax_choice: o.tax_choice ?? undefined, tax_rate_id: o.tax_rate_id ?? undefined,
    waiter_id: o.waiter_id ?? null, waiter_name: o.waiter_name ?? null,
    // As reopenFields reads the server's order: the till's copy opens reopened too (L3, 7 Nov 2026).
    reopened: !!o.reopened_at && OPEN_STATUSES.includes(o.status as never), reopen_count: o.reopen_count ?? 0, payment_method_summary: o.payment_method_summary ?? null,
    regular_discount_removed_at: o.regular_discount_removed_at ?? null,
    known_line_ids: lineIds(o.lines),
  };
}

/** The ids of an order's live lines as the server knows them: its own id for a line, or the till's id for one it added. */
function lineIds(lines: CartLine[]): string[] {
  return lines.filter((l) => l.status !== "cancelled").map((l) => toLineInput(l).id).filter((id): id is string => !!id);
}

/** Orders::Pricing.payment_status_for, for the till's own copy of an order. */
function paymentStatusFor(o: Pick<LocalOrder, "status" | "total_minor" | "paid_minor" | "is_staff_meal">): string {
  if (o.status === "refunded") return "refunded";
  if (o.total_minor === 0 && (o.is_staff_meal || (o.paid_minor === 0 && ["paid", "closed"].includes(o.status)))) return "paid";
  if (o.paid_minor <= 0) return "unpaid";
  return o.paid_minor >= o.total_minor ? "paid" : "partial";
}

/** An order's amounts and payment status as stored: what an edit that leaves the amount due as it was keeps. */
const storedMoney = (o: LocalOrder): Partial<LocalOrder> => ({
  subtotal_minor: o.subtotal_minor, discount_minor: o.discount_minor, service_charge_minor: o.service_charge_minor, tax_minor: o.tax_minor, rounding_minor: o.rounding_minor,
  cash_rounding_minor: o.cash_rounding_minor, tip_minor: o.tip_minor, delivery_charge_minor: o.delivery_charge_minor, total_minor: o.total_minor, payment_status: o.payment_status,
});

/**
 * The till's copy of an order edited offline (L3, 7 Nov 2026). cartToLocal makes a new order's copy (Unpaid, no
 * receipt number, today's day, the cashier signed in now), and an edit stored just that: the Orders card read Unpaid
 * for a paid order, a reprint offline had no receipt number or barcode, and a reopened order whose total went up was
 * offered a refund of everything it was paid (refundOffer takes an open order without a receipt number for one never
 * completed), which the server refuses. What the stored copy knew and an edit does not change stays: its numbers,
 * day, taker, cashier, receipt, payments and reopen state. Its amounts and payment status stay while the edit leaves
 * the total as it was (both priced by the till), and otherwise follow the edit by the server's rule: part-paid when
 * the new total is above what was paid.
 */
function editedCopy(cart: Cart, status: string, prev: LocalOrder | undefined, local_only: boolean): LocalOrder {
  const kept: Partial<LocalOrder> = prev
    ? { serial: prev.serial, till_serial: prev.till_serial, label: prev.label, created_at: prev.created_at, business_day: prev.business_day, membership_id: prev.membership_id, cashier_name: prev.cashier_name,
        receipt_number: prev.receipt_number, payments: prev.payments, paid_minor: prev.paid_minor, reopened_at: prev.reopened_at ?? null, reopen_count: prev.reopen_count ?? 0, payment_method_summary: prev.payment_method_summary ?? null }
    : { payments: [], paid_minor: 0 };
  const local = cartToLocal(cart, status, { ...kept, local_only });
  if (prev && cartToLocal(localToCart(prev), prev.status, { ...kept, local_only }).total_minor === local.total_minor) return { ...local, ...storedMoney(prev) };
  return { ...local, payment_status: paymentStatusFor(local) };
}

/**
 * SPEC Charges: the order fields for the charges in force. Service charge keys are sent only when the cashier changed
 * them (so a new order takes the server default); the delivery charge always travels, pre-filled from the synced
 * settings or the zone quote, which keeps the till's total equal to the server's.
 */
function chargeFields(cart: Cart): Pick<OrderInput, "service_charge_percent" | "service_charge_fixed_minor" | "delivery_charge_percent" | "delivery_charge_minor"> {
  const { settings } = ctx();
  const overridden = cart.service_charge_percent != null || cart.service_charge_fixed_minor != null;
  const service = overridden ? serviceChargeFields(resolveServiceCharge(cart, settings)) : {};
  const delivery = resolveDeliveryCharge(cart, settings);
  return { ...service, ...(delivery ? deliveryChargeFields(delivery) : { delivery_charge_minor: 0, delivery_charge_percent: 0 }) };
}

async function saveLocal(o: LocalOrder) {
  await db.orders.put({ ...o, updated_at: new Date().toISOString(), open: OPEN_STATUSES.includes(o.status as never) ? 1 : 0 });
  return o;
}

export async function storeServerOrder(o: Order) {
  const prev = await db.orders.get(o.id);
  return saveLocal(serverToLocal(o, prev));
}

/** The staff-meal fields for an update: always both, so a switch off reaches the server as well as a switch on. */
function staffMealFields(cart: Cart): Pick<OrderInput, "is_staff_meal" | "staff_meal_reason"> {
  return { is_staff_meal: !!cart.is_staff_meal, staff_meal_reason: cart.is_staff_meal ? cart.staff_meal_reason || null : null };
}

function orderInput(cart: Cart, place: boolean, approver_pin?: string): OrderInput {
  return {
    id: cart.id, order_type: cart.order_type, source: "till", table_id: cart.table_id, guest_name: cart.guest_name || null, covers: cart.covers, customer_id: cart.customer?.id ?? null,
    notes: cart.notes || null, client_created_at: cart.client_created_at, lines: cart.lines.map(toLineInput), place, is_staff_meal: cart.is_staff_meal || undefined,
    staff_meal_reason: cart.is_staff_meal ? cart.staff_meal_reason : undefined, approver_pin,
    address_id: cart.order_type === "delivery" ? cart.address_id ?? null : null, ...chargeFields(cart),
    waiter_membership_id: cart.waiter_id ?? null,
  };
}

/**
 * A line as a queued record carries it: the line as an online save sends it, with what the till charged for it (unit
 * price, tax, each extra's price). docs/ARCHITECTURE.md 11: an order rung up without a connection keeps the price the
 * till had. The till sent no prices, so the server priced the replay from the menu as it was by then, and a sale paid
 * in full was stored part paid or with change nobody gave (29 Dec 2026 review, sync-offline-till-3). Only queued
 * records carry them (Sync::Push, Orders::TillPrices): an online save is priced by the server, as before.
 */
function queuedLine(l: CartLine) {
  return {
    ...toLineInput(l), unit_price_minor: l.unit_price_minor, tax_rate: l.tax_rate, tax_inclusive: l.tax_inclusive,
    modifiers: l.modifiers.length ? l.modifiers.map((m) => ({ modifier_id: m.modifier_id, quantity: m.quantity, price_minor: m.price_minor })) : undefined,
  };
}

/**
 * What a queued order or update says about its lines, beyond the lines themselves:
 * - client_seq, the till's number for this version of the record. The server applies each version once; a newer
 *   version of an order record that finds its order already there brings its lines (sync-offline-till-6).
 * - removed_line_ids, the lines the cashier took off: `before` is every line the record or the cart held before this
 *   save, and what is no longer on the cart was removed. The server cancels those and no other line: left to cancel
 *   whatever the record did not carry, it cancelled the lines a waiter's tablet had added, which this till never
 *   held (sync-offline-till-2).
 */
function queuedLines(cart: Cart, before: string[]): { lines: ReturnType<typeof queuedLine>[]; client_seq: number; removed_line_ids: string[] } {
  const kept = new Set(lineIds(cart.lines));
  return { lines: cart.lines.map(queuedLine), client_seq: Date.now(), removed_line_ids: [...new Set(before)].filter((id) => !kept.has(id)) };
}

/** The line ids a queued payload names, kept or taken off: what its next version may have removed. */
function payloadLineIds(p: Record<string, unknown> | undefined): string[] {
  const ids = (v: unknown) => (Array.isArray(v) ? v : []).map((x) => (typeof x === "string" ? x : (x as { id?: unknown } | null)?.id)).filter((id): id is string => typeof id === "string");
  return [...ids(p?.lines), ...ids(p?.removed_line_ids)];
}

/**
 * A staff meal the server has not approved, saved where no manager's PIN can be checked (offline, or into an order
 * still waiting in the queue): the sync refused it as approval.required after the till had printed it as paid (QA K8).
 * A cashier without orders.staff_meal keeps a staff meal there only when the server already holds the order as one.
 */
async function refuseUnapprovedStaffMeal(cart: Cart) {
  if (!cart.is_staff_meal || ctx().session?.permissions?.includes("orders.staff_meal")) return;
  const stored = cart.local_only ? undefined : await db.orders.get(cart.id);
  if (stored && !stored.local_only && stored.is_staff_meal) return;
  throw new ApiError("staff_meal.offline", "A staff meal needs a manager's approval, and the till can ask for it only online, once the order is on the server. Charge it normally, or mark it as a staff meal when the till is back online.", 403);
}

/** SPEC reopen flow: the server fields the cart keeps so the till knows the order must go back through payment. */
export function reopenFields(o: Order): Pick<Cart, "reopened" | "reopen_count" | "paid_minor" | "payment_method_summary"> {
  return { reopened: !!o.reopened_at && OPEN_STATUSES.includes(o.status), reopen_count: o.reopen_count ?? 0, paid_minor: o.paid_minor ?? 0, payment_method_summary: o.payment_method_summary ?? null };
}

type SaveOpts = { place?: boolean; approver_pin?: string; pin?: string; timeoutMs?: number };

/**
 * Save the current cart: create or update on the server when online, else keep it local and queue it.
 * `pin` is the user's own order-update PIN (SPEC REQUIRE_PIN_FOR_ORDER_UPDATE) for a reopened order; `approver_pin` is a manager's.
 *
 * What the save made the kitchen's is noted for the order's next slip on this till (held-slips.ts). The server sends a
 * placed order's new lines to the kitchen on any save (a waiter or charge change, the payment page's discount check, a
 * hold), and an offline save stores them as the kitchen's, with no slip printed for them; the order opened again then
 * printed none (review of 22 Dec 2026). The till's next slip prints them and, once it has printed, clears the note; a
 * save that prints its own slip (Send, Unpaid, Pay) works the slip out before it.
 */
export async function saveOrder(cart: Cart, opts: SaveOpts = {}): Promise<{ cart: Cart; local: LocalOrder; offline: boolean }> {
  const noted = unprintedFor(cart.id);
  const r = await storeOrder(cart, opts);
  if (r.local.id === cart.id) noteUnprinted(cart.id, sentBySave(cart.lines, r.local.lines, noted));
  return r;
}

async function storeOrder(given: Cart, opts: SaveOpts, retried = false): Promise<{ cart: Cart; local: LocalOrder; offline: boolean }> {
  // The order's time is when it is first stored. The cart's stamp was made with the empty cart, when the order before
  // it finished (or at sign-in), and the server dates the order and its business day from it: the first order of the
  // morning went on last night's day, or was refused as day.locked (29 Dec 2026 review, sync-offline-till-0).
  const cart = given.saved ? given : { ...given, client_created_at: new Date().toISOString() };
  const place = !!opts.place;
  const { membershipId } = ctx();
  // Already queued locally and not yet accepted: just update the queued record.
  if (cart.local_only && (await isQueued(cart.id))) {
    // A record that already carries the flag keeps it: its creator is the one the sync checks.
    if (cart.is_staff_meal && !(await db.queue.get(cart.id))?.payload.is_staff_meal) await refuseUnapprovedStaffMeal(cart);
    const local = editedCopy(cart, place || cart.status === "placed" ? "placed" : cart.status === "held" ? "held" : "draft", await db.orders.get(cart.id), true);
    await saveLocal(local);
    if (await patchQueued(cart.id, (p) => ({ ...p, ...orderInput(cart, place), ...queuedLines(cart, payloadLineIds(p)), status: place || p.status === "placed" ? "placed" : "draft", place: undefined, approver_pin: undefined }))) {
      return { cart: { ...cart, saved: true, local_only: true, status: local.status, known_line_ids: lineIds(cart.lines) }, local, offline: true };
    }
    // Refused: the record is being pushed (or has just left the queue). Reporting success here dropped the lines the
    // cart added (web-till#3): once that push is over the cart is saved again, onto the record or the server's order.
    if (retried || !(await pushSettled(cart.id, PUSH_WAIT_MS))) throw new ApiError("sync.sending", "This order is being sent to the server right now. Press again in a moment: nothing was charged and nothing is lost.", 409);
    return storeOrder({ ...cart, local_only: !(await reachedServer(cart.id)) }, opts, true);
  }
  // A queued order whose push was accepted since the cart was loaded is updated, never created again: POST /orders
  // answers an id it already has with that order unchanged, which dropped what the cart added.
  const onServer = cart.saved && (!cart.local_only || (await reachedServer(cart.id)));
  // A new order belongs to the shift open on this till when the server creates it: it waits for a shift opened
  // offline to get there first (shiftOpenWaiting). An order the server already holds is saved as always.
  if (isOnline() && (onServer || !(await shiftOpenWaiting()))) {
    try {
      let order: Order;
      if (onServer) {
        const input = orderInput(cart, place, opts.approver_pin);
        // The staff-meal flag travels on updates too, as an explicit boolean so switching it off reaches the server
        // (a saved staff meal used to spring back to Rs 0 after every save: first client report, 30 Oct 2026).
        order = await api<Order>(`/orders/${cart.id}`, { method: "PATCH", auth: "pos", body: { ...input, place: undefined, id: undefined, ...staffMealFields(cart), pin: opts.pin }, timeoutMs: opts.timeoutMs });
        await dropSupersededUpdate(cart.id);
        // Placed on this till while the server still has it as a draft or held: an offline Send queued an update asking
        // the server to place it, and this save has just replaced that update (dropSupersededUpdate). The kitchen has
        // the order on paper; left alone, it stayed a draft on the server (review of 22 Dec 2026).
        if ((place || cart.status === "placed") && ["draft", "held"].includes(order.status)) order = await api<Order>(`/orders/${cart.id}/place`, { method: "POST", auth: "pos", timeoutMs: opts.timeoutMs });
      } else {
        order = await api<Order>("/orders", { method: "POST", auth: "pos", body: orderInput(cart, place, opts.approver_pin), timeoutMs: opts.timeoutMs });
      }
      const local = await storeServerOrder(order);
      return { cart: { ...localToCart(local), lines: local.lines.filter((l) => l.status !== "cancelled"), ...reopenFields(order) }, local, offline: false };
    } catch (e) {
      if (!isNetwork(e)) throw e;
    }
  }
  // Offline path
  await refuseUnapprovedStaffMeal(onServer ? { ...cart, local_only: false } : { ...cart, local_only: true });
  if (onServer) {
    // Exists on the server: queue an update; status changes wait for the connection. Placing places a draft or a held
    // order only: an order the kitchen has (ready, served, dispatched) keeps its status, as the server keeps it (review 3.7).
    const stored = await db.orders.get(cart.id);
    const local = editedCopy(cart, place && ["draft", "held"].includes(cart.status) ? "placed" : cart.status, stored, false);
    await saveLocal(local);
    // The lines this update may cancel: what the cart was opened with (or, for a cart from before this was kept, the
    // till's copy) and what an update still waiting had already taken off, less what is on the cart now.
    const waiting = (await db.queue.get(cart.id)) as { type?: string; payload?: Record<string, unknown> } | undefined;
    const before = [...(cart.known_line_ids ?? lineIds(stored?.lines ?? [])), ...(waiting?.type === "order_update" ? payloadLineIds({ removed_line_ids: waiting.payload?.removed_line_ids }) : [])];
    // An order the till holds as placed says so in its update: the server places a draft or a held order by it when
    // the update lands (Sync::Push), as it does an order record. Left out, a server draft placed offline stayed a
    // draft there, and the kitchen never got it (review of 22 Dec 2026).
    await enqueue({ type: "order_update", id: cart.id, membership_id: membershipId ?? undefined, payload: { order_type: cart.order_type, table_id: cart.table_id, guest_name: cart.guest_name || null, covers: cart.covers, customer_id: cart.customer?.id ?? null, notes: cart.notes || null, ...queuedLines(cart, before), address_id: cart.order_type === "delivery" ? cart.address_id ?? null : null, waiter_membership_id: cart.waiter_id ?? null, ...chargeFields(cart), ...staffMealFields(cart), ...(local.status === "placed" ? { status: "placed" } : {}) } });
    return { cart: { ...cart, saved: true, local_only: false, status: local.status, known_line_ids: lineIds(cart.lines) }, local, offline: true };
  }
  const till_serial = await nextTillSerial();
  const local = cartToLocal(cart, place ? "placed" : "draft", { till_serial, label: till_serial });
  await saveLocal(local);
  await enqueue({ type: "order", id: cart.id, membership_id: membershipId ?? undefined, payload: { ...orderInput(cart, place), ...queuedLines(cart, []), place: undefined, approver_pin: undefined, id: undefined, till_serial, status: place ? "placed" : "draft" } });
  return { cart: { ...cart, saved: true, local_only: true, status: local.status, label: till_serial, known_line_ids: lineIds(cart.lines) }, local, offline: true };
}

/**
 * Thrown by payOrder when the server will ask for a different amount than the payment screen showed (a discount
 * re-checked on the server, a price changed). Nothing was paid; `cart` is the order as the server has it now, so the
 * payment screen shows the new amount due (`toMinor`, which the next press accepts) and the cashier presses Pay again.
 */
export class TotalChangedError extends Error {
  constructor(public cart: Cart, public fromMinor: number, public toMinor: number) {
    super(`The amount due changed from ${fromMinor} to ${toMinor}`);
    this.name = "TotalChangedError";
  }
}

/**
 * Take one or more payments (a part payment is allowed; the order then stays open with payment_status "partial").
 * Returns the receipt (server-built when online, local otherwise) and `cart`, the order as the till shows it next.
 * `pin` is the order-update PIN for a reopened order; `shownDue` is the amount due the payment screen showed, and
 * `seenDue` the server's figure from a TotalChangedError the cashier was already shown for this order.
 */
export async function payOrder(cart: Cart, payments: PaymentInput[], tip_minor = 0, approver_pin?: string, opts: { pin?: string; shownDue?: number; seenDue?: number | null } = {}): Promise<{ receipt: Receipt; change_minor: number; offline: boolean; local: LocalOrder; cart: Cart }> {
  const { settings, membershipId } = ctx();
  const methods = useCatalogStore.getState().paymentMethods ?? [];
  const cash = roundsCash(payments.map((p) => p.method_code), methods);
  // Ids are fixed before anything is sent: a payment the server took but answered too late (a timeout counts as
  // offline) is queued under the same id, and the server skips it instead of recording it twice.
  let pays = payments.map((p) => { const q = { ...p, id: p.id ?? uuid() }; delete q.customer_name; return q; });
  // Who paid each part of a split bill, by payment id: the local receipt prints the names; the server has the ids.
  const payerNames = new Map(pays.map((p, i) => [p.id, payments[i].customer_name]).filter((e): e is [string, string] => !!e[1]));
  let current = cart;
  let synced = false;
  // A staff meal has nothing to pay: the order is completed instead (the server refuses an empty payment list).
  const staffMeal = !!cart.is_staff_meal && !pays.length;
  // No payments for an order already paid in full (a reopened order whose total fell to what was paid, or whose excess
  // was refunded): it is completed too, online only, as the sync queue completes only staff meals (QA T5).
  const settled = !staffMeal && !pays.length;
  // Wi-Fi up but nothing recent from the server: one 3 s probe decides, rather than a 60 s push and a 20 s save.
  // Money, and a new order, go to the shift open on this till when the server takes them: they wait for a shift opened
  // offline to get there first, or are queued behind it (shiftOpenWaiting). Completing an order the server holds with
  // nothing left to pay needs no shift.
  const needsShift = pays.length > 0 || !cart.saved;
  if (isOnline() && (!reachabilityUnknown() || (await probeHealth())) && !(needsShift && (await shiftOpenWaiting()))) {
    if (current.local_only) { await withTimeout(processQueue(), QUEUE_WAIT_MS); const o = await db.orders.get(current.id); if (o && !o.local_only) current = { ...current, local_only: false }; }
    if (!current.local_only) {
      try {
        const shownDue = opts.shownDue ?? Math.max(0, payableTotals(regularPricing(cart), { settings, tip_minor, cash }).total_minor - (cart.paid_minor ?? 0));
        const stored = await db.orders.get(current.id);
        // The cart is synced to the server first so the payment applies to the latest lines, unless the server already
        // has everything the cart holds. The stored copy says what the server has only when no edit of the order is on
        // its way there: an update queued offline (or refused, in Attention) put the till's own lines in it, and the
        // payment then met the server's old total (orders-money#0). A dispatched delivery is saved like any other
        // order, so a customer picked on the payment screen is charged (orders-money#1). A staff meal always saves,
        // placed, so /complete finds a placed order; a reopened order always saves (its PIN flow).
        const skipSave = !staffMeal && !current.reopened && current.saved && !unsavedChanges(current, stored) && !(await editPending(current.id));
        let serverCopy = stored;
        if (!skipSave) {
          const saved = await saveOrder(current, { approver_pin, pin: opts.pin, timeoutMs: SAVE_TIMEOUT_MS, place: staffMeal || undefined }).catch((e) => { throw failedAt(e, "save"); });
          current = saved.cart;
          synced = true; // saved on the server, or stored and queued when it could not be reached
          if (saved.offline) throw new ApiError("network", "Offline", 0);
          serverCopy = saved.local;
        }
        if (settled) {
          // Never close an order the server still has money due on: the screen shows that figure instead.
          const owed = serverDueForPayment(serverCopy ?? cartToLocal(current, current.status), { settings, tip_minor: 0, cash: false });
          if (owed > 0) throw new TotalChangedError({ ...current, customer: cart.customer, address_text: cart.address_text, zone_name: cart.zone_name }, 0, owed);
        }
        if (staffMeal || settled) {
          // A manager's PIN goes with the completion too: an order with nothing more to pay whose discounts are above
          // the limit is completed only with one (the server answers approval.required naming discounts.above_limit).
          const order = await api<Order>(`/orders/${current.id}/complete`, { method: "POST", auth: "pos", body: approver_pin ? { approver_pin } : undefined }).catch((e) => { throw failedAt(e, "complete"); });
          const local = await storeServerOrder(order);
          const receipt = await api<Receipt>(`/orders/${current.id}/receipt`, { auth: "pos" }).catch(() => buildLocalReceipt(local));
          return { receipt, change_minor: 0, offline: false, local, cart: { ...localToCart(local), ...reopenFields(order), customer: cart.customer, address_text: cart.address_text, zone_name: cart.zone_name } };
        }
        // The server prices the order again on a save (a regular customer's discount, a price change). Never take
        // money against an amount the cashier did not see: a gap under Rs 1 is paisa rounding and moves the payment;
        // a bigger gap stops here once with the server's figure, and the next press pays that figure.
        const serverDue = serverDueForPayment(serverCopy ?? cartToLocal(current, current.status), { settings, tip_minor, cash });
        const toSend = reconcilePayments(pays, shownDue, serverDue, opts.seenDue);
        if (!toSend) throw new TotalChangedError({ ...current, customer: cart.customer, address_text: cart.address_text, zone_name: cart.zone_name }, shownDue, serverDue);
        pays = toSend;
        // A manager's PIN (a role without payments.take) goes with the payment it approves, not only the save before it.
        const res = await api<PaymentResult>(`/orders/${current.id}/payments`, { method: "POST", auth: "pos", body: { payments: pays, tip_minor, ...(approver_pin ? { approver_pin } : {}) } });
        const prev = await db.orders.get(current.id);
        const local = await saveLocal({ ...serverToLocal(res.order, prev), payments: [...(prev?.payments ?? []), ...res.payments.map((p) => ({ id: p.id, method_code: p.method_code, amount_minor: p.amount_minor, tendered_minor: p.tendered_minor ?? undefined, change_minor: p.change_minor, reference: p.reference ?? undefined, client_created_at: p.received_at, customer_id: p.customer_id ?? undefined, customer_name: payerNames.get(p.id) }))] });
        const receipt = res.receipt ?? buildLocalReceipt(local);
        const next = { ...localToCart(local), ...reopenFields(res.order), customer: cart.customer, address_text: cart.address_text, zone_name: cart.zone_name };
        return { receipt, change_minor: res.change_minor, offline: false, local, cart: next };
      } catch (e) {
        if (!isNetwork(e)) throw e;
      }
    }
  }
  if (settled) throw failedAt(new ApiError("offline", "Completing a paid order needs the internet", 0), "complete");
  // Offline: order must be local (queued) or already on the server. Lines added since it was last stored (a table
  // order opened offline, say) are stored and queued first, so the payment covers them, as the online path does.
  const stored = await db.orders.get(current.id);
  // A staff meal always saves here, so a queued order (or update) exists to carry `complete` to the server.
  const saved = !staffMeal && (synced || (current.saved && !unsavedChanges(current, stored))) ? { cart: current } : await saveOrder(current, { place: !current.saved || staffMeal }).catch((e) => { throw failedAt(e, staffMeal ? "complete" : "save"); });
  current = saved.cart;
  const prev = (await db.orders.get(current.id)) ?? cartToLocal(current, "placed");
  // Priced as the server will when the queue reaches it, with the order-level discount once: the lines carry the
  // product discounts when the till stored the order, and the server's figure holds them when it came from there.
  const priced = payableTotals({ ...prev, discount_minor: orderLevelPool(prev), rounding_minor: prev.cash_rounding_minor ?? prev.rounding_minor }, { settings, tip_minor, cash });
  // An order whose lines this till does not hold cannot be priced from them: Quick Pay on a waiter's order known only
  // from the Orders list came to Rs 0, so no payment was recorded or queued, the order was marked paid at Rs 0 and the
  // Rs 1,230 in the drawer belonged to nothing (29 Dec 2026 review, sync-offline-till-1). Its amounts are the server's
  // own: the payment is taken against what the server will ask for, and only the money paid changes on the copy.
  const listed = !staffMeal && (await linesNotHeld(prev));
  const listedTotal = prev.paid_minor + serverDueForPayment(prev, { settings, tip_minor, cash });
  const listedRounding = listedTotal - prev.total_minor - Math.max(0, tip_minor); // the cash step, and whole rupees again after a tip
  const totals = listed
    ? { subtotal_minor: prev.subtotal_minor, discount_minor: prev.discount_minor, service_charge_minor: prev.service_charge_minor, tax_minor: prev.tax_minor, delivery_charge_minor: prev.delivery_charge_minor ?? 0,
        tip_minor: prev.tip_minor + Math.max(0, tip_minor), rounding_minor: prev.rounding_minor + listedRounding, cash_rounding_minor: (prev.cash_rounding_minor ?? 0) + listedRounding, total_minor: listedTotal }
    : priced;
  let due = totals.total_minor - prev.paid_minor;
  let change = 0;
  const now = new Date().toISOString();
  const newPayments: LocalPayment[] = [];
  for (const p of pays) {
    const applied = Math.min(p.amount_minor, due);
    if (applied <= 0) continue;
    // Tendered and change for any cash-kind method, as the server works them out at replay.
    const isCash = isCashCode(p.method_code, methods);
    const tendered = isCash ? Math.max(p.tendered_minor ?? 0, p.amount_minor) : undefined;
    const ch = isCash ? Math.max((tendered ?? 0) - applied, 0) : 0;
    change += ch;
    due -= applied;
    newPayments.push({ id: p.id, method_code: p.method_code, amount_minor: applied, tendered_minor: tendered, change_minor: ch, reference: p.reference, client_created_at: now, customer_id: p.customer_id, customer_name: payerNames.get(p.id) });
  }
  const paid = prev.paid_minor + newPayments.reduce((s, p) => s + p.amount_minor, 0);
  const status = paid >= totals.total_minor ? "paid" : prev.status === "draft" || prev.status === "held" ? "placed" : prev.status;
  // The total the till charged, sent with the payment that settles the order: the server writes it to the audit log
  // when the total it stores is another (Sync::Push#audit_till_total, sync-offline-till-3).
  const tillTotal = paid >= totals.total_minor && newPayments.length ? { till_total_minor: totals.total_minor } : {};
  // Its lines are the kitchen's once it is placed (its slip printed with this payment): stored unsent, the order opened
  // again from Orders printed them all once more as a new ORDER SLIP (review of 22 Dec 2026).
  const local = await saveLocal({ ...prev, lines: kitchenLines(prev.lines, status, now), ...totals, cash_rounding_minor: totals.cash_rounding_minor ?? 0, paid_minor: paid, payments: [...prev.payments, ...newPayments], status, payment_status: paid >= totals.total_minor ? "paid" : paid > 0 ? "partial" : "unpaid", receipt_number: prev.receipt_number ?? (paid >= totals.total_minor ? `${prev.till_serial ?? prev.label}` : null) });
  // Payments ride along only with an order still queued as new; a queued order_update (same id) does not carry them.
  const merged = await patchQueued(current.id, (p) => ({ ...p, status: "placed", payments: [...((p.payments as unknown[]) ?? []), ...newPayments.map((np) => ({ id: np.id, method_code: np.method_code, amount_minor: np.amount_minor, tendered_minor: np.tendered_minor, reference: np.reference, client_created_at: np.client_created_at, customer_id: np.customer_id }))], tip_minor: ((p.tip_minor as number) ?? 0) + tip_minor, ...tillTotal, ...(staffMeal ? { complete: true } : {}) }), "order");
  if (!merged) {
    // The server has the order: a queued update carries `complete` for a staff meal, and each payment goes as its own
    // record. The tip rides on the first one only: Payments::Processor adds it per record (two splits doubled it).
    if (staffMeal) await patchQueued(current.id, (p) => ({ ...p, complete: true }), "order_update");
    for (const [i, np] of newPayments.entries()) {
      await enqueue({ type: "payment", id: np.id, membership_id: membershipId ?? undefined, payload: { order_id: current.id, method_code: np.method_code, amount_minor: np.amount_minor, tendered_minor: np.tendered_minor, reference: np.reference, client_created_at: np.client_created_at, customer_id: np.customer_id, tip_minor: i === 0 ? tip_minor : 0, ...(i === newPayments.length - 1 ? tillTotal : {}) } });
    }
  }
  // Each person whose account took a part of a split bill is noted with their own share; the order itself is the host's.
  const byPayer = new Map<string, LocalPayment[]>();
  for (const p of newPayments) { const id = p.customer_id ?? local.customer_id; if (id) byPayer.set(id, [...(byPayer.get(id) ?? []), p]); }
  if (local.customer_id && !byPayer.has(local.customer_id)) byPayer.set(local.customer_id, []);
  for (const [id, list] of byPayer) await noteOfflineSale(id, list, id === local.customer_id && local.payment_status === "paid", now);
  // The cart keeps everything the cashier set (customer, discount lines, reopen state); only the payment moved on. Its
  // lines are the kitchen's now (the slip printed with this payment), so a part payment's next one prints none again.
  const next: Cart = { ...current, lines: kitchenLines(current.lines, local.status, now), saved: true, local_only: local.local_only, status: local.status, label: local.label, paid_minor: local.paid_minor, rounding_minor: (local.cash_rounding_minor ?? local.rounding_minor) || undefined, tip_minor: local.tip_minor || undefined };
  return { receipt: buildLocalReceipt(local), change_minor: change, offline: true, local, cart: next };
}

/**
 * A sale finished offline for a customer: the khata it added and (once paid) the last order date go on the till's
 * saved copy and the recent list, so the next search shows what they owe now and the next order gets the right tier.
 */
async function noteOfflineSale(customerId: string, payments: LocalPayment[], paid: boolean, at: string) {
  const khata = (useCatalogStore.getState().paymentMethods ?? []).filter((m) => m.kind === "khata").map((m) => m.code);
  const khata_minor = payments.filter((p) => khata.includes(p.method_code) || p.method_code === "khata").reduce((s, p) => s + p.amount_minor, 0);
  if (!khata_minor && !paid) return;
  await useCustomerStore.getState().noteSale(customerId, { khata_minor, paid, at });
  const recent = readRecentCustomers().find((r) => r.id === customerId);
  if (recent) rememberRecentCustomer({ ...recent, balance_minor: (recent.balance_minor ?? 0) + khata_minor, ...(paid ? { last_order_at: at, orders_count: (recent.orders_count ?? 0) + 1 } : {}) });
}

export async function voidOrder(id: string, reason: string, approver_pin?: string): Promise<{ offline: boolean }> {
  const { membershipId } = ctx();
  if (isOnline()) {
    const prev = await db.orders.get(id);
    if (!prev?.local_only) {
      try {
        const o = await api<Order>(`/orders/${id}/void`, { method: "POST", auth: "pos", body: { reason, approver_pin } });
        await storeServerOrder(o);
        return { offline: false };
      } catch (e) { if (!isNetwork(e)) throw e; }
    }
  }
  const prev = await db.orders.get(id);
  // Money taken on the order is not dropped with a cancel. Online the server refuses this ("A paid order is refunded,
  // not voided"); offline the till cancelled the order and its queued record went as a void, the Rs 500 part payment
  // thrown away with it (29 Dec 2026 review, sync-offline-till-7). A refund needs the server, so the cancel waits.
  if (prev && heldMinor(prev) > 0) throw new ApiError("order.paid", "This order has a payment on it. A paid order is refunded, not voided: when the till is back online, refund the payment, then cancel the order.", 409);
  if (prev) await saveLocal({ ...prev, status: "voided", void_reason: reason, open: 0 });
  const merged = await patchQueued(id, (p) => ({ ...p, status: "voided", voided: true, void_reason: reason }), "order");
  if (!merged) await enqueue({ type: "void", id: uuid(), membership_id: membershipId ?? undefined, payload: { order_id: id, reason } });
  return { offline: true };
}

/**
 * `refund_id` is made once per refund dialog and sent with every try: a refund the server took but answered too late
 * (a timeout) and then pressed again is answered with the one it recorded, never booked twice (web-till#5).
 */
/** customer_id: on a split bill, whose account a khata refund goes back to (the server asks when it cannot tell). */
// restock: the cashier says the order was cancelled before it was made, so a full refund gives its items back to
// stock. Left out, the stock stays out as waste (owner's rule, 30 Dec 2026). The answer's stock_action says which.
export async function refundOrder(id: string, amount_minor: number, method_code: string, reason: string, approver_pin?: string, refund_id: string = uuid(), customer_id?: string, restock = false) {
  const res = await api<{ order: Order; stock_action?: string | null }>(`/orders/${id}/refunds`, { method: "POST", auth: "pos", body: { amount_minor, method_code, reason, approver_pin, refund_id, ...(customer_id ? { customer_id } : {}), ...(restock ? { restock: true } : {}) } });
  const local = await storeServerOrder(res.order);
  return { ...res, local };
}

/**
 * An open order paid in full (a reopened order whose total fell to what was paid, its excess refunded) closed from the
 * Orders screen: POST /orders/:id/complete, as the payment screen does (QA T5). Online only; the server answers
 * order.overpaid while an excess is still to go back. Returns the order and its receipt. `approver_pin` is a manager's
 * PIN, asked when the server answers approval.required: discounts above the limit that nobody approved yet.
 */
export async function completeOrder(id: string, approver_pin?: string): Promise<{ local: LocalOrder; receipt: Receipt }> {
  if (!isOnline()) throw new ApiError("offline", "Completing an order needs the internet", 0);
  const order = await api<Order>(`/orders/${id}/complete`, { method: "POST", auth: "pos", body: approver_pin ? { approver_pin } : undefined });
  const local = await storeServerOrder(order);
  const receipt = await api<Receipt>(`/orders/${id}/receipt`, { auth: "pos" }).catch(() => buildLocalReceipt(local));
  return { local, receipt };
}

/**
 * The till's own copy of an order by a code its receipt carries: the receipt number, or the till serial (T1-001) that a
 * receipt printed offline has as its barcode (QA T12), from any day, newest first; null when the till has none.
 */
export async function findLocalOrder(code: string): Promise<LocalOrder | null> {
  const wanted = code.trim().toLowerCase();
  if (!wanted) return null;
  const rows = (await db.orders.toArray()).filter((o) => [o.receipt_number, o.day_number, o.till_serial, o.label].some((v) => (v ?? "").toLowerCase() === wanted));
  return rows.sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0] ?? null;
}

export async function holdOrder(cart: Cart): Promise<Cart> {
  const saved = await saveOrder(cart);
  if (!saved.offline && isOnline()) {
    try {
      const o = await api<Order>(`/orders/${cart.id}/hold`, { method: "POST", auth: "pos" });
      const local = await storeServerOrder(o);
      return localToCart(local);
    } catch (e) { if (!isNetwork(e)) throw e; }
  }
  const prev = await db.orders.get(cart.id);
  if (prev) await saveLocal({ ...prev, status: "held" });
  return { ...saved.cart, status: "held" };
}

export async function resumeOrder(id: string): Promise<Cart> {
  const prev = await db.orders.get(id);
  if (prev && !prev.local_only && isOnline()) {
    try {
      const o = await api<Order>(`/orders/${id}/resume`, { method: "POST", auth: "pos" });
      return localToCart(await storeServerOrder(o));
    } catch (e) { if (!isNetwork(e)) throw e; }
  }
  if (!prev) throw new ApiError("not_found", "Order not found on this till", 404);
  await refuseUnheldLines(prev);
  return localToCart(prev);
}

/**
 * Offline, an order whose lines this till does not hold is not opened for editing. It opened as an empty order (or
 * with the lines the till had read earlier): "Add items" then queued an update with the new line only, which the
 * server took as every other line removed, and the till priced the order from the new line alone (29 Dec 2026 review,
 * sync-offline-till-2). Its payment can still be taken from the Orders screen: that needs no lines (payOrder).
 */
async function refuseUnheldLines(o: LocalOrder) {
  if (await linesNotHeld(o)) throw new ApiError("order.not_on_till", "This order's items are not on this till yet. Connect to the internet to open it. You can still take its payment from Orders.", 409);
}

/**
 * SPEC Tax: the cashier's No Tax / linked-rate choice. The server re-prices the order (POST /orders/:id/tax_choice),
 * so this is online only and never queued. The cart is saved first, as for a discount: the order the server sends back
 * replaces the cart's lines, and items added since the order was opened were lost when only a new order was saved
 * (review of 22 Dec 2026). An order not yet on the server is saved as a draft.
 */
export async function applyTaxChoice(cart: Cart, choice: { none: true } | { tax_rate_id: string }, opts: { approver_pin?: string; pin?: string } = {}): Promise<Cart> {
  if (!isOnline()) throw new ApiError("offline", "The tax choice needs the internet", 0);
  const saved = await saveOrder(cart, opts);
  if (saved.offline) throw new ApiError("offline", "The tax choice needs the internet", 0);
  const current = saved.cart;
  const order = await api<Order>(`/orders/${current.id}/tax_choice`, { method: "POST", auth: "pos", body: { ...choice, pin: opts.pin, approver_pin: opts.approver_pin } });
  const local = await storeServerOrder(order);
  // The customer as the till picked them (balance, last order) and the zone it quoted: the stored copy keeps less.
  return { ...localToCart(local), customer: cart.customer, address_text: cart.address_text, zone_name: cart.zone_name, lines: local.lines.filter((l) => l.status !== "cancelled"), ...reopenFields(order) };
}

/**
 * SPEC discounts: a voucher code, loyalty points or a redemption option, or removing one of them. The server decides
 * and re-prices (POST /orders/:id/discounts, /redeem_points, /redeem_option, DELETE /orders/:id/discounts/:id), so this
 * is online only and never queued. The cart is saved first so the server has the latest lines and customer (which is
 * also when a regular discount tier is applied automatically), then `fn` runs against the server order id, with the
 * cart as saved (whose lines carry the server's ids, for a line discount) and a manager's PIN when one was given: a
 * discount above the role's limit needs it on the discount request itself (QA T10).
 */
export async function applyServerDiscount(cart: Cart, fn: (orderId: string, ctx: { saved: Cart; approver_pin?: string }) => Promise<Order>, opts: { approver_pin?: string; pin?: string } = {}): Promise<Cart> {
  if (!isOnline()) throw new ApiError("offline", "Discounts need the internet", 0);
  const saved = await saveOrder(cart, opts);
  if (saved.offline) throw new ApiError("offline", "Discounts need the internet", 0);
  const current = saved.cart;
  const order = await fn(current.id, { saved: current, approver_pin: opts.approver_pin });
  const local = await storeServerOrder(order);
  return { ...localToCart(local), customer: cart.customer, address_text: cart.address_text, zone_name: cart.zone_name, lines: local.lines.filter((l) => l.status !== "cancelled"), ...reopenFields(order) };
}

/**
 * SPEC regular discounts: the server applies the best recency tier when a customer with recent orders is attached, so
 * before the payment screen opens the cart is synced once (online, with a customer) and the applied lines come back.
 * Returns null when nothing was synced (offline, no customer, or the order is already on the server unchanged).
 */
export async function syncForPayment(cart: Cart, opts: { approver_pin?: string; pin?: string } = {}): Promise<Cart | null> {
  if (!isOnline() || !cart.customer) return null;
  const saved = await saveOrder(cart, opts);
  if (saved.offline) return null;
  return { ...saved.cart, customer: cart.customer, address_text: cart.address_text, zone_name: cart.zone_name };
}

export async function loadOrderForEdit(id: string): Promise<Cart> {
  const prev = await db.orders.get(id);
  // An edit made offline and still queued is only in the till's copy: that copy opens, so the lines it added are on
  // the cart when it is paid (the save before payment then sends them) instead of vanishing behind the server's copy.
  if (isOnline() && (!prev || !prev.local_only) && !(prev && (await isQueued(id)))) {
    try {
      const o = await api<Order>(`/orders/${id}`, { auth: "pos" });
      return { ...localToCart(await storeServerOrder(o)), ...reopenFields(o) };
    } catch (e) { if (!isNetwork(e)) throw e; }
  }
  if (!prev) throw new ApiError("not_found", "Order not available offline", 404);
  await refuseUnheldLines(prev);
  return localToCart(prev);
}

/**
 * SPEC reopen flow (REOPEN_ORDER): POST /orders/:id/reopen brings a completed order back as open, keeping its payments.
 * The cart comes back in edit mode with `reopened` set so the panel hides the controls the user may not use and the
 * save goes through the payment screen. Online only: a reopen is never queued. `approver_pin` is a manager's, for a
 * cashier without REOPEN_ORDER (QA T11).
 */
export async function reopenOrder(id: string, approver_pin?: string): Promise<Cart> {
  if (!isOnline()) throw new ApiError("offline", "Reopening an order needs the internet", 0);
  const o = await api<Order>(`/orders/${id}/reopen`, { method: "POST", auth: "pos", body: approver_pin ? { approver_pin } : undefined });
  const local = await storeServerOrder(o);
  return { ...localToCart(local), ...reopenFields(o) };
}

/**
 * SPEC "Direct Unpaid Orders": place (or complete) an order without the payment screen. A new cart goes through
 * POST /orders with complete: true (PLACE_AND_COMPLETE_ORDER); an order already on the server is saved, placed if
 * needed, then POST /orders/:id/complete (COMPLETE_ORDER). The server answers 409 order.unpaid when the setting or
 * PLACE_UNPAID_DIRECT is missing, and always for a reopened order. Online only.
 */
export async function completeUnpaid(cart: Cart, approver_pin?: string): Promise<{ order: Order; local: LocalOrder }> {
  if (!isOnline()) throw new ApiError("offline", "Placing an unpaid order needs the internet", 0);
  if (cart.reopened) throw new ApiError("order.unpaid", "A reopened order must go through the payment screen", 409);
  // An order made offline goes to the server first.
  if (cart.local_only) { await processQueue(); const o = await db.orders.get(cart.id); if (o?.local_only) throw new ApiError("offline", "This order is still waiting to sync", 0); }
  let order: Order;
  // An order the server has, one just sent there above included, is saved with the cart's lines and then completed.
  // POST /orders answers an id it already has with that order unchanged, so the items added to an order made offline
  // were dropped when it was completed unpaid (review 3.5, 22 Dec 2026).
  if (cart.saved && (!cart.local_only || (await reachedServer(cart.id)))) {
    const saved = await saveOrder({ ...cart, local_only: false }, { place: true, approver_pin });
    if (saved.offline) throw new ApiError("offline", "Placing an unpaid order needs the internet", 0);
    order = await api<Order>(`/orders/${cart.id}/complete`, { method: "POST", auth: "pos", body: approver_pin ? { approver_pin } : undefined });
  } else {
    // A new order's time is now, not when its empty cart was made (storeOrder, sync-offline-till-0).
    order = await api<Order>("/orders", { method: "POST", auth: "pos", body: { ...orderInput(cart.saved ? cart : { ...cart, client_created_at: new Date().toISOString() }, true, approver_pin), complete: true } });
  }
  const local = await storeServerOrder(order);
  return { order, local };
}

/** Open orders on this till (not drafts), split into the current business day and earlier days, for the offline reminder. */
export async function localOpenCounts(business_day: string): Promise<OpenCounts> {
  const rows = await db.orders.where("open").equals(1).toArray();
  const live = rows.filter((o) => o.status !== "draft");
  return { today: live.filter((o) => o.business_day === business_day).length, previous: live.filter((o) => o.business_day < business_day).length };
}

/**
 * SPEC "Pending Orders" reminder: refresh the header counts from GET /me pills (every 60 s from the shell), falling
 * back to the orders cached on this till when offline or when the request fails.
 */
export async function refreshOpenCounts(): Promise<OpenCounts> {
  const { branch } = ctx();
  const day = businessDayFor(branch?.day_end_time);
  let counts: OpenCounts | null = null;
  if (isOnline()) {
    try {
      const me = await api<{ pills?: HeaderPills | null }>("/me", { auth: "pos" });
      if (me.pills) counts = { today: me.pills.open_orders_today ?? 0, previous: me.pills.open_orders_previous ?? 0 };
    } catch {}
  }
  counts ??= await localOpenCounts(day);
  useSyncStore.getState().set({ openCounts: counts });
  return counts;
}

/** Today's orders: server summaries merged over local copies (local-only orders and cached lines are kept). */
/** Stores the server's summary rows, keeping the lines the till already has and leaving a local-only order alone. */
async function storeSummaryPages(query: Record<string, unknown>) {
  let cursor: string | undefined;
  for (let i = 0; i < 5; i++) {
    const page = await api<{ data: Order[]; next_cursor: string | null }>("/orders", { auth: "pos", query: { ...query, limit: 200, cursor } });
    for (const o of page.data) {
      const prev = await db.orders.get(o.id);
      if (prev?.local_only) continue;
      await db.orders.put(serverToLocal(o, prev));
    }
    if (!page.next_cursor) break;
    cursor = page.next_cursor;
  }
}

/**
 * Today's orders, and (A7, 22 Dec 2026) every order still open from an earlier day, so an order nobody completed
 * yesterday is on the list, tagged "carried over", instead of vanishing when the business day turned.
 */
export async function refreshOrdersFromServer(business_day: string) {
  if (!isOnline()) return;
  try { await storeSummaryPages({ business_day }); } catch {}
  try { await storeSummaryPages({ open: true, all_days: true }); } catch {}
}

/** Today's orders, newest first, with the orders still open from earlier days (lib/order-views carriedOver) among them. */
export async function listLocalOrders(business_day: string): Promise<LocalOrder[]> {
  const today = await db.orders.where("business_day").equals(business_day).toArray();
  const earlier = (await db.orders.where("open").equals(1).toArray()).filter((o) => o.business_day < business_day && OPEN_STATUSES.includes(o.status as never));
  return [...today, ...earlier].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

/**
 * A3 (22 Dec 2026): the full order, lines included, for one the till only knows from a summary row (an order a
 * waiter's tablet or the QR menu placed). Online it is fetched and cached; a local-only or still-queued order is the
 * till's own copy, which is already complete. Offline, or when the server cannot be reached, the cached copy is returned.
 */
export async function fetchFullOrder(id: string): Promise<LocalOrder | null> {
  const prev = await db.orders.get(id);
  if (prev && (prev.local_only || (await isQueued(id)))) return prev;
  if (!isOnline()) return prev ?? null;
  try {
    const o = await api<Order>(`/orders/${id}`, { auth: "pos" });
    return await storeServerOrder(o);
  } catch (e) {
    if (!isNetwork(e)) throw e;
    return prev ?? null;
  }
}

export async function pruneOldOrders(days = 7) {
  const cutoff = new Date(Date.now() - days * 86400000).toISOString();
  const old = await db.orders.where("updated_at").below(cutoff).toArray();
  for (const o of old) if (!o.local_only) await db.orders.delete(o.id);
}

// ---- Shifts ----
/** Records of this till still on their way to the server. */
async function unsyncedRows(): Promise<number> {
  try { return await db.queue.count(); } catch { return 0; }
}

/**
 * True while a shift opened without a connection has still not reached the server, after one push of the queue to get
 * it there. 29 Dec 2026 check (sync-offline-till-4, the mirror of the shift close): with the connection back, a sale
 * went straight to the server while the shift's opening still waited in the queue. The server found no open shift for
 * the till, so the order and its cash belonged to none: Rs 93 went to the company's Cash and was missing from the
 * shift's expected cash. While this is true the sale goes the offline way: queued behind the opening, in its order.
 */
async function shiftOpenWaiting(): Promise<boolean> {
  const waiting = async () => {
    try { return ((await db.queue.toArray()) as { type?: string }[]).some((r) => r.type === "shift_open"); } catch { return false; }
  };
  if (!(await waiting())) return false;
  await withTimeout(processQueue(), QUEUE_WAIT_MS);
  return waiting();
}

export async function openShift(opening_cash_minor: number): Promise<{ shift: Shift; offline: boolean }> {
  const { membershipId, branch, device } = ctx();
  const id = uuid();
  const client_created_at = new Date().toISOString();
  if (isOnline()) {
    try {
      const shift = await api<Shift>("/shifts", { method: "POST", auth: "pos", body: { id, opening_cash_minor, client_created_at } });
      useCatalogStore.getState().setShift(shift);
      return { shift, offline: false };
    } catch (e) { if (!isNetwork(e)) throw e; }
  }
  const shift: Shift = { id, branch_id: branch?.id ?? "", device_id: device?.id ?? null, cashier_membership_id: membershipId ?? "", drawer_account_id: null, business_day: businessDayFor(branch?.day_end_time), status: "open", settlement_status: "pending", opened_at: client_created_at, closed_at: null, opening_cash_minor, counted_cash_minor: null, approved_by_membership_id: null, close_note: null, movements: [] };
  useCatalogStore.getState().setShift(shift);
  await enqueue({ type: "shift_open", id, membership_id: membershipId ?? undefined, payload: { opening_cash_minor, client_created_at } });
  return { shift, offline: true };
}

export async function loadCurrentShift() {
  if (!isOnline()) return useCatalogStore.getState().shift;
  try {
    const r = await api<{ shift: Shift | null }>("/shifts/current", { auth: "pos" });
    const local = useCatalogStore.getState().shift;
    if (r.shift || !local || (await isQueued(local.id)) === false) useCatalogStore.getState().setShift(r.shift);
    return r.shift ?? useCatalogStore.getState().shift;
  } catch { return useCatalogStore.getState().shift; }
}

/** extra: what a payout carries (the expense category and who was paid), online and in the queued record alike. */
export async function cashMovement(shift: Shift, kind: string, amount_minor: number, reason: string, approver_pin?: string, extra: { category_id?: string; paid_to?: string } = {}): Promise<{ offline: boolean }> {
  const { membershipId } = ctx();
  const id = uuid();
  if (isOnline()) {
    try {
      const r = await api<{ movement: CashMovement; shift: Shift }>(`/shifts/${shift.id}/cash_movements`, { method: "POST", auth: "pos", body: { kind, amount_minor, reason, approver_pin, movement_id: id, ...extra } });
      useCatalogStore.getState().setShift(r.shift);
      return { offline: false };
    } catch (e) { if (!isNetwork(e)) throw e; }
  }
  const signed = kind === "cash_in" ? amount_minor : -amount_minor;
  useCatalogStore.getState().setShift({ ...shift, movements: [...shift.movements, { id, shift_id: shift.id, kind, amount_minor: signed, reason, reference: null, by_membership_id: membershipId, approved_by_membership_id: null, occurred_at: new Date().toISOString() }] });
  await enqueue({ type: "cash_movement", id, membership_id: membershipId ?? undefined, payload: { shift_id: shift.id, kind, amount_minor, reason, ...extra } });
  return { offline: true };
}

export async function closeShift(shift: Shift, counted_cash_minor: number, count_detail: Record<string, number>, note: string, approver_pin?: string): Promise<{ shift: Shift; z: ZReport | null; offline: boolean }> {
  const { membershipId } = ctx();
  // The shift's own sales first. A close sent straight to the server while sales of the shift were still in the queue
  // closed it without them: the Z report left them out, the drawer read over by their cash, and when they arrived the
  // shift was closed, so that cash was booked outside the drawer (29 Dec 2026 review, sync-offline-till-4). The queue
  // is pushed now, and while anything is still waiting the close is queued behind it: the queue keeps its order.
  let behindQueue = false;
  if (isOnline()) {
    await withTimeout(processQueue(), QUEUE_WAIT_MS);
    behindQueue = (await unsyncedRows()) > 0;
  }
  if (isOnline() && !behindQueue) {
    try {
      const closed = await api<Shift>(`/shifts/${shift.id}/close`, { method: "POST", auth: "pos", body: { counted_cash_minor, count_detail, note, approver_pin } });
      const z = await api<ZReport>(`/shifts/${shift.id}/z_report`, { auth: "pos" }).catch(() => null);
      // The shift's orders, saved on the computer too (desktop app): kept a week, whatever happens to the till's storage.
      await saveShiftBackup(closed, { counted_cash_minor, count_detail, note, offline: false, z });
      tellDesktopShiftClosed();
      useCatalogStore.getState().setShift(null);
      return { shift: closed, z, offline: false };
    } catch (e) { if (!isNetwork(e)) throw e; }
  }
  // A record id of its own: under the shift's id it replaced the queued shift_open of a shift opened offline too (the
  // queue keeps one record per id), and the server never heard of the shift. The server finds it by shift_id.
  await enqueue({ type: "shift_close", id: uuid(), membership_id: membershipId ?? undefined, payload: { shift_id: shift.id, counted_cash_minor, count_detail, note } });
  await saveShiftBackup(shift, { counted_cash_minor, count_detail, note, offline: true, z: null });
  // The desktop app asks "Update now?" when a new version is waiting: a closed shift is the quiet moment for it.
  tellDesktopShiftClosed();
  useCatalogStore.getState().setShift(null);
  return { shift: { ...shift, status: "closed", closed_at: new Date().toISOString(), counted_cash_minor }, z: null, offline: true };
}

// ---- Receipt ----
/** The unit a weighed line is sold in ("kg"), as the server snapshots it on the item; null for everything else. */
function weightUnit(catalog: ReturnType<typeof ctx>["catalog"], l: CartLine): string | null {
  const p = l.product_id && !l.open_item && !l.deal_id ? catalog?.products.find((x) => x.id === l.product_id) : null;
  return p?.sold_by_weight ? p.weight_unit || null : null;
}

export function buildLocalReceipt(o: LocalOrder, duplicate = false): Receipt {
  const { catalog, settings, branch } = ctx();
  const biz = catalog?.business ?? useDeviceStore.getState().business;
  // The catalog sync's business block carries logo_key (API catalog_controller); the pairing payload is the fallback for older caches.
  const catalogLogo = catalog?.business.logo_key;
  const receipt = receiptBranding(settings); // the pos.receipt.* settings the Branding page saves, as the server receipt (S6)
  const active = o.lines.filter((l) => l.status !== "cancelled");
  const taxGroups = new Map<string, { rate: number; inclusive: boolean; taxable_minor: number; tax_minor: number }>();
  // The base is what each line is taxed on: after its product discount and its share of the order's discount, as
  // Receipts::Builder states it. It said "Tax 16% on" the figure before any discount (QA T13).
  const allocated = allocatedLineTotals(active, orderLevelPool(o));
  active.forEach((l, i) => {
    const t = allocated[i];
    const k = `${l.tax_rate}-${l.tax_inclusive}`;
    const g = taxGroups.get(k) ?? { rate: l.tax_rate, inclusive: l.tax_inclusive, taxable_minor: 0, tax_minor: 0 };
    g.taxable_minor += t.line_subtotal_minor - t.line_discount_minor; g.tax_minor += t.line_tax_minor;
    taxGroups.set(k, g);
  });
  // An account sale says what the customer owes now, as the server's receipt does (QA K11): the till's saved balance,
  // which an offline sale has just added to. Left out when the till has no balance for the customer.
  const methods = useCatalogStore.getState().paymentMethods ?? [];
  const khataCodes = new Set(methods.filter((m) => m.kind === "khata").map((m) => m.code).concat("khata"));
  // With tax switched off a sale is not a tax document: no registration lines and no fiscal invoice (as Receipts::Builder).
  const taxed = taxEnabled(useCatalogStore.getState().catalog?.business.settings);
  const registered = !!branch?.tax_registration?.authority && branch.tax_registration.authority !== "none";
  const payerIds = [...new Set(o.payments.map((p) => p.customer_id).filter((id): id is string => !!id))];
  const split = payerIds.length > 1 || (payerIds.length === 1 && payerIds[0] !== o.customer_id);
  const saved = (id: string) => useCustomerStore.getState().byId.get(id) ?? readRecentCustomers().find((c) => c.id === id);
  const nameOf = (p: LocalPayment) => p.customer_name ?? (p.customer_id ? saved(p.customer_id)?.name : undefined) ?? (p.customer_id === o.customer_id ? o.customer_name ?? undefined : undefined);
  // Every account a khata part went on (the order's customer when the part names nobody), with its share and the
  // till's saved balance, which the offline sale has just added to. Left out when the till has no balance for them.
  const accounts = [...o.payments.filter((p) => khataCodes.has(p.method_code)).reduce((m, p) => { const id = p.customer_id ?? o.customer_id; if (id) m.set(id, (m.get(id) ?? 0) + p.amount_minor); return m; }, new Map<string, number>())]
    .map(([id, amount_minor]) => { const c = saved(id); const bal = c?.balance_minor; return bal == null ? null : { customer_id: id, name: c?.name ?? nameOf({ customer_id: id } as LocalPayment) ?? "", khata_no: c?.khata_no ?? null, amount_minor, balance_minor: bal }; })
    .filter((a): a is NonNullable<typeof a> => !!a);
  const own = accounts.find((a) => a.customer_id === o.customer_id) ?? accounts[0];
  const balance = own?.balance_minor;
  return {
    receipt_number: o.receipt_number, day_number: o.day_number ?? o.receipt_number ?? null, duplicate, printed_at: new Date().toISOString(),
    business: { name: biz?.name ?? "", legal_name: null, phone: useDeviceStore.getState().business?.phone ?? null, email: null, logo_key: catalogLogo ?? useDeviceStore.getState().business?.logo_key ?? null, currency: biz?.currency ?? "PKR" },
    branch: { name: branch?.name ?? "", address: branch?.address ?? null, city: branch?.city ?? null, phone: branch?.phone ?? null, tax_registration: taxed ? publicTaxRegistration(branch?.tax_registration) : null },
    header: receipt.header ?? null, footer: receipt.footer ?? null, language: receipt.language ?? "en", paper: receipt.paper ?? "80",
    order: { id: o.id, serial: o.serial, label: o.label, order_type: o.order_type as Receipt["order"]["order_type"], table: o.table_code, business_day: o.business_day, placed_at: o.created_at, paid_at: o.updated_at, cashier: o.cashier_name, till: useDeviceStore.getState().device?.name ?? null, is_staff_meal: o.is_staff_meal, staff_meal_reason: o.staff_meal_reason, customer: o.customer_id ? { name: o.customer_name ?? "", phone: o.customer_phone, khata_no: null } : null, guest_name: o.guest_name, notes: o.notes },
    // A weighed line prints its weight with the unit, and a scale label says it set the amount (as Receipts::Builder).
    lines: active.map((l) => { const t = lineTotals(l); return { name: l.name, quantity: String(l.quantity), unit: weightUnit(catalog, l), unit_price_minor: l.price_override_minor ?? l.unit_price_minor, label_price_minor: labelPrice(l), modifiers: lineExtras(l).map((m) => ({ name: m.name, price_minor: m.price_minor ?? 0 })), line_subtotal_minor: t.line_subtotal_minor, line_total_minor: t.line_total_minor, discount_minor: t.line_discount_minor, notes: l.notes ?? null }; }),
    totals: { subtotal_minor: o.subtotal_minor, discount_minor: o.discount_minor, service_charge_minor: o.service_charge_minor, tax_minor: o.tax_minor, tax_lines: [...taxGroups.values()].filter((g) => g.rate), delivery_charge_minor: o.delivery_charge_minor ?? 0, rounding_minor: o.rounding_minor, tip_minor: o.tip_minor, total_minor: o.total_minor, paid_minor: o.paid_minor, due_minor: Math.max(0, o.total_minor - o.paid_minor) },
    payments: o.payments.map((p) => ({ method: p.method_code, method_name: methods.find((x) => x.code === p.method_code)?.name ?? null, amount_minor: p.amount_minor, tendered_minor: p.tendered_minor ?? null, change_minor: p.change_minor ?? 0, reference: p.reference ?? null, customer_id: p.customer_id ?? null, payer: split && nameOf(p) ? { name: nameOf(p)!, khata_no: p.customer_id ? saved(p.customer_id)?.khata_no ?? null : null } : null })),
    refunds: [], khata: balance == null ? null : { balance_minor: balance, accounts },
    tax_invoice: { number: null, qr: null, status: !taxed ? "not_taxed" : registered ? "pending" : "not_registered" },
    feedback_whatsapp: useDeviceStore.getState().business?.phone ?? null,
  };
}

export async function fetchReceipt(orderId: string, reprint: boolean): Promise<Receipt> {
  const local = await db.orders.get(orderId);
  if (isOnline() && (!local || !local.local_only)) {
    try {
      return reprint ? await api<Receipt>(`/orders/${orderId}/receipt/reprint`, { method: "POST", auth: "pos" }) : await api<Receipt>(`/orders/${orderId}/receipt`, { auth: "pos" });
    } catch (e) { if (!isNetwork(e)) throw e; }
  }
  if (!local) throw new ApiError("not_found", "Receipt not available offline", 404);
  return buildLocalReceipt(local, reprint);
}

export function resetCartAfter(cart: Cart) {
  useCartStore.getState().reset(cart.order_type);
}
