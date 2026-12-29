import { act, cleanup, configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QueueItem } from "@/lib/db";
import type { CanteenSync, CanteenToday, MealPlan, MealPlanItem, MealSession } from "@/lib/types";

// 29 Dec 2026 review: a worker enrolled with the short id his biometric device shows ("42") was ignored at the kiosk:
// the reader's "42" and Enter were dropped as noise, with no message and no sound. The kiosk is driven as the reader
// drives it (keys, then Enter), offline, so the meal lands in its queue. Harness as in kiosk.test.tsx.
const h = vi.hoisted(() => {
  const table = (m: Map<string, unknown>) => ({
    get: async (id: string) => m.get(id),
    put: async (row: { id: string }) => void m.set(row.id, row),
    bulkPut: async (rows: { id: string }[]) => rows.forEach((r) => m.set(r.id, r)),
    delete: async (id: string) => void m.delete(id),
    count: async () => m.size,
    toArray: async () => [...m.values()],
    where: (field: string) => ({ equals: (v: unknown) => ({ toArray: async () => [...m.values()].filter((i) => (i as Record<string, unknown>)[field] === v) }) }),
  });
  const queue = new Map<string, unknown>();
  const attention = new Map<string, unknown>();
  const orders = new Map<string, unknown>();
  const kv = new Map<string, unknown>();
  return { queue, attention, orders, kv, api: vi.fn(), db: { queue: table(queue), attention: table(attention), orders: table(orders), transaction: (_mode: string, _tables: unknown, fn: () => Promise<unknown>) => fn() } };
});
vi.mock("@/lib/db", () => ({ db: h.db, kvGet: async (k: string) => h.kv.get(k), kvSet: async (k: string, v: unknown) => void h.kv.set(k, v) }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: (...a: unknown[]) => h.api(...a) }));
vi.mock("@/lib/sync", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/sync")>()), startSync: () => () => {} }));
vi.mock("@/lib/hooks", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/hooks")>()), useOnline: () => false }));
vi.mock("@/lib/print", () => ({ printJob: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/components/kitchen/auth", () => ({ useBeep: () => () => {} }));
vi.mock("@/store/device", () => {
  const state = { device: { id: "d-1", code: "Q1" }, business: { name: "Steel Works Mess" } };
  return { useDeviceStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state, subscribe: () => () => {} }) };
});
vi.mock("@/store/catalog", () => {
  const state = { catalog: null };
  return { useCatalogStore: Object.assign((sel: (s: typeof state) => unknown) => sel(state), { getState: () => state }) };
});

import { ApiError } from "@/lib/api";
import { useSyncStore } from "@/store/sync";
import { fingerprintHash } from "./fingerprint";
import { CanteenKiosk } from "./kiosk";

const lunch: MealSession = { id: "s-lunch", branch_id: "b-1", name: "Lunch", starts_at: "02:01", ends_at: "02:00", max_claims: 1, active: true, sort_order: 0 };
const item: MealPlanItem = { id: "i-1", product_id: "p-1", name: "Chicken Karahi", name_ur: null, image_key: null, price_minor: 52_200, worker_price_minor: 20_000, planned_qty: null, claims_count: 0, sold_out: false, sort_order: 0 };
const plan: MealPlan = { id: "pl-1", branch_id: "b-1", meal_session_id: lunch.id, session: lunch, plan_date: "2026-11-06", status: "published", notes: null, published_at: null, items: [item], claims: 0, planned: 0 };
const worker = { id: "e-42", name: "Akbar Ali", department: null, designation: null, customer_id: "c-1", fingerprint_enrolled: true, branch_id: null, fingerprint_hash: fingerprintHash("b-1", "42") };
const today: CanteenToday = { date: "2026-11-06", now: "2026-11-06T07:30:00Z", branch: { id: "b-1", name: "Main", time_zone: "Asia/Karachi", day_end: "02:01" }, session: lunch, sessions: [lunch], plans: [plan], counts: { claimed: 0, served: 0, workers: 1 }, settings: { manual_lookup: true, print_token: true } };
const sync: CanteenSync = { date: "2026-11-06", time_zone: "Asia/Karachi", day_end: "02:01", fingerprint_salt: "b-1", sessions: [lunch], plans: [plan], claims: [], workers: [worker] };

function scan(id: string) {
  for (const key of id) fireEvent.keyDown(window, { key });
  fireEvent.keyDown(window, { key: "Enter" });
}
const queued = () => [...h.queue.values()] as QueueItem[];

configure({ asyncUtilTimeout: 4000 });

beforeEach(async () => {
  h.queue.clear(); h.attention.clear(); h.orders.clear(); h.kv.clear();
  h.api.mockReset();
  h.api.mockImplementation(async (path: string, opts?: { method?: string }) => {
    if (path === "/canteen/today") return today;
    if (path === "/canteen/sync") return sync;
    if (path === "/canteen/claims") { if (opts?.method === "POST") throw new ApiError("network", "offline", 0); return { date: today.date, data: [] }; }
    return {};
  });
  useSyncStore.setState({ status: "online", pending: 0, attention: 0, lastError: null });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CanteenKiosk /></QueryClientProvider>);
  await waitFor(() => expect(h.api).toHaveBeenCalledWith("/canteen/sync", expect.anything()));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  await screen.findByText("Today: Chicken Karahi");
});
afterEach(() => cleanup());

describe("canteen kiosk, a reader id of two characters", () => {
  it("serves the worker enrolled with it", async () => {
    scan("42");
    await screen.findByText("Collect at the counter (saved offline)");
    await waitFor(() => expect(queued()).toHaveLength(1));
    expect(queued()[0].payload).toMatchObject({ fingerprint_id: "42", meal_plan_item_id: "i-1", source: "fingerprint" });
    expect(screen.getByText("Akbar Ali")).toBeInTheDocument();
  }, 20_000);

  it("still takes two stray keys nobody is enrolled with as noise", async () => {
    scan("43");
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(queued()).toHaveLength(0);
    expect(screen.queryByText(/Collect at the counter|not recognised/i)).toBeNull();
  }, 20_000);
});
