"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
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
import { cn, titleCase } from "@/lib/utils";
import { PosShell } from "@/components/pos/shell";
import { Badge, orderStatusVariant, orderTypeVariant } from "@/components/ui";

// Simple mode phase 2 (docs/simple-mode/screens/01-home.html): after the PIN the cashier lands here. One big
// New Order tile (F1), the day's active orders, and a row of quick actions. Off-switch or classic mode: /pos.

const OPEN = ["draft", "held", "placed", "preparing", "ready", "served", "dispatched"];

/** The quick actions row: each goes to a screen that already exists. Kitchen display opens that screen on this
 *  machine; Expenses live on the Shift screen (cash drawer and expenses); More is the whole admin. */
const ACTIONS: { label: string; href: string; icon: LucideIcon; tint: string; perms?: string[] }[] = [
  { label: "Orders", href: "/pos/orders", icon: ListOrdered, tint: "bg-sky-100 text-sky-800" },
  { label: "Kitchen display", href: "/kitchen", icon: MonitorPlay, tint: "bg-amber-100 text-amber-800" },
  { label: "Expenses", href: "/pos/shift", icon: Wallet, tint: "bg-rose-100 text-rose-800" },
  { label: "Reports", href: "/admin/reports", icon: BarChart3, tint: "bg-emerald-100 text-emerald-800" },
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

/** The order's one-line summary: its items, else the guest or table. */
function orderSummary(o: Pick<LocalOrder, "lines">): string {
  const names = o.lines.filter((l) => l.status !== "cancelled").map((l) => `${l.quantity > 1 ? `${l.quantity}x ` : ""}${l.name}`);
  return names.slice(0, 2).join(", ") + (names.length > 2 ? ` +${names.length - 2}` : "");
}

export default function PosHomePage() {
  const router = useRouter();
  const branch = useDeviceStore((s) => s.branch);
  const session = useDeviceStore((s) => s.session);
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  const can = usePosCan();
  const [orders, setOrders] = useState<LocalOrder[]>([]);
  const [now, setNow] = useState(() => new Date());
  const day = businessDayFor(branch?.day_end_time);
  const simple = settingBool((settings ?? {}) as never, "pos.simple_mode", false);

  const load = useCallback(async () => {
    await refreshOrdersFromServer(day).catch(() => {});
    const rows = await listLocalOrders(day);
    setOrders(rows.filter((o) => OPEN.includes(o.status) && o.sync_status !== "rejected"));
  }, [day]);
  useEffect(() => { void load(); const t = setInterval(() => { void load(); setNow(new Date()); }, 30_000); return () => clearInterval(t); }, [load]);
  // The catalog loads a moment after the shell: only an explicit "off" sends the cashier back to the sell screen.
  useEffect(() => { if (settings && !simple) router.replace("/pos"); }, [settings, simple, router]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "F1") { e.preventDefault(); router.push("/pos"); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);
  const clock = useMemo(() => ({
    time: now.toLocaleTimeString("en-PK", { hour: "numeric", minute: "2-digit" }),
    date: now.toLocaleDateString("en-PK", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
  }), [now]);

  return (
    <PosShell title={<span className="tabular">{clock.time} · {clock.date}</span>}>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto bg-page p-4 lg:p-6">
        <div className="grid gap-4 lg:grid-cols-[minmax(260px,320px)_1fr]">
          {/* The one clear way to start: a big navy tile, as on the client's POS. */}
          <button data-testid="new-order-tile" onClick={() => router.push("/pos")}
            className="flex min-h-72 flex-col items-start justify-center gap-4 rounded-[20px] bg-pos-bar p-7 text-left text-white shadow-lg transition hover:brightness-110 active:scale-[0.99]">
            <span className="grid h-16 w-16 place-items-center rounded-2xl bg-cta"><ShoppingCart className="h-8 w-8" /></span>
            <span className="text-4xl font-extrabold tracking-tight">New Order</span>
            <span className="text-[15px] leading-relaxed text-white/75">Walk-in, dine-in, takeaway or delivery</span>
            <span className="rounded-lg bg-white/10 px-3 py-1.5 text-sm font-semibold">Press F1</span>
          </button>
          <section aria-label="Active orders" className="rounded-[20px] bg-high p-5 shadow-[0_1px_2px_rgb(0_0_0/0.06)]">
            <div className="mb-1 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2.5 text-xl font-bold text-fg">Active orders
                <span className={cn("grid h-7 min-w-7 place-items-center rounded-full px-1.5 text-sm font-bold", orders.length ? "bg-orange-100 text-orange-800" : "bg-muted text-fg-muted")}>{orders.length}</span>
              </h2>
              <Link href="/pos/orders" className="text-sm font-semibold text-fg underline underline-offset-4 hover:text-primary">View all orders</Link>
            </div>
            {orders.length ? (
              <table className="w-full text-[15px]">
                <thead><tr className="text-left text-xs font-semibold uppercase tracking-wide text-fg-muted">
                  <th className="py-2 pr-2">Order</th><th className="px-2 py-2">Type</th><th className="hidden px-2 py-2 md:table-cell">Items</th><th className="px-2 py-2">Time</th><th className="px-2 py-2 text-right">Amount</th><th className="py-2 pl-2">Status</th>
                </tr></thead>
                <tbody>
                  {orders.slice(0, 6).map((o) => (
                    <tr key={o.id} className="cursor-pointer border-t border-line/60 hover:bg-page" onClick={() => router.push("/pos/orders")}>
                      <td className="py-2.5 pr-2 font-bold text-fg tabular">{o.label}</td>
                      <td className="px-2 py-2.5"><Badge variant={orderTypeVariant(o.order_type)}>{titleCase(o.order_type)}</Badge></td>
                      <td className="hidden max-w-60 truncate px-2 py-2.5 text-fg-secondary md:table-cell">
                        <span className="block truncate font-medium text-fg">{orderSummary(o) || "No items yet"}</span>
                        <span className="block truncate text-xs text-fg-muted">{[o.table_code ? `Table ${o.table_code}` : null, o.waiter_name, o.customer_name].filter(Boolean).join(" · ") || titleCase(o.order_type)}</span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5 text-fg-secondary">{ago(o.created_at)}</td>
                      <td className="whitespace-nowrap px-2 py-2.5 text-right font-bold text-fg tabular">{formatMoney(o.total_minor)}</td>
                      <td className="py-2.5 pl-2"><Badge variant={orderStatusVariant(o.status)}>{titleCase(o.status)}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="py-10 text-center text-fg-muted">No active orders. Press New Order to start one.</p>}
          </section>
        </div>
        <section aria-label="Quick actions">
          <h2 className="mb-3 text-center text-xl font-bold text-fg">Quick actions</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {ACTIONS.filter((a) => !a.perms || can(...a.perms)).map((a) => (
              <Link key={a.label} href={a.href} className="flex min-h-28 flex-col items-center justify-center gap-2.5 rounded-[16px] border border-line/60 bg-high p-3 text-center shadow-[0_1px_2px_rgb(0_0_0/0.06)] transition hover:-translate-y-0.5 hover:border-primary/40">
                <span className={cn("grid h-12 w-12 place-items-center rounded-2xl", a.tint)}><a.icon className="h-6 w-6" /></span>
                <span className="text-sm font-semibold text-fg">{a.label}</span>
              </Link>
            ))}
          </div>
          <p className="mt-4 text-center text-sm text-fg-muted">F1 New order · F2 Search · F3 Customer · F8 Pay{session?.user?.name ? ` · ${session.user.name}` : ""}</p>
        </section>
      </div>
    </PosShell>
  );
}
