"use client";
// Offline queue: every till action is saved locally first, then pushed to POST /sync/push in order with backoff.
// Rejected records move to the Needs attention list; accepted or duplicate records are dropped from the queue.
import { api, ApiError } from "@/lib/api";
import { approvalAsk, mergeAsk, type ApprovalAsk } from "@/lib/approval-codes";
import { db, kvGet, kvSet, type AttentionItem, type QueueItem } from "@/lib/db";
import { useSyncStore } from "@/store/sync";
import { useCatalogStore } from "@/store/catalog";
import { useDeviceStore } from "@/store/device";
import { useCustomerStore } from "@/store/customers";
import { useStaffStore } from "@/store/staff";
import { uuid } from "@/lib/utils";
import { OPEN_STATUSES, type SyncChanges, type SyncPushResponse, type SyncRecordType } from "@/lib/types";
import { sessionSyncKey, signRecord, type SyncKey } from "@/lib/sync-sign";
import { forgetStashes } from "@/lib/session-stash";
import { backupQueued, backupSettled, keepStorage, nextBackupV, restoreFromBackup } from "@/lib/till-backup";

let running = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let stopped = true;

// ---- Reachability ----
// navigator.onLine only says the Wi-Fi is up. With the uplink down a push or heartbeat fails with a network error, and
// for the next 30 s the till treats itself as offline instead of waiting on 60 s timeouts before every payment.
export const UNREACHABLE_FOR_MS = 30_000;
let lastFailureAt = 0;
let lastSuccessAt = 0;

export type Reachability = "online" | "offline" | "unknown";

/** The decision behind isOnline(): the browser's flag first, then what the last push, heartbeat or probe said. */
export function reachability(input: { navigatorOnline: boolean; lastFailureAt: number; lastSuccessAt: number; now: number }): Reachability {
  if (!input.navigatorOnline) return "offline";
  const recentFailure = input.lastFailureAt > 0 && input.now - input.lastFailureAt < UNREACHABLE_FOR_MS;
  if (recentFailure && input.lastSuccessAt <= input.lastFailureAt) return "offline";
  if (input.lastSuccessAt > 0 && input.now - input.lastSuccessAt < UNREACHABLE_FOR_MS) return "online";
  return "unknown";
}

export function noteNetworkFailure() { lastFailureAt = Date.now(); }
/** The server answered. After a network failure that also ends the queue's waits (releaseWaits), so it goes on at once. */
export function noteReachable() {
  const wasDown = lastFailureAt > lastSuccessAt;
  lastSuccessAt = Date.now();
  if (wasDown) void releaseWaits().then((n) => { if (n) schedule(0); });
}

function currentReachability(): Reachability {
  return reachability({ navigatorOnline: typeof navigator === "undefined" ? true : navigator.onLine, lastFailureAt, lastSuccessAt, now: Date.now() });
}

export function isOnline() {
  return currentReachability() !== "offline";
}

/** True when nothing in the last 30 s says whether the server answers (the moment before a payment to probe it). */
export function reachabilityUnknown() {
  return currentReachability() === "unknown";
}

/** GET /health with a short timeout. Any answer from the server counts as reachable; only a network error does not. */
export async function probeHealth(timeoutMs = 3000): Promise<boolean> {
  try {
    await api("/health", { auth: "none", timeoutMs });
  } catch (e) {
    if (e instanceof ApiError && e.isNetwork) { noteNetworkFailure(); return false; }
  }
  noteReachable();
  return true;
}

export async function refreshCounts() {
  try {
    const [pending, attention] = await Promise.all([db.queue.count(), db.attention.count()]);
    useSyncStore.getState().set({ pending, attention });
  } catch {}
}

// ---- Signed records (lib/sync-sign.ts) ----
/** The key a new record keeps: the signed-in session's, when it is the member the record names; never anyone else's. */
function makerKey(membershipId: string | undefined): SyncKey | null {
  const s = useDeviceStore.getState().session;
  return membershipId && s?.membership?.id === membershipId ? sessionSyncKey(s) : null;
}
const keyFields = (k: SyncKey | null) => (k ? { sync_key_id: k.id, sync_key: k.key } : {});
const keyOf = (i: { sync_key_id?: string; sync_key?: string } | undefined): SyncKey | null => (i?.sync_key_id && i.sync_key ? { id: i.sync_key_id, key: i.sync_key } : null);

/**
 * Queues a record made now by the signed-in session, with that session's sync key. It carries the till's time
 * (client_created_at): the server judges a signature by it, so a void, refund, cash movement, shift close or order
 * update (which have no time of their own) gets the moment it was queued.
 */
export async function enqueue(rec: { type: SyncRecordType; id: string; membership_id?: string; payload: Record<string, unknown> }) {
  const payload = rec.payload.client_created_at ? rec.payload : { ...rec.payload, client_created_at: new Date().toISOString() };
  await putQueued({ ...rec, payload }, makerKey(rec.membership_id));
}

async function putQueued(rec: { type: SyncRecordType; id: string; membership_id?: string; payload: Record<string, unknown> }, key: SyncKey | null) {
  const item: QueueItem = { id: rec.id, type: rec.type, membership_id: rec.membership_id, payload: rec.payload, created_at: new Date().toISOString(), attempts: 0, next_at: 0, last_error: null, status: "pending", ...keyFields(key), backup_v: nextBackupV() };
  await db.queue.put(item);
  // And on the computer's disk, before the sale is shown as saved (desktop app; lib/till-backup.ts).
  await backupQueued(item);
  await refreshCounts();
  schedule(500);
}

/** A row as the push sends it: signed with its maker's key, over the payload as it is now (edits made while it waited
 *  included); with no key, in the form tills sent before the signatures, which the server judges by the old rule. */
export async function pushRecord(i: Pick<QueueItem, "type" | "id" | "membership_id" | "payload" | "sync_key_id" | "sync_key">): Promise<Record<string, unknown>> {
  const rec = { type: i.type, id: i.id, membership_id: i.membership_id, payload: i.payload };
  const key = keyOf(i);
  if (!key) return rec;
  try {
    return { ...(await signRecord(rec, key)) };
  } catch {
    return rec; // no WebCrypto here (a plain-http page): the server decides on the unsigned record
  }
}

/**
 * Merge new payload fields into a queued record (e.g. add payments to an order that has not been pushed yet). Returns
 * false when not queued, or when `type` is given and the queued record is another type (an order_update shares its
 * order's id, and the server ignores payments or a void inside it).
 * An order or update a push is carrying keeps the change beside it (patched_payload) until that push answers, and it
 * reaches the server then: in the record put back after a failure, on the Attention page with a refusal, or as records
 * of its own after an accept (sendChangesMadeDuringPush). Refused, a Naan added and paid for while the order's first
 * push was out was lost, and the payment met the old total (final round, web-till#3).
 */
export async function patchQueued(id: string, patch: (p: Record<string, unknown>) => Record<string, unknown>, type?: SyncRecordType): Promise<boolean> {
  // Read and written in one transaction, so a push answering in between cannot delete or re-mark the row under it.
  const outcome = await db.transaction("rw", db.queue, async () => {
    const item = (await db.queue.get(id)) as QueueItem | undefined;
    if (!item || (type && item.type !== type)) return "none";
    if (item.status === "sending") {
      if (item.type !== "order" && item.type !== "order_update") return "none";
      const by = useDeviceStore.getState().session?.membership?.id;
      const key = by ? makerKey(by) : null;
      await db.queue.put({ ...item, patched_payload: patch(item.patched_payload ?? item.payload), ...(by ? { patched_by: by, patched_key_id: key?.id, patched_key: key?.key } : {}), backup_v: nextBackupV() });
      return "kept";
    }
    await db.queue.put({ ...item, payload: patch(item.payload), backup_v: nextBackupV() });
    return "patched";
  });
  if (outcome !== "none") {
    // The backup file holds the record as it is now, the payment just added included.
    const row = (await db.queue.get(id)) as QueueItem | undefined;
    if (row) await backupQueued(row);
  }
  if (outcome === "patched") schedule(500);
  return outcome !== "none";
}

export async function isQueued(id: string) {
  return !!(await db.queue.get(id));
}

function backoff(attempts: number) {
  return Math.min(5 * 60_000, 2000 * 2 ** Math.min(attempts, 7));
}

/** Rows in this browser that have not reached the server yet. */
export async function unsyncedCount(): Promise<number> {
  try { return await db.queue.count(); } catch { return 0; }
}

/**
 * True when this browser's till data may be replaced: nothing is waiting to reach the server, or the person agreed to
 * lose it. Pairing to another business with a queue still here would push the old business's sales under the new one.
 */
export async function confirmDiscardUnsynced(): Promise<boolean> {
  const n = await unsyncedCount();
  if (!n) return true;
  return confirm(`${n} record${n === 1 ? "" : "s"} on this device never reached the server. Pairing again discards ${n === 1 ? "it" : "them"}. Continue?`);
}

/**
 * A push that never came back (power cut, tab closed mid-send) leaves its rows marked "sending", and only "pending" rows
 * are ever picked up again. On a fresh start nothing can be in flight, so every such row goes back to pending; while
 * running, a row sending for over two minutes (the push times out at one) is treated the same way. A push of this tab
 * still out is never "fresh": sync restarting under it (a sign-in, an old till's token refresh) recovers only rows over
 * two minutes old, or its rows went back to pending, took a payment, and were deleted with it when it answered
 * (final round, web-till#4). A change kept beside a row (patchQueued) becomes its payload.
 */
export async function recoverStuck(all = false): Promise<number> {
  return db.transaction("rw", db.queue, async () => {
    const stuck = (await db.queue.where("status").equals("sending").toArray()) as QueueItem[];
    const cutoff = Date.now() - 120_000;
    const back = stuck.filter((i) => (all && !running) || !i.sending_at || i.sending_at < cutoff);
    if (back.length) await db.queue.bulkPut(back.map((i) => pendingAgain(i)));
    return back.length;
  });
}

/** A row back in the queue, with any change kept beside it while it was being sent. */
function pendingAgain(row: QueueItem, change: Partial<QueueItem> = {}): QueueItem {
  const next: QueueItem = { ...row, ...change, payload: row.patched_payload ?? row.payload, status: "pending", sending_at: undefined };
  delete next.patched_payload;
  delete next.patched_by;
  delete next.patched_key_id;
  delete next.patched_key;
  return next;
}

export function schedule(ms = 0) {
  if (stopped) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { processQueue(); }, ms);
}

// ---- Batch order ----
/** The order a record cannot be pushed before: an order_update shares its order's id; the others name it in the payload. */
export function parentOrderId(item: Pick<QueueItem, "type" | "id" | "payload">): string | null {
  if (item.type === "order_update") return item.id;
  if (item.type === "payment" || item.type === "void" || item.type === "refund") {
    const id = item.payload.order_id;
    return typeof id === "string" ? id : null;
  }
  return null;
}

const byCreated = (a: QueueItem, b: QueueItem) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0);

/**
 * After this many pushes that the server itself answered with an error (not a network failure), a waiting row stops
 * holding back the records made after it: one record the server cannot take must not strand every sale behind it.
 */
export const STUCK_AFTER = 5;
const stuck = (i: QueueItem) => (i.server_errors ?? 0) >= STUCK_AFTER;

/**
 * What a failed push says about the rows it carried (29 Dec 2026 check).
 * - "down": nobody answered, or what stands in front of the server answered for it: the gateway's 502, 503, 504 and
 *   520 to 530 while the server restarts on a deploy. That is a failed connection, not the record's fault. Counted on
 *   the row, five of them in a minute made the shift's sale "stuck": it stopped holding back the rows behind it, and
 *   the shift close went ahead of it again.
 * - "record": the application itself refused the push (400 to 500). Counted on each row (server_errors).
 * - "wait": an answer about the session or the pace (401, 408, 429) or anything else: counted against nobody; the
 *   rows wait their backoff and keep their place.
 */
export function pushFailure(e: unknown): "down" | "record" | "wait" {
  if (!(e instanceof ApiError)) return "record"; // the till itself could not build or read the push: as before
  const s = e.status;
  if (e.isNetwork || s === 502 || s === 503 || s === 504 || (s >= 520 && s <= 530)) return "down";
  return s >= 400 && s <= 500 && s !== 401 && s !== 408 && s !== 429 ? "record" : "wait";
}

/**
 * Which pending rows go in this push, in the order the server must see them (it works through a batch in array order).
 *
 * In the order they were made (docs/ARCHITECTURE.md 11). 29 Dec 2026 review (sync-offline-till-4): a row whose push
 * had failed waited in its own backoff, up to five minutes, while the rows made after it went ahead, so a shift close
 * reached the server before the shift's sale, the Z report left the sale out and its cash was booked outside the
 * drawer. Nothing made after a row that is still waiting is sent now (it is held), unless the server has refused that
 * row with an error STUCK_AFTER times.
 *
 * An order goes before anything about it, whatever their timestamps, and a queued update of the order leads its
 * payment, void or refund the same way (queuedUpdateIds): the server prices the payment against the lines the update
 * brings. Such a record takes its order's (or update's) place in time when that is later than its own, so a record
 * made after both still follows both. A payment, void, refund or update whose order is queued but not in this batch
 * (waiting, or in flight) is held for a later one; one whose order was rejected is blocked, for the Attention page.
 * A cut-off batch never carries a child without its parent: the parent is always ahead of it in the list.
 *
 * A row the server answered with an error goes alone the next time, so the record it cannot take is found and the
 * others in its batch get through.
 */
export function planBatch(pending: QueueItem[], opts: { now: number; queuedOrderIds: Set<string>; rejectedOrderIds: Set<string>; queuedUpdateIds?: Set<string>; limit?: number }): { send: QueueItem[]; held: QueueItem[]; blocked: QueueItem[] } {
  const sorted = [...pending].sort(byCreated);
  const waiting = sorted.findIndex((i) => i.next_at > opts.now && !stuck(i));
  const due = (waiting < 0 ? sorted : sorted.slice(0, waiting)).filter((i) => i.next_at <= opts.now);
  const dueRows = new Map(due.filter((i) => i.type === "order" || i.type === "order_update").map((i) => [i.id, i]));
  const heads: QueueItem[] = [];
  const tail: QueueItem[] = [];
  // Due, but made after a row that is still waiting: they follow it.
  const held: QueueItem[] = waiting < 0 ? [] : sorted.slice(waiting + 1).filter((i) => i.next_at <= opts.now);
  const blocked: QueueItem[] = [];
  for (const i of due) {
    const parent = parentOrderId(i);
    if (!parent) { heads.push(i); continue; }
    if (opts.rejectedOrderIds.has(parent)) { blocked.push(i); continue; }
    const behindUpdate = i.type !== "order_update";
    const lead = dueRows.get(parent);
    if (lead && lead !== i && (lead.type === "order" || behindUpdate)) { tail.push(i); continue; }
    if (opts.queuedOrderIds.has(parent) || (behindUpdate && opts.queuedUpdateIds?.has(parent))) { held.push(i); continue; }
    heads.push(i); // the order is already on the server
  }
  const at = (i: QueueItem) => { const lead = dueRows.get(parentOrderId(i) ?? ""); return lead && lead.created_at > i.created_at ? lead.created_at : i.created_at; };
  const ordered = [...heads.map((i) => ({ i, at: i.created_at, rank: 0 })), ...tail.map((i) => ({ i, at: at(i), rank: 1 }))]
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.rank - b.rank)).map((x) => x.i);
  const limit = opts.limit ?? (ordered[0]?.server_errors ? 1 : 200);
  return { send: ordered.slice(0, limit), held, blocked };
}

/**
 * Ends the wait of every row that is waiting on a network failure; returns how many. A row kept its backoff after the
 * connection was back (up to five minutes), and what was made meanwhile went to the server ahead of it
 * (sync-offline-till-4). Called when the browser comes online, when the server answers after a failure, and after a
 * push that went through. A row the server answered with an error keeps its wait: a connection does not mend that.
 */
export async function releaseWaits(): Promise<number> {
  try {
    return await db.transaction("rw", db.queue, async () => {
      const waiting = ((await db.queue.toArray()) as QueueItem[]).filter((i) => i.status === "pending" && i.next_at > 0 && !i.server_errors);
      if (waiting.length) await db.queue.bulkPut(waiting.map((i) => ({ ...i, next_at: 0 })));
      return waiting.length;
    });
  } catch {
    return 0;
  }
}

// Manager PINs for a "Try again" from the Attention page, with the permissions the dialog showed the manager, kept in
// memory for one push only: never in IndexedDB.
const approvals = new Map<string, { pin: string } & ApprovalAsk>();
/** Refusals a manager's PIN resolves; their rejection keeps the permissions it named for the next Try again. */
const APPROVAL_REFUSALS = ["approval.required", "permission.denied", "approval.invalid"];

/** approver_pin with the codes it approves (R6); a PIN with no known codes goes alone, the form the server still takes. */
function approvalFields(a: ({ pin: string } & ApprovalAsk) | undefined) {
  if (!a) return {};
  return a.codes.length ? { approver_pin: a.pin, approval_codes: a.codes } : { approver_pin: a.pin };
}

async function queueSnapshot() {
  const all = (await db.queue.toArray()) as QueueItem[];
  const attention = (await db.attention.toArray()) as AttentionItem[];
  return {
    all, attention,
    pending: all.filter((i) => i.status === "pending"),
    queuedOrderIds: new Set(all.filter((i) => i.type === "order").map((i) => i.id)),
    queuedUpdateIds: new Set(all.filter((i) => i.type === "order_update").map((i) => i.id)),
    rejectedOrderIds: new Set(attention.filter((a) => a.type === "order").map((a) => a.id)),
  };
}

/** A dependent whose order the server rejected leaves the queue for the Attention page, listed under that order. */
async function blockDependent(item: QueueItem, parentId: string, parentMessage: string | undefined) {
  await db.queue.delete(item.id);
  await db.attention.put({
    id: item.id, type: item.type, code: "blocked", message: `Waits on an order the server rejected${parentMessage ? `: ${parentMessage}` : ""}`,
    payload: { ...item.payload, __membership_id: item.membership_id }, blocked_by: parentId, created_at: new Date().toISOString(), ...keyFields(keyOf(item)),
  });
}

export async function processQueue(): Promise<void> {
  if (running) return;
  const store = useSyncStore.getState();
  if (!isOnline()) { store.set({ status: "offline" }); return; }
  running = true;
  try {
    await recoverStuck();
    const now = Date.now();
    const snap = await queueSnapshot();
    const plan = planBatch(snap.pending, { now, queuedOrderIds: snap.queuedOrderIds, queuedUpdateIds: snap.queuedUpdateIds, rejectedOrderIds: snap.rejectedOrderIds });
    for (const b of plan.blocked) {
      const parent = parentOrderId(b)!;
      await blockDependent(b, parent, snap.attention.find((a) => a.id === parent)?.message);
    }
    if (plan.blocked.length) await refreshCounts();
    const items = plan.send;
    if (!items.length) { store.set({ status: "online" }); await wake(now); return; }
    store.set({ status: "syncing" });
    await db.queue.bulkPut(items.map((i) => ({ ...i, status: "sending" as const, sending_at: now })));
    // What each record's PIN approved, kept past the push so a rejection can list it again with anything new.
    const approved = new Map<string, ApprovalAsk>();
    for (const i of items) { const a = approvals.get(i.id); if (a) approved.set(i.id, { codes: a.codes, labels: a.labels }); }
    let res: SyncPushResponse;
    try {
      const records = await Promise.all(items.map(async (i) => ({ ...(await pushRecord(i)), ...approvalFields(approvals.get(i.id)) })));
      res = await api<SyncPushResponse>("/sync/push", { method: "POST", auth: "pos", timeoutMs: 60000, body: { records } });
    } catch (e) {
      const err = e instanceof ApiError ? e : null;
      if (err?.code === "session.required") {
        // The till is locked: nothing is wrong with the records. They go back as they were and push at the next sign-in.
        await putBack(items, now, () => ({}));
        store.set({ status: "online" });
        return;
      }
      const failure = pushFailure(e);
      const down = failure === "down";
      if (down) noteNetworkFailure();
      // An error the application answered is counted on each row it carried (planBatch: such a row goes alone next,
      // and after STUCK_AFTER of them no longer holds back the rows behind it). A failed connection, or the gateway
      // answering for a server that is restarting, is not the record's fault (pushFailure).
      await putBack(items, now, (i) => ({ attempts: i.attempts + 1, next_at: Date.now() + backoff(i.attempts + 1), last_error: err?.message ?? "Sync failed", ...(failure === "record" ? { server_errors: (i.server_errors ?? 0) + 1 } : {}) }));
      store.set({ status: down ? "offline" : "online", lastError: err?.message ?? "Sync failed" });
      if (!down) schedule(backoff(items[0].attempts + 1));
      return;
    } finally {
      // The PIN served this one attempt, accepted or not.
      for (const i of items) approvals.delete(i.id);
    }
    noteReachable();
    const results = res.results ?? [];
    const rejectedNow = new Map(results.filter((r) => r.status === "rejected" && r.type === "order").map((r) => [r.id, r.message]));
    // The rows the server has now: the backup file stops holding them as waiting, once everything they led to is queued.
    const settled: QueueItem[] = [];
    for (const r of results) {
      // The row as it is now, if it is still the one this push carried (enqueue may have put a newer record there).
      const row = await takeSentRow(r.id, now);
      if (r.status === "accepted" || r.status === "duplicate") {
        // Synced first: a save made from here on finds the order on the server and updates it there.
        await markSynced(r.type as SyncRecordType, r.id, items.find((i) => i.id === r.id));
        if (row?.patched_payload) await sendChangesMadeDuringPush(row);
        if (row) settled.push(row);
      } else {
        const item = items.find((i) => i.id === r.id);
        const parent = item ? parentOrderId(item) : null;
        const blockedBy = parent && (rejectedNow.has(parent) || snap.rejectedOrderIds.has(parent)) ? parent : undefined;
        // A refusal for approval keeps what the manager must approve: what the last PIN approved, then what the server named.
        const ask = APPROVAL_REFUSALS.includes(r.code ?? "") ? mergeAsk(approved.get(r.id) ?? { codes: [], labels: {} }, approvalAsk(r)) : null;
        // __membership_id keeps the cashier who made the record, so Try again is attributed to them, not to whoever is signed in then.
        // A change made while it was out goes with it, so Try again sends the order as the till has it.
        await db.attention.put({ id: r.id, type: r.type, code: r.code ?? "rejected", message: r.message ?? "Rejected", payload: { ...(row?.patched_payload ?? item?.payload ?? {}), __membership_id: item?.membership_id }, created_at: new Date().toISOString(), ...(blockedBy ? { blocked_by: blockedBy } : {}), ...keyFields(keyOf(item)),
          ...(ask?.codes.length ? { permissions: ask.codes, permission_labels: ask.labels } : {}) });
        await markRejected(r.type as SyncRecordType, r.id, item, r.message ?? "Rejected");
      }
    }
    // Anything still queued for an order rejected in this batch can never follow it: it waits on the Attention page with it.
    if (rejectedNow.size) {
      for (const q of (await db.queue.toArray()) as QueueItem[]) {
        const parent = parentOrderId(q);
        if (parent && rejectedNow.has(parent)) await blockDependent(q, parent, rejectedNow.get(parent));
      }
    }
    await backupSettled(settled);
    store.set({ status: "online", lastSyncAt: res.server_time ?? new Date().toISOString(), lastError: null });
    await refreshCounts();
    // The server is answering: rows still waiting on an earlier network failure go next, in their order.
    await releaseWaits();
    await wake(Date.now());
  } finally {
    running = false;
  }
}

/**
 * A row of the push that started at `sentAt`, as the queue holds it now; null once it is not that push's any more: a
 * newer record put under the same id (enqueue), or a row recoverStuck sent back. The push's answer is not about those,
 * so they are neither deleted nor put back as they were.
 */
async function sentRow(id: string, sentAt: number): Promise<QueueItem | null> {
  const row = (await db.queue.get(id)) as QueueItem | undefined;
  return row && row.status === "sending" && row.sending_at === sentAt ? row : null;
}

/** The push answered for this row: out of the queue, with any change made meanwhile (one transaction with patchQueued's). */
function takeSentRow(id: string, sentAt: number): Promise<QueueItem | null> {
  return db.transaction("rw", db.queue, async () => {
    const row = await sentRow(id, sentAt);
    if (row) await db.queue.delete(id);
    return row;
  });
}

/** The push failed or the till is locked: its rows go back to pending as they are now, with any change made meanwhile. */
async function putBack(items: QueueItem[], sentAt: number, change: (row: QueueItem) => Partial<QueueItem>) {
  await db.transaction("rw", db.queue, async () => {
    for (const i of items) {
      const row = await sentRow(i.id, sentAt);
      if (row) await db.queue.put(pendingAgain(row, change(row)));
    }
  });
}

/** The fields of an order record that an order update carries, as the till's own offline update sends them. */
const UPDATE_FIELDS = ["order_type", "table_id", "guest_name", "covers", "customer_id", "notes", "lines", "address_id",
  "service_charge_percent", "service_charge_fixed_minor", "delivery_charge_percent", "delivery_charge_minor", "is_staff_meal", "staff_meal_reason", "waiter_membership_id"];
const updateFields = (p: Record<string, unknown>) => Object.fromEntries(UPDATE_FIELDS.filter((k) => p[k] !== undefined).map((k) => [k, p[k]]));

/**
 * What changed on an order or update while the push carrying it was out (patchQueued kept it beside the row), sent as
 * records of their own now that the push was accepted: the server holds what the push carried, and an order record
 * sent again only takes the payments it is missing. Lines and fields go as an order update (the server finds the lines
 * by the till's ids), placed if it was sent to the kitchen meanwhile and complete if a staff meal was; each payment
 * goes as a payment, the tip on the first; a void as a void. They are the change's maker's (who was signed in when it
 * was made), signed with that session's key, as every record is its maker's.
 */
async function sendChangesMadeDuringPush(row: QueueItem) {
  const sent = row.payload;
  const now = row.patched_payload ?? sent;
  const membership_id = row.patched_by ?? row.membership_id;
  const key = row.patched_key_id && row.patched_key ? { id: row.patched_key_id, key: row.patched_key } : makerKey(membership_id);
  const queue = (type: SyncRecordType, id: string, payload: Record<string, unknown>) =>
    putQueued({ type, id, membership_id, payload: payload.client_created_at ? payload : { ...payload, client_created_at: new Date().toISOString() } }, key);
  if (row.type === "order_update") {
    await queue("order_update", row.id, { ...now, client_seq: Date.now() });
    return;
  }
  if (row.type !== "order") return;
  if (now.voided && !sent.voided) {
    await queue("void", uuid(), { order_id: row.id, reason: typeof now.void_reason === "string" && now.void_reason ? now.void_reason : "voided on till" });
    return;
  }
  const placed = now.status === "placed" && sent.status !== "placed";
  const complete = !!now.complete && !sent.complete;
  if (placed || complete || JSON.stringify(updateFields(now)) !== JSON.stringify(updateFields(sent))) {
    // The lines the cashier took off meanwhile, named: an update cancels only the lines it lists (Sync::Push).
    const lineIds = (p: Record<string, unknown>) => (Array.isArray(p.lines) ? (p.lines as { id?: unknown }[]) : []).map((l) => l?.id).filter((id): id is string => typeof id === "string");
    const kept = new Set(lineIds(now));
    const removed_line_ids = [...new Set([...(Array.isArray(now.removed_line_ids) ? (now.removed_line_ids as unknown[]).filter((id): id is string => typeof id === "string") : []), ...lineIds(sent)])].filter((id) => !kept.has(id));
    await queue("order_update", row.id, {
      ...updateFields(now), removed_line_ids, is_staff_meal: !!now.is_staff_meal, staff_meal_reason: now.is_staff_meal ? now.staff_meal_reason ?? null : null, client_seq: Date.now(),
      ...(placed ? { status: "placed" } : {}), ...(complete ? { complete: true } : {}),
    });
  }
  const payments = (p: Record<string, unknown>) => (Array.isArray(p.payments) ? p.payments : []) as Record<string, unknown>[];
  const sentIds = new Set(payments(sent).map((p) => p.id));
  const tip = Math.max(0, Number(now.tip_minor ?? 0) - Number(sent.tip_minor ?? 0));
  const added = payments(now).filter((p): p is Record<string, unknown> & { id: string } => typeof p.id === "string" && !sentIds.has(p.id));
  for (const [i, p] of added.entries()) {
    await queue("payment", p.id, { order_id: row.id, method_code: p.method_code, amount_minor: p.amount_minor, tendered_minor: p.tendered_minor, reference: p.reference, client_created_at: p.client_created_at, customer_id: p.customer_id, tip_minor: i === 0 ? tip : 0 });
  }
}

/** The next run: at once while more is sendable, else when the earliest backoff ends (a held payment follows its order then). */
async function wake(now: number) {
  const snap = await queueSnapshot();
  const again = planBatch(snap.pending, { now, queuedOrderIds: snap.queuedOrderIds, queuedUpdateIds: snap.queuedUpdateIds, rejectedOrderIds: snap.rejectedOrderIds });
  if (again.send.length) { schedule(200); return; }
  const next = Math.min(...snap.pending.map((i) => i.next_at).filter((t) => t > now));
  if (Number.isFinite(next)) schedule(Math.max(500, next - now + 50));
}

const orderIdOf = (type: SyncRecordType, id: string, payload: Record<string, unknown> | undefined) =>
  type === "order" || type === "order_update" ? id : typeof payload?.order_id === "string" ? payload.order_id : null;

/**
 * True while the Attention page still holds a record of this order (the order, an update, payment, void or refund of
 * it, or one held back by it): the order stays flagged Rejected until that one is tried again or dismissed. When any
 * accepted record cleared the flag, a refused offline edit showed as paid and synced while the server held the order
 * open with a balance due (final round, web-till#7).
 */
async function refusedRecordOf(orderId: string): Promise<boolean> {
  const all = (await db.attention.toArray()) as AttentionItem[];
  return all.some((a) => a.blocked_by === orderId || orderIdOf(a.type as SyncRecordType, a.id, a.payload) === orderId);
}

async function markSynced(type: SyncRecordType, id: string, item?: Pick<QueueItem, "payload">) {
  const orderId = orderIdOf(type, id, item?.payload);
  if (!orderId) return;
  const o = await db.orders.get(orderId);
  if (!o) return;
  const refused = await refusedRecordOf(orderId);
  if (type === "order") await db.orders.put({ ...o, local_only: false, ...(refused ? {} : { sync_status: undefined, sync_error: undefined }) });
  else if (o.sync_status && !refused) await db.orders.put({ ...o, sync_status: undefined, sync_error: undefined });
}

/**
 * The server refused the record: the local order shows it. A rejected order keeps its paid status (the money was taken)
 * but is flagged, so the Orders screen says "Rejected" and leaves it out of the paid totals; an open one closes as
 * rejected. A rejected payment, void, update or refund flags its order the same way.
 */
async function markRejected(type: SyncRecordType, id: string, item: Pick<QueueItem, "payload"> | undefined, reason: string) {
  const orderId = orderIdOf(type, id, item?.payload);
  if (!orderId) return;
  const o = await db.orders.get(orderId);
  if (!o) return;
  if (type === "order") await db.orders.put({ ...o, local_only: false, sync_status: "rejected", sync_error: reason, status: OPEN_STATUSES.includes(o.status as never) ? "rejected" : o.status, open: 0 });
  // The order's own refusal is the reason that matters; a payment refused because of it does not replace it.
  else await db.orders.put({ ...o, sync_status: "rejected", sync_error: o.sync_status === "rejected" && o.sync_error ? o.sync_error : `${type.replace("_", " ")} ${reason}` });
}

/**
 * Back in the queue after Try again: the order is pending once more, open again if the rejection had closed it. The
 * Rejected flag stays while another of its records is still on the Attention page.
 */
async function unmarkRejected(type: SyncRecordType, id: string, payload: Record<string, unknown>) {
  const orderId = orderIdOf(type, id, payload);
  if (!orderId) return;
  const o = await db.orders.get(orderId);
  if (!o) return;
  const status = type === "order" && o.status === "rejected" ? (typeof payload.status === "string" ? payload.status : "placed") : o.status;
  const clear = (await refusedRecordOf(orderId)) ? {} : { sync_status: undefined, sync_error: undefined };
  await db.orders.put({ ...o, status, open: OPEN_STATUSES.includes(status as never) ? 1 : 0, ...clear, ...(type === "order" ? { local_only: true } : {}) });
}

/**
 * The catalogue this till keeps was read whole since the change feed began to carry every menu change. Before 29 Dec
 * 2026 the feed left out a modifier group whose modifiers changed, a deal whose items changed, a product whose sizes,
 * order-type prices or modifier groups changed, and any new sort order (sync-offline-till-5): a till paired before
 * then may still show an old price for an extra, and its cursor is past the change, so the feed will never send it.
 * Each till reads the whole catalogue once; a larger number here makes every till do so once more.
 */
const CATALOG_WHOLE_KEY = "catalog_read_whole";
const CATALOG_WHOLE = 1;

/** GET /sync/changes since the stored cursor, merged into the local catalog. */
export async function pullChanges() {
  const cs = useCatalogStore.getState();
  try {
    if (!cs.catalog) { await cs.refresh(); await kvSet(CATALOG_WHOLE_KEY, CATALOG_WHOLE); return; }
    const changes = await api<SyncChanges>("/sync/changes", { auth: "pos", query: { since: cs.cursor ?? undefined } });
    await cs.applyChanges(changes);
    // The branch's staff, for the waiter picker offline.
    await useStaffStore.getState().apply(changes.staff);
    // A member deactivated since can no longer unlock this till offline with the copy of their session (K5).
    forgetStashes((changes.staff ?? []).filter((m) => !!m && typeof m === "object" && m.status !== "active").map((m) => m.id));
    if ((await kvGet<number>(CATALOG_WHOLE_KEY)) !== CATALOG_WHOLE) {
      await cs.refresh();
      // The feed goes on from where the pull above ended: the refresh's own cursor is a moment later, and what
      // changed in between that is not menu (the staff list) would be skipped.
      if (changes.cursor) { await kvSet("sync_cursor", changes.cursor); useCatalogStore.setState({ cursor: changes.cursor }); }
      await kvSet(CATALOG_WHOLE_KEY, CATALOG_WHOLE);
    }
  } catch {}
}

/** The device kinds that push a queue and keep the till's catalogue and customers: the API's Sync TILL_KINDS. */
export const TILL_SYNC_KINDS = ["till", "tablet", "kiosk"];

/** True for a till, a tablet or a canteen kiosk; a device stored without a kind is taken for the till it was paired as. */
export function keepsTillData(kind: string | null | undefined): boolean {
  return !kind || TILL_SYNC_KINDS.includes(kind);
}

/**
 * pull: false for a screen that pushes its queue but keeps no till catalogue (the canteen kiosk has its own sync call).
 * A kitchen display, rider phone or token screen signed in on the till's PIN screen starts nothing: it has no queue,
 * and the API refuses it the change pull and the customer list (403 device.required; review R4).
 */
export function startSync(opts: { pull?: boolean } = {}) {
  if (!keepsTillData(useDeviceStore.getState().device?.kind)) return () => {};
  stopped = false;
  const pull = opts.pull !== false;
  const onOnline = () => { lastFailureAt = 0; useSyncStore.getState().set({ status: "online" }); if (pull) pullChanges(); void releaseWaits().then(() => schedule(0)); if (pull) void useCustomerStore.getState().downloadIfStale(); void settleResolvedAttention(); };
  const onOffline = () => useSyncStore.getState().set({ status: "offline" });
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
  useSyncStore.getState().set({ status: isOnline() ? "online" : "offline" });
  refreshCounts();
  void settleResolvedAttention();
  // Nothing is in flight on a fresh start: rows left "sending" by a crash go back to pending before the first push.
  // Then what the desktop app's backup file still holds and this queue lost (storage cleared, app set up again).
  recoverStuck(true).catch(() => {}).then(() => restoreFromBackup()).catch(() => 0).then((n) => { if (n) void refreshCounts(); schedule(n ? 0 : 1000); });
  // The browser is asked once never to delete this till's storage when the disk runs low.
  void keepStorage();
  // A push refused while the till was locked (session.required) goes again as soon as someone signs in.
  const unsubscribe = useDeviceStore.subscribe((s, prev) => { if (s.session && !prev.session) schedule(0); });
  const interval = setInterval(() => {
    if (!useDeviceStore.getState().deviceToken) return;
    schedule(0);
  }, 15000);
  // Menu, settings and customers changed on the server or other tills (a balance paid at the counter, a new student)
  // reach this till every few minutes, so what it shows and searches offline is never far behind.
  // So do the refusals a manager resolved on the admin's Needs attention: they leave the Attention page and its badge.
  const pullTimer = setInterval(() => {
    if (!isOnline() || !useDeviceStore.getState().deviceToken) return;
    void settleResolvedAttention();
    if (!pull) return;
    pullChanges();
    void useCustomerStore.getState().downloadIfStale();
  }, 5 * 60_000);
  const heartbeat = setInterval(() => {
    if (isOnline() && useDeviceStore.getState().deviceToken) {
      api("/devices/heartbeat", { method: "POST", auth: "pos", body: { app_version: "web" } })
        .then(() => noteReachable())
        .catch((e) => { if (e instanceof ApiError && e.isNetwork) noteNetworkFailure(); else noteReachable(); });
    }
  }, 60000);
  return () => {
    stopped = true;
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOffline);
    unsubscribe();
    clearInterval(interval);
    clearInterval(pullTimer);
    clearInterval(heartbeat);
    if (timer) clearTimeout(timer);
  };
}

// Back to the queue as it was made: its maker, its time and its maker's key (or none), whoever is signed in now.
async function requeue(a: AttentionItem) {
  await db.attention.delete(a.id);
  const { __membership_id, ...payload } = a.payload;
  await unmarkRejected(a.type as SyncRecordType, a.id, payload);
  await putQueued({ type: a.type as SyncRecordType, id: a.id, membership_id: __membership_id as string | undefined, payload }, keyOf(a));
}

/**
 * Try again from the Attention page. `approverPin` is a manager's PIN for a record refused as approval.required or
 * permission.denied: it travels with that one push and is forgotten afterwards, with `codes`, what the PIN dialog
 * showed the manager (the record's permissions when not given), as approval_codes: the server grants only those.
 * Records held back by this one (a payment waiting on its rejected order) go back to the queue with it, so they
 * follow it in the same push.
 */
export async function retryAttention(id: string, approverPin?: string, codes?: string[]) {
  void flushDismissals();
  const a = await db.attention.get(id);
  if (!a) return;
  if (approverPin) approvals.set(id, { pin: approverPin, codes: codes ?? a.permissions ?? [], labels: a.permission_labels ?? {} });
  await requeue(a);
  for (const child of ((await db.attention.toArray()) as AttentionItem[]).filter((x) => x.blocked_by === id)) await requeue(child);
  await refreshCounts();
}

/**
 * Drops the record from the list (and anything held back by it). The local order row stays, marked rejected. What the
 * server refused is resolved there too (K7), so the admin's Needs attention does not keep it open.
 */
export async function dismissAttention(id: string) {
  const dropped = [await db.attention.get(id), ...((await db.attention.toArray()) as AttentionItem[]).filter((x) => x.blocked_by === id)].filter((x): x is AttentionItem => !!x);
  for (const a of dropped) await db.attention.delete(a.id);
  await settleInBackup(dropped.map((a) => a.id));
  await refreshCounts();
  // A record held back on the till ("blocked") never reached the server: nothing to resolve for it.
  void flushDismissals(dropped.filter((a) => a.code !== "blocked").map((a) => a.id));
}

/** Records that left the Attention page for good: the backup file lets go of them, unless a newer record of the same
 *  id (an update of the same order) is waiting in the queue. */
async function settleInBackup(ids: string[]) {
  const gone: { id: string }[] = [];
  for (const id of ids) if (!(await db.queue.get(id))) gone.push({ id });
  await backupSettled(gone);
}

// ---- Dismissals the server has not heard of yet ----
const DISMISSED_KEY = "easalpha.sync-dismissed";

function pendingDismissals(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? "[]") as unknown;
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

// Each change reads and writes the list at once, so a flush running alongside a new dismissal never drops it.
function changePendingDismissals(change: (ids: string[]) => string[]) {
  try {
    const ids = [...new Set(change(pendingDismissals()))];
    if (ids.length) localStorage.setItem(DISMISSED_KEY, JSON.stringify(ids));
    else localStorage.removeItem(DISMISSED_KEY);
  } catch {}
}

/**
 * POST /sync/rejections/:record_id/resolve for each record the till dismissed (and any still waiting from before).
 * Without a connection they wait in this browser for the next dismissal, Try again or Attention page visit; one the
 * server refuses (not allowed, nothing open) is dropped.
 */
export async function flushDismissals(ids: string[] = []): Promise<void> {
  if (ids.length) changePendingDismissals((pending) => [...pending, ...ids]);
  const todo = pendingDismissals();
  if (!todo.length || !isOnline()) return;
  for (const id of todo) {
    try {
      await api(`/sync/rejections/${id}/resolve`, { method: "POST", auth: "pos", body: { resolution: "dismissed" }, timeoutMs: 8000 });
    } catch (e) {
      if (e instanceof ApiError && e.isNetwork) { noteNetworkFailure(); return; }
    }
    changePendingDismissals((pending) => pending.filter((x) => x !== id));
  }
}

/** What POST /sync/rejections/check answers for a refusal the server has resolved. */
interface ResolvedRefusal { type: string; id: string; resolution: string | null; resolved_at: string }

/**
 * The refusals this till still lists that the server has resolved since: a manager's Dismiss or Mark fixed on the
 * admin's Needs attention, or the record went through after all. They leave the Attention page as the till's own
 * Dismiss takes them, with the records held back by them (which never reached the server); the local order keeps its
 * Rejected mark unless the record went through. Before, the admin's resolution never reached the till (L3, 7 Nov
 * 2026). A row listed after the question went out (refused again meanwhile) is a new refusal and stays. Returns how
 * many rows left the list.
 */
export async function settleResolvedAttention(): Promise<number> {
  if (!isOnline()) return 0;
  const askedAt = new Date().toISOString();
  // A held-back record ("blocked") never reached the server: it goes with the record that holds it.
  const listed = ((await db.attention.toArray()) as AttentionItem[]).filter((a) => a.code !== "blocked");
  if (!listed.length) return 0;
  const resolved: ResolvedRefusal[] = [];
  try {
    for (let i = 0; i < listed.length; i += 200) {
      const records = listed.slice(i, i + 200).map((a) => ({ type: a.type, id: a.id }));
      const res = await api<{ resolved?: ResolvedRefusal[] }>("/sync/rejections/check", { method: "POST", auth: "pos", body: { records }, timeoutMs: 8000 });
      resolved.push(...(res.resolved ?? []));
    }
  } catch (e) {
    if (e instanceof ApiError && e.isNetwork) noteNetworkFailure();
    return 0;
  }
  let dropped = 0;
  for (const r of resolved) {
    const a = (await db.attention.get(r.id)) as AttentionItem | undefined;
    if (!a || a.type !== r.type || a.code === "blocked" || a.created_at > askedAt) continue;
    const held = ((await db.attention.toArray()) as AttentionItem[]).filter((x) => x.blocked_by === a.id);
    for (const x of [a, ...held]) await db.attention.delete(x.id);
    await settleInBackup([a, ...held].map((x) => x.id));
    dropped += 1 + held.length;
    // The server holds it now: the order loses its Rejected mark once nothing else of it is listed (markSynced).
    if (r.resolution === "accepted") await markSynced(a.type as SyncRecordType, a.id, a);
  }
  if (dropped) await refreshCounts();
  return dropped;
}

/** A record whose dismissal loses money the server never recorded: a payment, refund, void, or an order paid offline. */
export function isMoneyRecord(a: Pick<AttentionItem, "type" | "payload">): boolean {
  if (a.type === "payment" || a.type === "refund" || a.type === "void" || a.type === "customer_payment") return true;
  return a.type === "order" && Array.isArray(a.payload.payments) && a.payload.payments.length > 0;
}
