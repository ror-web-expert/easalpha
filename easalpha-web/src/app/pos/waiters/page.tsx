"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, RefreshCw, Users } from "lucide-react";
import { type LocalOrder } from "@/lib/db";
import { listLocalOrders, refreshOrdersFromServer } from "@/lib/pos-actions";
import { businessDayFor } from "@/lib/business-day";
import { orderTakerOptions } from "@/lib/pos-rules";
import { waiterCards } from "@/lib/order-views";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useDeviceStore } from "@/store/device";
import { useCatalogStore } from "@/store/catalog";
import { useStaffStore } from "@/store/staff";
import { useSyncStore } from "@/store/sync";
import { SimpleHeader, avatarTint, initials } from "@/components/pos/simple-chrome";

/**
 * Waiters (owner's request, 22 Dec 2026: a Home button to reach the orders by waiter). The branch's order takers as
 * cards, each with today's open orders and their amount and the orders completed; a tap opens the Orders screen on
 * that waiter. A full page, like every simple-mode screen.
 */
export default function WaitersPage() {
  const router = useRouter();
  const branch = useDeviceStore((s) => s.branch);
  const branchId = useCatalogStore((s) => s.catalog?.branch?.id);
  const currency = useCatalogStore((s) => s.catalog?.business.currency);
  const staff = useStaffStore((s) => s.staff);
  const refreshStaff = useStaffStore((s) => s.refresh);
  const offline = useSyncStore((s) => s.status === "offline");
  const day = businessDayFor(branch?.day_end_time);
  const [orders, setOrders] = useState<LocalOrder[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      // The till's own copy first (as on Home), then again once the server has answered.
      setOrders(await listLocalOrders(day));
      await Promise.all([refreshOrdersFromServer(day).catch(() => {}), refreshStaff().catch(() => {})]);
      setOrders(await listLocalOrders(day));
    } catch {} finally { setRefreshing(false); }
  }, [day, refreshStaff]);
  useEffect(() => { void load(); const t = setInterval(() => void load(), 30_000); return () => clearInterval(t); }, [load]);
  const cards = useMemo(() => waiterCards(orders, orderTakerOptions(staff, { branchId })), [orders, staff, branchId]);
  const busy = cards.filter((c) => c.open > 0).length;

  return (
    <div className="flex h-dvh flex-col bg-page text-fg">
      <SimpleHeader back="/pos/home" backLabel="Home" title="Waiters" subtitle={`Today · ${busy} with open orders`}
        right={<>
          <button type="button" onClick={() => void load()} disabled={offline || refreshing} aria-label="Refresh" title="Refresh"
            className="grid h-[var(--t-btn)] w-[var(--t-btn)] place-items-center rounded-xl bg-white/15 text-white hover:bg-white/25 disabled:opacity-50"><RefreshCw className={cn("h-4.5 w-4.5", refreshing && "animate-spin")} /></button>
          <button type="button" onClick={() => router.push("/pos")} className="flex min-h-[var(--t-btn)] items-center rounded-xl bg-cta px-4.5 text-sm font-bold text-white hover:brightness-110">New order</button>
        </>} />
      <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-4 overflow-y-auto p-4">
        <p className="text-[15px] text-fg-secondary">Tap a waiter to see their orders.</p>
        {cards.length ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-4">
            {cards.map((c) => (
              <button key={c.id} type="button" data-testid="waiter-card" onClick={() => router.push(`/pos/orders?show=${c.open ? "open" : "all"}&waiter=${encodeURIComponent(c.id)}`)}
                className="flex flex-col gap-3.5 rounded-xl border border-border bg-high p-4 text-left transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm">
                <span className="flex items-center gap-3">
                  <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold", avatarTint(c.id))}>{initials(c.name)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{c.name}</span>
                    <span className="block truncate text-[13px] text-fg-muted">{c.role || "Waiter"}</span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-fg-muted" />
                </span>
                <span className="grid grid-cols-3 gap-2">
                  <span className={cn("rounded-[10px] px-3 py-2", c.open ? "bg-amber-100 text-amber-900" : "bg-page")}>
                    <span className="block text-xs opacity-80">Open</span><span className="block text-[15px] font-bold tabular">{c.open}</span>
                  </span>
                  <span className="rounded-[10px] bg-page px-3 py-2">
                    <span className="block text-xs text-fg-secondary">Open amount</span><span className="block truncate text-[15px] font-bold leading-7 tabular">{formatMoney(c.openMinor, currency)}</span>
                  </span>
                  <span className="rounded-[10px] bg-page px-3 py-2">
                    <span className="block text-xs text-fg-secondary">Completed</span><span className="block text-[15px] font-bold tabular">{c.done}</span>
                  </span>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-high px-6 py-16 text-center">
            <span className="grid h-11 w-11 place-items-center rounded-[10px] bg-sky-100 text-sky-800"><Users className="h-7 w-7" /></span>
            <p className="text-sm font-bold">No waiters yet</p>
            <p className="max-w-md text-sm text-fg-secondary">Add the waiters in the admin under Staff, Order Takers. This till lists them the next time it syncs.</p>
          </div>
        )}
      </main>
    </div>
  );
}
