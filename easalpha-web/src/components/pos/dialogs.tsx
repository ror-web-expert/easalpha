"use client";
import { useEffect, useRef, useState } from "react";
import { Banknote, Repeat, UserPlus } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { Customer, CustomerLookup, DiningTable, Order, OrderType } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { titleCase } from "@/lib/utils";
import type { CartCustomer } from "@/store/cart";
import { Badge, Button, Dialog, Field, Input, MoneyInput, Textarea, tableStatusVariant } from "@/components/ui";
import { cn } from "@/lib/utils";
import { customerDetails, newCustomerPrefill, toCartCustomer } from "@/lib/pos-customers";
import { moduleOn } from "@/lib/modules";
import type { OrderTakerOption } from "@/lib/pos-rules";
import { useCatalogStore } from "@/store/catalog";
import { CustomerSearch } from "./customer-search";
import { ReceivePaymentDialog } from "./receive-payment";

/**
 * onPick gets the customer and, for a new customer added with an address, that address's id: on a delivery order the
 * page puts it (or the customer's usual address) on the order. A delivery order's new-customer form asks for the
 * address (T3/F3).
 */
export function CustomerDialog({ open, onClose, onPick, onRepeat, orderType }: { open: boolean; onClose: () => void; onPick: (c: CartCustomer, addressId?: string) => void; onRepeat: (o: Order) => void; orderType?: OrderType }) {
  // Search by name or number (CustomerSearch), then use the customer or repeat their last order; or add a new one.
  const [picked, setPicked] = useState<Customer | null>(null);
  const [lastOrder, setLastOrder] = useState<Order | null>(null);
  const [adding, setAdding] = useState<{ name: string; phone: string; room: string; member_no: string; address: string; area: string } | null>(null);
  const delivery = orderType === "delivery";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Receive payment (khata collection) shows whenever customer accounts are on; a cashier without khata.collect is asked
  // for a manager's PIN inside it, so the counter can take a student's payment without the admin panel.
  const [receiving, setReceiving] = useState(false);
  const khataOn = moduleOn(useCatalogStore((s) => s.catalog?.business.settings), "customer_accounts");
  // Counts picks, so a slow lookup for an earlier pick never shows its last order on a later one.
  const pickNo = useRef(0);
  useEffect(() => { if (open) { pickNo.current++; setPicked(null); setLastOrder(null); setAdding(null); setError(null); setReceiving(false); } }, [open]);
  const choose = async (c: Customer) => {
    const n = ++pickNo.current;
    setPicked(c); setLastOrder(null); setError(null);
    // The last order (for one-tap repeat) comes with the phone lookup; a customer without a phone has none to repeat.
    if (c.phone) {
      try { const r = await api<CustomerLookup>("/customers/lookup", { auth: "pos", query: { phone: c.phone } }); if (n === pickNo.current && r.customer?.id === c.id) setLastOrder(r.last_order ?? null); } catch {}
    }
  };
  const searchAgain = () => { pickNo.current++; setPicked(null); setLastOrder(null); };
  const attach = (c: Customer, addressId?: string) => { onPick(toCartCustomer(c), addressId); onClose(); };
  const create = async () => {
    if (!adding) return;
    setBusy(true); setError(null);
    try {
      const phone = adding.phone.replace(/\s/g, "");
      const line1 = adding.address.trim();
      const addresses = delivery && line1 ? [{ line1, area: adding.area.trim() || null, is_default: true }] : undefined;
      const c = await api<Customer>("/customers", { method: "POST", auth: "pos", body: { name: adding.name.trim(), phone: phone && phone !== "+92" ? phone : null, room: adding.room.trim() || null, member_no: adding.member_no.trim() || null, source: "in_store", addresses } });
      attach(c, addresses ? c.addresses?.[0]?.id : undefined);
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title="Customer" description="Pick a recent customer, search by name or number, or add a new one. One tap repeats the last order." size="md">
      <div className="space-y-4">
        {adding ? (
          <form onSubmit={(e) => { e.preventDefault(); void create(); }} className="space-y-3 rounded-lg border p-3">
            <div className="text-sm font-semibold">New customer</div>
            <Input placeholder="Name" value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} className="h-12 text-base" autoFocus={!adding.name} />
            <Input type="tel" placeholder="Phone" value={adding.phone} onChange={(e) => setAdding({ ...adding, phone: e.target.value })} className="h-12 text-base" autoFocus={!!adding.name && adding.phone === "+92"} />
            {delivery ? (
              <div className="grid grid-cols-[2fr_1fr] gap-2">
                <Input placeholder="Delivery address" aria-label="Delivery address" value={adding.address} onChange={(e) => setAdding({ ...adding, address: e.target.value })} className="h-12 text-base" />
                <Input placeholder="Area" aria-label="Area" value={adding.area} onChange={(e) => setAdding({ ...adding, area: e.target.value })} className="h-12 text-base" />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Input placeholder="Room" value={adding.room} onChange={(e) => setAdding({ ...adding, room: e.target.value })} className="h-12 text-base" />
                <Input placeholder="Roll / ID no." value={adding.member_no} onChange={(e) => setAdding({ ...adding, member_no: e.target.value })} className="h-12 text-base" />
              </div>
            )}
            <div className="flex gap-2">
              <Button type="button" variant="secondary" size="lg" onClick={() => setAdding(null)}>Back</Button>
              <Button type="submit" size="lg" className="flex-1" disabled={!adding.name.trim()} loading={busy}><UserPlus className="h-4 w-4" /> Add customer</Button>
            </div>
          </form>
        ) : picked ? (
          <div className="space-y-3 rounded-lg border p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0"><div className="text-lg font-semibold">{picked.name}</div><div className="text-sm text-fg-secondary">{customerDetails(picked) || "No phone"} · {picked.orders_count} orders</div></div>
              {picked.balance_minor > 0 ? <Badge variant="warning">owes {formatMoney(picked.balance_minor)}</Badge> : null}
            </div>
            {picked.status !== "active" ? <p className="text-sm text-danger">This customer is {picked.status.replace("_", " ")}.</p> : null}
            <Button className="w-full" size="lg" onClick={() => attach(picked)}>Use this customer</Button>
            {khataOn && !picked.is_walk_in ? <Button className="w-full" size="lg" variant="secondary" onClick={() => setReceiving(true)}><Banknote className="h-4 w-4" /> Receive payment</Button> : null}
            {lastOrder ? (
              <Button className="w-full" size="lg" variant="secondary" onClick={() => { onPick(toCartCustomer(picked)); onRepeat(lastOrder); onClose(); }}>
                <Repeat className="h-4 w-4" /> Repeat last order · {formatMoney(lastOrder.total_minor)} · {lastOrder.items?.length} items
              </Button>
            ) : null}
            <Button className="w-full" variant="ghost" onClick={searchAgain}>Search again</Button>
          </div>
        ) : (
          <CustomerSearch autoFocus onPick={(c) => void choose(c)} onAddNew={(q) => setAdding({ ...newCustomerPrefill(q), room: "", member_no: "", address: "", area: "" })} />
        )}
        {error ? <p className="text-sm text-danger">{error}</p> : null}
      </div>
      {picked ? <ReceivePaymentDialog open={receiving} onClose={() => setReceiving(false)} customer={picked} onReceived={(b) => { if (b !== null) setPicked({ ...picked, balance_minor: b }); }} /> : null}
    </Dialog>
  );
}

export function TablePicker({ open, onClose, tables, current, onPick, onRefresh }: { open: boolean; onClose: () => void; tables: DiningTable[]; current: string | null; onPick: (t: DiningTable | null) => void; onRefresh: () => void }) {
  useEffect(() => { if (open) onRefresh(); }, [open, onRefresh]);
  return (
    <Dialog open={open} onClose={onClose} title="Pick a table" description="Occupied tables open their running order." size="lg" footer={<Button variant="secondary" onClick={() => { onPick(null); onClose(); }}>No table</Button>}>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
        {tables.map((t) => (
          <button key={t.id} onClick={() => { onPick(t); onClose(); }} className={cn("flex min-h-20 flex-col items-center justify-center rounded-lg border p-2", current === t.id ? "border-primary bg-primary-soft" : "bg-card hover:bg-muted")}>
            <span className="text-lg font-bold">{t.code}</span>
            <span className="text-xs text-fg-muted">{t.seats} seats</span>
            <Badge variant={tableStatusVariant(t.status)} className="mt-1">{titleCase(t.status)}</Badge>
          </button>
        ))}
        {!tables.length ? <p className="col-span-full py-8 text-center text-fg-muted">No tables set up for this branch.</p> : null}
      </div>
    </Dialog>
  );
}

/**
 * The waiter who took the order (docs/WAITER-ORDERS-PLAN-2026-12.md): the branch's active order takers as tiles, the
 * recently picked first, with a search for a long list. "No waiter" only when the order type does not need one.
 */
export function WaiterPicker({ open, onClose, options, current, allowNone, onPick, onRefresh }: { open: boolean; onClose: () => void; options: OrderTakerOption[]; current: string | null; allowNone: boolean; onPick: (w: OrderTakerOption | null) => void; onRefresh?: () => void }) {
  const [q, setQ] = useState("");
  useEffect(() => { if (open) { setQ(""); onRefresh?.(); } }, [open, onRefresh]);
  const shown = options.filter((o) => !q.trim() || o.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Dialog open={open} onClose={onClose} title="Waiter" description="Who took this order? The kitchen ticket, the bill and the daily report carry the name." size="lg"
      footer={allowNone ? <Button variant="secondary" onClick={() => { onPick(null); onClose(); }}>No waiter</Button> : <span className="text-sm text-fg-secondary">This order type needs a waiter.</span>}>
      {options.length > 8 ? <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" aria-label="Search waiters" className="mb-3 h-12 text-base" autoFocus /> : null}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
        {shown.map((w) => (
          <button key={w.id} onClick={() => { onPick(w); onClose(); }} className={cn("flex min-h-20 flex-col items-center justify-center rounded-lg border p-2 text-center", current === w.id ? "border-primary bg-primary-soft" : "bg-card hover:bg-muted")}>
            <span className="text-lg font-bold leading-tight">{w.name}</span>
            {w.role ? <span className="mt-1 text-xs text-fg-muted">{w.role}</span> : null}
          </button>
        ))}
        {!options.length ? <p className="col-span-full py-8 text-center text-fg-muted">No order takers at this branch yet. Add the waiters under Staff, Order Takers in the admin; the till lists them on its next sync.</p> : null}
        {options.length && !shown.length ? <p className="col-span-full py-8 text-center text-fg-muted">No waiter matches “{q}”.</p> : null}
      </div>
    </Dialog>
  );
}

export function OpenItemDialog({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (name: string, price_minor: number) => void }) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState(0);
  useEffect(() => { if (open) { setName(""); setPrice(0); } }, [open]);
  return (
    <Dialog open={open} onClose={onClose} title="Open item" description="An item that is not on the menu. Needs the open-item permission." size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => { onAdd(name, price); onClose(); }} disabled={!name.trim() || price <= 0}>Add</Button></>}>
      <div className="space-y-3">
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} className="h-12 text-base" autoFocus /></Field>
        <Field label="Price"><MoneyInput value={price} onChange={setPrice} className="h-12 text-base" /></Field>
      </div>
    </Dialog>
  );
}

export function PriceOverrideDialog({ open, onClose, current, onSet }: { open: boolean; onClose: () => void; current: number; onSet: (price: number | null) => void }) {
  const [price, setPrice] = useState(current);
  useEffect(() => { if (open) setPrice(current); }, [open, current]);
  return (
    <Dialog open={open} onClose={onClose} title="Change price" description="Sets a different price for this line. Without the price permission, a manager PIN is asked for when the order is saved." size="sm" footer={<><Button variant="secondary" onClick={() => { onSet(null); onClose(); }}>Remove override</Button><Button onClick={() => { onSet(price); onClose(); }}>Set price</Button></>}>
      <Field label="New unit price"><MoneyInput value={price} onChange={setPrice} className="h-12 text-base" autoFocus /></Field>
    </Dialog>
  );
}

export function ReasonDialog({ open, onClose, onConfirm, title, description, confirmLabel = "Confirm", loading, presets }: { open: boolean; onClose: () => void; onConfirm: (reason: string) => void; title: string; description?: string; confirmLabel?: string; loading?: boolean; presets?: string[] }) {
  const [reason, setReason] = useState("");
  useEffect(() => { if (open) setReason(""); }, [open]);
  return (
    <Dialog open={open} onClose={onClose} title={title} description={description} size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="destructive" loading={loading} disabled={!reason.trim()} onClick={() => onConfirm(reason.trim())}>{confirmLabel}</Button></>}>
      <div className="space-y-3">
        {presets?.length ? <div className="flex flex-wrap gap-2">{presets.map((p) => <button key={p} onClick={() => setReason(p)} className={cn("min-h-11 rounded-lg border px-3 text-sm", reason === p ? "border-primary bg-primary-soft" : "bg-card")}>{p}</button>)}</div> : null}
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" className="text-base" />
      </div>
    </Dialog>
  );
}

export function StaffMealDialog({ open, onClose, onConfirm }: { open: boolean; onClose: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  useEffect(() => { if (open) setReason(""); }, [open]);
  return (
    <Dialog open={open} onClose={onClose} title="Staff meal" description="The bill keeps its figures and writes the whole amount off on a Staff meal line, so the total is zero and the cost is tracked. A manager PIN is asked for when your role cannot mark staff meals. Tap Staff again to charge the order normally." size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => { onConfirm(reason.trim()); onClose(); }} disabled={!reason.trim()}>Mark as staff meal</Button></>}>
      <Field label="Who and why"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ali, lunch" className="h-12 text-base" autoFocus /></Field>
    </Dialog>
  );
}
