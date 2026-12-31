"use client";
// The till's alert for an order from the website or a table card (owner's request, 31 Dec 2026): it stays on every till
// screen until someone opens or closes it, and Open goes to that order's own page. It never opens by itself, so a
// cashier in the middle of a sale is not interrupted. It sits at the foot of the screen, clear of the search box, and
// under an open window such as the payment.
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ShoppingBag, X } from "lucide-react";
import { create } from "zustand";
import { formatMoney } from "@/lib/money";
import { playNewOrderTone } from "@/lib/orders-live";
import { settingValue } from "@/lib/pricing";
import { settingBool } from "@/lib/pos-rules";
import { webOrderFrom } from "@/components/orders/web-order-view";
import { Button } from "@/components/ui";
import { useCatalogStore } from "@/store/catalog";
import { useTillLive } from "./live";

/** The orders whose alert was opened or closed on this till, until they leave the queue. */
export const useSeenWebOrders = create<{ seen: string[]; add: (ids: string[]) => void; keep: (ids: string[]) => void }>((set) => ({
  seen: [],
  add: (ids) => set((s) => ({ seen: [...new Set([...s.seen, ...ids])] })),
  keep: (ids) => set((s) => (s.seen.every((x) => ids.includes(x)) ? s : { seen: s.seen.filter((x) => ids.includes(x)) })),
}));

export const webOrderHref = (id: string, back?: string) => `/pos/qr?order=${id}${back ? `&back=${encodeURIComponent(back)}` : ""}`;

export function WebOrderAlert() {
  const router = useRouter();
  const pathname = usePathname();
  const { pending, lastAt } = useTillLive();
  const { seen, add, keep } = useSeenWebOrders();
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  const known = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!lastAt) return;
    const ids = pending.map((o) => o.id);
    keep(ids);
    const fresh = known.current && ids.some((id) => !known.current!.has(id));
    known.current = new Set(ids);
    if (fresh && settingBool(settings ?? {}, "pos.notifications.new_order_sound", true)) playNewOrderTone(settingValue(settings, "pos.web_alerts.tone", "chime"));
  }, [pending, lastAt, keep, settings]);

  const waiting = pending.filter((o) => !seen.includes(o.id));
  if (!settingBool(settings ?? {}, "pos.web_alerts.popup", true) || !waiting.length || ["/pos/qr", "/pos/pin", "/pos/pair"].includes(pathname)) return null;
  const o = waiting[waiting.length - 1]; // the queue is newest first: the one that has waited longest comes first
  const open = () => { add([o.id]); router.push(webOrderHref(o.id, pathname + window.location.search)); };
  return (
    <div role="alert" className="no-print fixed bottom-12 left-1/2 z-40 flex w-[min(560px,calc(100vw-24px))] -translate-x-1/2 items-center gap-3 rounded-xl border-2 border-warning bg-card p-3 text-fg shadow-xl">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-warning-soft text-warning-ink"><ShoppingBag className="h-5 w-5" /></span>
      <div className="min-w-0 flex-1">
        <div className="font-bold">New order: {webOrderFrom(o)}</div>
        <div className="truncate text-sm text-fg-secondary">{o.guest_name || "Guest"} · {formatMoney(o.total_minor)}{waiting.length > 1 ? ` · ${waiting.length - 1} more waiting` : ""}</div>
      </div>
      <Button size="lg" onClick={open}>Open</Button>
      <button type="button" onClick={() => add([o.id])} aria-label="Close this alert" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-fg-secondary hover:bg-muted"><X className="h-5 w-5" /></button>
    </div>
  );
}
