import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalOrder } from "@/lib/db";
import type { Cart } from "@/store/cart";
import type { Shift } from "@/lib/types";
import type { CartLine } from "./pricing";

// 29 Dec 2026 review of the offline till (sync-offline-till-0, 1, 2, 3, 4, 6 and 7): what the till stores and queues
// when it has no connection. Local storage and the sync queue are kept in memory, as in pos-actions.test.ts.
const h = vi.hoisted(() => ({
  rows: new Map<string, unknown>(),
  queued: [] as { type: string; id: string; payload: Record<string, unknown>; status?: string }[],
  attention: new Map<string, unknown>(),
  kv: new Map<string, unknown>(),
  online: false,
  shift: null as unknown,
  /** What processQueue does: a test sets it to empty the queue as an accepted push would. */
  push: null as null | (() => void),
  /** Every request the till made: [method, path, body]. */
  requests: [] as [string, string, unknown][],
  handler: null as null | ((path: string, opts: { method?: string; body?: unknown }) => unknown),
}));

vi.mock("@/lib/db", () => ({
  db: {
    orders: { get: async (id: string) => h.rows.get(id), put: async (o: { id: string }) => void h.rows.set(o.id, o), toArray: async () => [...h.rows.values()] },
    queue: {
      get: async (id: string) => { const r = h.queued.find((q) => q.id === id); return r ? { ...r, status: r.status ?? "pending" } : undefined; },
      delete: async (id: string) => { const i = h.queued.findIndex((q) => q.id === id); if (i >= 0) h.queued.splice(i, 1); },
      count: async () => h.queued.length,
      toArray: async () => h.queued.map((r) => ({ ...r, status: r.status ?? "pending" })),
    },
    attention: { get: async (id: string) => h.attention.get(id) },
    kv: { get: async (key: string) => (h.kv.has(key) ? { key, value: h.kv.get(key) } : undefined), put: async (row: { key: string; value: unknown }) => void h.kv.set(row.key, row.value) },
    transaction: (_mode: string, _table: unknown, fn: () => Promise<unknown>) => fn(),
  },
  kvGet: async (key: string) => h.kv.get(key),
  kvSet: async (key: string, value: unknown) => void h.kv.set(key, value),
}));
vi.mock("@/lib/sync", () => ({
  isOnline: () => h.online,
  reachabilityUnknown: () => false,
  probeHealth: async () => h.online,
  noteNetworkFailure: () => {},
  noteReachable: () => {},
  isQueued: async (id: string) => h.queued.some((r) => r.id === id),
  processQueue: async () => { h.push?.(); },
  refreshCounts: async () => undefined,
  patchQueued: async (id: string, patch: (p: Record<string, unknown>) => Record<string, unknown>, type?: string) => {
    const r = h.queued.find((q) => q.id === id);
    if (!r || (type && r.type !== type)) return false;
    r.payload = patch(r.payload);
    return true;
  },
  enqueue: async (r: { type: string; id: string; payload: Record<string, unknown> }) => {
    const i = h.queued.findIndex((q) => q.id === r.id);
    if (i >= 0) h.queued.splice(i, 1);
    h.queued.push(r);
  },
}));
vi.mock("@/store/catalog", () => ({ useCatalogStore: { getState: () => ({ catalog: { business: { name: "Test Cafe", currency: "PKR", settings: {} }, regular_discount_tiers: [], products: [] }, paymentMethods: [{ code: "cash", kind: "cash", name: "Cash" }], shift: h.shift, setShift: (s: unknown) => { h.shift = s; } }) } }));
vi.mock("@/store/device", () => ({ useDeviceStore: { getState: () => ({ device: { id: "d-1", code: "T1" }, branch: { id: "b-1", day_end_time: "02:01" }, session: { permissions: ["orders.create"], membership: { id: "m-1" }, user: { name: "Cashier" } }, business: null }) } }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: async (path: string, opts: { method?: string; body?: unknown } = {}) => { h.requests.push([opts.method ?? "GET", path, opts.body]); return h.handler!(path, opts); } };
});

import { ApiError } from "@/lib/api";
import { closeShift, loadOrderForEdit, localToCart, payOrder, saveOrder, voidOrder } from "./pos-actions";

const ORDER = "aaaaaaaa-0000-4000-8000-000000000001";
const CHAI = "aaaaaaaa-0000-4000-8000-0000000000c1";
const BURGER = "aaaaaaaa-0000-4000-8000-0000000000b1";
const NAAN = "aaaaaaaa-0000-4000-8000-0000000000a1";
const NOW = "2026-12-11T06:00:00.000Z";

const line = (key: string, name: string, price: number, over: Partial<CartLine> = {}): CartLine => ({ key, product_id: `p-${name}`, name, unit_price_minor: price, quantity: 1, modifiers: [], tax_rate: 0, tax_inclusive: false, ...over });
/** A line as the till holds it once the server has the order: under the server's id. */
const serverLine = (id: string, name: string, price: number, over: Partial<CartLine> = {}): CartLine => line(id, name, price, { id, status: "sent", sent: true, ...over });
const newCart = (lines: CartLine[], over: Partial<Cart> = {}): Cart => ({ id: ORDER, saved: false, local_only: false, status: "draft", order_type: "takeaway", lines, customer: null, table_id: null, table_code: null, guest_name: "", covers: null, notes: "", is_staff_meal: false, staff_meal_reason: "", label: null, client_created_at: "2026-12-10T18:30:00.000Z", ...over });

/** The till's copy of an order the server holds. `lines` empty with item_count set is a row from the Orders list. */
const serverCopy = (over: Partial<LocalOrder> = {}): LocalOrder => ({
  id: ORDER, serial: 7, till_serial: null, label: "#7", status: "placed", payment_status: "unpaid", order_type: "dine_in", table_id: null, table_code: null, guest_name: null, covers: null,
  customer_id: null, customer_name: null, customer_phone: null, notes: null, is_staff_meal: false, staff_meal_reason: null, lines: [], subtotal_minor: 106_000, discount_minor: 0, service_charge_minor: 0,
  tax_minor: 17_000, rounding_minor: 0, cash_rounding_minor: 0, tip_minor: 0, total_minor: 123_000, paid_minor: 0, payments: [], receipt_number: null, void_reason: null, membership_id: "m-2", cashier_name: "Waiter",
  business_day: "2026-12-10", client_created_at: "2026-12-10T12:00:00.000Z", created_at: "2026-12-10T12:00:00.000Z", updated_at: "2026-12-10T12:00:00.000Z", local_only: false, open: 1, item_count: 2, ...over,
} as LocalOrder);

const queuedOf = (type: string) => h.queued.filter((r) => r.type === type);
const local = () => h.rows.get(ORDER) as LocalOrder;
const rejects = async (p: Promise<unknown>) => { try { await p; } catch (e) { return e as ApiError; } throw new Error("expected a refusal"); };

beforeEach(() => {
  h.rows.clear(); h.queued.length = 0; h.attention.clear(); h.kv.clear(); h.requests.length = 0;
  h.online = false; h.shift = null; h.push = null;
  h.handler = () => { throw new ApiError("network", "No connection", 0); };
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
});
afterEach(() => { vi.useRealTimers(); });

describe("a new order's time (sync-offline-till-0)", () => {
  // The cart was made at 23:30 last night, when the order before it finished; the first order of the morning is rung up at 11:00.
  it("is when the order is first stored, online", async () => {
    h.online = true;
    h.handler = (path, opts) => {
      const b = opts.body as { id: string; client_created_at: string };
      return { id: b.id, status: "placed", payment_status: "unpaid", order_type: "takeaway", label: "#1", items: [], subtotal_minor: 8_000, discount_minor: 0, service_charge_minor: 0, tax_minor: 0, rounding_minor: 0, tip_minor: 0, total_minor: 8_000, paid_minor: 0, client_created_at: b.client_created_at, created_at: b.client_created_at, updated_at: b.client_created_at, business_day: "2026-12-11" };
    };
    await saveOrder(newCart([line(CHAI, "Chai", 8_000)]), { place: true });
    const [method, path, body] = h.requests[0];
    expect([method, path]).toEqual(["POST", "/orders"]);
    expect((body as { client_created_at: string }).client_created_at).toBe(NOW);
  });

  it("is when the order is first stored, offline: the queued record, the till's copy and the cart agree", async () => {
    const r = await saveOrder(newCart([line(CHAI, "Chai", 8_000)]), { place: true });
    expect(queuedOf("order")[0].payload.client_created_at).toBe(NOW);
    expect(r.local.client_created_at).toBe(NOW);
    expect(r.cart.client_created_at).toBe(NOW);
  });

  it("stays as it is for an order already stored: a later save does not move it", async () => {
    const first = await saveOrder(newCart([line(CHAI, "Chai", 8_000)]), { place: true });
    vi.setSystemTime(new Date("2026-12-11T06:20:00.000Z"));
    await saveOrder({ ...first.cart, lines: [...first.cart.lines, line(NAAN, "Naan", 5_000)] });
    expect(queuedOf("order")[0].payload.client_created_at).toBe(NOW);
    expect(local().client_created_at).toBe(NOW);
  });
});

describe("a payment offline for an order known only from the Orders list (sync-offline-till-1)", () => {
  it("takes the server's amount due: the payment is queued for Rs 1,230, with the right change, and the copy keeps its total", async () => {
    h.rows.set(ORDER, serverCopy());
    const r = await payOrder(localToCart(serverCopy()), [{ method_code: "cash", amount_minor: 123_000, tendered_minor: 150_000 }]);
    expect(r.offline).toBe(true);
    expect(r.change_minor).toBe(27_000);
    const payments = queuedOf("payment");
    expect(payments).toHaveLength(1);
    expect(payments[0].payload).toMatchObject({ order_id: ORDER, method_code: "cash", amount_minor: 123_000, tendered_minor: 150_000, till_total_minor: 123_000 });
    expect(local()).toMatchObject({ total_minor: 123_000, subtotal_minor: 106_000, tax_minor: 17_000, paid_minor: 123_000, status: "paid", payment_status: "paid" });
    expect(r.receipt.totals).toMatchObject({ total_minor: 123_000, paid_minor: 123_000, due_minor: 0 });
  });

  it("keeps a part payment as one: the order stays open with the rest due", async () => {
    h.rows.set(ORDER, serverCopy());
    await payOrder(localToCart(serverCopy()), [{ method_code: "cash", amount_minor: 50_000, tendered_minor: 50_000 }]);
    expect(queuedOf("payment")[0].payload).toMatchObject({ amount_minor: 50_000 });
    expect(queuedOf("payment")[0].payload).not.toHaveProperty("till_total_minor"); // it did not settle the order
    expect(local()).toMatchObject({ total_minor: 123_000, paid_minor: 50_000, status: "placed", payment_status: "partial" });
  });

  it("does the same when the till read the lines before a round was added (the list says 3 items, the till holds 2)", async () => {
    const stale = serverCopy({ lines: [serverLine(BURGER, "Zinger Burger", 45_000, { quantity: 2 }), serverLine(CHAI, "Chai", 8_000, { quantity: 2 })], item_count: 3, subtotal_minor: 156_000, tax_minor: 0, total_minor: 156_000 });
    h.rows.set(ORDER, stale);
    await payOrder(localToCart(stale), [{ method_code: "cash", amount_minor: 156_000, tendered_minor: 156_000 }]);
    expect(queuedOf("payment")[0].payload).toMatchObject({ amount_minor: 156_000 });
    expect(local()).toMatchObject({ total_minor: 156_000, paid_minor: 156_000, status: "paid" });
  });

  it("still prices an order the till holds in full from its lines", async () => {
    const full = serverCopy({ lines: [serverLine(BURGER, "Zinger Burger", 45_000, { quantity: 2 }), serverLine(CHAI, "Chai", 8_000, { quantity: 2 })], subtotal_minor: 106_000, tax_minor: 0, total_minor: 106_000 });
    h.rows.set(ORDER, full);
    await payOrder(localToCart(full), [{ method_code: "cash", amount_minor: 106_000, tendered_minor: 106_000 }]);
    expect(queuedOf("payment")[0].payload).toMatchObject({ amount_minor: 106_000, till_total_minor: 106_000 });
  });
});

describe("opening an order offline (sync-offline-till-2)", () => {
  it("refuses an order whose items are not on this till, with what to do", async () => {
    h.rows.set(ORDER, serverCopy());
    const e = await rejects(loadOrderForEdit(ORDER));
    expect(e.code).toBe("order.not_on_till");
    expect(e.message).toContain("Connect to the internet");
    // Lines read before a round was added are not the order either.
    h.rows.set(ORDER, serverCopy({ lines: [serverLine(CHAI, "Chai", 8_000)], item_count: 2 }));
    expect((await rejects(loadOrderForEdit(ORDER))).code).toBe("order.not_on_till");
  });

  it("opens an order the till holds in full, one it made itself, and one with its own edit still waiting", async () => {
    const full = serverCopy({ lines: [serverLine(BURGER, "Zinger Burger", 45_000), serverLine(CHAI, "Chai", 8_000)] });
    h.rows.set(ORDER, full);
    expect((await loadOrderForEdit(ORDER)).lines).toHaveLength(2);
    h.rows.set(ORDER, serverCopy({ local_only: true, item_count: null, lines: [line(CHAI, "Chai", 8_000)] }));
    expect((await loadOrderForEdit(ORDER)).lines).toHaveLength(1);
    h.rows.set(ORDER, serverCopy({ lines: [serverLine(CHAI, "Chai", 8_000), line(NAAN, "Naan", 5_000)], item_count: 1 }));
    h.queued.push({ type: "order_update", id: ORDER, payload: {} });
    expect((await loadOrderForEdit(ORDER)).lines).toHaveLength(2);
  });
});

describe("an order update queued offline (sync-offline-till-2, sync-offline-till-3)", () => {
  const full = () => serverCopy({ lines: [serverLine(BURGER, "Zinger Burger", 45_000), serverLine(CHAI, "Chai", 8_000)], subtotal_minor: 53_000, tax_minor: 0, total_minor: 53_000 });

  it("names the line the cashier took off, and no other, and carries what the till charges for the new line", async () => {
    h.rows.set(ORDER, full());
    const cart = await loadOrderForEdit(ORDER);
    // Meanwhile the till's copy learns of a line the cart never had (a full read from the Orders screen).
    h.rows.set(ORDER, { ...full(), lines: [...full().lines, serverLine("aaaaaaaa-0000-4000-8000-0000000000d1", "Lunch Box", 50_000)], item_count: 3 });
    const edited = { ...cart, lines: [cart.lines[0], line(NAAN, "Naan", 5_000, { tax_rate: 16, modifiers: [{ modifier_id: "m-butter", name: "Butter", price_minor: 2_000, quantity: 1 }] })] };
    const r = await saveOrder(edited);

    const update = queuedOf("order_update")[0].payload;
    expect(update.removed_line_ids).toEqual([CHAI]);
    expect(typeof update.client_seq).toBe("number");
    const lines = update.lines as Record<string, unknown>[];
    expect(lines.map((l) => l.id)).toEqual([BURGER, NAAN]);
    expect(lines[1]).toMatchObject({ unit_price_minor: 5_000, tax_rate: 16, tax_inclusive: false, modifiers: [{ modifier_id: "m-butter", quantity: 1, price_minor: 2_000 }] });
    expect(r.cart.known_line_ids).toEqual([BURGER, NAAN]);
  });

  it("keeps what an update still waiting had taken off, and drops a line put back", async () => {
    h.rows.set(ORDER, full());
    const cart = await loadOrderForEdit(ORDER);
    const first = await saveOrder({ ...cart, lines: [cart.lines[0]] }); // the chai comes off
    expect(queuedOf("order_update")[0].payload.removed_line_ids).toEqual([CHAI]);
    const second = await saveOrder({ ...first.cart, lines: [...first.cart.lines, line(NAAN, "Naan", 5_000)] });
    expect(queuedOf("order_update")).toHaveLength(1);
    expect(queuedOf("order_update")[0].payload.removed_line_ids).toEqual([CHAI]);
    await saveOrder({ ...second.cart, lines: [second.cart.lines[0], serverLine(CHAI, "Chai", 8_000)] }); // the naan off, the chai back
    expect(queuedOf("order_update")[0].payload.removed_line_ids).toEqual([NAAN]);
  });
});

describe("an order queued offline (sync-offline-till-3, sync-offline-till-6)", () => {
  it("carries the till's prices, a number for this version, and no removed lines", async () => {
    await saveOrder(newCart([line(CHAI, "Chai", 8_000, { tax_rate: 16 })]), { place: true });
    const p = queuedOf("order")[0].payload;
    expect((p.lines as Record<string, unknown>[])[0]).toMatchObject({ id: CHAI, product_id: "p-Chai", quantity: 1, unit_price_minor: 8_000, tax_rate: 16, tax_inclusive: false });
    expect(p.client_seq).toBe(Date.parse(NOW));
    expect(p.removed_line_ids).toEqual([]);
  });

  it("gets a new number with each edit, and lists the lines taken off since it was queued", async () => {
    const first = await saveOrder(newCart([line(CHAI, "Chai", 8_000), line(BURGER, "Zinger Burger", 45_000)]), { place: true });
    vi.setSystemTime(new Date("2026-12-11T06:05:00.000Z"));
    await saveOrder({ ...first.cart, lines: [first.cart.lines[0], line(NAAN, "Naan", 5_000)] });
    const p = queuedOf("order")[0].payload;
    expect(p.client_seq).toBe(Date.parse("2026-12-11T06:05:00.000Z"));
    expect(p.removed_line_ids).toEqual([BURGER]);
    expect((p.lines as { id: string }[]).map((l) => l.id)).toEqual([CHAI, NAAN]);
  });

  it("says what the till charged in all with the payment that settles it, not with a part payment", async () => {
    const saved = await saveOrder(newCart([line(CHAI, "Chai", 8_000), line(BURGER, "Zinger Burger", 45_000)]), { place: true });
    const part = await payOrder(saved.cart, [{ method_code: "cash", amount_minor: 20_000, tendered_minor: 20_000 }]);
    expect(queuedOf("order")[0].payload).not.toHaveProperty("till_total_minor");
    await payOrder(part.cart, [{ method_code: "cash", amount_minor: 33_000, tendered_minor: 33_000 }]);
    expect(queuedOf("order")[0].payload).toMatchObject({ till_total_minor: 53_000 });
    expect(queuedOf("payment")).toHaveLength(0); // the payments ride in the order's own record
  });

  it("sends no prices with an online save: the server prices that", async () => {
    h.online = true;
    h.handler = (_path, opts) => {
      const b = opts.body as { id: string };
      return { id: b.id ?? ORDER, status: "placed", payment_status: "unpaid", order_type: "takeaway", label: "#1", items: [], subtotal_minor: 8_000, discount_minor: 0, service_charge_minor: 0, tax_minor: 0, rounding_minor: 0, tip_minor: 0, total_minor: 8_000, paid_minor: 0, client_created_at: NOW, created_at: NOW, updated_at: NOW, business_day: "2026-12-11" };
    };
    await saveOrder(newCart([line(CHAI, "Chai", 8_000, { tax_rate: 16 })]), { place: true });
    const body = h.requests[0][2] as { lines: Record<string, unknown>[] };
    expect(body.lines[0]).not.toHaveProperty("unit_price_minor");
    expect(body.lines[0]).not.toHaveProperty("tax_rate");
    expect(body).not.toHaveProperty("client_seq");
    expect(body).not.toHaveProperty("removed_line_ids");
  });
});

describe("cancelling an order offline (sync-offline-till-7)", () => {
  it("refuses an order with a payment on it, and leaves the order and its queued record as they were", async () => {
    const saved = await saveOrder(newCart([line(BURGER, "Zinger Burger", 45_000, { quantity: 2 })]), { place: true });
    await payOrder(saved.cart, [{ method_code: "cash", amount_minor: 50_000, tendered_minor: 50_000 }]);
    const e = await rejects(voidOrder(ORDER, "Customer left"));
    expect(e.code).toBe("order.paid");
    expect(e.message).toContain("refund the payment");
    expect(local()).toMatchObject({ status: "placed", paid_minor: 50_000 });
    expect(queuedOf("order")[0].payload).not.toHaveProperty("voided");
    expect(queuedOf("void")).toHaveLength(0);
  });

  it("cancels an unpaid order as before", async () => {
    await saveOrder(newCart([line(BURGER, "Zinger Burger", 45_000)]), { place: true });
    expect(await voidOrder(ORDER, "Rung up twice")).toEqual({ offline: true });
    expect(local().status).toBe("voided");
    expect(queuedOf("order")[0].payload).toMatchObject({ voided: true, void_reason: "Rung up twice" });
  });
});

describe("closing a shift with records still waiting (sync-offline-till-4)", () => {
  const shift = { id: "aaaaaaaa-0000-4000-8000-0000000000f1", status: "open", movements: [] } as unknown as Shift;
  const sale = { type: "order", id: ORDER, payload: { payments: [{ id: "p-1", method_code: "cash", amount_minor: 9_300 }] } };

  it("queues the close behind the shift's sale instead of closing the shift on the server before it", async () => {
    h.online = true;
    h.queued.push(sale); // its push failed a while ago and it is still waiting
    h.handler = () => ({ id: shift.id, status: "closed" });
    const r = await closeShift(shift, 109_300, {}, "");
    expect(r.offline).toBe(true);
    expect(h.requests.filter(([, path]) => path.includes("/close"))).toEqual([]);
    expect(h.queued.map((q) => q.type)).toEqual(["order", "shift_close"]);
    expect(h.queued[1].payload).toMatchObject({ shift_id: shift.id, counted_cash_minor: 109_300 });
  });

  it("closes on the server once the queue has gone through", async () => {
    h.online = true;
    h.queued.push(sale);
    h.push = () => { h.queued.length = 0; }; // the push the close waits for is accepted
    h.handler = (path) => (path.endsWith("/close") ? { id: shift.id, status: "closed" } : { cash: {} });
    const r = await closeShift(shift, 109_300, {}, "");
    expect(r.offline).toBe(false);
    expect(h.requests.map(([method, path]) => `${method} ${path}`)).toContain(`POST /shifts/${shift.id}/close`);
    expect(queuedOf("shift_close")).toEqual([]);
  });
});

// 29 Dec 2026 check, the mirror case: the shift was opened without a connection and its record is still waiting when
// the connection is back. A sale sent straight to the server then found no open shift on this till: the order and its
// Rs 93 of cash belonged to no shift, the cash went to the company's Cash and the shift's expected cash was Rs 93 short.
describe("a sale while the shift opened offline is still waiting (sync-offline-till-4)", () => {
  const SHIFT = "aaaaaaaa-0000-4000-8000-0000000000f2";
  const shiftOpen = () => ({ type: "shift_open", id: SHIFT, payload: { opening_cash_minor: 100_000, client_created_at: "2026-12-11T05:55:00.000Z" } });
  const answer = (path: string, opts: { method?: string; body?: unknown }) => {
    const b = (opts.body ?? {}) as { id?: string };
    const order = { id: b.id ?? ORDER, status: "placed", payment_status: "unpaid", order_type: "takeaway", label: "#1", items: [], subtotal_minor: 8_000, discount_minor: 0, service_charge_minor: 0, tax_minor: 0, rounding_minor: 0, tip_minor: 0, total_minor: 8_000, paid_minor: 0, client_created_at: NOW, created_at: NOW, updated_at: NOW, business_day: "2026-12-11" };
    return path.endsWith("/payments") ? { order: { ...order, status: "paid", payment_status: "paid", paid_minor: 8_000 }, payments: [], change_minor: 0, receipt: null } : order;
  };
  const sent = () => h.requests.map(([method, path]) => `${method} ${path}`);

  it("queues a new order behind the shift's opening instead of sending it to a server that has no shift for this till yet", async () => {
    h.online = true;
    h.queued.push(shiftOpen()); // its pushes failed and it is waiting; the push the save asks for does not get it through
    h.handler = answer;
    const r = await saveOrder(newCart([line(CHAI, "Chai", 8_000)]), { place: true });
    expect(r.offline).toBe(true);
    expect(sent()).toEqual([]);
    expect(h.queued.map((q) => q.type)).toEqual(["shift_open", "order"]);
  });

  it("queues the payment with it: the cash arrives after the shift is open on the server", async () => {
    h.online = true;
    h.queued.push(shiftOpen());
    h.handler = answer;
    const r = await payOrder(newCart([line(CHAI, "Chai", 8_000)]), [{ method_code: "cash", amount_minor: 8_000, tendered_minor: 10_000 }]);
    expect(r.offline).toBe(true);
    expect(r.change_minor).toBe(2_000);
    expect(sent()).toEqual([]);
    expect(h.queued.map((q) => q.type)).toEqual(["shift_open", "order"]);
    expect(h.queued[1].payload.payments).toMatchObject([{ method_code: "cash", amount_minor: 8_000 }]);
  });

  it("queues a payment on an order the server already holds behind it too", async () => {
    h.online = true;
    h.queued.push(shiftOpen());
    h.handler = answer;
    const full = serverCopy({ lines: [serverLine(BURGER, "Zinger Burger", 45_000, { quantity: 2 }), serverLine(CHAI, "Chai", 8_000, { quantity: 2 })], subtotal_minor: 106_000, tax_minor: 0, total_minor: 106_000 });
    h.rows.set(ORDER, full);
    const r = await payOrder({ ...localToCart(full), saved: true }, [{ method_code: "cash", amount_minor: 106_000, tendered_minor: 106_000 }]);
    expect(r.offline).toBe(true);
    expect(sent().filter((x) => x.endsWith("/payments"))).toEqual([]);
    expect(h.queued.map((q) => q.type)).toEqual(["shift_open", "payment"]);
    expect(h.queued[1].payload).toMatchObject({ order_id: ORDER, amount_minor: 106_000 });
  });

  it("sends the sale to the server once the shift's opening has gone through", async () => {
    h.online = true;
    h.queued.push(shiftOpen());
    h.push = () => { h.queued.length = 0; }; // the push the sale waits for is accepted
    h.handler = answer;
    const r = await payOrder(newCart([line(CHAI, "Chai", 8_000)]), [{ method_code: "cash", amount_minor: 8_000, tendered_minor: 8_000 }]);
    expect(r.offline).toBe(false);
    expect(sent()).toEqual(["POST /orders", `POST /orders/${ORDER}/payments`]);
    expect(h.queued).toEqual([]);
  });

  it("still completes on the server an order it holds with nothing left to pay: no money moves, so no shift is needed", async () => {
    h.online = true;
    h.queued.push(shiftOpen());
    h.handler = answer;
    const paid = serverCopy({ lines: [serverLine(BURGER, "Zinger Burger", 45_000, { quantity: 2 }), serverLine(CHAI, "Chai", 8_000, { quantity: 2 })], subtotal_minor: 106_000, tax_minor: 0, total_minor: 106_000, paid_minor: 106_000, payment_status: "paid" });
    h.rows.set(ORDER, paid);
    const r = await payOrder({ ...localToCart(paid), saved: true }, []);
    expect(r.offline).toBe(false);
    expect(sent()).toContain(`POST /orders/${ORDER}/complete`);
    expect(h.queued.map((q) => q.type)).toEqual(["shift_open"]);
  });

  it("leaves a sale alone when what is waiting is not a shift's opening", async () => {
    h.online = true;
    h.queued.push({ type: "order", id: "aaaaaaaa-0000-4000-8000-000000000009", payload: {} }); // another sale, in its backoff
    h.handler = answer;
    const r = await saveOrder(newCart([line(CHAI, "Chai", 8_000)]), { place: true });
    expect(r.offline).toBe(false);
    expect(sent()).toEqual(["POST /orders"]);
  });
});
