"use client";
// The till's "order is ready" beep and message, on the New order and Orders screens (30 Dec 2026).
import { useCallback, useEffect, useRef } from "react";
import type { LocalOrder } from "@/lib/db";
import { useReadyAlert } from "@/lib/orders-feed";
import { kdsAlerts } from "@/lib/pos-rules";
import { useBeep } from "@/components/kitchen/auth";
import { useCatalogStore } from "@/store/catalog";
import { toast } from "@/store/toast";
import { kitchenTimer } from "@/lib/kitchen-timer";
import { orderName } from "./orders-list";

/** The sound follows Settings, Point of Sale, KDS Alerts (new-order sound); the message always shows. */
export function useTillReadyAlert(rows: LocalOrder[]) {
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  const sound = kdsAlerts(settings).newOrderSound;
  const beep = useBeep();
  useReadyAlert(rows, useCallback((ready) => {
    // Moved by the clock, not by the cook: the food may not be there, so nobody is called to collect it (31 Dec 2026).
    const byClock = ready.filter((o) => o.kitchen_auto === "ready");
    if (byClock.length) toast.info(`${byClock.map(orderName).join(", ")} passed the kitchen's time limit`, "It was moved to Ready automatically. Check with the kitchen.");
    ready = ready.filter((o) => o.kitchen_auto !== "ready");
    if (!ready.length) return;
    if (sound) beep([660, 990]);
    toast.info(`${ready.map(orderName).join(", ")} ${ready.length === 1 ? "is" : "are"} ready`, ready.length === 1 && ready[0].table_code ? `Table ${ready[0].table_code}` : undefined);
  }, [sound, beep]));
  // The kitchen has not started an order in time: said once per order, and only when it has just become late.
  const notice = kitchenTimer(settings).tillNotice;
  const told = useRef<Set<string> | null>(null);
  useEffect(() => {
    const late = rows.filter((o) => o.kitchen_late_at && !o.ready_at && !o.kitchen_auto && !["voided", "refunded"].includes(o.status));
    const before = told.current;
    told.current = new Set([...(before ?? []), ...late.map((o) => o.id)]);
    if (!before || !notice) return;
    const fresh = late.filter((o) => !before.has(o.id) && Date.now() - new Date(o.kitchen_late_at as string).getTime() < 3 * 60_000);
    if (!fresh.length) return;
    if (sound) beep([880, 880]);
    toast.info(`Kitchen has not started ${fresh.map(orderName).join(", ")}`, "Please check with the kitchen.");
  }, [rows, notice, sound, beep]);
}
