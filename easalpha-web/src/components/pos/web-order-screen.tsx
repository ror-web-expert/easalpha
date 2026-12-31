"use client";
// The till's page of one web or QR order: approve or reject it, then the next one waiting or back to where the cashier was.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, CheckCircle2, ListOrdered } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { acceptQrOrder, getWebOrder, rejectQrOrder } from "@/lib/till-extras";
import { storeServerOrder } from "@/lib/pos-actions";
import type { Order } from "@/lib/types";
import { WebOrderView } from "@/components/orders/web-order-view";
import { Button, Loading } from "@/components/ui";
import { useCatalogStore } from "@/store/catalog";
import { toast } from "@/store/toast";
import { refreshLive, useLiveStore } from "./live";
import { PosShell } from "./shell";
import { useSeenWebOrders, webOrderHref } from "./web-order-alert";

/** Only a page of the till is gone back to; anything else in the address is ignored. */
export const safeBack = (back: string | null) => (back && /^\/pos(?:[/?]|$)/.test(back) ? back : null);

export function WebOrderScreen({ id, back }: { id: string; back: string | null }) {
  const router = useRouter();
  const qc = useQueryClient();
  const currency = useCatalogStore((s) => s.catalog?.business.currency);
  const pending = useLiveStore((s) => s.pending);
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["till_web_order", id], queryFn: () => getWebOrder(id), refetchInterval: (r) => (r.state.data && r.state.data.qr_status !== "pending" ? false : 10_000), retry: 1 });
  const home = safeBack(back) ?? "/pos/qr";
  const others = pending.filter((o) => o.id !== id);
  const next = others[others.length - 1];

  const answer = async (kind: "approve" | "reject", call: () => Promise<Order>, said: string) => {
    setBusy(kind);
    try {
      const order = await call();
      await storeServerOrder(order).catch(() => {});
      await refreshLive();
      const left = useLiveStore.getState().pending.filter((o) => o.id !== id);
      toast.success(said);
      if (left.length) { setDone(said); void qc.invalidateQueries({ queryKey: ["till_web_order", id] }); } else router.replace(home);
      return true;
    } catch (e) {
      toast.error(kind === "approve" ? "Could not approve" : "Could not reject", errorMessage(e));
      void q.refetch(); // another till may have answered it: the page then says so
      void refreshLive();
      return false;
    } finally { setBusy(null); }
  };
  const goNext = () => { if (!next) return; useSeenWebOrders.getState().add([next.id]); router.replace(webOrderHref(next.id, safeBack(back) ?? undefined)); };
  const title = "Web order";
  return (
    <PosShell title={title} simple={{ title, subtitle: others.length ? `${others.length} more waiting` : undefined }}>
      <div className="p-4">
        <div className="mx-auto mb-4 flex max-w-5xl flex-wrap gap-2">
          <Button variant="secondary" size="lg" onClick={() => router.push(home)}><ArrowLeft className="h-4 w-4" /> Back</Button>
          {home !== "/pos/qr" ? <Button variant="secondary" size="lg" onClick={() => router.push("/pos/qr")}><ListOrdered className="h-4 w-4" /> All waiting orders{pending.length ? ` (${pending.length})` : ""}</Button> : null}
        </div>
        {done ? (
          <div role="status" className="mx-auto max-w-xl space-y-4 rounded-xl border bg-card p-6 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-success" />
            <div className="text-xl font-bold">{done}</div>
            <div className="flex flex-wrap justify-center gap-3">
              <Button variant="secondary" size="xl" onClick={() => router.replace(home)}>Go back</Button>
              {next ? <Button size="xl" onClick={goNext}>Next order ({others.length}) <ArrowRight className="h-5 w-5" /></Button> : null}
            </div>
          </div>
        ) : q.data ? (
          <WebOrderView order={q.data} currency={currency} busy={busy}
            onApprove={() => void answer("approve", () => acceptQrOrder(id), "Approved and sent to the kitchen")}
            onReject={(reason) => answer("reject", () => rejectQrOrder(id, reason), "Order rejected")}
            footer={q.data.qr_status !== "pending" && next ? <Button size="xl" className="w-full" onClick={goNext}>Next order ({others.length}) <ArrowRight className="h-5 w-5" /></Button> : null} />
        ) : q.error ? (
          <div className="mx-auto max-w-xl space-y-4 rounded-xl border bg-card p-6 text-center">
            <p className="font-medium">This order could not be opened. {errorMessage(q.error)}</p>
            <Button size="lg" onClick={() => void q.refetch()} loading={q.isFetching}>Try again</Button>
          </div>
        ) : <Loading />}
      </div>
    </PosShell>
  );
}
