"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Armchair, BarChart3, Calculator as CalculatorIcon, ChefHat, CircleCheck, FileText, Fingerprint, Globe, HandCoins, LayoutGrid, ListOrdered, Megaphone, QrCode, Receipt, RefreshCw, Settings as SettingsIcon, ShoppingCart, Truck, UserRound, Users, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { type LocalOrder } from "@/lib/db";
import { listLocalOrders, refreshOrdersFromServer } from "@/lib/pos-actions";
import { ageThresholds, amountDue, carriedOver, carriedOverLabel, isPaidUp, isPreparing, OPEN_STATUSES, orderAge, owesMoney } from "@/lib/order-views";
import { businessDayFor } from "@/lib/business-day";
import { settingBool } from "@/lib/pos-rules";
import { useDeviceStore, usePosCan } from "@/store/device";
import { useCatalogStore } from "@/store/catalog";
import { formatMoney } from "@/lib/money";
import { tillKey, useKeyName } from "@/lib/till-keys";
import { cn } from "@/lib/utils";
import { Calculator } from "@/components/pos/home-tools";
import { DailySales } from "@/components/pos/daily-sales";
import { PinUnlock, type PinArea } from "@/components/pos/pin-unlock";
import { guardItemFor, pageAllows } from "@/components/admin/nav";
import { TILL_AREAS } from "@/components/pos/till-frame";
import { useAuthStore, type TillArea } from "@/store/auth";
import { Dialog } from "@/components/ui";
import { HomeTopBar } from "@/components/pos/home-top-bar";
import { SimplePill, TillBottomBar, TillEmpty, statusBadge, typeBadgeClass, typeLabel } from "@/components/pos/simple-chrome";

// Simple mode Home (docs/FLOWS.md/01-home.html): after the PIN the cashier lands here. One big New Order
// tile (F1), the day's active orders as a table, and the quick actions. Off-switch or classic mode: /pos.
//
// Changed at the owner's request, 22 Dec 2026: the table shows five orders and scrolls for the rest; the quick actions
// lead with the order states a cashier checks all day (Preparing, Unpaid, Paid, by waiter), each with its count.
// Reports and More (the admin panel) left the till; Expenses became "Shift & cash", the till's only way to its shift
// (pay-outs, cash count, closing).
//
// 31 Dec 2026, the approved design (EASALPHA_POS_SPEC 1.5 to 1.8): Expenses and Reports are back behind a PIN, More holds
// what is used less, and Daily sales opens from the top bar or F9.

const OPEN = OPEN_STATUSES;

type Tint = "teal" | "navy" | "orange";
const TINTS: Record<Tint, string> = { teal: "bg-teal-100 text-teal-800", navy: "bg-blue-100 text-blue-900", orange: "bg-orange-100 text-orange-800" };
const TINT_ORDER: Tint[] = ["teal", "navy", "orange"];
interface Tile { label: string; icon: LucideIcon; href?: string; perms?: string[]; /** Asks for a PIN, then opens the page (1.8). */ pin?: PinArea; /** An admin page on the cashier's own sign-in. */ area?: TillArea; tool?: "calc" }

/** The quick actions row (EASALPHA_POS_SPEC 1.5), in its order; a tile the role cannot use is left out. */
const ACTIONS: Tile[] = [
  { label: "Orders", href: "/pos/orders", icon: FileText },
  { label: "Kitchen display", href: "/kitchen", icon: ChefHat },
  // Both stay on for every cashier: the PIN may be a manager's.
  { label: "Expenses", icon: Receipt, pin: "expenses" },
  { label: "Reports", icon: BarChart3, pin: "reports" },
  { label: "Rider orders", href: "/pos/delivery", icon: Truck },
  { label: "QR orders", href: "/pos/qr?show=table", icon: QrCode },
  { label: "Web orders", href: "/pos/qr?show=web", icon: Globe },
  { label: "Marketing", href: "/pos/campaign", icon: Megaphone, perms: ["MARKETING", "MARKETING_CAMPAIGN", "settings.manage"] },
  { label: "Shift & cash", href: "/pos/shift", icon: Wallet },
];
/** The More panel (1.6). */
const MORE: Tile[] = [
  { label: "Customers", icon: UserRound, href: "/pos/customers", perms: ["customers.view", "customers.manage", "orders.create"] },
  // Everyone has their own keys, the theme and the backup there; the store's settings need settings.manage.
  { label: "Settings", icon: SettingsIcon, href: "/pos/settings" },
  { label: "Tables", icon: Armchair, href: "/pos?tables=1" },
  { label: "Waiters", icon: Users, href: "/pos/waiters" },
  { label: "Calculator", icon: CalculatorIcon, tool: "calc" },
  { label: "Attendance", icon: Fingerprint, area: "attendance" },
];

/** The order cell: its first item in bold, then where it sits (table and waiter, or the counter, or the road). */
function orderCell(o: LocalOrder): { title: string; context: string } {
  const names = o.lines.filter((l) => l.status !== "cancelled").map((l) => `${l.quantity > 1 ? `${l.quantity} × ` : ""}${l.name}`);
  // An order this till only knows from a server summary row carries a count but no lines.
  const counted = !names[0] && o.item_count ? `${o.item_count} ${o.item_count === 1 ? "item" : "items"}` : null;
  const title = names[0] ? names[0] + (names.length > 1 ? ` +${names.length - 1}` : "") : counted ?? "No items yet";
  const parts = [o.table_code ? `Table ${o.table_code}` : null, o.waiter_name, o.customer_name].filter(Boolean) as string[];
  const fallback = o.order_type === "takeaway" ? "Counter pickup" : o.order_type === "delivery" ? "Delivery" : typeLabel(o.order_type);
  return { title, context: parts.join(" · ") || fallback };
}

// Fixed row heights (header 32px, rows 48px) so the table's window holds exactly five orders: 32 + 5 × 48 = 272px.
// The header stays put while the rows scroll under it.
const TH = "sticky top-0 z-[1] h-8 bg-high px-2 py-1.5 text-left text-[11px] font-semibold text-fg-muted border-b border-border";
const TD = "px-2 py-1 border-b border-border/60";
const VISIBLE_ROWS = 5;

const TOOL = "flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-[10px] border border-border bg-high px-2 py-2.5 text-center transition hover:border-teal-700";
function ToolFace({ icon: Icon, tint, label, pin }: { icon: LucideIcon; tint: Tint; label: string; pin?: boolean }) {
  return <>
    <span className={cn("grid h-9 w-9 place-items-center rounded-lg", TINTS[tint])}><Icon className="h-5 w-5" /></span>
    <span className="flex items-center gap-1 text-xs font-semibold text-fg">{label}{pin ? <span title="Asks for a PIN" className="rounded bg-fg/8 px-1 text-[10px] font-bold text-fg-secondary">PIN</span> : null}</span>
  </>;
}

export default function PosHomePage() {
  const name = useKeyName();
  const router = useRouter();
  const branch = useDeviceStore((s) => s.branch);
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  const currency = useCatalogStore((s) => s.catalog?.business.currency);
  const can = usePosCan();
  // The whole business day: the active orders for the table, and every order for the Preparing / Unpaid / Paid counts.
  const [all, setAll] = useState<LocalOrder[]>([]);
  const day = businessDayFor(branch?.day_end_time);
  const simple = settingBool((settings ?? {}) as never, "pos.simple_mode", false);
  // A7 (22 Dec 2026): each order's age, coloured by the thresholds in Settings, ticking every half minute.
  const thresholds = useMemo(() => ageThresholds(settings as Record<string, unknown> | undefined), [settings]);
  const [now, setNow] = useState(() => Date.now());
  const [tool, setTool] = useState<"sales" | "cash" | "calc" | "more" | null>(null);
  const [pinFor, setPinFor] = useState<PinArea | null>(null);
  const session = useDeviceStore((s) => s.session);
  const closeTool = useCallback(() => setTool(null), []);
  const closePin = useCallback(() => setPinFor(null), []);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);

  // The till's own copy first, so the list and counts never read empty while the server is asked (a slow link can
  // take 20 seconds), then again with what the server sent (review, 22 Dec 2026). The local list cannot be read where
  // IndexedDB is unavailable (some private windows): it stays as it was.
  const load = useCallback(async () => {
    try { setAll(await listLocalOrders(day)); } catch {}
    await refreshOrdersFromServer(day).catch(() => {});
    try { setAll(await listLocalOrders(day)); } catch {}
  }, [day]);
  const orders = all.filter((o) => OPEN.includes(o.status) && o.sync_status !== "rejected");
  const due = amountDue(all);
  const waitersBusy = new Set(orders.map((o) => o.waiter_id).filter(Boolean)).size;
  // The order states a cashier checks all day, each opening the Orders screen on that state (lib/order-views).
  const STATES: { label: string; sub: string; count: number; href: string; icon: LucideIcon; tint: string; testid: string }[] = [
    { label: "Preparing", sub: "In the kitchen", count: all.filter(isPreparing).length, href: "/pos/orders?show=preparing", icon: ChefHat, tint: "bg-amber-100 text-amber-800", testid: "state-preparing" },
    { label: "Unpaid", sub: due > 0 ? `${formatMoney(due, currency)} due` : "Nothing due", count: all.filter(owesMoney).length, href: "/pos/orders?show=unpaid", icon: HandCoins, tint: "bg-rose-100 text-rose-800", testid: "state-unpaid" },
    { label: "Paid", sub: "Completed today", count: all.filter(isPaidUp).length, href: "/pos/orders?show=paid", icon: CircleCheck, tint: "bg-green-100 text-green-800", testid: "state-paid" },
    { label: "Waiters", sub: waitersBusy === 1 ? "1 with open orders" : `${waitersBusy} with open orders`, count: waitersBusy, href: "/pos/waiters", icon: Users, tint: "bg-sky-100 text-sky-800", testid: "state-waiters" },
  ];
  useEffect(() => { void load(); const t = setInterval(() => void load(), 30_000); return () => clearInterval(t); }, [load]);
  // The catalog loads a moment after the page: only an explicit "off" sends the cashier back to the sell screen.
  useEffect(() => { if (settings && !simple) router.replace("/pos"); }, [settings, simple, router]);
  useEffect(() => {
    // F7 and F9 are this screen's own keys (approved 31 Dec 2026); F9 on the Sell screen stays Quick Pay's business.
    const onKey = (e: KeyboardEvent) => {
      const key = tillKey(e);
      if (key === "F1") { e.preventDefault(); router.push("/pos"); }
      if (key === "F7") { e.preventDefault(); router.push("/pos/orders"); }
      if (key === "F9") { e.preventDefault(); setTool("sales"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  // A page whose PIN ran out comes back here with ?unlock=: the PIN is asked again at once.
  useEffect(() => {
    const again = new URLSearchParams(window.location.search).get("unlock");
    if (!again) return;
    window.history.replaceState(null, "", "/pos/home");
    if (again === "expenses" || again === "reports") setPinFor(again);
  }, []);
  const more = MORE.filter((a) => {
    // An admin page: what its own guard asks for.
    const page = a.area ? guardItemFor(TILL_AREAS[a.area].home) : null;
    return page ? pageAllows(page, session?.permissions) : !a.perms || can(...a.perms);
  });
  const open = (a: Tile) => {
    setTool(a.tool ?? null);
    if (a.pin) setPinFor(a.pin);
    if (a.area && session) { useAuthStore.getState().enterFromTill(session, { area: a.area, expiresAt: null }); router.push(TILL_AREAS[a.area].home); }
  };
  const tile = (a: Tile, i: number) => {
    const face = <ToolFace icon={a.icon} tint={TINT_ORDER[i % 3]} label={a.label} pin={!!a.pin} />;
    return a.href ? <Link key={a.label} href={a.href} className={TOOL}>{face}</Link> : <button key={a.label} type="button" onClick={() => open(a)} className={TOOL}>{face}</button>;
  };

  return (
    <div className="flex h-dvh flex-col bg-page text-[13px]">
      <HomeTopBar openToday={orders.filter((o) => !carriedOver(o, day)).length} carried={orders.filter((o) => carriedOver(o, day)).length} onRefresh={() => void load()} onDailySales={() => setTool("sales")} onCash={() => setTool("cash")} />
      <main className="scrollbar-visible min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-3.5 px-4 py-3.5">
        <section className="flex items-stretch gap-3.5">
          {/* The one clear way to start: the navy tile with the orange cart. */}
          <button data-testid="new-order-tile" onClick={() => router.push("/pos")}
            className="flex min-h-[260px] w-[210px] shrink-0 flex-col justify-center gap-2.5 rounded-xl bg-pos-bar p-5 text-left text-white transition hover:brightness-110 active:scale-[0.99] xl:w-[260px]">
            <span className="grid h-12 w-12 place-items-center rounded-xl bg-cta"><ShoppingCart className="h-6 w-6" /></span>
            <span className="text-2xl font-bold leading-tight">New Order</span>
            <span className="text-[13px] leading-snug text-white/85">Dine-in, takeaway or delivery</span>
            <span className="self-start rounded-md bg-white/16 px-2.5 py-1 text-xs font-semibold">Press {name("F1")}</span>
          </button>
          <section aria-label="Active orders" className="flex min-w-0 flex-1 flex-col rounded-xl border border-border bg-high px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span title="Updates by itself" className="h-2 w-2 rounded-full bg-green-600" />
              <h2 className="text-[15px] font-bold text-fg">Active orders</h2>
              <SimplePill className="bg-orange-100 px-2 py-0.5 text-xs text-orange-800">{orders.length}</SimplePill>
              <button type="button" aria-label="Refresh active orders" title="Refresh active orders" onClick={() => void load()} className="ml-auto grid h-8 w-8 place-items-center rounded-lg text-fg-secondary hover:bg-muted"><RefreshCw className="h-4 w-4" /></button>
              <Link href="/pos/orders" className="py-1 text-xs font-semibold text-teal-700 hover:underline dark:text-teal-300">View all orders</Link>
            </div>
            {orders.length ? (
              <div data-testid="active-orders-scroll" className={cn("scrollbar-visible mt-1 overflow-auto", orders.length > VISIBLE_ROWS && "max-h-[273px] pr-1")}>
                <table className="w-full table-fixed border-separate border-spacing-0">
                  <thead><tr>
                    <th className={cn(TH, "w-[11%]")}>Token</th><th className={cn(TH, "w-[14%]")}>Type</th><th className={cn(TH, "w-[32%]")}>Order</th>
                    <th className={cn(TH, "w-[13%]")}>Time</th><th className={cn(TH, "w-[13%] text-right")}>Amount</th><th className={cn(TH, "w-[17%]")}>Status</th>
                  </tr></thead>
                  <tbody>
                    {orders.map((o) => {
                      const cell = orderCell(o);
                      const st = statusBadge(o.status, o.payment_status);
                      const age = orderAge(o, thresholds, now);
                      const carried = carriedOver(o, day);
                      return (
                        <tr key={o.id} className="h-12 cursor-pointer hover:bg-page" onClick={() => router.push(`/pos/orders?focus=${o.id}`)}>
                          <td className={cn(TD, "text-[15px] font-bold tabular text-fg")}>{o.label}</td>
                          <td className={TD}><SimplePill className={cn("px-2 py-0.5 text-xs", typeBadgeClass(o.order_type))}>{typeLabel(o.order_type)}</SimplePill></td>
                          <td className={cn(TD, "text-[13px] leading-tight")}><div className="truncate font-semibold text-fg">{cell.title}{carried ? <SimplePill className="ml-2 bg-red-100 px-2 py-0.5 text-xs text-red-800">{carriedOverLabel(o, day)}</SimplePill> : null}</div><div className="truncate text-[11px] text-fg-secondary">{cell.context}</div></td>
                          <td className={cn(TD, "whitespace-nowrap text-sm", age.className)} data-age={age.tone}>{age.label}{age.minutes >= 1 ? " ago" : ""}</td>
                          <td className={cn(TD, "whitespace-nowrap text-right text-sm font-bold tabular text-fg")}>{formatMoney(o.total_minor, currency)}</td>
                          <td className={cn(TD, "whitespace-nowrap")}><SimplePill className={cn(st.className, "max-w-full truncate px-2 py-0.5 text-xs")}>{st.label}</SimplePill></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <TillEmpty icon={ListOrdered} title="No active orders" hint={`Press New Order, or ${name("F1")}, to start one.`} />}
          </section>
        </section>
        <section aria-label="Quick actions" className="flex flex-col gap-2.5">
          <h2 className="text-[15px] font-bold text-fg">Quick actions</h2>
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            {STATES.map((s) => (
              <Link key={s.label} href={s.href} data-testid={s.testid} className="flex min-h-16 items-center gap-2.5 rounded-[10px] border border-border bg-high px-3 py-2 transition hover:border-teal-700">
                <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg", s.tint)}><s.icon className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block text-[13px] font-bold text-fg">{s.label}</span>
                  <span className="block truncate text-[11px] text-fg-secondary">{s.sub}</span>
                </span>
                <span className="text-2xl font-bold leading-none tabular text-fg">{s.count}</span>
              </Link>
            ))}
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(112px,1fr))] gap-2.5">
            {ACTIONS.filter((a) => !a.perms || can(...a.perms)).map(tile)}
            <button type="button" onClick={() => setTool("more")} className={cn(TOOL, "relative")}>
              <ToolFace icon={LayoutGrid} tint="teal" label="More" />
              <span aria-hidden="true" className="absolute right-2 top-2 grid h-5 min-w-5 place-items-center rounded-full bg-cta px-1 text-[11px] font-bold text-white tabular">{more.length}</span>
            </button>
          </div>
        </section>
        </div>
      </main>
      <TillBottomBar keys={[["F1", "New order"], ["F7", "Orders"], ["F9", "Daily sales"]]} right={<span>{orders.length} open · {formatMoney(due, currency)} unpaid</span>} />
      <DailySales open={tool === "sales" || tool === "cash"} tab={tool === "cash" ? "cash" : undefined} onClose={closeTool} />
      <Calculator open={tool === "calc"} onClose={closeTool} />
      <Dialog open={tool === "more"} onClose={closeTool} title="More actions" size="md" icon={<LayoutGrid className="h-6 w-6" />}>
        <div className="grid grid-cols-2 gap-2.5 pb-4 sm:grid-cols-3">{more.map(tile)}</div>
      </Dialog>
      <PinUnlock area={pinFor} onClose={closePin} />
    </div>
  );
}
