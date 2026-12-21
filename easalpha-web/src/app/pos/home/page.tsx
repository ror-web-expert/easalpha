"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bike, LayoutGrid, ListOrdered, Megaphone, MonitorPlay, QrCode, BarChart3, ShoppingCart, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { type LocalOrder } from "@/lib/db";
import { listLocalOrders, refreshOrdersFromServer } from "@/lib/pos-actions";
import { businessDayFor } from "@/lib/business-day";
import { settingBool } from "@/lib/pos-rules";
import { useDeviceStore, usePosCan } from "@/store/device";
import { useCatalogStore } from "@/store/catalog";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { SimpleHomeHeader, SimplePill, statusBadge, typeBadgeClass, typeLabel } from "@/components/pos/simple-chrome";

// Simple mode Home (docs/simple-mode/screens/01-home.html): after the PIN the cashier lands here. One big New Order
// tile (F1), the day's active orders as a table, and the quick actions. Off-switch or classic mode: /pos.

const OPEN = ["draft", "held", "placed", "preparing", "ready", "served", "dispatched"];

/** The quick actions row, with the soft colour tokens.css gives each one. Every target already exists. */
const ACTIONS: { label: string; href: string; icon: LucideIcon; tint: string; perms?: string[] }[] = [
  { label: "Orders", href: "/pos/orders", icon: ListOrdered, tint: "bg-blue-100 text-blue-800" },
  { label: "Kitchen display", href: "/kitchen", icon: MonitorPlay, tint: "bg-amber-100 text-amber-800" },
  { label: "Expenses", href: "/pos/shift", icon: Wallet, tint: "bg-rose-100 text-rose-800" },
  { label: "Reports", href: "/admin/reports", icon: BarChart3, tint: "bg-green-100 text-green-800" },
  { label: "Rider orders", href: "/pos/delivery", icon: Bike, tint: "bg-teal-100 text-teal-800" },
  { label: "QR orders", href: "/pos/qr", icon: QrCode, tint: "bg-violet-100 text-violet-800" },
  { label: "Marketing", href: "/pos/campaign", icon: Megaphone, tint: "bg-orange-100 text-orange-800", perms: ["MARKETING", "MARKETING_CAMPAIGN", "settings.manage"] },
  { label: "More", href: "/admin", icon: LayoutGrid, tint: "bg-slate-200 text-slate-700" },
];

function ago(iso: string): string {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  return `${Math.floor(m / 60)} h ${m % 60} min ago`;
}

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

const TH = "px-2 py-2 text-left text-xs font-semibold text-fg-muted border-b border-border";
const TD = "px-2 py-3 border-b border-border/60";

export default function PosHomePage() {
  const router = useRouter();
  const branch = useDeviceStore((s) => s.branch);
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  const can = usePosCan();
  const [orders, setOrders] = useState<LocalOrder[]>([]);
  const day = businessDayFor(branch?.day_end_time);
  const simple = settingBool((settings ?? {}) as never, "pos.simple_mode", false);

  const load = useCallback(async () => {
    await refreshOrdersFromServer(day).catch(() => {});
    const rows = await listLocalOrders(day);
    setOrders(rows.filter((o) => OPEN.includes(o.status) && o.sync_status !== "rejected"));
  }, [day]);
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
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px]">
                  <thead><tr>
                    <th className={cn(TH, "w-[10%]")}>Token</th><th className={cn(TH, "w-[15%]")}>Type</th><th className={cn(TH, "w-[35%]")}>Order</th>
                    <th className={cn(TH, "w-[13%]")}>Time</th><th className={cn(TH, "w-[12%] text-right")}>Amount</th><th className={cn(TH, "w-[15%]")}>Status</th>
                  </tr></thead>
                  <tbody>
                    {orders.slice(0, 6).map((o) => {
                      const cell = orderCell(o);
                      const st = statusBadge(o.status);
                      return (
                        <tr key={o.id} className="cursor-pointer hover:bg-page" onClick={() => router.push("/pos/orders")}>
                          <td className={cn(TD, "text-base font-bold tabular text-fg")}>{o.label}</td>
                          <td className={TD}><SimplePill className={typeBadgeClass(o.order_type)}>{typeLabel(o.order_type)}</SimplePill></td>
                          <td className={cn(TD, "text-sm")}><div className="truncate font-semibold text-fg">{cell.title}</div><div className="truncate text-[13px] text-fg-muted">{cell.context}</div></td>
                          <td className={cn(TD, "whitespace-nowrap text-sm text-fg-muted")}>{ago(o.created_at)}</td>
                          <td className={cn(TD, "whitespace-nowrap text-right text-[15px] font-bold tabular text-fg")}>{formatMoney(o.total_minor)}</td>
                          <td className={TD}><SimplePill className={st.className}>{st.label}</SimplePill></td>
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
