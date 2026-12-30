"use client";
// The till's "order is ready" beep and message, on the New order and Orders screens (30 Dec 2026).
import { useCallback } from "react";
import type { LocalOrder } from "@/lib/db";
import { useReadyAlert } from "@/lib/orders-feed";
import { kdsAlerts } from "@/lib/pos-rules";
import { useBeep } from "@/components/kitchen/auth";
import { useCatalogStore } from "@/store/catalog";
import { toast } from "@/store/toast";
import { orderName } from "./orders-list";

/** The sound follows Settings, Point of Sale, KDS Alerts (new-order sound); the message always shows. */
export function useTillReadyAlert(rows: LocalOrder[]) {
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  const sound = kdsAlerts(settings).newOrderSound;
  const beep = useBeep();
  useReadyAlert(rows, useCallback((ready) => {
    if (sound) beep([660, 990]);
    toast.info(`${ready.map(orderName).join(", ")} ${ready.length === 1 ? "is" : "are"} ready`, ready.length === 1 && ready[0].table_code ? `Table ${ready[0].table_code}` : undefined);
  }, [sound, beep]));
}
