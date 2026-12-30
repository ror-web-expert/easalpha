import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalOrder, QueueItem } from "@/lib/db";

// 30 Dec 2026, the owner's rule: an order punched with no internet is never lost. The till's queue is in the browser's
// storage; the desktop app keeps a second copy in a file, and the till takes back from it what its queue lost.
// The till's IndexedDB is in memory, as in sync.test.ts; `disk` stands for the desktop app's file (backup.ts there has
// its own tests) and follows the same rule: a record is waiting from its last "put" until a "done" of that copy.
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
  return { queue, attention, orders, api: vi.fn(), db: { queue: table(queue), attention: table(attention), orders: table(orders), transaction: (..._a: unknown[]) => (_a[_a.length - 1] as () => Promise<unknown>)() } };
});
vi.mock("@/lib/db", () => ({ db: h.db, kvGet: async () => undefined, kvSet: async () => undefined }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api: (...a: unknown[]) => h.api(...a) }));

import { useDeviceStore } from "@/store/device";
import { useToastStore } from "@/store/toast";
import { dismissAttention, enqueue, patchQueued, processQueue } from "./sync";
import { keepStorage, restoreFromBackup, saveShiftBackup, shiftRows } from "./till-backup";

type Rec = Record<string, unknown> & { id: string; business_id: string; backup_v?: number };
type DiskLine = { op: "put"; rec: Rec } | { op: "done"; ids: { id: string; v?: number }[] };
let disk: DiskLine[] = [];
let shifts: Record<string, unknown>[] = [];
const waiting = (business: string) => {
  const m = new Map<string, Rec>();
  for (const l of disk) {
    if (l.op === "put") { m.delete(l.rec.id); m.set(l.rec.id, l.rec); }
    else for (const d of l.ids) { const p = m.get(d.id); if (p && !(d.v !== undefined && p.backup_v !== undefined && p.backup_v > d.v)) m.delete(d.id); }
  }
  return [...m.values()].filter((r) => r.business_id === business);
};
const desktop = () => ({
  version: "0.7.0",
  backupPut: vi.fn(async (rec: Rec) => { disk.push({ op: "put", rec: JSON.parse(JSON.stringify(rec)) }); return true; }),
  backupDone: vi.fn(async (ids: { id: string; v?: number }[]) => { disk.push({ op: "done", ids }); return true; }),
  backupPending: vi.fn(async (business: string) => waiting(business)),
  backupSaveShift: vi.fn(async (doc: Record<string, unknown>) => { shifts.push(doc); return { ok: true, file: "/backup/shift.json" }; }),
});
const setDesktop = (d: unknown) => { (window as unknown as { easalphaDesktop?: unknown }).easalphaDesktop = d; };
const pairedTo = (business: string) => useDeviceStore.setState({ business: { id: business, name: "Demo Cafe" }, branch: { id: "br-1", name: "Main" }, device: { id: "dev-1", name: "Till 1", kind: "pos" }, session: null } as never);
const wipeStorage = () => { h.queue.clear(); h.attention.clear(); h.orders.clear(); };
const sale = (id: string, rupees: number) => enqueue({ type: "order", id, membership_id: "m-1", payload: { total_minor: rupees * 100, payments: [{ id: `p-${id}`, method_code: "cash", amount_minor: rupees * 100 }] } });
const answer = (status: string) => h.api.mockImplementation(async (_p: string, o: { body: { records: { id: string; type: string }[] } }) => ({ results: o.body.records.map((r) => ({ id: r.id, type: r.type, status, code: status === "rejected" ? "validation_failed" : undefined, message: status === "rejected" ? "Refused" : undefined })) }));
const queuedIds = () => [...h.queue.keys()];

beforeEach(() => {
  disk = []; shifts = []; wipeStorage(); h.api.mockReset();
  useToastStore.setState({ toasts: [] } as never);
  pairedTo("biz-1");
  setDesktop(desktop());
});
afterEach(() => setDesktop(undefined));

describe("the backup file of unsent sales", () => {
  it("has the sale the moment it is punched, with its business, and lets go of it once the server took it", async () => {
    await sale("s1", 300);
    expect(waiting("biz-1").map((r) => [r.id, r.type, r.business_id, (r.payload as { total_minor: number }).total_minor])).toEqual([["s1", "order", "biz-1", 30000]]);
    answer("accepted");
    await processQueue();
    expect(queuedIds()).toEqual([]);
    expect(waiting("biz-1")).toEqual([]);
  });

  it("brings back two offline sales after the till's storage was cleared, in the order they were punched, and they reach the server", async () => {
    await sale("s1", 300);
    await sale("s2", 450);
    wipeStorage(); // "Clear browsing data", or the app's data folder removed
    expect(await restoreFromBackup()).toBe(2);
    expect(queuedIds()).toEqual(["s1", "s2"]);
    const back = h.queue.get("s2") as QueueItem;
    expect([back.status, back.attempts, back.membership_id, (back.payload as { total_minor: number }).total_minor]).toEqual(["pending", 0, "m-1", 45000]);
    expect(useToastStore.getState().toasts.map((t) => t.title)).toEqual(["2 unsent records brought back from the backup file"]);
    answer("accepted");
    await processQueue();
    expect(h.api.mock.calls[0][1].body.records.map((r: { id: string }) => r.id)).toEqual(["s1", "s2"]);
    expect(waiting("biz-1")).toEqual([]);
    expect(await restoreFromBackup()).toBe(0);
  });

  it("puts nothing back that the till still has, in its queue or on the Attention page", async () => {
    await sale("s1", 300);
    await sale("s2", 450);
    answer("rejected");
    await processQueue(); // both now wait on the Attention page
    expect(queuedIds()).toEqual([]);
    expect(await restoreFromBackup()).toBe(0);
    wipeStorage(); // lost with the storage, the refused sale comes back to be sent and shown again
    expect(await restoreFromBackup()).toBe(2);
  });

  it("lets go of a refused sale only when a manager dismisses it", async () => {
    await sale("s1", 300);
    answer("rejected");
    await processQueue();
    expect(waiting("biz-1").map((r) => r.id)).toEqual(["s1"]);
    h.api.mockResolvedValue({});
    await dismissAttention("s1");
    expect(waiting("biz-1")).toEqual([]);
  });

  it("keeps the payment added to a sale that was already waiting", async () => {
    await enqueue({ type: "order", id: "s1", membership_id: "m-1", payload: { total_minor: 30000, payments: [] } });
    await patchQueued("s1", (p) => ({ ...p, payments: [{ id: "p-1", method_code: "cash", amount_minor: 30000 }] }));
    wipeStorage();
    await restoreFromBackup();
    expect(((h.queue.get("s1") as QueueItem).payload.payments as unknown[]).length).toBe(1);
  });

  it("gives a till paired to another business nothing of this one", async () => {
    await sale("s1", 300);
    wipeStorage();
    pairedTo("biz-2");
    expect(await restoreFromBackup()).toBe(0);
    expect(queuedIds()).toEqual([]);
    pairedTo("biz-1");
    expect(await restoreFromBackup()).toBe(1);
  });

  it("sells as before on an older desktop app or in a browser, which have no backup file", async () => {
    setDesktop({ version: "0.6.2" });
    await sale("s1", 300);
    expect(queuedIds()).toEqual(["s1"]);
    expect(await restoreFromBackup()).toBe(0);
    setDesktop(undefined);
    await sale("s2", 300);
    expect(queuedIds()).toEqual(["s1", "s2"]);
  });

  it("still saves the sale on the till when the file cannot be written, and says so once", async () => {
    setDesktop({ ...desktop(), backupPut: vi.fn(async () => false) });
    await sale("s1", 300);
    await sale("s2", 300);
    expect(queuedIds()).toEqual(["s1", "s2"]);
    expect(useToastStore.getState().toasts.map((t) => t.title)).toEqual(["The backup file could not be written"]);
  });
});

describe("the shift's orders, saved when it is closed", () => {
  const order = (over: Partial<LocalOrder>): LocalOrder => ({
    id: "o1", serial: 6, till_serial: null, label: "#6", status: "completed", payment_status: "paid", order_type: "dine_in", table_id: null, table_code: "T4", guest_name: null, covers: null,
    customer_id: null, customer_name: "Ali Raza", customer_phone: null, notes: null, is_staff_meal: false, staff_meal_reason: null, lines: [], subtotal_minor: 30000, discount_minor: 0, service_charge_minor: 0,
    tax_minor: 0, rounding_minor: 0, tip_minor: 0, total_minor: 30000, paid_minor: 30000, payments: [{ id: "p1", method_code: "cash", amount_minor: 30000 }], receipt_number: "281226-6", day_number: "281226-6",
    void_reason: null, membership_id: "m-1", cashier_name: "Sana", business_day: "2026-12-28", client_created_at: "2026-12-28T15:00:00Z", created_at: "2026-12-28T15:00:00Z", updated_at: "2026-12-28T15:01:00Z", local_only: false, ...over,
  } as LocalOrder);

  it("lists each order with its money in rupees and whether the server has it", () => {
    const rows = shiftRows([order({}), order({ id: "o2", serial: 7, local_only: true, customer_name: null, guest_name: "Walk up" })]);
    expect(rows[0].slice(0, 2)).toEqual(["Order", "Day number"]);
    expect(rows[1]).toEqual([6, "281226-6", "281226-6", "2026-12-28T15:00:00Z", "dine_in", "T4", "Ali Raza", "completed", "paid", 300, 300, "cash 300", "Sana", "Yes"]);
    expect([rows[2][6], rows[2][13]]).toEqual(["Walk up", "Not yet"]);
  });

  it("saves the orders of this shift only, with what has not reached the server yet", async () => {
    h.orders.set("old", order({ id: "old", created_at: "2026-12-27T10:00:00Z", updated_at: "2026-12-27T10:05:00Z" }));
    h.orders.set("o1", order({}));
    await sale("s-unsent", 100);
    const shift = { id: "shift-1", opened_at: "2026-12-28T09:00:00Z", status: "closed" } as never;
    expect(await saveShiftBackup(shift, { counted_cash_minor: 130000, count_detail: {}, note: "", offline: true, z: null })).toBe("/backup/shift.json");
    const doc = shifts[0] as { orders: LocalOrder[]; not_yet_on_the_server: { id: string }[]; closed_with_internet: boolean; business: string; rows: unknown[][] };
    expect(doc.orders.map((o) => o.id)).toEqual(["o1"]);
    expect(doc.not_yet_on_the_server.map((q) => q.id)).toEqual(["s-unsent"]);
    expect([doc.closed_with_internet, doc.business, doc.rows.length]).toEqual([false, "Demo Cafe", 2]);
  });

  it("never fails the close when there is no desktop app or the file cannot be written", async () => {
    const shift = { id: "shift-1", opened_at: "2026-12-28T09:00:00Z" } as never;
    setDesktop(undefined);
    expect(await saveShiftBackup(shift, { counted_cash_minor: 0, count_detail: {}, note: "", offline: false, z: null })).toBeNull();
    setDesktop({ ...desktop(), backupSaveShift: vi.fn(async () => { throw new Error("disk full"); }) });
    expect(await saveShiftBackup(shift, { counted_cash_minor: 0, count_detail: {}, note: "", offline: false, z: null })).toBeNull();
  });
});

describe("keepStorage", () => {
  const withStorage = (s: unknown) => Object.defineProperty(navigator, "storage", { value: s, configurable: true });
  it("asks the browser to keep the till's storage, once it has not agreed already", async () => {
    const persist = vi.fn(async () => true);
    withStorage({ persisted: async () => false, persist });
    expect(await keepStorage()).toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
    withStorage({ persisted: async () => true, persist });
    expect(await keepStorage()).toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
    withStorage(undefined);
    expect(await keepStorage()).toBe(false);
  });
});
