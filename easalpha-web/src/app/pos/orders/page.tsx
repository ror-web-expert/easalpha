"use client";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ListOrdered, RefreshCw } from "lucide-react";
import { type LocalOrder } from "@/lib/db";
import { fetchFullOrder, findLocalOrder, listLocalOrders, resumeOrder, serverToLocal, storeServerOrder } from "@/lib/pos-actions";
import { isReceiptNumber, isTillSerial } from "@/lib/receipt-format";
import { scannerConfig } from "@/lib/barcode";
import { useBarcodeScanner, playScanTone } from "@/components/pos/scanner";
import { isOnline } from "@/lib/sync";
import type { Order, Receipt } from "@/lib/types";
import { businessDayFor } from "@/lib/business-day";
import { ageThresholds, inView, OPEN_STATUSES, orderView, type OrderView } from "@/lib/order-views";
import { useOrdersFeed, useSelectedOrder } from "@/lib/orders-feed";
import { useStaffStore } from "@/store/staff";
import { useDeviceStore, usePosCan } from "@/store/device";
import { useCatalogStore } from "@/store/catalog";
import { useCartStore } from "@/store/cart";
import { useSyncStore } from "@/store/sync";
import { api, errorMessage } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { formatTime } from "@/lib/dates";
import { cn, titleCase } from "@/lib/utils";
import { hasPrinter, paymentSlipLines, printJob, receiptLines, toastPrintFailed } from "@/lib/print";
import { PosShell } from "@/components/pos/shell";
import { BackArrow, TillBottomBar, TillEmpty, TillTopBar } from "@/components/pos/simple-chrome";
import { settingBool } from "@/lib/pos-rules";
import { ReceiptDialog } from "@/components/pos/receipt-dialog";
import { filterOrders, OrdersList, orderName } from "@/components/pos/orders-list";
import { OrderDetail } from "@/components/pos/order-detail";
import { QuickPay, type QuickPayResult } from "@/components/pos/quick-pay";
import { isRejected, useOrderActions } from "@/components/pos/use-order-actions";
import { useTillReadyAlert } from "@/components/pos/ready-alert";
import { Badge, Button, Dialog, Input, Select, Tabs, orderStatusVariant, orderTypeVariant, paymentStatusVariant } from "@/components/ui";
import { toast } from "@/store/toast";

const OPEN = OPEN_STATUSES;
const settledRow = (o: LocalOrder) => ["paid", "closed", "refunded"].includes(o.status) && !isRejected(o);
/**
 * Whether an order is under the chosen state. The simple till's views (lib/order-views, linked from its Home) keep an
 * order completed unpaid out of Paid; the classic Paid tab lists every completed order, as it always has.
 */
const inTab = (o: LocalOrder, tab: OrderView, simple: boolean) => (!simple && tab === "paid" ? settledRow(o) : inView(o, tab));
/** The simple list's empty line for each state. */
const EMPTY_VIEW: Record<OrderView, string> = { open: "No open orders", preparing: "No orders being prepared", unpaid: "No unpaid orders", paid: "No paid orders", all: "Nothing here" };
/** "3 items": the till's own lines when it holds them, else the count the server's order row carries. */
function itemsText(o: LocalOrder): string {
  const live = o.lines.filter((l) => l.status !== "cancelled").length;
  const n = live || o.item_count;
  return n == null ? "? items" : `${n} ${n === 1 ? "item" : "items"}`;
}

/**
 * The Orders screen (canteen speed work, 22 Dec 2026): the same list, order detail and Quick Pay popup as the Orders
 * panel inside New order, so the cashier meets one order screen everywhere. The classic till keeps its card grid and
 * opens the same detail in a dialog.
 */
function OrdersScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const branch = useDeviceStore((s) => s.branch);
  const can = usePosCan();
  const currency = useCatalogStore((s) => s.catalog?.business.currency);
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  const status = useSyncStore((s) => s.status);
  const load = useCartStore((s) => s.load);
  const today = businessDayFor(branch?.day_end_time);
  // Orders from earlier days are reached with the date filter; the server list for that day is cached like today's.
  const [day, setDay] = useState(today);
  const [typeF, setTypeF] = useState("all");
  const [cashierF, setCashierF] = useState("all");
  // ?show= and ?waiter= come from the simple Home's quick actions and its Waiters screen.
  const [tab, setTab] = useState<OrderView>(() => orderView(params.get("show")));
  const [q, setQ] = useState("");
  const [waiter, setWaiter] = useState<string | null>(() => params.get("waiter"));
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [quickPay, setQuickPay] = useState<LocalOrder | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const simple = settingBool(settings ?? {}, "pos.simple_mode", false);
  const feed = useOrdersFeed(day);
  useTillReadyAlert(feed.rows);
  const { rows, reload, refresh, refreshing } = feed;

  // A3: the picked order's lines are fetched and cached when the till knows it only from a summary row.
  const { sel, setSel, loadingLines } = useSelectedOrder(rows);
  // A7: an order's age and its colour, from the thresholds in Settings, Point of Sale, Order Behavior.
  const thresholds = useMemo(() => ageThresholds(settings), [settings]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);

  /**
   * The receipt barcode scanned here or on the sell screen: a receipt number (yymmdd-BRANCH-serial), or the till serial
   * (T1-001) a receipt printed offline carries (QA T12). From the till's own list when it is today's or the server
   * cannot have it, else from the server whatever day it was, opened for a reprint, refund or reopen.
   */
  const openByReceipt = useCallback(async (code: string) => {
    const wanted = code.trim().toLowerCase();
    const serial = isTillSerial(code);
    const same = (o: LocalOrder) => [o.receipt_number, o.day_number, o.till_serial, o.label].some((v) => (v ?? "").toLowerCase() === wanted);
    const local = (await listLocalOrders(day).catch(() => [])).find(same) ?? (serial ? await findLocalOrder(code).catch(() => null) : null);
    const open = (o: LocalOrder) => { setTab("all"); setSel(o); };
    if (local && (local.business_day === day || local.local_only || !isOnline())) { open(local); return; }
    if (!isOnline()) { toast.error("Not on this till", `${code} is not in today's orders and the till is offline.`); return; }
    try {
      const page = await api<{ data: Order[] }>("/orders", { auth: "pos", query: serial ? { q: code.trim(), all_days: true } : { q: code.trim() } });
      // Only the exact code: GET /orders?q= also matches customers and labels, and a scan must never open someone else's order.
      const found = page.data.find((o) => (serial ? [o.till_serial] : [o.receipt_number, o.day_number]).some((v) => (v ?? "").toLowerCase() === wanted));
      if (!found) { if (local) open(local); else toast.error("No such receipt", `No order has the receipt number ${code}.`); return; }
      // The search answers with summary rows, which carry no lines: the full order is what the detail, a refund or a
      // reopen need (review R2). Should that call fail, the summary is stored and the lines already cached are kept.
      const full = await api<Order>(`/orders/${found.id}`, { auth: "pos" }).catch(() => found);
      setTab("all");
      setSel(await storeServerOrder(full).catch(() => serverToLocal(full)));
    } catch (e) { toast.error("Could not look up the receipt", errorMessage(e)); }
  }, [day, setSel]);
  const scanConfig = useMemo(() => scannerConfig(settings), [settings]);
  // Scans are taken while the list refreshes (review R31); an open order or receipt pauses them.
  useBarcodeScanner({ config: scanConfig, enabled: scanConfig.enabled && !sel && !receipt, onScan: (code) => {
    if (!isReceiptNumber(code)) { if (scanConfig.beep) playScanTone("unknown"); toast.error("Not a receipt", `${code} is not a receipt number. Scan the barcode at the bottom of a receipt.`); return; }
    if (scanConfig.beep) playScanTone("ok");
    void openByReceipt(code);
  } });
  const linked = params.get("receipt");
  // ?receipt= comes from a scan on the sell screen; anything not shaped like a receipt number is ignored, not searched.
  useEffect(() => { if (linked) { if (isReceiptNumber(linked)) void openByReceipt(linked); router.replace("/pos/orders"); } }, [linked, openByReceipt, router]);

  // The classic chips filter the Open tab only; the simple screen's waiter list filters every state.
  const byState = rows.filter((o) => inTab(o, tab, simple)).filter((o) => !waiter || (!simple && tab !== "open") || o.waiter_id === waiter)
    .filter((o) => cashierF === "all" || (o.cashier_name ?? "") === cashierF);
  const filtered = filterOrders(byState, { q, type: typeF });
  // ?focus=<id>: the confirmation page's "View order" lands on that order, whichever tab it lives under.
  const focus = params.get("focus");
  useEffect(() => {
    if (!focus || !rows.length) return;
    const o = rows.find((x) => x.id === focus);
    if (o) { setTab(OPEN.includes(o.status) ? "open" : "all"); setSel(o); router.replace("/pos/orders"); }
  }, [focus, rows, router, setSel]);
  // Simple mode: the newest order starts selected, as the screen design shows (a list is never beside an empty pane).
  useEffect(() => { if (simple && !sel && !focus && filtered.length) setSel(filtered[0]); }, [simple, sel, focus, filtered, setSel]);
  // Classic: the waiters with open orders. Simple: the waiters with orders under the chosen state, counted there, and
  // always the one picked (from the Waiters screen), so the list never shows a waiter other than the one filtered on.
  const waiters = useMemo(() => {
    const m = new Map<string, { id: string; name: string; count: number }>();
    rows.filter((o) => o.waiter_id && (simple ? inTab(o, tab, true) : OPEN.includes(o.status))).forEach((o) => { const e = m.get(o.waiter_id!) ?? { id: o.waiter_id!, name: o.waiter_name ?? "Waiter", count: 0 }; e.count++; m.set(o.waiter_id!, e); });
    if (simple && waiter && !m.has(waiter)) m.set(waiter, { id: waiter, name: rows.find((o) => o.waiter_id === waiter)?.waiter_name ?? useStaffStore.getState().staff.find((s) => s.id === waiter)?.name ?? "Waiter", count: 0 });
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [rows, simple, tab, waiter]);
  const cashiers = useMemo(() => [...new Set(rows.map((o) => o.cashier_name).filter((x): x is string => !!x))].sort(), [rows]);
  const openTotal = rows.filter((o) => OPEN.includes(o.status)).reduce((s, o) => s + o.total_minor, 0);
  // A paid order the server rejected is not money the business has: it stays listed under All, flagged, but is neither counted nor shown under Paid.
  const paidTotal = rows.filter((o) => ["paid", "closed"].includes(o.status) && !isRejected(o)).reduce((s, o) => s + o.total_minor, 0);
  const openCount = rows.filter((o) => OPEN.includes(o.status)).length;

  /** Add items (or Recall a held order): the order goes to the sell screen's cart. */
  const openInSell = async (o: LocalOrder) => {
    try {
      if (o.status === "held") { load(await resumeOrder(o.id)); router.push("/pos"); }
      else router.push(`/pos?order=${o.id}`);
    } catch (e) { toast.error("Could not open", errorMessage(e)); }
  };
  const actions = useOrderActions({
    simple, onChanged: () => void reload(), onCleared: () => setSel(null), onUpdated: setSel, onReceipt: setReceipt,
    onReopened: (c) => { load(c); router.push("/pos"); },
    withLines: async (o) => (await fetchFullOrder(o.id)) ?? o,
  });
  /** Quick Pay took the money: the receipt or payment slip prints, the order leaves the open list, the search is ready for the next one. */
  const paid = (r: QuickPayResult) => {
    setQuickPay(null);
    if (hasPrinter(settings)) void printJob({ role: "receipt", lines: simple ? paymentSlipLines(r.receipt, { settings }) : receiptLines(r.receipt, { settings }) }, { settings }).then((res) => { if (!res.ok) toastPrintFailed("Could not print the receipt", res); });
    else if (!simple) setReceipt(r.receipt);
    toast.success(`${orderName(r.local)} ${r.completed ? "paid and completed" : "paid"}${r.change_minor ? ` · change ${formatMoney(r.change_minor, currency)}` : ""}${r.offline ? " (on the till; syncs later)" : ""}`);
    setSel(null);
    void reload();
    setTimeout(() => { searchRef.current?.focus(); searchRef.current?.select(); }, 0);
  };
  const takePayment = (o: LocalOrder) => setQuickPay(o);
  const moreOptions = (o: LocalOrder) => { setQuickPay(null); void fetchFullOrder(o.id).catch(() => null).then(() => router.push(`/pos?order=${o.id}&pay=1`)); };
  // F8 pays the selected order; Escape clears the selection on the simple screen when no popup is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F8" || (simple && e.key === "F10")) { e.preventDefault(); if (sel && OPEN.includes(sel.status) && sel.paid_minor < sel.total_minor && !quickPay) setQuickPay(sel); }
      if (e.key === "F1") { e.preventDefault(); router.push("/pos"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel, quickPay, router, simple]);

  const dialogs = (
    <>
      <QuickPay order={quickPay} onClose={() => setQuickPay(null)} onDone={paid} onMoreOptions={moreOptions} />
      {actions.dialogs}
      <ReceiptDialog receipt={receipt} onClose={() => setReceipt(null)} />
    </>
  );
  const detail = (o: LocalOrder, onBack?: () => void) => (
    <OrderDetail order={o} actions={actions} onBack={onBack} onAddItems={(x) => void openInSell(x)} onTakePayment={(x) => takePayment(x)} can={can} currency={currency} day={today} thresholds={thresholds} now={now} loadingLines={loadingLines} dense={simple} />
  );
  const filterBtn = "h-[var(--t-btn)] min-w-0 rounded-lg border border-border-strong bg-high px-2 text-xs font-semibold text-fg";

  if (simple) {
    return (
      <div className="flex h-dvh flex-col bg-page text-[13px] text-fg">
        <TillTopBar />
        <div className="flex min-h-0 flex-1 items-stretch">
          <aside className="flex w-[260px] shrink-0 flex-col gap-2 border-r border-border bg-high px-2.5 pb-1.5 pt-3 xl:w-[300px]">
            <div className="flex shrink-0 items-center gap-1.5">
              <BackArrow label="Home" onClick={() => router.push("/pos/home")} />
              <div className="min-w-0 flex-1 leading-tight"><h1 className="truncate text-[15px] font-bold">Orders</h1><div className="truncate text-[11px] text-fg-secondary">{day === today ? "Today" : day} · {openCount} open</div></div>
              <button type="button" onClick={() => router.push("/pos")} className="h-[var(--t-btn)] shrink-0 rounded-lg bg-cta px-2.5 text-[11px] font-semibold text-white hover:brightness-110">New order F1</button>
            </div>
          <OrdersList dense ref={searchRef} rows={byState} selectedId={sel?.id} onSelect={setSel} onQuickPay={takePayment} onRefresh={() => void refresh()} refreshing={refreshing} offline={status === "offline"}
            day={today} thresholds={thresholds} now={now} currency={currency} type={typeF} onType={setTypeF} q={q} onQ={setQ} onEnter={(first) => { if (first) setSel(first); }}
            emptyText={EMPTY_VIEW[tab]} className="flex-1"
            extraFilters={
              <div className="grid grid-cols-2 gap-[5px]">
                <input type="date" value={day} max={today} onChange={(e) => { setDay(e.target.value || today); setSel(null); }} aria-label="Day" className={filterBtn} />
                <select value={tab} onChange={(e) => { setTab(e.target.value as OrderView); setSel(null); }} aria-label="Order state" className={filterBtn}>
                  <option value="open">Open</option><option value="preparing">Preparing</option><option value="unpaid">Unpaid</option><option value="paid">Paid</option><option value="all">All</option>
                </select>
                <select value={cashierF} onChange={(e) => setCashierF(e.target.value)} aria-label="Cashier" className={filterBtn}>
                  <option value="all">All cashiers</option>
                  {cashiers.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <select value={waiter ?? ""} onChange={(e) => setWaiter(e.target.value || null)} aria-label="Waiter" className={filterBtn}>
                  <option value="">All waiters</option>
                  {waiters.map((w) => <option key={w.id} value={w.id}>{w.name} · {w.count}</option>)}
                </select>
              </div>
            } />
          </aside>
          <main className="scrollbar-visible flex min-w-0 flex-1 flex-col overflow-y-auto px-3.5 py-3">
            {!sel ? <TillEmpty icon={ListOrdered} title={rows.length ? "Pick an order on the left" : "No orders yet"} hint="Its items, payment and history open here." /> : detail(sel)}
          </main>
        </div>
        <TillBottomBar keys={[["F1", "New order"], ["F8", "Pay the order"], ["Enter", "First match"]]} right={<span className="hidden md:inline">{openCount} open · {formatMoney(feed.unpaidMinor, currency)} unpaid</span>} />
        {dialogs}
      </div>
    );
  }
  return (
    <PosShell title={`Orders · ${day}${day !== today ? " (earlier day)" : ""}`}>
      <div className="flex h-full flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b bg-card p-2">
          <Tabs size="lg" value={tab} onChange={setTab} items={[{ value: "open", label: `Open · ${formatMoney(openTotal, currency)}`, count: openCount }, { value: "paid", label: `Paid · ${formatMoney(paidTotal, currency)}`, count: rows.filter(settledRow).length }, { value: "all", label: "All", count: rows.length }]} />
          <Input type="date" value={day} max={today} onChange={(e) => { setDay(e.target.value || today); setSel(null); }} aria-label="Day" className="h-11 w-auto" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search token, table, name or item" aria-label="Search orders" className="h-11 w-56" />
          <Select value={typeF} onChange={(e) => setTypeF(e.target.value)} aria-label="Order type" className="h-11 w-auto">
            <option value="all">All types</option><option value="dine_in">Dine-in</option><option value="takeaway">Takeaway</option><option value="delivery">Delivery</option>
          </Select>
          {cashiers.length > 1 ? (
            <Select value={cashierF} onChange={(e) => setCashierF(e.target.value)} aria-label="Cashier" className="h-11 w-auto">
              <option value="all">All cashiers</option>
              {cashiers.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          ) : null}
          <div className="flex-1" />
          <span className="text-sm text-fg-secondary">{filtered.length} of {byState.length} orders · {formatMoney(feed.unpaidMinor, currency)} unpaid</span>
          <Button variant="secondary" size="lg" onClick={() => void refresh()} loading={refreshing} disabled={status === "offline"}><RefreshCw className="h-4 w-4" /> Refresh</Button>
        </div>
        {tab === "open" && waiters.length ? (
          <div className="flex gap-2 overflow-x-auto border-b bg-card px-2 py-2" aria-label="Waiters with open orders">
            <Button variant={waiter ? "secondary" : "primary"} size="sm" onClick={() => setWaiter(null)}>All waiters</Button>
            {waiters.map((w) => <Button key={w.id} variant={waiter === w.id ? "primary" : "secondary"} size="sm" onClick={() => setWaiter(waiter === w.id ? null : w.id)}>{w.name} · {w.count}</Button>)}
          </div>
        ) : null}
        {/* content-start: a few cards keep their own height instead of stretching to share the whole screen. */}
        <div className="grid flex-1 grid-cols-1 content-start gap-2 overflow-y-auto p-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((o) => (
            <button key={o.id} onClick={() => setSel(o)} className={cn("flex min-h-28 overflow-hidden rounded-lg border bg-card text-left shadow-sm", sel?.id === o.id && "border-primary")}>
              <div className={cn("w-2 shrink-0", o.order_type === "dine_in" ? "bg-primary" : o.order_type === "takeaway" ? "bg-accent" : o.order_type === "delivery" ? "bg-info" : "bg-inverse")} />
              <div className="flex min-w-0 flex-1 flex-col p-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-2xl font-bold">{orderName(o)}</span>
                  <Badge variant={isRejected(o) ? "danger" : orderStatusVariant(o.status)}>{isRejected(o) ? "Rejected" : titleCase(o.status)}</Badge>
                </div>
                <div className="mt-1 flex flex-wrap gap-1 text-xs"><Badge variant={orderTypeVariant(o.order_type)}>{titleCase(o.order_type)}</Badge>{isRejected(o) ? <><Badge variant="danger" title={o.sync_error ?? undefined}>{o.sync_error ?? "The server refused it"}</Badge>{o.paid_minor > 0 ? <Badge variant="warning">Paid on this till only</Badge> : null}</> : <Badge variant={paymentStatusVariant(o.payment_status)}>{titleCase(o.payment_status)}</Badge>}{!isRejected(o) && o.local_only ? <Badge variant="warning">not synced</Badge> : null}{o.table_code ? <Badge>Table {o.table_code}</Badge> : null}{o.waiter_name ? <Badge variant="outline" title="Waiter">{o.waiter_name}</Badge> : null}</div>
                <div className="mt-1 truncate text-sm text-fg-secondary">{o.customer_name ?? o.guest_name ?? "Walk-in"} · {itemsText(o)} · {formatTime(o.created_at)}</div>
                <div className="mt-auto pt-1 text-right text-lg font-semibold tabular">{formatMoney(o.total_minor, currency)}</div>
              </div>
            </button>
          ))}
          {!filtered.length ? <div className="col-span-full py-16 text-center text-fg-muted">{tab === "open" ? "No open orders" : "Nothing here"}</div> : null}
        </div>
      </div>
      <Dialog open={!!sel && !quickPay} onClose={() => setSel(null)} title={sel ? `Order ${orderName(sel)}` : ""} size="xl">
        {sel ? detail(sel) : null}
      </Dialog>
      {dialogs}
    </PosShell>
  );
}

export default function OrdersPage() {
  return <Suspense fallback={null}><OrdersScreen /></Suspense>;
}
