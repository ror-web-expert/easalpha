"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bike, ChefHat, CircleCheck, HandCoins, ListOrdered, Megaphone, MonitorPlay, QrCode, ShoppingCart, Users, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { type LocalOrder } from "@/lib/db";
import { listLocalOrders, refreshOrdersFromServer } from "@/lib/pos-actions";
import { ageThresholds, amountDue, CARRIED_OVER_LABEL, carriedOver, isPaidUp, isPreparing, OPEN_STATUSES, orderAge, owesMoney } from "@/lib/order-views";
import { businessDayFor } from "@/lib/business-day";
import { settingBool } from "@/lib/pos-rules";
import { useDeviceStore, usePosCan } from "@/store/device";
import { useCatalogStore } from "@/store/catalog";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { SimpleHomeHeader, SimplePill, statusBadge, typeBadgeClass, typeLabel } from "@/components/pos/simple-chrome";

// Simple mode Home (docs/simple-mode/screens/01-home.html): after the PIN the cashier lands here. One big New Order
// tile (F1), the day's active orders as a table, and the quick actions. Off-switch or classic mode: /pos.
//
// Changed at the owner's request, 22 Dec 2026: the table shows five orders and scrolls for the rest; the quick actions
// lead with the order states a cashier checks all day (Preparing, Unpaid, Paid, by waiter), each with its count.
// Reports and More (the admin panel) left the till; Expenses became "Shift & cash", the till's only way to its shift
// (pay-outs, cash count, closing).

const OPEN = OPEN_STATUSES;

/** The quick actions row, with the soft colour tokens.css gives each one. Every target already exists. */
const ACTIONS: { label: string; href: string; icon: LucideIcon; tint: string; perms?: string[] }[] = [
  { label: "Orders", href: "/pos/orders", icon: ListOrdered, tint: "bg-blue-100 text-blue-800" },
  { label: "Kitchen display", href: "/kitchen", icon: MonitorPlay, tint: "bg-amber-100 text-amber-800" },
  { label: "Rider orders", href: "/pos/delivery", icon: Bike, tint: "bg-teal-100 text-teal-800" },
  { label: "QR orders", href: "/pos/qr", icon: QrCode, tint: "bg-violet-100 text-violet-800" },
  { label: "Marketing", href: "/pos/campaign", icon: Megaphone, tint: "bg-orange-100 text-orange-800", perms: ["MARKETING", "MARKETING_CAMPAIGN", "settings.manage"] },
  { label: "Shift & cash", href: "/pos/shift", icon: Wallet, tint: "bg-slate-200 text-slate-700" },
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

// Fixed row heights (header 36px, rows 64px) so the table's window holds exactly five orders: 36 + 5 × 64 = 356px.
// The header stays put while the rows scroll under it.
const TH = "sticky top-0 z-[1] h-9 bg-high px-2 py-2 text-left text-xs font-semibold text-fg-muted border-b border-border";
const TD = "px-2 py-2 border-b border-border/60";
const VISIBLE_ROWS = 5;

export default function PosHomePage() {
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
    const onKey = (e: KeyboardEvent) => { if (e.key === "F1") { e.preventDefault(); router.push("/pos"); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  return (
    <div className="flex h-dvh flex-col overflow-y-auto bg-page">
      <SimpleHomeHeader />
      <main className="mx-auto flex w-full max-w-[1400px] flex-col gap-7 p-6">
        <section className="flex flex-wrap items-stretch gap-6">
          {/* The one clear way to start: the big navy tile with the orange cart. */}
          <button data-testid="new-order-tile" onClick={() => router.push("/pos")}
            className="flex min-h-[290px] max-w-[400px] flex-[1_1_300px] flex-col justify-center gap-3.5 rounded-3xl bg-pos-bar p-8 text-left text-white shadow-lg transition hover:brightness-110 active:scale-[0.99]">
            <span className="grid h-[72px] w-[72px] place-items-center rounded-[20px] bg-cta"><ShoppingCart className="h-9 w-9" /></span>
            <span className="text-[34px] font-bold leading-[1.1]">New Order</span>
            <span className="text-[15px] leading-snug text-white/75">Walk-in, dine-in, takeaway or delivery</span>
            <span className="self-start rounded-lg bg-white/15 px-3 py-1 text-[13px] font-semibold">Press F1</span>
          </button>
          <section aria-label="Active orders" className="min-w-0 flex-[999_1_560px] rounded-3xl border border-border bg-high px-6 py-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold text-fg">Active orders</h2>
              <SimplePill className="bg-orange-100 px-3 text-sm text-orange-800">{orders.length}</SimplePill>
              <Link href="/pos/orders" className="ml-auto py-3 text-sm font-semibold text-fg underline underline-offset-4 hover:text-cta">View all orders</Link>
            </div>
            {orders.length ? (
              <div data-testid="active-orders-scroll" className={cn("scrollbar-visible mt-1 overflow-auto", orders.length > VISIBLE_ROWS && "max-h-[357px] pr-1")}>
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
                        <tr key={o.id} className="h-16 cursor-pointer hover:bg-page" onClick={() => router.push(`/pos/orders?focus=${o.id}`)}>
                          <td className={cn(TD, "text-base font-bold tabular text-fg")}>{o.label}</td>
                          <td className={TD}><SimplePill className={typeBadgeClass(o.order_type)}>{typeLabel(o.order_type)}</SimplePill></td>
                          <td className={cn(TD, "text-sm")}><div className="truncate font-semibold text-fg">{cell.title}{carried ? <SimplePill className="ml-2 bg-red-100 px-2 py-0.5 text-xs text-red-800">{CARRIED_OVER_LABEL}</SimplePill> : null}</div><div className="truncate text-[13px] text-fg-muted">{cell.context}</div></td>
                          <td className={cn(TD, "whitespace-nowrap text-sm", age.className)} data-age={age.tone}>{age.label}{age.minutes >= 1 ? " ago" : ""}</td>
                          <td className={cn(TD, "whitespace-nowrap text-right text-[15px] font-bold tabular text-fg")}>{formatMoney(o.total_minor, currency)}</td>
                          <td className={cn(TD, "whitespace-nowrap")}><SimplePill className={cn(st.className, "max-w-full truncate")}>{st.label}</SimplePill></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <p className="py-10 text-center text-fg-muted">No active orders. Press New Order to start one.</p>}
          </section>
        </section>
        <section aria-label="Quick actions" className="flex flex-col gap-3.5">
          <h2 className="text-center text-xl font-bold text-fg">Quick actions</h2>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {STATES.map((s) => (
              <Link key={s.label} href={s.href} data-testid={s.testid} className="flex min-h-[92px] items-center gap-3.5 rounded-[18px] border border-border bg-high px-4 py-3.5 transition hover:-translate-y-0.5 hover:border-primary/40">
                <span className={cn("grid h-14 w-14 shrink-0 place-items-center rounded-2xl", s.tint)}><s.icon className="h-7 w-7" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-bold text-fg">{s.label}</span>
                  <span className="block truncate text-[13px] text-fg-muted">{s.sub}</span>
                </span>
                <span className="text-[30px] font-bold leading-none tabular text-fg">{s.count}</span>
              </Link>
            ))}
          </div>
          <div className="flex flex-wrap gap-4">
            {ACTIONS.filter((a) => !a.perms || can(...a.perms)).map((a) => (
              <Link key={a.label} href={a.href} className="flex flex-[1_1_130px] flex-col items-center gap-2.5 rounded-[18px] border border-border bg-high px-2.5 py-7 text-center transition hover:-translate-y-0.5 hover:border-primary/40">
                <span className={cn("grid h-14 w-14 place-items-center rounded-2xl", a.tint)}><a.icon className="h-7 w-7" /></span>
                <span className="text-sm font-semibold text-fg">{a.label}</span>
              </Link>
            ))}
          </div>
        </section>
        <p className="text-center text-[13px] text-fg-muted">F1 New order · F2 Search · F3 Customer · F8 Pay</p>
      </main>
    </div>
  );
}
