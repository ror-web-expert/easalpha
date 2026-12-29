import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Order } from "@/lib/types";

// 29 Dec 2026 check: an order completed with nothing more to pay is asked for a manager's PIN when its discounts are
// above the limit and nobody approved them (the server answers approval.required naming discounts.above_limit). The
// till's complete call sent no PIN, so the PIN dialog could never get it through.
const h = vi.hoisted(() => ({ rows: new Map<string, unknown>(), calls: [] as { path: string; method?: string; body?: unknown }[], online: true }));

vi.mock("@/lib/db", () => ({
  db: { orders: { get: async (id: string) => h.rows.get(id), put: async (o: { id: string }) => void h.rows.set(o.id, o), toArray: async () => [...h.rows.values()] }, queue: { get: async () => undefined, delete: async () => undefined }, attention: { get: async () => undefined } },
  kvGet: async () => undefined,
  kvSet: async () => undefined,
}));
vi.mock("@/lib/sync", () => ({ isOnline: () => h.online, reachabilityUnknown: () => false, probeHealth: async () => true, noteNetworkFailure: () => {}, noteReachable: () => {}, isQueued: async () => false, processQueue: async () => undefined, refreshCounts: async () => undefined, patchQueued: async () => false, enqueue: async () => undefined }));
vi.mock("@/store/catalog", () => ({ useCatalogStore: { getState: () => ({ catalog: { business: { name: "Test Cafe", currency: "PKR", settings: {} }, regular_discount_tiers: [], products: [] }, paymentMethods: [] }) } }));
vi.mock("@/store/device", () => ({ useDeviceStore: { getState: () => ({ device: null, branch: null, session: { permissions: [] }, business: null }) } }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    api: async (path: string, opts: { method?: string; body?: unknown } = {}) => {
      h.calls.push({ path, method: opts.method, body: opts.body });
      if (path.endsWith("/receipt")) return { receipt_number: "R-1" };
      return { id: "o-1", status: "closed", payment_status: "paid", label: "#1", order_type: "dine_in", items: [], discounts: [], subtotal_minor: 45000, discount_minor: 45000, tax_minor: 0, total_minor: 0, paid_minor: 0, created_at: "2026-12-29T10:00:00Z" } as unknown as Order;
    },
  };
});

import { completeOrder } from "./pos-actions";

describe("completing an order from the till", () => {
  beforeEach(() => { h.calls.length = 0; h.rows.clear(); h.online = true; });

  it("sends no body when nobody was asked for a PIN", async () => {
    await completeOrder("o-1");
    expect(h.calls[0]).toEqual({ path: "/orders/o-1/complete", method: "POST", body: undefined });
  });

  it("sends the manager's PIN the dialog collected", async () => {
    const r = await completeOrder("o-1", "9999");
    expect(h.calls[0]).toEqual({ path: "/orders/o-1/complete", method: "POST", body: { approver_pin: "9999" } });
    expect(r.local.status).toBe("closed");
  });
});
