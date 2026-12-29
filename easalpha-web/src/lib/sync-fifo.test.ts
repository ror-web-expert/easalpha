import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QueueItem } from "@/lib/db";

// 29 Dec 2026 review and check (sync-offline-till-4): the queue reaches the server in the order it was made. A row
// whose push failed used to wait in its own backoff while the rows made after it went ahead, so a shift close arrived
// before the shift's sale: the Z report left the sale out and its cash was booked outside the drawer. These are the
// rules that keep the order: what waits behind a waiting row, when a row stops holding the others back, what ends a
// wait, and which answers count as the record's own fault. The till's IndexedDB is in memory, as in sync.test.ts.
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
  return { queue, attention, orders, api: vi.fn(), db: { queue: table(queue), attention: table(attention), orders: table(orders), transaction: (_mode: string, _tables: unknown, fn: () => Promise<unknown>) => fn() } };
});
vi.mock("@/lib/db", () => ({ db: h.db, kvGet: async () => undefined, kvSet: async () => undefined }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api: (...a: unknown[]) => h.api(...a) }));

import { ApiError } from "@/lib/api";
import { useSyncStore } from "@/store/sync";
import { isOnline, noteReachable, planBatch, processQueue, releaseWaits, STUCK_AFTER } from "./sync";

const NOW = Date.parse("2026-12-29T10:05:00Z");
const at = (minute: number) => `2026-12-29T10:0${minute}:00Z`;
const row = (id: string, type: QueueItem["type"], minute: number, over: Partial<QueueItem> = {}): QueueItem =>
  ({ id, type, payload: {}, created_at: at(minute), attempts: 0, next_at: 0, last_error: null, status: "pending", ...over });
const plan = (pending: QueueItem[]) => planBatch(pending, { now: NOW, queuedOrderIds: new Set(pending.filter((i) => i.type === "order").map((i) => i.id)), rejectedOrderIds: new Set() });
const ids = (rows: QueueItem[]) => rows.map((i) => i.id);
const queued = (id: string) => h.queue.get(id) as QueueItem;

// The cashier's morning, in the order it happened: a Rs 93 cash sale, a payout, a second sale, then the shift close.
const sale = (over: Partial<QueueItem> = {}) => row("sale-1", "order", 0, { payload: { payments: [{ id: "p-1", method_code: "cash", amount_minor: 9_300 }] }, ...over });
const after = () => [row("payout", "cash_movement", 1), row("sale-2", "order", 2), row("close", "shift_close", 3)];

describe("planBatch: the queue keeps its order (sync-offline-till-4)", () => {
  it("holds a cash movement, a second order and a shift close made after a row that is still waiting", () => {
    const p = plan([...after(), sale({ attempts: 1, next_at: NOW + 4_000 })]);
    expect(p.send).toEqual([]);
    expect(ids(p.held)).toEqual(["payout", "sale-2", "close"]);
    expect(p.blocked).toEqual([]);
  });

  it("sends them all, in the order they were made, once that row is due", () => {
    const p = plan([...after().reverse(), sale({ attempts: 1, next_at: NOW })]);
    expect(ids(p.send)).toEqual(["sale-1", "payout", "sale-2", "close"]);
    expect(p.held).toEqual([]);
  });

  it("sends what was made before a waiting row, and holds only what was made after it", () => {
    const p = plan([row("open", "shift_open", 0), row("sale-1", "order", 1, { next_at: NOW + 60_000 }), row("close", "shift_close", 2)]);
    expect(ids(p.send)).toEqual(["open"]);
    expect(ids(p.held)).toEqual(["close"]);
  });

  it(`lets a row the server answered with an error ${STUCK_AFTER} times stop holding the others back, and not one time fewer`, () => {
    const stuck = plan([sale({ attempts: STUCK_AFTER, server_errors: STUCK_AFTER, next_at: NOW + 60_000 }), ...after()]);
    expect(ids(stuck.send)).toEqual(["payout", "sale-2", "close"]);
    expect(stuck.held).toEqual([]);
    const notYet = plan([sale({ attempts: STUCK_AFTER - 1, server_errors: STUCK_AFTER - 1, next_at: NOW + 60_000 }), ...after()]);
    expect(notYet.send).toEqual([]);
    expect(ids(notYet.held)).toEqual(["payout", "sale-2", "close"]);
  });

  it("never lets go of the others for network failures alone, however many", () => {
    const p = plan([sale({ attempts: 12, next_at: NOW + 5 * 60_000 }), ...after()]);
    expect(p.send).toEqual([]);
    expect(ids(p.held)).toEqual(["payout", "sale-2", "close"]);
  });

  it("sends a row the server answered with an error alone, so the record it cannot take is found", () => {
    const p = plan([sale({ attempts: 1, server_errors: 1, next_at: NOW }), ...after()]);
    expect(ids(p.send)).toEqual(["sale-1"]);
    // The rest follow in the next push, once that one has an answer.
    expect(ids(plan(after()).send)).toEqual(["payout", "sale-2", "close"]);
  });

  it("still sends a payment after its order when both are due, among the other rows in their order", () => {
    const pay = row("pay-2", "payment", 0, { payload: { order_id: "sale-2", amount_minor: 9_300 } }); // stamped before its order
    const p = plan([row("close", "shift_close", 3), pay, row("sale-2", "order", 2), row("payout", "cash_movement", 1)]);
    expect(ids(p.send)).toEqual(["payout", "sale-2", "pay-2", "close"]);
  });
});

describe("releaseWaits", () => {
  beforeEach(() => { h.queue.clear(); });

  it("ends the wait of every pending row waiting on a network failure, and leaves a row the server refused and a row being sent", async () => {
    h.queue.set("sale-1", sale({ attempts: 3, next_at: NOW + 16_000 }));
    h.queue.set("payout", row("payout", "cash_movement", 1)); // not waiting
    h.queue.set("sale-2", row("sale-2", "order", 2, { attempts: 2, server_errors: 1, next_at: NOW + 8_000 }));
    h.queue.set("close", row("close", "shift_close", 3, { status: "sending", sending_at: NOW, next_at: NOW + 4_000 }));
    expect(await releaseWaits()).toBe(1);
    expect(queued("sale-1")).toMatchObject({ next_at: 0, attempts: 3, status: "pending" });
    expect(queued("sale-2").next_at).toBe(NOW + 8_000);
    expect(queued("close")).toMatchObject({ status: "sending", next_at: NOW + 4_000 });
  });
});

describe("processQueue: which answers are the record's own fault (29 Dec 2026 check)", () => {
  // Each test starts ten minutes after the one before: what that one noted about the connection is long past.
  let clock = NOW;
  beforeEach(() => {
    h.queue.clear(); h.attention.clear(); h.orders.clear(); h.api.mockReset();
    clock += 10 * 60_000;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(clock));
    noteReachable(); // the server answered just now
    useSyncStore.setState({ status: "online", lastError: null, pending: 0, attention: 0 });
  });
  afterEach(() => { vi.useRealTimers(); });

  /** One push that the server (or what stands in front of it) answers with this status. */
  const pushAnswered = async (status: number, code = `http_${status}`) => {
    h.api.mockRejectedValueOnce(new ApiError(code, "Request failed", status));
    await processQueue();
  };
  /** A while later, with the server known to answer again (a heartbeat went through). */
  const later = (ms: number) => { vi.setSystemTime(new Date(Date.now() + ms)); noteReachable(); };

  // The gateway answers while the server restarts on a deploy: Cloudflare's 502, 503, 504 and 520 to 530.
  it.each([502, 503, 504, 520, 522, 530])("takes a %i from the gateway for a failed connection: no error counted on the row, and the till is offline", async (status) => {
    h.queue.set("sale-1", sale());
    await pushAnswered(status);
    const r = queued("sale-1");
    expect(r).toMatchObject({ status: "pending", attempts: 1 });
    expect(r.server_errors ?? 0).toBe(0);
    expect(r.next_at).toBeGreaterThan(Date.now());
    expect(isOnline()).toBe(false);
    expect(useSyncStore.getState().status).toBe("offline");
  });

  it("keeps the shift's sale ahead of the shift close through a deploy: five 502s do not make it stuck, and the next answer ends its wait", async () => {
    h.queue.set("sale-1", sale());
    for (let i = 0; i < STUCK_AFTER; i++) {
      await pushAnswered(502);
      vi.setSystemTime(new Date(Date.now() + 31_000)); // the till no longer takes itself for offline and tries again
      if (i < STUCK_AFTER - 1) h.queue.set("sale-1", { ...queued("sale-1"), next_at: 0 }); // its backoff is over
    }
    expect(queued("sale-1").attempts).toBe(STUCK_AFTER);
    expect(queued("sale-1").next_at).toBeGreaterThan(Date.now()); // waiting, after the fifth
    expect(queued("sale-1").server_errors ?? 0).toBe(0);
    // The cashier closes the shift: the close is queued behind the sale and does not overtake it.
    h.queue.set("close", row("close", "shift_close", 3));
    const waiting = planBatch([queued("sale-1"), queued("close")], { now: Date.now(), queuedOrderIds: new Set(["sale-1"]), rejectedOrderIds: new Set() });
    expect(waiting.send).toEqual([]);
    expect(ids(waiting.held)).toEqual(["close"]);
    // The server is back: the wait ends and both go, the sale first.
    expect(await releaseWaits()).toBe(1);
    h.api.mockResolvedValueOnce({ batch_id: "b", server_time: at(6), results: [{ id: "sale-1", type: "order", status: "accepted" }, { id: "close", type: "shift_close", status: "accepted" }] });
    await processQueue();
    const sent = (h.api.mock.calls.at(-1)![1] as { body: { records: { id: string }[] } }).body.records;
    expect(sent.map((r) => r.id)).toEqual(["sale-1", "close"]);
    expect(h.queue.size).toBe(0);
  });

  it.each([[500, "http_500"], [422, "validation_failed"], [403, "device.revoked"], [400, "sync.payload"]])("counts a %i from the application on the row, and stays online", async (status, code) => {
    h.queue.set("sale-1", sale());
    await pushAnswered(status, code);
    expect(queued("sale-1")).toMatchObject({ status: "pending", attempts: 1, server_errors: 1 });
    expect(isOnline()).toBe(true);
    expect(useSyncStore.getState().status).toBe("online");
  });

  it.each([401, 408, 429])("counts a %i against nobody: the row waits its turn and keeps its place", async (status) => {
    h.queue.set("sale-1", sale());
    await pushAnswered(status);
    const r = queued("sale-1");
    expect(r).toMatchObject({ status: "pending", attempts: 1 });
    expect(r.server_errors ?? 0).toBe(0);
    expect(r.next_at).toBeGreaterThan(Date.now());
    expect(isOnline()).toBe(true);
  });

  it("makes a row stuck only after the application itself refused it five times", async () => {
    h.queue.set("sale-1", sale());
    for (let i = 0; i < STUCK_AFTER; i++) {
      await pushAnswered(500);
      later(1_000);
      if (i < STUCK_AFTER - 1) h.queue.set("sale-1", { ...queued("sale-1"), next_at: 0 }); // its backoff is over
    }
    expect(queued("sale-1").server_errors).toBe(STUCK_AFTER);
    h.queue.set("close", row("close", "shift_close", 3));
    const p = planBatch([queued("sale-1"), queued("close")], { now: Date.now(), queuedOrderIds: new Set(["sale-1"]), rejectedOrderIds: new Set() });
    expect(ids(p.send)).toEqual(["close"]);
  });
});
