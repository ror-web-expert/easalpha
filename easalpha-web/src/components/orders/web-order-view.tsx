"use client";
// One guest's order from the website or a table card, on a page of its own (owner's request, 31 Dec 2026): who ordered,
// where it goes, every dish, the whole bill, and Approve and Reject. The till (/pos/qr?order=) and the admin panel
// (/admin/orders/qr?order=) show the same page. The caller sends the answer to the server.
import { useEffect, useState } from "react";
import { Check, Clock, MapPin, Phone, StickyNote, User, X } from "lucide-react";
import type { WebOrder } from "@/lib/types";
import { billRows } from "@/lib/bill";
import { formatMoney, formatQty } from "@/lib/money";
import { formatAgo, formatDateTime } from "@/lib/dates";
import { Badge, Button, Dialog, Textarea } from "@/components/ui";
import { cn } from "@/lib/utils";

const TYPE_LABEL: Record<string, string> = { delivery: "Delivery", takeaway: "Pickup", dine_in: "Dine in" };

export function rejectReasons(source: string): string[] {
  return ["Kitchen closed", "Item unavailable", ...(source === "online" ? ["Outside delivery area", "Phone not answered"] : ["Table not seated"]), "Duplicate", "Suspicious order"];
}

/** "Website delivery", "Website pickup" or "Table T4": where the order came from, in a few words. */
export function webOrderFrom(o: { source: string; order_type: string; table_code?: string | null }): string {
  if (o.source === "online") return `Website ${o.order_type === "delivery" ? "delivery" : "pickup"}`;
  return o.table_code ? `Table ${o.table_code}` : "QR order";
}

function Fact({ icon: Icon, label, children }: { icon: typeof User; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><Icon className="h-4 w-4" /></span>
      <div className="min-w-0"><div className="text-xs text-fg-secondary">{label}</div><div className="break-words font-medium">{children}</div></div>
    </div>
  );
}

export function WebOrderView({ order: o, currency = "PKR", busy, onApprove, onReject, footer }: {
  order: WebOrder; currency?: string; busy: "approve" | "reject" | null; onApprove: () => void;
  /** Answers true once the server took it, which closes the reason window. */
  onReject: (reason: string) => Promise<boolean>; footer?: React.ReactNode;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  useEffect(() => { if (rejecting) setReason(""); }, [rejecting]);
  const pending = o.qr_status === "pending";
  const lines = o.items.filter((i) => i.status !== "cancelled" || !pending);
  // A guest's round on a running order: only these lines wait, the rest is already being made.
  const round = pending && o.waiting_item_ids.length > 0 && o.waiting_item_ids.length < lines.length;
  const inclusive = o.items.filter((i) => i.tax_inclusive && i.status !== "cancelled").reduce((s, i) => s + i.line_tax_minor, 0);
  const rows = billRows({ subtotal_minor: o.subtotal_minor, discount_minor: o.discount_minor, service_charge_minor: o.service_charge_minor, delivery_charge_minor: o.delivery_charge_minor, tax_minor: o.tax_minor, tax_inclusive_minor: inclusive, tip_minor: o.tip_minor, total_minor: o.total_minor }, currency);
  const phone = o.guest_phone || o.customer_phone;
  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-2 text-2xl font-bold">{webOrderFrom(o)}</h2>
        <Badge variant="info">{TYPE_LABEL[o.order_type] ?? o.order_type}</Badge>
        <Badge variant={pending ? "warning" : o.qr_status === "rejected" ? "danger" : "success"}>{pending ? "Waiting for approval" : o.qr_status === "rejected" ? "Rejected" : "Approved"}</Badge>
        {o.day_number || o.serial ? <span className="text-sm text-fg-secondary">Order {o.day_number ?? o.label}</span> : null}
      </div>
      {!pending ? (
        <p role="status" className={cn("rounded-lg px-4 py-3 font-medium", o.qr_status === "rejected" ? "bg-danger-soft text-danger" : "bg-success-soft text-success-ink")}>
          {o.qr_status === "rejected" ? `This order was rejected${o.void_reason ? ` (${o.void_reason.replace(/^QR rejected: /, "")})` : ""}. Nothing more to do.` : "This order is already approved and with the kitchen. Nothing more to do."}
        </p>
      ) : null}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[1fr_340px] lg:grid-rows-[auto_1fr] lg:items-start">
        <section aria-label="Items" className="lg:row-span-2 overflow-hidden rounded-xl border bg-card">
          <h3 className="border-b px-4 py-3 font-semibold">{round ? "Items (new ones wait for approval)" : "Items"}</h3>
          <ul className="divide-y">
            {lines.map((i) => (
              <li key={i.id} className={cn("flex items-start gap-3 px-4 py-3", i.status === "cancelled" && "opacity-60 line-through")}>
                <span className="min-w-10 rounded-md bg-muted px-2 py-0.5 text-center font-bold tabular">{formatQty(i.quantity)}</span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{i.name}{round && o.waiting_item_ids.includes(i.id) ? <Badge variant="warning" className="ml-2">New</Badge> : null}</div>
                  {i.modifiers?.length ? <div className="text-sm text-fg-secondary">{i.modifiers.map((m) => `+ ${m.name}`).join(", ")}</div> : null}
                  {i.notes ? <div className="text-sm italic text-fg-secondary">“{i.notes}”</div> : null}
                  <div className="text-sm text-fg-secondary">{formatMoney(i.unit_price_minor + i.modifiers_minor, currency)} each</div>
                </div>
                <span className="font-semibold tabular">{formatMoney(i.line_subtotal_minor, currency)}</span>
              </li>
            ))}
          </ul>
          <dl className="space-y-1 border-t bg-muted/50 px-4 py-3">
            {rows.map((r) => <div key={r.key} className={cn("flex justify-between text-sm", r.info && "text-fg-secondary")}><dt>{r.label}</dt><dd className="tabular">{formatMoney(r.amount_minor, currency)}</dd></div>)}
            <div className="flex justify-between border-t pt-2 text-xl font-bold"><dt>Total</dt><dd className="tabular">{formatMoney(o.total_minor, currency)}</dd></div>
          </dl>
        </section>
          <section aria-label="Customer" className="space-y-4 rounded-xl border bg-card p-4">
            <Fact icon={User} label="Customer">{o.guest_name || o.customer_name || "No name given"}</Fact>
            {phone ? <Fact icon={Phone} label="Phone"><a href={`tel:${phone}`} className="tabular underline-offset-2 hover:underline">{phone}</a></Fact> : null}
            {o.address_text ? <Fact icon={MapPin} label="Deliver to">{o.address_text}</Fact> : null}
            <Fact icon={Clock} label={pending ? "Ordered" : "Placed"}>{formatDateTime(o.created_at)}{pending ? <span className="block text-sm font-normal text-fg-secondary">{formatAgo(o.created_at)}</span> : null}</Fact>
            {o.notes ? <Fact icon={StickyNote} label="Note from the customer">{o.notes}</Fact> : null}
          </section>
          {/* Below 1024 px the two buttons stay at the foot of the screen while a long order scrolls. */}
          {pending ? (
            <div className="sticky bottom-0 z-10 grid grid-cols-2 gap-3 bg-page py-3 lg:static lg:py-0">
              <Button variant="destructive" size="xl" onClick={() => setRejecting(true)} disabled={!!busy}><X className="h-5 w-5" /> Reject</Button>
              <Button size="xl" className="bg-success text-success-fg hover:bg-success hover:brightness-110" onClick={onApprove} loading={busy === "approve"} disabled={!!busy}><Check className="h-5 w-5" /> Approve</Button>
            </div>
          ) : null}
          {footer}
      </div>
      <Dialog open={rejecting && pending} onClose={() => setRejecting(false)} title="Reject this order?" description={round ? "The customer sees the reason. Only the new items are taken off; the rest of the bill stays." : "The customer sees the reason."} size="sm"
        footer={<><Button variant="secondary" onClick={() => setRejecting(false)}>Cancel</Button><Button variant="destructive" loading={busy === "reject"} disabled={!reason.trim()} onClick={async () => { if (await onReject(reason.trim())) setRejecting(false); }}>Reject order</Button></>}>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">{rejectReasons(o.source).map((r) => <button type="button" key={r} aria-pressed={reason === r} onClick={() => setReason(r)} className={cn("min-h-11 rounded-lg border px-3 text-sm", reason === r ? "border-primary bg-primary-soft" : "bg-card")}>{r}</button>)}</div>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" aria-label="Reason" className="text-base" />
        </div>
      </Dialog>
    </div>
  );
}
