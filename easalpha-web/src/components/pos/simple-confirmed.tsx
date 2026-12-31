"use client";
// Simple mode phase 5 (docs/FLOWS.md/05-order-confirmed.html): the full confirmation screen, not a popup.
// The token number fills a navy block so the cashier can read it to the customer across the counter; under it the
// order's facts, then the five buttons the screen design carries.
import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import type { Receipt } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { useCatalogStore } from "@/store/catalog";
import { useDeviceStore } from "@/store/device";
import { printJob, receiptLines, orderSlipLines, type SlipItem, type SlipOrder, toastPrintFailed } from "@/lib/print";
import { clearUnprinted } from "@/lib/held-slips";
import { useModalFocus } from "@/components/ui/modal-focus";
import { SimplePill, typeBadgeClass, typeLabel } from "./simple-chrome";
import { tillKey } from "@/lib/till-keys";
import { cn } from "@/lib/utils";

export interface ConfirmedInfo {
  orderId: string;
  label: string | null;
  totalMinor: number;
  orderType: string;
  waiterName?: string | null;
  /** The Payment row's badge: "Paid" green, or "Unpaid, pay later" amber. */
  payment: { label: string; className: string };
  changeMinor?: number;
  /** Saved on the till while offline: it syncs when the connection returns. */
  offline: boolean;
  /** The paid order's receipt, for the Customer receipt button. An unpaid order has none yet. */
  receipt?: Receipt | null;
  /**
   * Everything "Print slip again" needs: the slip that printed. The whole order as slip items, or for items added to an
   * order the kitchen already had, the add-on slip with only those and the order's item count: a reprint of the whole
   * order there had the kitchen make it all again (review 3.1, 22 Dec 2026).
   */
  slip: { o: SlipOrder; items: SlipItem[]; addon?: boolean; totalItems?: number };
  /** Whether the order slip already went to the printer when the order was placed. */
  slipPrinted: boolean;
  /** That slip did not print (the error toast says why): the page says so instead of "sent to the printer". */
  slipFailed?: boolean;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-2 text-[15px]"><span className="text-fg-secondary">{label}</span>{children}</div>;
}

export function SimpleConfirmed({ info, onNew }: { info: ConfirmedInfo; onNew: () => void }) {
  const router = useRouter();
  const business = useCatalogStore((s) => s.catalog?.business);
  const device = useDeviceStore((s) => s.device);
  const settings = business?.settings;
  const currency = business?.currency;
  const [printing, setPrinting] = useState(false);
  // Print slip again here overrides what happened when the order was placed.
  const [slipAgain, setSlipAgain] = useState<"ok" | "failed" | null>(null);
  const slipFailed = slipAgain ? slipAgain === "failed" : !!info.slipFailed;
  const slipSent = slipAgain ? slipAgain === "ok" : info.slipPrinted && !info.slipFailed;
  const printReceipt = async () => {
    if (!info.receipt) return;
    setPrinting(true);
    const r = await printJob({ role: "receipt", lines: receiptLines(info.receipt, { settings }) }, { settings });
    setPrinting(false);
    if (!r.ok) toastPrintFailed("Could not print", r);
  };
  const printSlip = async () => {
    const r = await printJob({ role: "kitchen", lines: orderSlipLines(info.slip.o, info.slip.items, { settings, businessName: business?.name, addon: info.slip.addon, totalItems: info.slip.totalItems }) }, { settings });
    if (r.via !== "browser") setSlipAgain(r.ok ? "ok" : "failed");
    // The slip that did not print is on paper now: what saves sent with no slip (held-slips) is not printed again.
    if (r.ok) clearUnprinted(info.orderId);
    else toastPrintFailed("Could not print the slip", r);
  };
  // The page takes the keyboard, on New order (Enter starts the next order), and gives it back to the menu when it
  // closes. Left on the menu search behind it, a scan or typing there added items to the next order unseen (review of
  // 22 Dec 2026).
  const root = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useModalFocus(true, root);
  // F1 and Escape start the next order, as the till's keys do everywhere else.
  useEffect(() => {
    // A dialog open over the page (the customer receipt) takes its Escape first (escape-layer.ts). F1 always counts: the
    // till's own F1 handler may have marked the key already.
    const onKey = (e: KeyboardEvent) => { if (tillKey(e) === "F1" || (e.key === "Escape" && !e.defaultPrevented)) { e.preventDefault(); onNew(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const btn = "flex min-h-13 items-center justify-center rounded-[14px] text-[15px] font-bold transition hover:brightness-95 disabled:opacity-40";
  return (
    <div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} className="fixed inset-0 z-50 flex flex-col bg-page text-fg outline-none">
      <header className="flex flex-wrap items-center gap-3 bg-pos-bar px-6 py-3 text-white">
        <Image src="/brand/logo-mark.svg" alt="EasAlpha" width={40} height={40} priority unoptimized className="h-10 w-10 rounded-xl" />
        <div>
          <div className="text-sm font-bold leading-tight">{business?.name ?? "EasAlpha"}</div>
          <div className="text-[13px] text-white/70">{[device?.name, "EasAlpha"].filter(Boolean).join(" · ")}</div>
        </div>
        {slipFailed ? <SimplePill className="ml-auto bg-rose-100 px-3.5 py-2 text-rose-800">Order slip not printed</SimplePill>
          : slipSent ? <SimplePill className="ml-auto bg-teal-100 px-3.5 py-2 text-teal-800">Order slip sent to the printer</SimplePill> : null}
      </header>
      <main className="flex flex-1 items-center justify-center overflow-y-auto p-4">
        <div className="flex w-full max-w-[460px] flex-col items-center gap-4 rounded-xl border border-border bg-high p-7">
          <span className="grid h-[68px] w-[68px] place-items-center rounded-full bg-success-soft text-success-ink"><Check className="h-9 w-9" strokeWidth={2.4} /></span>
          <div className="text-center">
            <h1 id={titleId} className="text-xl font-bold">Order confirmed</h1>
            <p className="mt-1.5 text-[15px] text-fg-secondary">{info.offline ? "Saved on this till; it syncs when the connection returns." : slipFailed ? "The order is placed, but its slip did not print. Fix the printer, then press Print slip again." : slipSent ? "The order is placed and the slip is printing." : "The order is placed."}</p>
          </div>
          <div className="w-full rounded-xl bg-pos-bar p-4 text-center text-white">
            <div className="text-xs font-bold tracking-[0.08em] text-white/70">TOKEN NUMBER</div>
            <div className="text-[60px] font-bold leading-[1.1] tabular" data-testid="confirmed-token">{info.label ?? "—"}</div>
          </div>
          <div className="flex w-full flex-col gap-2.5">
            <Row label="Total amount"><span className="font-bold tabular">{formatMoney(info.totalMinor, currency)}</span></Row>
            {info.changeMinor ? <Row label="Change"><span className="font-bold tabular text-success-ink">{formatMoney(info.changeMinor, currency)}</span></Row> : null}
            <Row label="Payment"><SimplePill className={info.payment.className}>{info.payment.label}</SimplePill></Row>
            <Row label="Order type"><SimplePill className={typeBadgeClass(info.orderType)}>{typeLabel(info.orderType)}</SimplePill></Row>
            {info.waiterName ? <Row label="Waiter"><span className="font-semibold">{info.waiterName}</span></Row> : null}
            <Row label="Status"><SimplePill className={info.offline ? "bg-amber-100 text-amber-800" : "bg-green-100 text-green-800"}>{info.offline ? "Saved on till" : "Synced online"}</SimplePill></Row>
          </div>
          <div className="grid w-full grid-cols-2 gap-2.5">
            <button type="button" onClick={onNew} autoFocus className={cn(btn, "bg-cta text-white")}>New order</button>
            <button type="button" onClick={() => { onNew(); router.push(`/pos/orders?focus=${info.orderId}`); }} className={cn(btn, "bg-pos-bar text-white")}>View order</button>
            <button type="button" onClick={printReceipt} disabled={!info.receipt || printing} title={info.receipt ? undefined : "Prints once the order is paid"} className={cn(btn, "bg-blue-100 text-blue-800")}>Customer receipt</button>
            <button type="button" onClick={printSlip} className={cn(btn, "bg-teal-100 text-teal-800")}>Print slip again</button>
          </div>
          <button type="button" onClick={() => { onNew(); router.push("/pos/home"); }} className={cn(btn, "min-h-[50px] w-full border border-pos-bar bg-high font-semibold text-primary-ink")}>Go to Home</button>
        </div>
      </main>
    </div>
  );
}
