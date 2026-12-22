"use client";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RefreshCw, Printer, Ban, RotateCcw, Play, Pencil, Unlock, CheckCircle2, Plus, Search } from "lucide-react";
import { type LocalOrder } from "@/lib/db";
import { completeOrder, fetchReceipt, findLocalOrder, listLocalOrders, refreshOrdersFromServer, refundOrder, reopenOrder, resumeOrder, serverToLocal, storeServerOrder, voidOrder } from "@/lib/pos-actions";
import { isReceiptNumber, isTillSerial } from "@/lib/receipt-format";
import { defaultRefundMethod } from "@/lib/refund-method";
import { refundOffer } from "@/lib/refunds";
import { scannerConfig } from "@/lib/barcode";
import { useBarcodeScanner, playScanTone } from "@/components/pos/scanner";
import { isOnline } from "@/lib/sync";
import type { Order } from "@/lib/types";
import { businessDayFor } from "@/lib/business-day";
import { inView, OPEN_STATUSES, orderView, type OrderView } from "@/lib/order-views";
import { useStaffStore } from "@/store/staff";
import { useDeviceStore, usePosCan } from "@/store/device";
import { useCatalogStore } from "@/store/catalog";
import { useCustomerStore } from "@/store/customers";
import { useCartStore } from "@/store/cart";
import { useSyncStore } from "@/store/sync";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { Receipt } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { lineAmount } from "@/lib/pricing";
import { formatDateTime, formatTime } from "@/lib/dates";
import { cn, titleCase, uuid } from "@/lib/utils";
import { hasPrinter, orderSlipLines, paymentSlipLines, printJob, receiptLines, toastPrintFailed } from "@/lib/print";
import { reprintSlip } from "@/lib/order-slip";
import { clearUnprinted, unprintedFor } from "@/lib/held-slips";
import { PosShell } from "@/components/pos/shell";
import { SimpleHeader, SimplePill, statusBadge, typeBadgeClass, typeLabel } from "@/components/pos/simple-chrome";
import { settingBool } from "@/lib/pos-rules";
import { ReceiptDialog } from "@/components/pos/receipt-dialog";
import { ReasonDialog } from "@/components/pos/dialogs";
import { useApproval } from "@/components/approval";
import { Badge, Button, Dialog, Field, Input, MoneyInput, Select, Tabs, orderStatusVariant, orderTypeVariant, paymentStatusVariant } from "@/components/ui";
import { toast } from "@/store/toast";

const OPEN = OPEN_STATUSES;
const VOID_REASONS = ["Customer left", "Wrong order", "Duplicate", "Kitchen error", "Test order"];

/** A sale the server refused is not paid money of the business: it reads Rejected, never "Paid · Paid" beside it (QA K10). */
const rejected = (o: LocalOrder) => o.sync_status === "rejected";
/** The people whose accounts a bill was split on, each with what went on their account (from the till's own copy of the payments). */
function khataPayers(o: LocalOrder | null): { id: string; name: string; amount_minor: number }[] {
  if (!o) return [];
  const khata = new Set((useCatalogStore.getState().paymentMethods ?? []).filter((m) => m.kind === "khata").map((m) => m.code).concat("khata"));
  const out = new Map<string, { id: string; name: string; amount_minor: number }>();
  for (const p of o.payments) {
    if (!khata.has(p.method_code)) continue;
    const id = p.customer_id ?? o.customer_id;
    if (!id) continue;
    const name = p.customer_name ?? (id === o.customer_id ? o.customer_name ?? "Customer" : useCustomerStore.getState().byId.get(id)?.name ?? "Customer");
    const cur = out.get(id);
    out.set(id, { id, name, amount_minor: (cur?.amount_minor ?? 0) + p.amount_minor });
  }
  return [...out.values()];
}
const settledRow = (o: LocalOrder) => ["paid", "closed", "refunded"].includes(o.status) && !rejected(o);
/**
 * Whether an order is under the chosen state. The simple till's views (lib/order-views, linked from its Home) keep an
 * order completed unpaid out of Paid; the classic Paid tab lists every completed order, as it always has.
 */
const inTab = (o: LocalOrder, tab: OrderView, simple: boolean) => (!simple && tab === "paid" ? settledRow(o) : inView(o, tab));
/** The simple list's empty line for each state. */
const EMPTY_VIEW: Record<OrderView, string> = { open: "No open orders", preparing: "No orders being prepared", unpaid: "No unpaid orders", paid: "No paid orders", all: "Nothing here" };
/**
 * What an order is called here: its label, or, for one the server never numbered (a draft or a held order saved online
 * is "draft" there), its state and time, so held orders can be told apart (QA T13).
 */
const orderName = (o: Pick<LocalOrder, "label" | "status" | "created_at">) => (o.label && o.label !== "draft" ? o.label : `${o.status === "held" ? "Held" : "Draft"} ${formatTime(o.created_at)}`);
/** "3 items": the till's own lines when it holds them, else the count the server's order row carries ("?" was every server order). */
function itemsText(o: LocalOrder): string {
  const live = o.lines.filter((l) => l.status !== "cancelled").length;
  const n = live || o.item_count;
  return n == null ? "? items" : `${n} ${n === 1 ? "item" : "items"}`;
}
/** Open, sent, on the server and paid exactly its total: nothing is left to take, so it completes from here (QA T5). */
const finishable = (o: LocalOrder) => OPEN.includes(o.status) && !["draft", "held"].includes(o.status) && !o.local_only && !rejected(o) && o.paid_minor > 0 && o.paid_minor === o.total_minor;

function OrdersScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const branch = useDeviceStore((s) => s.branch);
  const can = usePosCan();
  const allMethods = useCatalogStore((s) => s.paymentMethods);
  const methods = useMemo(() => allMethods.filter((m) => !m.internal), [allMethods]);
  const currency = useCatalogStore((s) => s.catalog?.business.currency);
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  const businessName = useCatalogStore((s) => s.catalog?.business.name);
  const status = useSyncStore((s) => s.status);
  const load = useCartStore((s) => s.load);
  const { run, dialog } = useApproval();
  const today = businessDayFor(branch?.day_end_time);
  // Simple mode phase 6 (docs/simple-mode/screens/06-orders-and-add-items.html): orders from earlier days are reached
  // with the date filter; the server list for that day is pulled in and cached on the till like today's.
  const [day, setDay] = useState(today);
  const [typeF, setTypeF] = useState("all");
  const [cashierF, setCashierF] = useState("all");
  const [rows, setRows] = useState<LocalOrder[]>([]);
  // ?show= and ?waiter= come from the simple Home's quick actions and its Waiters screen.
  const [tab, setTab] = useState<OrderView>(() => orderView(params.get("show")));
  const [q, setQ] = useState("");
  // The waiter chips over the Open tab (docs/WAITER-ORDERS-PLAN-2026-12.md): the next round is added to the waiter's own order.
  const [waiter, setWaiter] = useState<string | null>(() => params.get("waiter"));
  const [sel, setSel] = useState<LocalOrder | null>(null);
  const [voidOpen, setVoidOpen] = useState(false);
  // id: one refund id per opening of the dialog, sent with every try (web-till#5).
  // customer_id: on a bill split on several accounts, whose account a khata refund goes back to.
  const [refund, setRefund] = useState<{ id: string; amount: number; method: string; reason: string; customer_id?: string } | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // Simple mode phase 6 (docs/simple-mode/screens/06-orders-and-add-items.html): list and detail on one screen.
  const simple = settingBool(settings ?? {}, "pos.simple_mode", false);
  // The local list cannot be read where IndexedDB is unavailable (some private windows): it stays as it was.
  const reload = useCallback(async () => { try { setRows(await listLocalOrders(day)); } catch {} }, [day]);
  // Review R31: whatever fails, the Refresh button stops spinning.
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await refreshOrdersFromServer(day); await reload(); } finally { setRefreshing(false); }
  }, [day, reload]);
  useEffect(() => { reload(); refresh(); }, [reload, refresh]);
  useEffect(() => { const t = setInterval(reload, 5000); return () => clearInterval(t); }, [reload]);

  /**
   * The receipt barcode scanned here or on the sell screen: a receipt number (yymmdd-BRANCH-serial), or the till serial
   * (T1-001) a receipt printed offline carries (QA T12). The order from the till's own list when it is today's, or
   * when the server cannot have it (not synced yet, or the till is offline), else from the server whatever day it
   * was, opened for a reprint, refund or reopen.
   */
  const openByReceipt = useCallback(async (code: string) => {
    const wanted = code.trim().toLowerCase();
    const serial = isTillSerial(code);
    const same = (o: LocalOrder) => [o.receipt_number, o.till_serial, o.label].some((v) => (v ?? "").toLowerCase() === wanted);
    const local = (await listLocalOrders(day).catch(() => [])).find(same) ?? (serial ? await findLocalOrder(code).catch(() => null) : null);
    const open = (o: LocalOrder) => { setTab("all"); setSel(o); };
    if (local && (local.business_day === day || local.local_only || !isOnline())) { open(local); return; }
    if (!isOnline()) { toast.error("Not on this till", `${code} is not in today's orders and the till is offline.`); return; }
    try {
      // A till serial names an order of any day (the counter never restarts), and the server keeps it as till_serial.
      const page = await api<{ data: Order[] }>("/orders", { auth: "pos", query: serial ? { q: code.trim(), all_days: true } : { q: code.trim() } });
      // Only the exact code: GET /orders?q= also matches customers and labels, and a scan must never open someone else's order.
      const found = page.data.find((o) => ((serial ? o.till_serial : o.receipt_number) ?? "").toLowerCase() === wanted);
      if (!found) { if (local) open(local); else toast.error("No such receipt", `No order has the receipt number ${code}.`); return; }
      // The search answers with summary rows, which carry no lines: the full order is what the dialog, a refund or a
      // reopen need (review R2). Should that call fail, the summary is stored and the lines already cached are kept.
      const full = await api<Order>(`/orders/${found.id}`, { auth: "pos" }).catch(() => found);
      setTab("all");
      setSel(await storeServerOrder(full).catch(() => serverToLocal(full)));
    } catch (e) { toast.error("Could not look up the receipt", errorMessage(e)); }
  }, [day]);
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
  const filtered = rows.filter((o) => inTab(o, tab, simple)).filter((o) => !waiter || (!simple && tab !== "open") || o.waiter_id === waiter)
    .filter((o) => typeF === "all" || o.order_type === typeF).filter((o) => cashierF === "all" || (o.cashier_name ?? "") === cashierF)
    .filter((o) => !q || o.label.toLowerCase().includes(q.toLowerCase()) || (o.till_serial ?? "").toLowerCase().includes(q.toLowerCase()) || (o.customer_name ?? "").toLowerCase().includes(q.toLowerCase()) || (o.table_code ?? "").toLowerCase().includes(q.toLowerCase()) || (o.waiter_name ?? "").toLowerCase().includes(q.toLowerCase()));
  // ?focus=<id>: the confirmation page's "View order" lands on that order, whichever tab it lives under.
  const focus = params.get("focus");
  useEffect(() => {
    if (!focus || !rows.length) return;
    const o = rows.find((x) => x.id === focus);
    if (o) { setTab(OPEN.includes(o.status) ? "open" : "all"); setSel(o); router.replace("/pos/orders"); }
  }, [focus, rows, router]);
  // Simple mode: the newest order starts selected, as the screen design shows (a list is never beside an empty pane).
  useEffect(() => { if (simple && !sel && !focus && filtered.length) setSel(filtered[0]); }, [simple, sel, focus, filtered]);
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
  // A paid order the server rejected (day locked, product archived) is not money the business has: it stays listed
  // under All, flagged, but is neither counted nor shown under Paid.
  const paidTotal = rows.filter((o) => ["paid", "closed"].includes(o.status) && !rejected(o)).reduce((s, o) => s + o.total_minor, 0);
  // A paid order's money, or what an open (reopened) order was paid above its total: the server completes it only once
  // that is back. Nothing for a sale the server refused: it has no money of it to give back.
  const refundable = sel && !rejected(sel) ? refundOffer(sel) : null;

  const doVoid = async (reason: string) => {
    if (!sel) return;
    setBusy(true);
    try { const r = await run((pin) => voidOrder(sel.id, reason, pin), `Void ${orderName(sel)}`); toast.success(r.offline ? "Voided on till; syncs later" : "Order voided"); setVoidOpen(false); setSel(null); reload(); }
    catch (e) { toast.error("Could not void", errorMessage(e)); }
    finally { setBusy(false); }
  };
  // Shown to every role (QA T11): the server asks for a manager's PIN when the role cannot refund, and the dialog takes it.
  const doRefund = async () => {
    if (!sel || !refund) return;
    setBusy(true);
    try {
      const r = await run((pin) => refundOrder(sel.id, refund.amount, refund.method, refund.reason, pin, refund.id, methods.find((m) => m.code === refund.method)?.kind === "khata" ? refund.customer_id : undefined), `Refund ${formatMoney(refund.amount, currency)} of ${orderName(sel)}`);
      toast.success("Refund recorded");
      setRefund(null);
      // The excess of an open order went back: it is paid in full now, and Complete is offered right here (QA T5).
      setSel(refundable?.excess && finishable(r.local) ? r.local : null);
      reload();
    } catch (e) { toast.error("Could not refund", errorMessage(e)); }
    finally { setBusy(false); }
  };
  /** An open order paid in full: completed here, its receipt shown for printing (QA T5). */
  const doComplete = async (o: LocalOrder) => {
    setBusy(true);
    try {
      const r = await completeOrder(o.id);
      toast.success(`${orderName(r.local)} completed`);
      setSel(null);
      // Simple mode: the payment slip prints by itself on completion (07-slips.html, slip 3).
      if (simple && hasPrinter(settings)) void printJob({ role: "receipt", lines: paymentSlipLines(r.receipt, { settings }) }, { settings }).then((res) => { if (!res.ok) toastPrintFailed("Could not print the payment slip", res); });
      setReceipt(r.receipt);
      reload();
    } catch (e) { toast.error("Could not complete", errorMessage(e)); }
    finally { setBusy(false); }
  };
  // SPEC reopen flow (REOPEN_ORDER): the server reopens the order, then the sell screen loads it in edit mode with the
  // reopened flags (loadOrderForEdit reads them from the server), so the catalog discounts attach as for any edit. A
  // role without REOPEN_ORDER is asked for a manager's PIN (QA T11).
  const doReopen = async (o: LocalOrder) => {
    if (status === "offline") { toast.error("Needs the internet", "Reopening an order is never queued."); return; }
    setBusy(true);
    try {
      const c = await run((pin) => reopenOrder(o.id, pin), `Reopen ${orderName(o)}`);
      toast.info(`${c.label} reopened`, "Make the changes, save them, then take payment to complete it again.");
      setSel(null);
      router.push(`/pos?order=${o.id}`);
    } catch (e) { if (!(e instanceof ApiError && e.code === "approval.cancelled")) toast.error("Could not reopen", errorMessage(e)); }
    finally { setBusy(false); }
  };
  const openInSell = async (o: LocalOrder, resume = false) => {
    try {
      const c = resume ? await resumeOrder(o.id) : null;
      if (c) load(c); else router.push(`/pos?order=${o.id}`);
      if (c) router.push("/pos");
    } catch (e) { toast.error("Could not open", errorMessage(e)); }
  };
  const print = async (o: LocalOrder, reprint: boolean) => {
    try {
      const r = await run((pin) => fetchReceipt(o.id, reprint).then((x) => { void pin; return x; }), "Reprint receipt");
      setReceipt(r);
      // With the desktop app or a print server the duplicate goes straight to the printer; in a plain browser the dialog's Print button is the way.
      if (hasPrinter(settings)) {
        const res = await printJob({ role: "receipt", lines: receiptLines(r, { settings }) }, { settings });
        if (!res.ok) toastPrintFailed("Could not print", res);
      }
    } catch (e) { toast.error("No receipt", errorMessage(e)); }
  };

  // ---- Simple mode (06-orders-and-add-items.html): the order list on the left, the order itself on the right ----
  const activeLines = (o: LocalOrder) => o.lines.filter((l) => l.status !== "cancelled");
  /** The first kitchen batch's time: every line sent noticeably later is an add-on (the orange rows and badge). */
  const firstSentAt = (o: LocalOrder) => activeLines(o).map((l) => l.sent_at).filter((x): x is string => !!x).sort()[0] ?? null;
  const isAddon = (o: LocalOrder, l: (typeof o.lines)[number]) => { const f = firstSentAt(o); return !!(f && l.sent_at && new Date(l.sent_at).getTime() - new Date(f).getTime() > 60_000); };
  /** Print slip again: the add-on slip when the order has add-ons (the latest round), else the whole order slip. */
  const printSlipFor = async (o: LocalOrder) => {
    const lines = activeLines(o);
    const addons = lines.filter((l) => isAddon(o, l));
    const head = { label: o.label && o.label !== "draft" ? o.label : null, order_type: o.order_type, table_code: o.table_code, waiter_name: o.waiter_name, cashier_name: o.cashier_name, guest_name: o.guest_name, customer_name: o.customer_name };
    const items = addons.length ? addons : lines;
    // What saves sent to the kitchen with no slip (held-slips) is on this slip too, and the till's next slip of the
    // order leaves it out: printed here and again at Pay, the kitchen made it twice. A line that replaced one the
    // kitchen has on paper says so, as the slip that failed would have (review of 22 Dec 2026).
    const slip = reprintSlip(lines, unprintedFor(o.id), items);
    if (!slip.length) {
      clearUnprinted(o.id);
      toast.info("Nothing new for the kitchen", "The kitchen has these items on paper already.");
      return;
    }
    const changed = slip.some((it) => it.instead?.length);
    const r = await printJob({ role: "kitchen", lines: orderSlipLines(head, slip, { settings, businessName, addon: addons.length > 0 || changed, totalItems: lines.reduce((s2, l) => s2 + l.quantity, 0) }) }, { settings });
    if (r.ok) clearUnprinted(o.id);
    else toastPrintFailed("Could not print the slip", r);
  };
  /** The Order history cards: placed with its first items, then each add-on round, from the lines' own times. */
  const history = (o: LocalOrder): { at: string; text: string; addon: boolean }[] => {
    const lines = activeLines(o);
    // No lines cached on this till (freshly paired, order from another device): fall back to the server's count, like the list row.
    const first = lines.length ? lines.filter((l) => !isAddon(o, l)).reduce((s2, l) => s2 + l.quantity, 0) : o.item_count;
    const events = [{ at: o.client_created_at ?? o.created_at, text: first == null ? "Order placed." : `Order placed with ${first} item${first === 1 ? "" : "s"}.`, addon: false }];
    const rounds = new Map<string, number>();
    for (const l of lines) if (isAddon(o, l) && l.sent_at) { const k = formatTime(l.sent_at); rounds.set(k, (rounds.get(k) ?? 0) + l.quantity); }
    for (const [at, n] of rounds) events.push({ at, text: `${n} item${n === 1 ? "" : "s"} added. Add-on slip printed.`, addon: true });
    return events;
  };
  const payBadge = (o: LocalOrder) => rejected(o) ? { label: "Rejected", cls: "bg-red-100 text-red-800" }
    : o.payment_status === "paid" ? { label: "Paid", cls: "bg-green-100 text-green-800" }
    : o.payment_status === "partial" ? { label: "Part paid", cls: "bg-amber-100 text-amber-800" }
    : o.payment_status === "refunded" ? { label: "Refunded", cls: "bg-rose-100 text-rose-800" }
    : { label: "Unpaid", cls: "bg-amber-100 text-amber-800" };
  const openCount = rows.filter((o) => OPEN.includes(o.status)).length;
  const typeChip = (v: string, label: string, cls: string) => (
    <button key={v} type="button" aria-pressed={typeF === v} onClick={() => setTypeF(v)}
      className={cn("min-h-11 rounded-full px-3 text-[13px] font-semibold transition", cls, typeF === v ? "ring-2 ring-pos-bar ring-offset-1" : "")}>{label}</button>
  );
  const filterBtn = "min-h-11 rounded-[10px] border border-border-strong bg-high px-2.5 text-[13px] font-semibold text-fg";
  const actBtn = "flex min-h-12 items-center gap-1.5 rounded-xl px-4 text-sm font-bold transition hover:brightness-95 disabled:opacity-40";
  if (simple) {
    const selLines = sel ? activeLines(sel) : [];
    const pb = sel ? payBadge(sel) : null;
    const sb = sel ? (rejected(sel) ? { label: "Rejected", className: "bg-red-100 text-red-800" } : statusBadge(sel.status, sel.payment_status)) : null;
    return (
      <div className="flex h-dvh flex-col bg-page text-fg">
        <SimpleHeader back="/pos/home" backLabel="Home" title="Orders" subtitle={`${day === today ? "Today" : day} · ${openCount} open order${openCount === 1 ? "" : "s"}`}
          right={<>
            <Button variant="secondary" size="sm" className="bg-white/15 text-white hover:bg-white/25" onClick={refresh} loading={refreshing} disabled={status === "offline"}><RefreshCw className="h-4 w-4" /></Button>
            <button type="button" onClick={() => router.push("/pos")} className="flex min-h-11 items-center rounded-xl bg-cta px-4.5 text-sm font-bold text-white hover:brightness-110">New order</button>
          </>} />
        <div className="flex min-h-0 flex-1 flex-wrap items-start gap-4 overflow-y-auto p-5 lg:flex-nowrap lg:items-stretch lg:overflow-hidden">
          <nav aria-label="Order list" className="flex w-full max-w-[380px] flex-[1_1_340px] flex-col gap-2.5 lg:min-h-0">
            <div className="flex flex-col gap-2.5">
            <label className="flex min-h-[46px] items-center gap-2 rounded-xl border border-border-strong bg-high px-3 text-fg-secondary">
              <Search className="h-4.5 w-4.5" />
              <span className="text-[13px] font-semibold text-fg">Search</span>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Token, table, name or item" className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none" />
            </label>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" aria-pressed={typeF === "all"} onClick={() => setTypeF("all")} className={cn("min-h-11 rounded-full px-3 text-[13px] font-bold", typeF === "all" ? "bg-pos-bar text-white" : "border border-border-strong bg-high text-fg")}>All</button>
              {typeChip("walk_in", "Walk-in", "bg-orange-100 text-orange-800")}
              {typeChip("dine_in", "Dine-in", "bg-blue-100 text-blue-800")}
              {typeChip("takeaway", "Takeaway", "bg-violet-100 text-violet-800")}
              {typeChip("delivery", "Delivery", "bg-teal-100 text-teal-800")}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value || today)} aria-label="Business day" className={cn(filterBtn, "flex-[1_1_120px]")} />
              <select value={tab} onChange={(e) => setTab(e.target.value as typeof tab)} aria-label="Order state" className={cn(filterBtn, "flex-[1_1_90px]")}>
                <option value="open">Open</option><option value="preparing">Preparing</option><option value="unpaid">Unpaid</option><option value="paid">Paid</option><option value="all">All</option>
              </select>
              <select value={cashierF} onChange={(e) => setCashierF(e.target.value)} aria-label="Cashier" className={cn(filterBtn, "flex-[1_1_90px]")}>
                <option value="all">All cashiers</option>
                {cashiers.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select value={waiter ?? ""} onChange={(e) => setWaiter(e.target.value || null)} aria-label="Waiter" className={cn(filterBtn, "flex-[1_1_90px]")}>
                <option value="">All waiters</option>
                {waiters.map((w) => <option key={w.id} value={w.id}>{w.name} · {w.count}</option>)}
              </select>
            </div>
            </div>
            <div data-testid="order-list-scroll" className="scrollbar-visible flex flex-col gap-2.5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
            {filtered.map((o) => {
              const b = rejected(o) ? { label: "Rejected", className: "bg-red-100 text-red-800" } : statusBadge(o.status, o.payment_status);
              const current = sel?.id === o.id;
              return (
                <button key={o.id} type="button" aria-current={current} onClick={() => setSel(o)}
                  className={cn("flex flex-col gap-1.5 rounded-2xl p-3 text-left transition", current ? "border-2 border-pos-bar bg-primary-soft" : "border border-border bg-high hover:border-border-strong")}>
                  <span className="flex items-center gap-2">
                    <span className="text-lg font-bold">{orderName(o)}</span>
                    <SimplePill className={cn("px-2 py-0.5 text-xs", typeBadgeClass(o.order_type))}>{typeLabel(o.order_type)}</SimplePill>
                    <span className="ml-auto text-base font-bold tabular">{formatMoney(o.total_minor, currency)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[13px] text-fg-secondary">{[o.table_code ? `Table ${o.table_code}` : itemsText(o), o.waiter_name ?? o.customer_name ?? o.guest_name].filter(Boolean).join(" · ")}</span>
                    <SimplePill className={cn("ml-auto shrink-0 px-2 py-0.5 text-xs", b.className)}>{b.label}</SimplePill>
                  </span>
                </button>
              );
            })}
            {!filtered.length ? <div className="rounded-2xl border border-border bg-high py-12 text-center text-fg-muted">{EMPTY_VIEW[tab]}</div> : null}
            </div>
          </nav>
          <main className="scrollbar-visible flex min-w-0 flex-[999_1_560px] flex-col gap-4 rounded-[20px] border border-border bg-high p-5 lg:min-h-0 lg:overflow-y-auto">
            {!sel ? <div className="py-24 text-center text-fg-muted">Pick an order on the left.</div> : <>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-[28px] font-bold">{orderName(sel)}</h2>
                <SimplePill className={typeBadgeClass(sel.order_type)}>{typeLabel(sel.order_type)}</SimplePill>
                {sb ? <SimplePill className={sb.className}>{sb.label}</SimplePill> : null}
                {sel.local_only ? <SimplePill className="bg-amber-100 text-amber-800">Not synced</SimplePill> : null}
                <span className="ml-auto text-sm text-fg-secondary">Placed {formatDateTime(sel.client_created_at ?? sel.created_at)}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {sel.status === "held" ? <button type="button" onClick={() => openInSell(sel, true)} className={cn(actBtn, "bg-cta text-white")}><Play className="h-4.5 w-4.5" /> Recall</button>
                  : OPEN.includes(sel.status) ? <button type="button" onClick={() => openInSell(sel)} className={cn(actBtn, "bg-cta text-white")}><Plus className="h-4.5 w-4.5" /> Add items</button> : null}
                {selLines.length ? <button type="button" onClick={() => printSlipFor(sel)} className={cn(actBtn, "bg-teal-100 text-teal-800")}>{selLines.some((l) => isAddon(sel, l)) ? "Print add-on slip" : "Print order slip"}</button> : null}
                {["paid", "closed", "refunded"].includes(sel.status) && !sel.local_only && !rejected(sel) ? <button type="button" onClick={() => print(sel, true)} className={cn(actBtn, "bg-blue-100 text-blue-800")}><Printer className="h-4.5 w-4.5" /> Print bill</button> : null}
                {OPEN.includes(sel.status) && !["draft"].includes(sel.status) && sel.paid_minor < sel.total_minor && !rejected(sel) ? <button type="button" onClick={() => router.push(`/pos?order=${sel.id}&pay=1`)} className={cn(actBtn, "bg-pos-bar text-white")}>Take payment</button> : null}
                {finishable(sel) ? <button type="button" disabled={busy} onClick={() => doComplete(sel)} className={cn(actBtn, "bg-green-100 text-green-800")}><CheckCircle2 className="h-4.5 w-4.5" /> Complete and print slip</button> : null}
                {refundable ? <button type="button" onClick={() => setRefund({ id: uuid(), amount: refundable.amount_minor, method: defaultRefundMethod(sel.payment_method_summary, methods, sel.payments), reason: "" })} className={cn(actBtn, "border border-border-strong bg-high font-semibold")}><RotateCcw className="h-4.5 w-4.5" /> {refundable.excess ? "Refund overpaid" : "Refund"}</button> : null}
                {["paid", "closed"].includes(sel.status) && !sel.local_only && !rejected(sel) ? <button type="button" disabled={busy} onClick={() => doReopen(sel)} className={cn(actBtn, "border border-border-strong bg-high font-semibold")}><Unlock className="h-4.5 w-4.5" /> Reopen</button> : null}
                {OPEN.includes(sel.status) ? <button type="button" onClick={() => setVoidOpen(true)} className={cn(actBtn, "border border-danger/40 bg-high font-semibold text-danger-ink")}><Ban className="h-4.5 w-4.5" /> Void</button> : null}
              </div>
              <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                <div className="rounded-[14px] bg-page px-3.5 py-3"><div className="text-xs text-fg-secondary">Cashier</div><div className="truncate text-[15px] font-bold">{sel.cashier_name ?? "—"}</div></div>
                <div className="rounded-[14px] bg-page px-3.5 py-3"><div className="text-xs text-fg-secondary">Waiter</div><div className="truncate text-[15px] font-bold">{sel.waiter_name ?? "—"}</div></div>
                {pb ? <div className={cn("rounded-[14px] px-3.5 py-3", pb.cls)}><div className="text-xs opacity-80">Payment</div><div className="truncate text-[15px] font-bold">{pb.label}</div></div> : null}
                <div className="rounded-[14px] bg-pos-bar px-3.5 py-3 text-white"><div className="text-xs text-white/70">Total</div><div className="text-[15px] font-bold tabular">{formatMoney(sel.total_minor, currency)}</div></div>
              </div>
              <section className="flex flex-col gap-2">
                <h3 className="text-[17px] font-bold">Order items</h3>
                {selLines.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px] border-separate border-spacing-0">
                      <thead><tr>
                        <th className="w-[44%] border-b border-border px-2 py-2 text-left text-xs font-semibold text-fg-secondary">Item</th>
                        <th className="w-[10%] border-b border-border px-2 py-2 text-center text-xs font-semibold text-fg-secondary">Qty</th>
                        <th className="w-[26%] border-b border-border px-2 py-2 text-left text-xs font-semibold text-fg-secondary">Added</th>
                        <th className="w-[20%] border-b border-border px-2 py-2 text-right text-xs font-semibold text-fg-secondary">Amount</th>
                      </tr></thead>
                      <tbody>
                        {selLines.map((l, i) => {
                          const addon = isAddon(sel, l);
                          const cell = cn("border-b border-border/60 px-2 py-3", addon && "bg-cta-soft");
                          return (
                            <tr key={i}>
                              <td className={cn(cell, "text-[15px] font-semibold")}>{l.name}{l.modifiers.length ? <span className="block text-xs font-normal text-fg-secondary">{l.modifiers.map((m) => m.name).join(", ")}</span> : null}{l.notes ? <span className="block text-xs font-normal italic text-fg-secondary">{l.notes}</span> : null}</td>
                              <td className={cn(cell, "text-center text-[15px] tabular")}>{l.quantity}</td>
                              <td className={cn(cell, "text-sm text-fg-secondary")}><span className="flex items-center gap-2">{formatTime(l.sent_at ?? sel.client_created_at ?? sel.created_at)}{addon ? <span className="rounded-full bg-cta px-2 py-0.5 text-xs font-bold text-white">Add-on</span> : null}</span></td>
                              <td className={cn(cell, "text-right text-[15px] font-semibold tabular")}>{formatMoney(lineAmount(l), currency)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot><tr>
                        <td className="px-2 pb-1 pt-3 text-[17px] font-bold">Total</td><td /><td className="px-2 pb-1 pt-3 text-right text-sm text-fg-secondary">{sel.paid_minor ? `Paid ${formatMoney(sel.paid_minor, currency)}` : ""}</td>
                        <td className="px-2 pb-1 pt-3 text-right text-[22px] font-bold tabular">{formatMoney(sel.total_minor, currency)}</td>
                      </tr></tfoot>
                    </table>
                  </div>
                ) : <p className="text-sm text-fg-muted">Line details not cached on this till.</p>}
              </section>
              <section className="flex flex-col gap-2">
                <h3 className="text-[17px] font-bold">Order history</h3>
                <div className="flex flex-wrap gap-2.5">
                  {history(sel).map((e, i) => (
                    <div key={i} className={cn("flex min-w-60 flex-1 flex-col gap-0.5 rounded-[14px] px-3.5 py-3", e.addon ? "bg-cta-soft" : "bg-page")}>
                      <span className={cn("text-[13px] font-bold", e.addon ? "text-cta-ink" : "text-primary-ink")}>{e.addon ? e.at : formatTime(e.at)}</span>
                      <span className="text-sm leading-relaxed">{e.text}</span>
                    </div>
                  ))}
                  {sel.void_reason ? <div className="flex min-w-60 flex-1 flex-col gap-0.5 rounded-[14px] bg-danger-soft px-3.5 py-3"><span className="text-[13px] font-bold text-danger-ink">Voided</span><span className="text-sm leading-relaxed">{sel.void_reason}</span></div> : null}
                </div>
              </section>
            </>}
          </main>
        </div>
        <ReasonDialog open={voidOpen} onClose={() => setVoidOpen(false)} onConfirm={doVoid} title={`Void ${sel ? orderName(sel) : ""}`} description="Reason is required. A manager PIN is asked for if your role cannot void." confirmLabel="Void order" loading={busy} presets={VOID_REASONS} />
        <Dialog open={!!refund} onClose={() => setRefund(null)} title={`Refund ${sel ? orderName(sel) : ""}`} description={refundable?.excess ? "What was paid above the new total goes back first; then Complete closes the order. A manager PIN is asked for if your role cannot refund." : "A manager PIN is asked for if your role cannot refund. Logged with both names."} size="sm" footer={<><Button variant="secondary" onClick={() => setRefund(null)}>Cancel</Button><Button variant="destructive" loading={busy} disabled={!refund?.reason.trim() || !refund?.amount} onClick={doRefund}>Refund {formatMoney(refund?.amount, currency)}</Button></>}>
          {refund ? <div className="space-y-3">
            <Field label="Amount"><MoneyInput value={refund.amount} onChange={(v) => setRefund({ ...refund, amount: v })} className="h-12" /></Field>
            <Field label="Method"><Select value={refund.method} onChange={(e) => setRefund({ ...refund, method: e.target.value })} className="h-12">{methods.filter((m) => m.active).map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}</Select></Field>
            {methods.find((m) => m.code === refund.method)?.kind === "khata" && khataPayers(sel).length > 1 ? (
              <Field label="Credit to" hint="This bill was split on several accounts: whose account does it go back to?">
                <Select value={refund.customer_id ?? ""} onChange={(e) => setRefund({ ...refund, customer_id: e.target.value || undefined })} className="h-12">
                  <option value="">Choose…</option>
                  {khataPayers(sel).map((p) => <option key={p.id} value={p.id}>{p.name} · {formatMoney(p.amount_minor, currency)} on account</option>)}
                </Select>
              </Field>
            ) : null}
            <Field label="Reason"><Input value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} className="h-12" /></Field>
          </div> : null}
        </Dialog>
        <ReceiptDialog receipt={receipt} onClose={() => setReceipt(null)} />
        {dialog}
      </div>
    );
  }
  return (
    <PosShell title={`Orders · ${day}${day !== today ? " (earlier day)" : ""}`}>
      <div className="flex h-full flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b bg-card p-2">
          <Tabs size="lg" value={tab} onChange={setTab} items={[{ value: "open", label: `Open · ${formatMoney(openTotal, currency)}`, count: rows.filter((o) => OPEN.includes(o.status)).length }, { value: "paid", label: `Paid · ${formatMoney(paidTotal, currency)}`, count: rows.filter(settledRow).length }, { value: "all", label: "All", count: rows.length }]} />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search serial, table, customer, waiter" className="h-11 w-64" />
          <Input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value || today)} aria-label="Business day" className="h-11 w-auto" />
          {day !== today ? <Button variant="secondary" size="sm" onClick={() => setDay(today)}>Today</Button> : null}
          <Select value={typeF} onChange={(e) => setTypeF(e.target.value)} aria-label="Order type" className="h-11 w-auto">
            <option value="all">All types</option><option value="dine_in">Dine-in</option><option value="takeaway">Takeaway</option><option value="delivery">Delivery</option><option value="walk_in">Walk-in</option>
          </Select>
          {cashiers.length > 1 ? (
            <Select value={cashierF} onChange={(e) => setCashierF(e.target.value)} aria-label="Cashier" className="h-11 w-auto">
              <option value="all">All cashiers</option>
              {cashiers.map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          ) : null}
          <div className="flex-1" />
          <Button variant="secondary" size="lg" onClick={refresh} loading={refreshing} disabled={status === "offline"}><RefreshCw className="h-4 w-4" /> Refresh</Button>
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
                  <Badge variant={rejected(o) ? "danger" : orderStatusVariant(o.status)}>{rejected(o) ? "Rejected" : titleCase(o.status)}</Badge>
                </div>
                <div className="mt-1 flex flex-wrap gap-1 text-xs"><Badge variant={orderTypeVariant(o.order_type)}>{titleCase(o.order_type)}</Badge>{rejected(o) ? <><Badge variant="danger" title={o.sync_error ?? undefined}>{o.sync_error ?? "The server refused it"}</Badge>{o.paid_minor > 0 ? <Badge variant="warning">Paid on this till only</Badge> : null}</> : <Badge variant={paymentStatusVariant(o.payment_status)}>{titleCase(o.payment_status)}</Badge>}{!rejected(o) && o.local_only ? <Badge variant="warning">not synced</Badge> : null}{o.table_code ? <Badge>Table {o.table_code}</Badge> : null}{o.waiter_name ? <Badge variant="outline" title="Waiter">{o.waiter_name}</Badge> : null}</div>
                <div className="mt-1 truncate text-sm text-fg-secondary">{o.customer_name ?? o.guest_name ?? "Walk-in"} · {itemsText(o)} · {formatTime(o.created_at)}</div>
                <div className="mt-auto pt-1 text-right text-lg font-semibold tabular">{formatMoney(o.total_minor, currency)}</div>
              </div>
            </button>
          ))}
          {!filtered.length ? <div className="col-span-full py-16 text-center text-fg-muted">{tab === "open" ? "No open orders" : "Nothing here"}</div> : null}
        </div>
      </div>
      <Dialog open={!!sel && !voidOpen && !refund} onClose={() => setSel(null)} title={sel ? `Order ${orderName(sel)}` : ""} description={sel ? `${rejected(sel) ? "Rejected" : titleCase(sel.status)} · ${titleCase(sel.order_type)} · ${formatTime(sel.created_at)}${sel.void_reason ? ` · ${sel.void_reason}` : ""}${rejected(sel) ? ` · The server refused it: ${sel.sync_error ?? "no reason given"}. See Attention.` : ""}` : undefined} size="md"
        footer={sel ? <>
          {OPEN.includes(sel.status) ? <Button variant="destructive" onClick={() => setVoidOpen(true)}><Ban className="h-4 w-4" /> Void</Button> : null}
          {/* Refund and Reopen show to every role (QA T11): one without the permission is asked for a manager's PIN. */}
          {refundable ? <Button variant="secondary" onClick={() => setRefund({ id: uuid(), amount: refundable.amount_minor, method: defaultRefundMethod(sel.payment_method_summary, methods, sel.payments), reason: "" })}><RotateCcw className="h-4 w-4" /> {refundable.excess ? "Refund overpaid" : "Refund"}</Button> : null}
          {finishable(sel) ? <Button onClick={() => doComplete(sel)} loading={busy} title="Paid in full: close the order"><CheckCircle2 className="h-4 w-4" /> Complete</Button> : null}
          {["paid", "closed"].includes(sel.status) && !sel.local_only && !rejected(sel) ? <Button variant="secondary" onClick={() => doReopen(sel)} loading={busy} title={can("REOPEN_ORDER") ? "Reopen this completed order for editing" : "Reopen this completed order for editing: a manager's PIN approves it"}><Unlock className="h-4 w-4" /> Reopen</Button> : null}
          {["paid", "closed", "refunded"].includes(sel.status) ? <Button variant="secondary" onClick={() => print(sel, true)}><Printer className="h-4 w-4" /> Reprint</Button> : null}
          {sel.status === "held" ? <Button onClick={() => openInSell(sel, true)}><Play className="h-4 w-4" /> Recall</Button> : OPEN.includes(sel.status) ? <Button onClick={() => openInSell(sel)}><Pencil className="h-4 w-4" /> Add items</Button> : null}
        </> : undefined}>
        {sel ? (
          <ul className="divide-y text-base">
            {sel.lines.length ? sel.lines.map((l, i) => <li key={i} className={cn("flex justify-between py-2", l.status === "cancelled" && "line-through opacity-50")}><span>{l.quantity} × {l.name}{l.modifiers.length ? <span className="block text-xs text-fg-secondary">{l.modifiers.map((m) => m.name).join(", ")}</span> : null}{l.notes ? <span className="block text-xs italic text-fg-secondary">{l.notes}</span> : null}</span><span className="tabular">{formatMoney(lineAmount(l), currency)}</span></li>) : <li className="py-4 text-sm text-fg-muted">Line details not cached on this till.</li>}
            <li className="flex justify-between py-2 font-semibold"><span>Total</span><span className="tabular">{formatMoney(sel.total_minor, currency)}</span></li>
            {sel.paid_minor ? <li className="flex justify-between py-1 text-sm text-fg-secondary"><span>Paid</span><span className="tabular">{formatMoney(sel.paid_minor, currency)}</span></li> : null}
          </ul>
        ) : null}
      </Dialog>
      <ReasonDialog open={voidOpen} onClose={() => setVoidOpen(false)} onConfirm={doVoid} title={`Void ${sel ? orderName(sel) : ""}`} description="Reason is required. A manager PIN is asked for if your role cannot void." confirmLabel="Void order" loading={busy} presets={VOID_REASONS} />
      <Dialog open={!!refund} onClose={() => setRefund(null)} title={`Refund ${sel ? orderName(sel) : ""}`} description={refundable?.excess ? "What was paid above the new total goes back first; then Complete closes the order. A manager PIN is asked for if your role cannot refund." : "A manager PIN is asked for if your role cannot refund. Logged with both names."} size="sm" footer={<><Button variant="secondary" onClick={() => setRefund(null)}>Cancel</Button><Button variant="destructive" loading={busy} disabled={!refund?.reason.trim() || !refund?.amount} onClick={doRefund}>Refund {formatMoney(refund?.amount, currency)}</Button></>}>
        {refund ? <div className="space-y-3">
          <Field label="Amount"><MoneyInput value={refund.amount} onChange={(v) => setRefund({ ...refund, amount: v })} className="h-12" /></Field>
          <Field label="Method"><Select value={refund.method} onChange={(e) => setRefund({ ...refund, method: e.target.value })} className="h-12">{methods.filter((m) => m.active).map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}</Select></Field>
          {methods.find((m) => m.code === refund.method)?.kind === "khata" && khataPayers(sel).length > 1 ? (
            <Field label="Credit to" hint="This bill was split on several accounts: whose account does it go back to?">
              <Select value={refund.customer_id ?? ""} onChange={(e) => setRefund({ ...refund, customer_id: e.target.value || undefined })} className="h-12">
                <option value="">Choose…</option>
                {khataPayers(sel).map((p) => <option key={p.id} value={p.id}>{p.name} · {formatMoney(p.amount_minor, currency)} on account</option>)}
              </Select>
            </Field>
          ) : null}
          <Field label="Reason"><Input value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} className="h-12" /></Field>
        </div> : null}
      </Dialog>
      <ReceiptDialog receipt={receipt} onClose={() => setReceipt(null)} />
      {dialog}
    </PosShell>
  );
}

export default function OrdersPage() {
  return <Suspense fallback={null}><OrdersScreen /></Suspense>;
}
