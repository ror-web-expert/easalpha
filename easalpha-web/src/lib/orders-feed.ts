"use client";
// The running orders a till screen shows (B of the canteen speed work, 22 Dec 2026): the till's own copy first, the
// server's rows when it can be reached, a reread every few seconds, and the live channel's rows the moment they arrive.
// One hook serves the Orders page, the Orders panel on the New order screen and Home.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LocalOrder } from "@/lib/db";
import { fetchFullOrder, listLocalOrders, refreshOrdersFromServer } from "@/lib/pos-actions";
import { isOnline } from "@/lib/sync";
import { listenToOrders } from "@/lib/orders-live";
import { OPEN_STATUSES, owesMoney } from "@/lib/order-views";

export interface OrdersFeed {
  rows: LocalOrder[];
  /** Rereads the till's copy. */
  reload: () => Promise<void>;
  /** Asks the server, then rereads. */
  refresh: () => Promise<void>;
  refreshing: boolean;
  /** The orders still open (on the till or in the kitchen), the server's refusals left out. */
  open: LocalOrder[];
  openCount: number;
  /** What the open orders still owe. */
  unpaidMinor: number;
  /** The last live message's time: a screen can show the feed is live. */
  liveAt: number | null;
}

export function useOrdersFeed(day: string, opts: { every?: number; live?: boolean } = {}): OrdersFeed {
  const [rows, setRows] = useState<LocalOrder[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [liveAt, setLiveAt] = useState<number | null>(null);
  // The local list cannot be read where IndexedDB is unavailable (some private windows): it stays as it was.
  const reload = useCallback(async () => { try { setRows(await listLocalOrders(day)); } catch {} }, [day]);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await refreshOrdersFromServer(day); await reload(); } finally { setRefreshing(false); }
  }, [day, reload]);
  useEffect(() => { void reload(); void refresh(); }, [reload, refresh]);
  useEffect(() => { const t = setInterval(() => void reload(), opts.every ?? 5000); return () => clearInterval(t); }, [reload, opts.every]);
  useEffect(() => {
    if (opts.live === false) return;
    return listenToOrders(() => { setLiveAt(Date.now()); void reload(); });
  }, [reload, opts.live]);
  const open = useMemo(() => rows.filter((o) => OPEN_STATUSES.includes(o.status) && o.sync_status !== "rejected"), [rows]);
  const unpaidMinor = useMemo(() => open.filter(owesMoney).reduce((s, o) => s + (o.total_minor - o.paid_minor), 0), [open]);
  return { rows, reload, refresh, refreshing, open, openCount: open.length, unpaidMinor, liveAt };
}

/**
 * The order a screen has picked from the feed (A3 of the canteen speed work): its lines are fetched and cached when the
 * till knows it only from a summary row, and it follows the feed's copy when that is newer, keeping the fetched lines
 * when the newer row is a summary without them.
 */
export function useSelectedOrder(rows: LocalOrder[]): { sel: LocalOrder | null; setSel: (o: LocalOrder | null) => void; loadingLines: boolean } {
  const [sel, setSel] = useState<LocalOrder | null>(null);
  const [loadingLines, setLoadingLines] = useState(false);
  const selId = sel?.id ?? null;
  const selHasLines = !!sel?.lines.length;
  useEffect(() => {
    if (!selId || selHasLines || !isOnline()) return;
    let live = true;
    setLoadingLines(true);
    fetchFullOrder(selId).then((full) => { if (live && full) setSel((cur) => (cur?.id === selId ? full : cur)); }).catch(() => {}).finally(() => { if (live) setLoadingLines(false); });
    return () => { live = false; };
  }, [selId, selHasLines]);
  useEffect(() => {
    if (!selId) return;
    const fresh = rows.find((o) => o.id === selId);
    if (fresh && fresh.updated_at !== sel?.updated_at) setSel(fresh.lines.length || !sel?.lines.length ? fresh : { ...fresh, lines: sel.lines });
  }, [rows, selId, sel]);
  return { sel, setSel, loadingLines };
}

/**
 * Tells the till an order it was waiting for is ready (owner's request, 30 Dec 2026). The kitchen's own time on the
 * order (ready_at) says so, never a cashier completing it. The first list is silent, as are an order first seen ready and
 * one ready some minutes ago (a till opened again after a while).
 */
export function useReadyAlert(rows: LocalOrder[], onReady: (orders: LocalOrder[]) => void) {
  const waiting = useRef<Set<string>>(new Set());
  const cb = useRef(onReady);
  cb.current = onReady;
  useEffect(() => {
    const ready = rows.filter((o) => waiting.current.has(o.id) && !!o.ready_at && Date.now() - new Date(o.ready_at).getTime() < 3 * 60_000 && !["voided", "refunded"].includes(o.status));
    waiting.current = new Set(rows.filter((o) => OPEN_STATUSES.concat("paid", "closed").includes(o.status) && !o.ready_at).map((o) => o.id));
    if (ready.length) cb.current(ready);
  }, [rows]);
}
