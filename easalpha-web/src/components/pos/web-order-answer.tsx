"use client";
// Approve and Reject on the order page itself (owner, 1 Jan 2027), for an order from the website or a table card that
// still waits. Delivery alone does not mean the website: a cashier takes deliveries too. What waits comes from the live
// queue the alert and the Web orders list read, so an order answered on another till loses these buttons here.
import { useState } from "react";
import { Check, Globe, X } from "lucide-react";
import { errorMessage } from "@/lib/api";
import type { LocalOrder } from "@/lib/db";
import { serverToLocal, storeServerOrder } from "@/lib/pos-actions";
import { acceptQrOrder, rejectQrOrder } from "@/lib/till-extras";
import type { Order } from "@/lib/types";
import { rejectReasons, webOrderFrom } from "@/components/orders/web-order-view";
import { Button } from "@/components/ui";
import { toast } from "@/store/toast";
import { ReasonDialog } from "./dialogs";
import { refreshLive, useLiveStore } from "./live";

/** The queue's row for this order while it waits to be answered. */
export const useWaitingWebOrder = (id: string | undefined) => useLiveStore((s) => (id ? s.pending.find((o) => o.id === id) ?? null : null));

export function WebOrderAnswer({ orderId, onAnswered }: { orderId: string; onAnswered?: (o: LocalOrder) => void }) {
  const o = useWaitingWebOrder(orderId);
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [rejecting, setRejecting] = useState(false);
  if (!o) return null;
  const answer = async (kind: "approve" | "reject", call: () => Promise<Order>, said: string) => {
    setBusy(kind);
    try {
      const order = await call();
      const local = await storeServerOrder(order).catch(() => serverToLocal(order));
      setRejecting(false);
      toast.success(said);
      onAnswered?.(local);
    } catch (e) { toast.error(kind === "approve" ? "Could not approve" : "Could not reject", errorMessage(e)); }
    finally { setBusy(null); void refreshLive(); }
  };
  return (
    <section aria-label="Waiting for approval" className="flex flex-wrap items-center gap-3 rounded-[10px] border-2 border-warning bg-warning-soft px-3.5 py-3 text-warning-ink">
      <Globe className="h-5 w-5 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-bold">{webOrderFrom(o)} · waiting for approval</div>
        <div className="text-xs">Approve sends it to the kitchen.{o.waiting_items?.length && o.status !== "draft" ? ` New: ${o.waiting_items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}` : ""}</div>
      </div>
      <Button variant="destructive" size="lg" disabled={!!busy} onClick={() => setRejecting(true)}><X className="h-5 w-5" /> Reject</Button>
      <Button size="lg" className="bg-teal-700 text-white hover:bg-teal-800" disabled={!!busy} loading={busy === "approve"} onClick={() => void answer("approve", () => acceptQrOrder(o.id), "Approved and sent to the kitchen")}><Check className="h-5 w-5" /> Approve</Button>
      <ReasonDialog open={rejecting} onClose={() => setRejecting(false)} onConfirm={(reason) => void answer("reject", () => rejectQrOrder(o.id, reason), "Order rejected")}
        title={`Reject ${o.table_code ? `table ${o.table_code}` : o.label}`} description="The guest sees the reason." confirmLabel="Reject order" loading={busy === "reject"} presets={rejectReasons(o.source)} />
    </section>
  );
}
