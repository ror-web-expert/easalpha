import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalOrder } from "@/lib/db";
import type { Order } from "@/lib/types";

// A3 and A7 of the canteen speed work (22 Dec 2026): the till's list of orders and the fetch of an order's lines.
const h = vi.hoisted(() => ({
  rows: new Map<string, LocalOrder>(),
  online: true,
  queued: new Set<string>(),
  calls: [] as string[],
  answer: null as null | ((path: string) => unknown),
}));
vi.mock("@/lib/db", () => ({
  db: {
    orders: {
      get: async (id: string) => h.rows.get(id),
      put: async (o: LocalOrder) => void h.rows.set(o.id, o),
      where: (field: string) => ({ equals: (v: unknown) => ({ toArray: async () => [...h.rows.values()].filter((o) => (o as unknown as Record<string, unknown>)[field] === v) }) }),
    },
    kv: { get: async () => undefined, put: async () => undefined },
  },
  kvGet: async () => undefined, kvSet: async () => undefined,
}));
vi.mock("@/lib/sync", () => ({
  isOnline: () => h.online, isQueued: async (id: string) => h.queued.has(id), enqueue: vi.fn(), patchQueued: vi.fn(), noteNetworkFailure: vi.fn(), probeHealth: vi.fn(), processQueue: vi.fn(), reachabilityUnknown: () => false, refreshCounts: vi.fn(),
}));
vi.mock("@/store/catalog", () => ({ useCatalogStore: { getState: () => ({ catalog: { business: { currency: "PKR", settings: {} }, products: [] }, paymentMethods: [] }) } }));
vi.mock("@/store/device", () => ({ useDeviceStore: { getState: () => ({ device: null, branch: { day_end_time: "02:01" }, session: { permissions: [] }, business: null }) } }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: async (path: string) => { h.calls.push(path); if (!h.answer) throw new actual.ApiError("network", "Cannot reach the server", 0); return h.answer(path); } };
});

import { fetchFullOrder, listLocalOrders, refreshOrdersFromServer } from "./pos-actions";

const row = (id: string, status: string, business_day: string, extra: Partial<LocalOrder> = {}) => ({
  id, label: `#${id}`, status, order_type: "dine_in", payment_status: "unpaid", total_minor: 1000, paid_minor: 0, created_at: `${business_day}T10:00:00Z`, business_day,
  open: ["draft", "held", "placed", "preparing", "ready", "served", "dispatched"].includes(status) ? 1 : 0, lines: [], payments: [], local_only: false, ...extra,
}) as unknown as LocalOrder;
const server = (id: string, items: { name: string }[]) => ({
  id, label: `#${id}`, status: "preparing", order_type: "dine_in", payment_status: "unpaid", total_minor: 1000, paid_minor: 0, created_at: "2026-12-22T10:00:00Z", business_day: "2026-12-22",
  items: items.map((i, n) => ({ id: `${id}-${n}`, name: i.name, unit_price_minor: 500, quantity: "1", modifiers: [], tax_rate: 0, tax_inclusive: false, status: "sent" })), discounts: [],
}) as unknown as Order;

beforeEach(() => { h.rows.clear(); h.queued.clear(); h.calls = []; h.online = true; h.answer = null; });

describe("listLocalOrders", () => {
  it("lists today's orders and the orders still open from earlier days, newest first; completed older orders stay out", async () => {
    h.rows.set("a", row("a", "paid", "2026-12-22"));
    h.rows.set("b", row("b", "preparing", "2026-12-21"));
    h.rows.set("c", row("c", "paid", "2026-12-21"));
    h.rows.set("d", row("d", "placed", "2026-12-22", { created_at: "2026-12-22T11:00:00Z" }));
    expect((await listLocalOrders("2026-12-22")).map((o) => o.id)).toEqual(["d", "a", "b"]);
  });
});

describe("refreshOrdersFromServer", () => {
  it("asks for today's orders and for the open orders of every day", async () => {
    h.answer = () => ({ data: [], next_cursor: null });
    await refreshOrdersFromServer("2026-12-22");
    expect(h.calls).toEqual(["/orders", "/orders"]);
  });
  it("does nothing offline", async () => {
    h.online = false;
    await refreshOrdersFromServer("2026-12-22");
    expect(h.calls).toEqual([]);
  });
});

describe("fetchFullOrder", () => {
  it("fetches the order online, caches its lines and returns the copy with them", async () => {
    h.rows.set("o1", row("o1", "preparing", "2026-12-22", { item_count: 2 }));
    h.answer = () => server("o1", [{ name: "Karahi" }, { name: "Naan" }]);
    const full = await fetchFullOrder("o1");
    expect(full?.lines.map((l) => l.name)).toEqual(["Karahi", "Naan"]);
    expect(h.rows.get("o1")?.lines).toHaveLength(2);
  });
  it("returns the cached copy offline, and when the server cannot be reached, instead of failing", async () => {
    h.rows.set("o1", row("o1", "preparing", "2026-12-22"));
    h.online = false;
    expect((await fetchFullOrder("o1"))?.id).toBe("o1");
    expect(h.calls).toEqual([]);
    h.online = true;
    expect((await fetchFullOrder("o1"))?.id).toBe("o1"); // network failure: the till's copy
    expect(h.calls).toEqual(["/orders/o1"]);
  });
  it("leaves an order the till has not sent yet, or an edit still queued, as the till has it", async () => {
    h.rows.set("mine", row("mine", "placed", "2026-12-22", { local_only: true }));
    h.rows.set("edited", row("edited", "placed", "2026-12-22"));
    h.queued.add("edited");
    h.answer = () => server("x", []);
    expect((await fetchFullOrder("mine"))?.local_only).toBe(true);
    expect((await fetchFullOrder("edited"))?.id).toBe("edited");
    expect(h.calls).toEqual([]);
  });
  it("is null for an order the till does not have while offline", async () => {
    h.online = false;
    expect(await fetchFullOrder("nowhere")).toBeNull();
  });
});
