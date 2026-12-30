"use client";
// A second copy of the till's unsent work, outside the browser.
//
// The queue lives in the browser's storage (IndexedDB), which survives closing the app and the computer but not
// "Clear browsing data", a broken profile or a re-install. On the desktop app (0.7.0 and later) every queued record is
// also written to a file on the computer's disk the moment it is made, marked done when the server has it, and put
// back into the queue when the till starts and finds it missing. The files are kept a week (the desktop's backup.ts).
// A closed shift's orders are saved there too, as a .json and a .csv.
//
// A till in a plain browser has no such file: it only asks the browser never to delete its storage (keepStorage).
import { db, type LocalOrder, type QueueItem } from "@/lib/db";
import type { EasAlphaDesktop } from "@/lib/print";
import { useDeviceStore } from "@/store/device";
import { toast } from "@/store/toast";
import type { Shift, ZReport } from "@/lib/types";

/** The desktop app's bridge, read straight off the window: nothing else of the app can stand between a sale and its file. */
function desktopApp(): EasAlphaDesktop | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.easalphaDesktop;
  } catch {
    return undefined;
  }
}

/** Whose records these are: a till paired to another business never gets them back. */
function scope() {
  const s = useDeviceStore.getState();
  return s.business?.id ? { business_id: s.business.id, branch_id: s.branch?.id ?? null, device_id: s.device?.id ?? null } : null;
}

/** True on a desktop app that writes the backup file. */
export function hasBackupFile(): boolean {
  return typeof desktopApp()?.backupPut === "function";
}

let lastV = 0;
/** The number of one copy of a queued record: a later copy of the same record has a higher one. */
export function nextBackupV(): number {
  lastV = Math.max(lastV + 1, Date.now() * 1000);
  return lastV;
}

const within = <T,>(p: Promise<T>, ms: number): Promise<T | undefined> =>
  Promise.race([p, new Promise<undefined>((r) => setTimeout(() => r(undefined), ms))]);

let warned = false;
function warnOnce() {
  if (warned) return;
  warned = true;
  toast.error("The backup file could not be written", "Sales are still saved on this till. Check that the computer's disk is not full.");
}

/** The row as the queue holds it now, written to the file before the sale is shown as saved. Never throws. */
export async function backupQueued(item: QueueItem): Promise<void> {
  const d = desktopApp();
  const sc = scope();
  if (!d?.backupPut || !sc) return;
  try {
    if ((await within(d.backupPut({ ...item, ...sc }), 3000)) === false) warnOnce();
  } catch {
    warnOnce();
  }
}

/** The server has these rows (or they were dismissed on the till): the file stops holding them as waiting. */
export async function backupSettled(rows: { id: string; backup_v?: number }[]): Promise<void> {
  const d = desktopApp();
  if (!d?.backupDone || !rows.length) return;
  try {
    await within(d.backupDone(rows.map((r) => (typeof r.backup_v === "number" ? { id: r.id, v: r.backup_v } : { id: r.id }))), 3000);
  } catch {}
}

function queueRow(r: unknown): QueueItem | null {
  if (!r || typeof r !== "object") return null;
  const x = r as Record<string, unknown>;
  if (typeof x.id !== "string" || typeof x.type !== "string" || !x.payload || typeof x.payload !== "object") return null;
  const payload = (x.patched_payload && typeof x.patched_payload === "object" ? x.patched_payload : x.payload) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  // Back as it was made: its maker, its time and its maker's key. It starts its sending afresh.
  return {
    id: x.id, type: x.type as QueueItem["type"], membership_id: str(x.patched_by) ?? str(x.membership_id), payload,
    created_at: str(x.created_at) ?? new Date().toISOString(), attempts: 0, next_at: 0, last_error: null, status: "pending",
    ...(str(x.patched_key_id) && str(x.patched_key) ? { sync_key_id: str(x.patched_key_id), sync_key: str(x.patched_key) } : str(x.sync_key_id) && str(x.sync_key) ? { sync_key_id: str(x.sync_key_id), sync_key: str(x.sync_key) } : {}),
    ...(typeof x.backup_v === "number" ? { backup_v: x.backup_v } : {}),
  };
}

/**
 * Puts back what the file holds as never sent and this till's queue no longer has: the browser's storage was cleared,
 * or the app was set up again. A record still in the queue or on the Attention page is left alone. Sent again, a
 * record the server already has is a duplicate there and changes nothing. Returns how many came back.
 */
export async function restoreFromBackup(): Promise<number> {
  const d = desktopApp();
  const sc = scope();
  if (!d?.backupPending || !sc) return 0;
  let recs: unknown[];
  try {
    recs = (await d.backupPending(sc.business_id)) ?? [];
  } catch {
    return 0;
  }
  let n = 0;
  for (const r of recs) {
    const row = queueRow(r);
    if (!row) continue;
    try {
      const added = await db.transaction("rw", db.queue, db.attention, async () => {
        if ((await db.queue.get(row.id)) || (await db.attention.get(row.id))) return false;
        await db.queue.put(row);
        return true;
      });
      if (added) n += 1;
    } catch {}
  }
  if (n) toast.info(`${n} unsent record${n === 1 ? "" : "s"} brought back from the backup file`, "They were missing from this till and are being sent now.");
  return n;
}

/** Asks the browser never to delete this till's storage when the disk runs low. Answers whether it agreed. */
export async function keepStorage(): Promise<boolean> {
  try {
    const s = typeof navigator === "undefined" ? undefined : navigator.storage;
    if (!s?.persist) return false;
    if (s.persisted && (await s.persisted())) return true;
    return await s.persist();
  } catch {
    return false;
  }
}

const rupees = (minor: number | null | undefined) => Math.round(Number(minor ?? 0)) / 100;

/** The table of the shift's .csv: one row per order, as the till has it. */
export function shiftRows(orders: LocalOrder[]): (string | number)[][] {
  const head = ["Order", "Day number", "Receipt", "Time", "Type", "Table", "Customer", "Status", "Payment", "Total", "Paid", "Paid by", "Cashier", "On the server"];
  return [head, ...orders.map((o) => [
    o.serial ?? o.till_serial ?? o.label ?? "", o.day_number ?? "", o.receipt_number ?? "", o.client_created_at || o.created_at, o.order_type, o.table_code ?? "",
    o.customer_name ?? o.guest_name ?? "", o.status, o.payment_status, rupees(o.total_minor), rupees(o.paid_minor),
    o.payments.map((p) => `${p.method_code} ${rupees(p.amount_minor)}`).join(" + "), o.cashier_name ?? "", o.sync_status === "rejected" ? "Rejected" : o.local_only ? "Not yet" : "Yes",
  ])];
}

/**
 * The shift's orders, saved on the computer as the shift is closed. They are the till's own copies, so a shift closed
 * with no internet is saved whole. Never throws: the close must not fail on a file.
 */
export async function saveShiftBackup(shift: Shift, close: { counted_cash_minor: number; count_detail: Record<string, number>; note: string; offline: boolean; z: ZReport | null }): Promise<string | null> {
  const d = desktopApp();
  if (!d?.backupSaveShift) return null;
  try {
    const s = useDeviceStore.getState();
    const all = (await db.orders.toArray()) as LocalOrder[];
    const orders = all.filter((o) => (o.created_at || o.client_created_at) >= shift.opened_at || o.updated_at >= shift.opened_at)
      .sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
    const unsent = ((await db.queue.toArray()) as QueueItem[]).map((q) => ({ id: q.id, type: q.type, created_at: q.created_at }));
    const r = await within(d.backupSaveShift({
      shift_id: shift.id, business: s.business?.name ?? null, business_id: s.business?.id ?? null, branch: s.branch?.name ?? null, till: s.device?.name ?? null,
      closed_with_internet: !close.offline, shift: { ...shift, counted_cash_minor: close.counted_cash_minor, count_detail: close.count_detail, close_note: close.note },
      z_report: close.z, not_yet_on_the_server: unsent, orders, rows: shiftRows(orders),
    }), 10_000);
    if (!r?.ok) { warnOnce(); return null; }
    return r.file ?? null;
  } catch {
    warnOnce();
    return null;
  }
}
