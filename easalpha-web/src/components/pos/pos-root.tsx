"use client";
import { useCallback, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useDeviceStore } from "@/store/device";
import { useCartStore } from "@/store/cart";
import { useCatalogStore } from "@/store/catalog";
import { useCustomerStore } from "@/store/customers";
import { useStaffStore } from "@/store/staff";
import { keepsTillData, startSync, pullChanges } from "@/lib/sync";
import { loadCurrentShift, pruneOldOrders } from "@/lib/pos-actions";
import { settingBool } from "@/lib/pos-rules";
import { setQuietToasts } from "@/store/toast";
import { settingValue } from "@/lib/pricing";
import { simpleOn, useRememberTillScreen } from "@/lib/till-entry";
import { Loading } from "@/components/ui";
import { useAuthStore } from "@/store/auth";
import { useIdleLock } from "@/lib/use-idle-lock";
import { WebOrderAlert } from "./web-order-alert";

/** Client side of the till: service worker, route guards, sync, the inactivity lock and the touch-screen rules. */
export function PosRoot({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const hydrated = useDeviceStore((s) => s.hydrated);
  const deviceToken = useDeviceStore((s) => s.deviceToken);
  const session = useDeviceStore((s) => s.session);
  const lockMinutes = useDeviceStore((s) => s.lockMinutes);
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  // Settings, Point of Sale: pos.lock_minutes, 0 for never; the device store's 5 stands in until a catalog is downloaded.
  const lockAfter = Number(settingValue(settings, "pos.lock_minutes", lockMinutes));
  const lock = useDeviceStore((s) => s.lock);
  const catalogLoaded = useCatalogStore((s) => s.loaded);

  // The desktop app's Reload (up to 0.6.1) opens /setup, which brings the till back to the page noted here.
  useRememberTillScreen();

  // Touch screens: the page itself never scrolls, bounces or reloads under a finger (globals.css, touch-ui).
  useEffect(() => {
    document.documentElement.classList.add("touch-ui-root");
    return () => document.documentElement.classList.remove("touch-ui-root");
  }, []);

  // Settings, Point of Sale, "Simple mode size": compact or touch fixes the size; auto follows the screen (globals.css, --t-btn).
  const simpleTill = simpleOn(settings);
  const size = String(settingValue<unknown>(settings, "pos.simple_mode.size", "auto"));
  useEffect(() => {
    const root = document.documentElement;
    if (size === "compact" || size === "touch") root.dataset.tillSize = size; else delete root.dataset.tillSize;
    if (simpleTill) root.dataset.tillLook = "simple"; else delete root.dataset.tillLook;
    return () => { delete root.dataset.tillSize; delete root.dataset.tillLook; };
  }, [size, simpleTill]);

  const quiet = !settingBool(settings as Record<string, unknown> | undefined, "pos.notifications.toasts", true);
  useEffect(() => { setQuietToasts(quiet); return () => setQuietToasts(false); }, [quiet]);

  // Service worker for the installable till
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
    useCartStore.persist.rehydrate();
    useCatalogStore.getState().loadLocal();
    useCustomerStore.getState().load();
    useStaffStore.getState().load();
  }, []);

  // Route guards
  useEffect(() => {
    if (!hydrated) return;
    if (!deviceToken && pathname !== "/pos/pair") router.replace("/pos/pair");
    else if (deviceToken && !session && pathname !== "/pos/pin" && pathname !== "/pos/pair") router.replace("/pos/pin");
  }, [hydrated, deviceToken, session, pathname, router]);

  // Sync engine + catalog refresh once logged in, on a till, a tablet or a kiosk only: a kitchen display, rider phone or
  // token screen signed in here has no queue and may not download the till's catalogue or customers (review R4).
  // Started per person signed in, not per session object: a token refresh every 15 minutes stores a new session, and
  // restarting sync under a push still out sent its rows back to pending (final round, web-till#4).
  const tillData = useDeviceStore((s) => keepsTillData(s.device?.kind));
  const signedIn = useDeviceStore((s) => (s.session ? s.session.membership?.id ?? "signed-in" : null));
  useEffect(() => {
    if (!signedIn || !tillData) return;
    const stop = startSync();
    const cs = useCatalogStore.getState();
    // No payment methods means the catalogue came in before the PIN (the lock screen fetches it for the simple-mode
    // landing, and /payment_methods refuses a bare device token): a full refresh with the session fills them in.
    (cs.catalog && cs.paymentMethods.length ? pullChanges() : cs.refresh().catch(() => {})).then(() => loadCurrentShift());
    // The waiter picker's list: the active order takers, so a till set up a moment ago has them before its first pull.
    void useStaffStore.getState().refresh();
    // The offline customer search needs the whole list once (a till paired before it existed has none yet).
    void useCustomerStore.getState().downloadIfStale();
    pruneOldOrders();
    return stop;
  }, [signedIn, tillData]);

  useIdleLock(!!session, lockAfter, useCallback(() => { lock(); router.replace("/pos/pin"); }, [lock, router]));
  // Back from Expenses or Reports: what the PIN opened closes here, before anything else can use it.
  useEffect(() => { useAuthStore.getState().leaveTill(); }, []);

  // The root is exactly the visible screen (dvh leaves out the browser's address bar) and scrolls itself only when a
  // page is taller, such as the PIN pad on a short landscape tablet; the page behind never moves.
  if (!hydrated || (session && !catalogLoaded)) return <div className="till touch-ui h-dvh overflow-y-auto overscroll-none bg-page"><Loading /></div>;
  return <div className="till touch-ui h-dvh overflow-y-auto overscroll-none bg-page text-fg">{children}{signedIn && tillData ? <WebOrderAlert /> : null}</div>;
}
