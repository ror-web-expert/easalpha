"use client";
import { useState } from "react";
import { Printer, MessageCircle, Check, ChefHat, House } from "lucide-react";
import type { Receipt } from "@/lib/types";
import { api, errorMessage } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { Button, Dialog, Input } from "@/components/ui";
import { ReceiptView } from "./receipt";
import { ReviewCard } from "./review-card";
import { toast } from "@/store/toast";
import { isOnline } from "@/lib/sync";
import { useCatalogStore } from "@/store/catalog";
import { printJob, receiptLines, receiptSettings, orderSlipLines, toastPrintFailed } from "@/lib/print";
import { clearUnprinted } from "@/lib/held-slips";
import { settingBool } from "@/lib/pos-rules";
import { useRouter } from "next/navigation";

export function ReceiptDialog({ receipt, change, onClose, onNew, offline }: { receipt: Receipt | null; change?: number; onClose: () => void; onNew?: () => void; offline?: boolean }) {
  const [phone, setPhone] = useState("");
  const [sending, setSending] = useState(false);
  const [printing, setPrinting] = useState(false);
  const router = useRouter();
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  const branding = receiptSettings(settings, receipt);
  // Simple mode phase 5 (docs/FLOWS.md/05-order-confirmed.html): the big token number and its buttons.
  const simple = settingBool((settings ?? {}) as never, "pos.simple_mode", false);
  const printSlip = async () => {
    if (!receipt) return;
    const o = receipt.order;
    const items = receipt.lines.map((l) => ({ quantity: Number(l.quantity) || 0, name: l.name, notes: l.notes, modifiers: l.modifiers }));
    const r = await printJob({ role: "kitchen", lines: orderSlipLines({ label: o.label, order_type: o.order_type, table_code: o.table, waiter_name: o.waiter, cashier_name: o.cashier, guest_name: o.guest_name, customer_name: o.customer?.name ?? null }, items, { settings, businessName: receipt.business?.name }) }, { settings });
    // The whole order is on paper now: nothing a save sent waits for the next slip (held-slips).
    if (r.ok) clearUnprinted(o.id);
    else toastPrintFailed("Could not print the slip", r);
  };
  // Desktop app -> print server -> browser dialog (src/lib/print.ts); all three print the same fixed-width lines.
  const print = async () => {
    if (!receipt) return;
    setPrinting(true);
    const r = await printJob({ role: "receipt", lines: receiptLines(receipt, { settings }) }, { settings });
    setPrinting(false);
    if (!r.ok) { toastPrintFailed("Could not print", r); return; }
    if (isOnline()) api(`/orders/${receipt.order.id}/receipt/printed`, { method: "POST", auth: "pos" }).catch(() => {});
  };
  const send = async () => {
    if (!receipt) return;
    setSending(true);
    try {
      const r = await api<{ sent: boolean; to: string }>(`/orders/${receipt.order.id}/receipt/send`, { method: "POST", auth: "pos", body: { phone: phone || undefined } });
      // sent false: no WhatsApp phone is linked, so the receipt was only stored. The till used to say "sent" for those.
      if (r.sent) toast.success(`Receipt sent to ${r.to}`);
      else toast.error("Receipt not sent", "WhatsApp is not connected for this business. The owner connects it in the admin panel: Settings, WhatsApp.");
    } catch (e) { toast.error("Could not send", errorMessage(e)); }
    finally { setSending(false); }
  };
  return (
    <Dialog open={!!receipt} onClose={onClose} title={receipt?.duplicate ? "Receipt (duplicate)" : change ? `Paid · change ${formatMoney(change, receipt?.business.currency)}` : "Paid"} description={offline ? "Saved on this till; it syncs when the connection returns." : undefined} size="lg"
      footer={<>
        {simple ? <Button variant="secondary" onClick={() => { onClose(); router.push("/pos/home"); }}><House className="h-4 w-4" /> Home</Button> : null}
        {simple ? <Button variant="secondary" onClick={printSlip}><ChefHat className="h-4 w-4" /> Kitchen token</Button> : null}
        <Button variant="secondary" onClick={print} loading={printing}><Printer className="h-4 w-4" /> {simple ? "Customer receipt" : "Print"}</Button>
        {onNew ? <Button onClick={onNew}><Check className="h-4 w-4" /> New order (F1)</Button> : <Button onClick={onClose}>Done</Button>}
      </>}>
      {receipt ? (
        <div>
        {simple && !receipt.duplicate ? (
          <div className="mb-4 rounded-2xl bg-success-soft p-5 text-center">
            <div className="text-sm font-semibold uppercase tracking-wide text-success-ink">Order confirmed</div>
            <div className="text-6xl font-extrabold tracking-tight text-fg tabular">{receipt.order.label}</div>
            <div className="mt-1 text-sm text-fg-secondary">{formatMoney(receipt.totals.total_minor, receipt.business?.currency)} · give the customer this token number</div>
          </div>
        ) : null}
        <div className="grid gap-4 md:grid-cols-[1fr_280px]">
          <div className="print-area rounded-lg border bg-white p-2"><ReceiptView r={receipt} branding={branding} /></div>
          <div className="no-print space-y-4">
            {change ? <div className="rounded-lg bg-success-soft p-4 text-center"><div className="text-sm">Change due</div><div className="text-4xl font-bold tabular">{formatMoney(change, receipt.business?.currency)}</div></div> : null}
            <div className="rounded-lg border p-3">
              <div className="mb-2 text-sm font-semibold">Send by WhatsApp</div>
              <Input type="tel" placeholder={receipt.order.customer?.phone ?? "+92…"} value={phone} onChange={(e) => setPhone(e.target.value)} className="mb-2 h-12" />
              <Button variant="secondary" className="w-full" size="lg" onClick={send} loading={sending} disabled={offline || (!phone && !receipt.order.customer?.phone)}><MessageCircle className="h-4 w-4" /> Send</Button>
              {offline ? <p className="mt-1 text-xs text-fg-muted">Available when online.</p> : null}
            </div>
            {/* SPEC Reviews from the tablet: offered once the order is completed, skippable, online only (a reprint is not a new review). */}
            {!offline && !receipt.duplicate && isOnline() ? <ReviewCard orderId={receipt.order.id} orderLabel={receipt.order.label} /> : null}
          </div>
        </div>
        </div>
      ) : null}
    </Dialog>
  );
}
