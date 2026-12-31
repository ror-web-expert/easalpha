"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { QrCode, Check, X, Bell, ReceiptText, RefreshCw, Wifi, WifiOff, MapPin, Phone } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { acceptQrOrder, handleRequest, rejectQrOrder } from "@/lib/till-extras";
import { storeServerOrder } from "@/lib/pos-actions";
import type { QrOrder, TableRequest } from "@/lib/types";
import { formatMoney, formatQty } from "@/lib/money";
import { formatAgo, formatTime } from "@/lib/dates";
import { useCatalogStore } from "@/store/catalog";
import { toast } from "@/store/toast";
import { PosShell } from "@/components/pos/shell";
import { refreshLive, useLiveStore } from "@/components/pos/live";
import { ReasonDialog } from "@/components/pos/dialogs";
import { WebOrderScreen } from "@/components/pos/web-order-screen";
import { webOrderHref } from "@/components/pos/web-order-alert";
import { rejectReasons } from "@/components/orders/web-order-view";
import { Badge, Button, EmptyState } from "@/components/ui";
import { cn } from "@/lib/utils";

type Show = "all" | "table" | "web";
const SHOWS: { key: Show; label: string }[] = [{ key: "all", label: "All" }, { key: "table", label: "QR (tables)" }, { key: "web", label: "Web" }];

/** The orders waiting to be accepted: from a table's QR card, from the website, or both (the dashboard's two tiles). */
function QrOrdersList({ start }: { start: Show }) {
  const [show, setShow] = useState<Show>(start);
  const router = useRouter();
  const currency = useCatalogStore((s) => s.catalog?.business.currency);
  const { pending: every, requests, available, live, loading, lastAt } = useLiveStore();
  const pending = every.filter((o) => show === "all" || (show === "table") === !!o.table_code);
  const title = show === "web" ? "Web orders" : "QR orders";
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<QrOrder | null>(null);

  const accept = async (o: QrOrder) => {
    setBusy(o.id);
    try {
      const order = await acceptQrOrder(o.id);
      await storeServerOrder(order);
      toast.success(`${order.label} approved`, o.table_code ? `Table ${o.table_code} · sent to the kitchen` : "Sent to the kitchen");
      refreshLive();
    } catch (e) { toast.error("Could not approve", errorMessage(e)); refreshLive(); }
    finally { setBusy(null); }
  };
  const reject = async (reason: string) => {
    if (!rejecting) return;
    setBusy(rejecting.id);
    try {
      const order = await rejectQrOrder(rejecting.id, reason);
      await storeServerOrder(order);
      toast.success("Order rejected", reason);
      setRejecting(null);
      refreshLive();
    } catch (e) { toast.error("Could not reject", errorMessage(e)); refreshLive(); }
    finally { setBusy(null); }
  };
  const handle = async (r: TableRequest) => {
    setBusy(r.id);
    try { await handleRequest(r.id); toast.success(r.kind === "ask_bill" ? `Bill for table ${r.table_code} handled` : `Table ${r.table_code} attended`); refreshLive(); }
    catch (e) { toast.error("Could not update", errorMessage(e)); }
    finally { setBusy(null); }
  };

  return (
    <PosShell title={<span className="flex items-center gap-2">{title} {live ? <Wifi className="h-4 w-4 text-success" /> : <WifiOff className="h-4 w-4 text-fg-muted" />}{lastAt ? <span className="hidden text-xs text-fg-muted md:inline">updated {formatTime(lastAt)}</span> : null}</span>}
      simple={{ title, subtitle: <span className="flex items-center gap-1.5">{live ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}{live ? "Live" : "Not live"}{lastAt ? ` · updated ${formatTime(lastAt)}` : ""}</span> }}>
      <div className="flex h-full flex-col">
        {requests.length ? (
          <div className="flex gap-2 overflow-x-auto border-b bg-warning-soft/60 p-2">
            {requests.map((r) => (
              <div key={r.id} className="flex min-w-64 shrink-0 items-center gap-3 rounded-lg border bg-card p-2 shadow-sm">
                <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-lg", r.kind === "ask_bill" ? "bg-primary-soft" : "bg-accent-soft")}>{r.kind === "ask_bill" ? <ReceiptText className="h-5 w-5" /> : <Bell className="h-5 w-5" />}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">Table {r.table_code} · {r.kind === "ask_bill" ? "Bill" : "Waiter"}</div>
                  <div className="truncate text-xs text-fg-secondary">{r.guest_name || "Guest"} · {formatAgo(r.requested_at)}{r.note ? ` · ${r.note}` : ""}</div>
                </div>
                <Button size="lg" variant="secondary" onClick={() => handle(r)} loading={busy === r.id}><Check className="h-4 w-4" /> Handle</Button>
              </div>
            ))}
          </div>
        ) : null}
        <div className="flex items-center gap-2 border-b bg-card p-2">
          <div role="group" aria-label="Show" className="flex gap-1.5">{SHOWS.map((x) => <button key={x.key} type="button" aria-pressed={show === x.key} onClick={() => setShow(x.key)} className={cn("h-11 rounded-lg px-3 text-sm font-semibold", show === x.key ? "bg-teal-700 text-white" : "border bg-card hover:bg-muted")}>{x.label}</button>)}</div>
          <div className="text-sm text-fg-secondary">{available ? `${pending.length} waiting for approval · refreshes every 10 s` : "This login cannot see QR orders."}</div>
          <div className="flex-1" />
          <Button variant="secondary" size="lg" onClick={() => refreshLive()} loading={loading}><RefreshCw className="h-4 w-4" /> Refresh</Button>
        </div>
        <div className="grid flex-1 grid-cols-1 gap-2 overflow-y-auto p-2 sm:grid-cols-2 xl:grid-cols-3">
          {pending.map((o) => (
            <div key={o.id} className="flex min-h-40 flex-col rounded-lg border bg-card p-3 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-2xl font-bold">{o.table_code ? `Table ${o.table_code}` : o.label}</div>
                  <div className="text-sm text-fg-secondary">{o.guest_name || "Guest"} · {o.item_count} items · {formatAgo(o.created_at)}</div>
                </div>
                <Badge variant="warning">Pending</Badge>
              </div>
              {/* What waits for the cashier (a guest's round on a running order, or all of a new one), and for a website
                  delivery where it goes and whom to call (sync-auth#6). */}
              {o.waiting_items?.length ? <div className="mt-2 text-sm"><span className="text-fg-secondary">Waiting: </span>{o.waiting_items.map((i) => `${formatQty(i.quantity)} × ${i.name}`).join(", ")}</div> : null}
              {o.address_text || o.guest_phone ? (
                <div className="mt-1 space-y-0.5 text-sm text-fg-secondary">
                  {o.address_text ? <div className="flex items-start gap-1"><MapPin className="mt-0.5 h-4 w-4 shrink-0" />{o.address_text}</div> : null}
                  {o.guest_phone ? <div className="flex items-center gap-1"><Phone className="h-4 w-4 shrink-0" />{o.guest_phone}</div> : null}
                </div>
              ) : null}
              <div className="mt-2 text-sm text-fg-secondary">{o.notes ? <span className="italic">“{o.notes}”</span> : null}</div>
              <div className="mt-auto flex items-end justify-between gap-2 pt-2">
                <span className="text-xl font-semibold tabular">{formatMoney(o.total_minor, currency)}</span>
                <div className="flex gap-2">
                  <Button variant="secondary" size="lg" onClick={() => router.push(webOrderHref(o.id))}>Open</Button>
                  <Button variant="destructive" size="lg" onClick={() => setRejecting(o)} disabled={busy === o.id}><X className="h-5 w-5" /> Reject</Button>
                  <Button size="lg" onClick={() => accept(o)} loading={busy === o.id}><Check className="h-5 w-5" /> Approve</Button>
                </div>
              </div>
            </div>
          ))}
          {!pending.length ? <EmptyState icon={QrCode} title={show === "web" ? "No web orders waiting" : "No QR orders waiting"} hint={show === "web" ? "Orders from your website show here until you approve or reject them." : "Guests who order from a table card show here when the branch asks the cashier to accept first. Waiter calls and bill requests appear in the strip above."} className="col-span-full m-4" /> : null}
        </div>
      </div>
      <ReasonDialog open={!!rejecting} onClose={() => setRejecting(null)} onConfirm={reject} title={rejecting ? `Reject ${rejecting.table_code ? `table ${rejecting.table_code}` : rejecting.label}` : "Reject"} description="The guest sees the reason. Items already sent to the kitchen stay on the bill." confirmLabel="Reject order" loading={!!busy} presets={rejectReasons(rejecting?.source ?? "qr")} />
    </PosShell>
  );
}

/** The queue, or with ?order= the page of that one order (the alert, a push and Open come here). */
function QrOrders() {
  const params = useSearchParams();
  const id = params.get("order");
  return id ? <WebOrderScreen key={id} id={id} back={params.get("back")} /> : <QrOrdersList key={params.get("show") ?? "all"} start={(["table", "web"] as const).find((x) => x === params.get("show")) ?? "all"} />;
}

export default function QrOrdersPage() {
  return <Suspense fallback={null}><QrOrders /></Suspense>;
}
