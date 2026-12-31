"use client";
// The till's live feed of orders (B5 of the canteen speed work, 22 Dec 2026): the Action Cable orders channel, one
// socket shared by every screen that listens, each message's summary row written into the till's own copy at once
// (so the Orders panel shows a waiter's or a QR order without a refresh), and a short tone for an order that came from
// somewhere other than this till, when Settings, Point of Sale, POS Notifications has the sound on.
import { subscribe, type CableSubscription } from "@/lib/cable";
import { db } from "@/lib/db";
import { serverToLocal } from "@/lib/pos-actions";
import { settingBool } from "@/lib/pos-rules";
import { settingValue } from "@/lib/pricing";
import { playTone } from "@/lib/tones";
import { toast } from "@/store/toast";
import { OPEN_STATUSES } from "@/lib/order-views";
import type { Order, OrderSummary } from "@/lib/types";
import { useCatalogStore } from "@/store/catalog";
import { useDeviceStore } from "@/store/device";

export type OrderListener = (o: OrderSummary, isNew: boolean) => void;

const listeners = new Set<OrderListener>();
let sub: CableSubscription | null = null;
let token: string | null = null;
let lastTone = 0;

/** The alert for an order from elsewhere, in the tone the store chose. */
export function playNewOrderTone(tone: unknown = "chime") {
  // The Orders panel and the web order alert both hear of the same order: one chime, not two.
  if (Date.now() - lastTone < 3000) return;
  lastTone = Date.now();
  playTone(tone);
}

/** From the website or a table's QR card; anything else from another device is a tablet's or another till's. */
const fromWeb = (o: Pick<OrderSummary, "source">) => o.source === "online" || o.source === "qr";

/** Whether a broadcast order should chime here: open, and taken somewhere else (a tablet, the QR menu, the website). */
export function shouldChime(o: Pick<OrderSummary, "status" | "device_id" | "source">, isNew: boolean, myDeviceId: string | null | undefined, settings: Record<string, unknown> | null | undefined): boolean {
  if (!isNew || !OPEN_STATUSES.includes(o.status)) return false;
  if (o.device_id && myDeviceId && o.device_id === myDeviceId) return false;
  const web = settingBool(settings, "pos.notifications.new_order_sound", true);
  return fromWeb(o) ? web : settingBool(settings, "pos.tablet_alerts.sound", web);
}

async function onMessage(m: Record<string, unknown>) {
  if (m.type !== "order" || !m.order || typeof m.order !== "object") return;
  const o = m.order as OrderSummary;
  let isNew = false;
  try {
    const prev = await db.orders.get(o.id);
    isNew = !prev;
    // The till's own unsynced copy is the truth until the queue has sent it. A summary row keeps the lines already cached.
    if (!prev?.local_only) await db.orders.put(serverToLocal(o as Order, prev));
  } catch {}
  const settings = useCatalogStore.getState().catalog?.business.settings as Record<string, unknown> | undefined;
  const me = useDeviceStore.getState().device?.id;
  if (shouldChime(o, isNew, me, settings)) playNewOrderTone(settingValue(settings, fromWeb(o) ? "pos.web_alerts.tone" : "pos.tablet_alerts.tone", "chime"));
  if (isNew && !fromWeb(o) && o.device_id && o.device_id !== me && OPEN_STATUSES.includes(o.status) && settingBool(settings, "pos.tablet_alerts.popup", false)) toast.info(`New order ${o.label}`, "Placed on another device. It is in Orders.");
  listeners.forEach((l) => { try { l(o, isNew); } catch {} });
}

function ensureSocket() {
  const t = useDeviceStore.getState().session?.access_token ?? null;
  if (!t) return;
  if (sub && token === t) return;
  sub?.close();
  token = t;
  sub = subscribe("OrdersChannel", t, (m) => { void onMessage(m); });
}

/** Listens for order broadcasts while mounted; the socket opens with the first listener and closes with the last. */
export function listenToOrders(l: OrderListener): () => void {
  listeners.add(l);
  ensureSocket();
  return () => {
    listeners.delete(l);
    if (!listeners.size) { sub?.close(); sub = null; token = null; }
  };
}
