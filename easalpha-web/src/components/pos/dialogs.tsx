"use client";
import { useEffect, useRef, useState } from "react";
import { Banknote, Check, ChevronRight, Info, Repeat, Search, UserPlus, UserRound, UserX, Users } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { Customer, CustomerLookup, DiningTable, Order, OrderType } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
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
import { useRollOwner } from "./roll-check";
import { avatarTint, initials } from "./simple-chrome";

/** The big orange button of the simple till (docs/FLOWS.md): one clear next step. */
const CTA = "flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-cta px-4 text-base font-bold text-white transition hover:brightness-110 disabled:opacity-50";
/** A soft tile for a second choice: tinted icon chip, label, and a line under it. */
function ChoiceTile({ icon, tint, label, sub, onClick }: { icon: React.ReactNode; tint: string; label: string; sub?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-16 items-center gap-3 rounded-2xl border border-border bg-high p-3 text-left transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm">
      <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-xl", tint)}>{icon}</span>
      <span className="min-w-0 flex-1"><span className="block text-[15px] font-bold">{label}</span>{sub ? <span className="block truncate text-[13px] text-fg-muted">{sub}</span> : null}</span>
      <ChevronRight className="h-4.5 w-4.5 shrink-0 text-fg-muted" />
    </button>
  );
}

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
    // The answer is also the server's copy of the customer (asked for by id when there is no phone): its balance and
    // limit go on the card and on the order. 29 Dec 2026 review: a pick from "Recent on this till" kept the figures
    // the till had, however old. Not reachable: the till's own figures stay.
    try {
      let fresh: Customer | undefined;
      if (c.phone) {
        const r = await api<CustomerLookup>("/customers/lookup", { auth: "pos", query: { phone: c.phone } });
        if (n === pickNo.current && r.customer?.id === c.id) setLastOrder(r.last_order ?? null);
        fresh = r.customer;
      } else {
        fresh = await api<Customer>(`/customers/${c.id}`, { auth: "pos" });
      }
      if (n === pickNo.current && fresh?.id === c.id) setPicked((p) => (p?.id === c.id ? { ...p, ...fresh } : p));
    } catch {}
  };
  const searchAgain = () => { pickNo.current++; setPicked(null); setLastOrder(null); };
  const attach = (c: Customer, addressId?: string) => { onPick(toCartCustomer(c), addressId); onClose(); };
  const rollOwner = useRollOwner(adding?.member_no ?? "");
  const create = async () => {
    if (!adding || rollOwner) return;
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
    <Dialog open={open} onClose={onClose} title="Customer" description="Search by name or number, or add a new customer. One tap repeats the last order." size="md"
      tone="navy" icon={<UserRound className="h-6 w-6" />}>
      <div className="space-y-4 pb-4">
        {adding ? (
          <form onSubmit={(e) => { e.preventDefault(); void create(); }} className="space-y-3">
            <div className="flex items-center gap-3 rounded-2xl bg-success-soft p-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-green-100 text-green-800"><UserPlus className="h-5.5 w-5.5" /></span>
              <span className="min-w-0">
                <span className="block text-base font-bold">New customer</span>
                <span className="block text-[13px] text-fg-secondary">{delivery ? "The name, a phone and where the order goes." : "A name is enough. A phone finds them again next time."}</span>
              </span>
            </div>
            <Input placeholder="Name" value={adding.name} onChange={(e) => setAdding({ ...adding, name: e.target.value })} className="h-12 rounded-xl text-base" autoFocus={!adding.name} />
            <Input type="tel" placeholder="Phone" value={adding.phone} onChange={(e) => setAdding({ ...adding, phone: e.target.value })} className="h-12 rounded-xl text-base" autoFocus={!!adding.name && adding.phone === "+92"} />
            {delivery ? (
              <div className="grid grid-cols-[2fr_1fr] gap-2">
                <Input placeholder="Delivery address" aria-label="Delivery address" value={adding.address} onChange={(e) => setAdding({ ...adding, address: e.target.value })} className="h-12 rounded-xl text-base" />
                <Input placeholder="Area" aria-label="Area" value={adding.area} onChange={(e) => setAdding({ ...adding, area: e.target.value })} className="h-12 rounded-xl text-base" />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Input placeholder="Room" value={adding.room} onChange={(e) => setAdding({ ...adding, room: e.target.value })} className="h-12 rounded-xl text-base" />
                <Input placeholder="Roll / Employee no." aria-label="Roll / Employee no." aria-invalid={!!rollOwner} value={adding.member_no} onChange={(e) => setAdding({ ...adding, member_no: e.target.value })} className="h-12 rounded-xl text-base" />
              </div>
            )}
            {rollOwner ? <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink">This number already belongs to {rollOwner.name}{rollOwner.khata_no ? ` (Khata ${rollOwner.khata_no})` : ""}. Check it, or go back and pick them from the search.</p> : null}
            <div className="flex gap-2 pt-1">
              <Button type="button" variant="secondary" size="lg" className="min-h-14 rounded-2xl" onClick={() => setAdding(null)}>Back</Button>
              <button type="submit" className={cn(CTA, "flex-1")} disabled={!adding.name.trim() || busy || !!rollOwner}><UserPlus className="h-5 w-5" /> {busy ? "Adding…" : "Add customer"}</button>
            </div>
          </form>
        ) : picked ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3.5 rounded-2xl bg-page p-4">
              <span className={cn("grid h-14 w-14 shrink-0 place-items-center rounded-full text-lg font-bold", avatarTint(picked.id))}>{initials(picked.name)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-lg font-bold">{picked.name}</span>
                <span className="block truncate text-sm text-fg-secondary">{customerDetails(picked) || "No phone"}</span>
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-[14px] bg-page px-3 py-2.5"><div className="text-xs text-fg-secondary">Orders</div><div className="text-[17px] font-bold tabular">{picked.orders_count}</div></div>
              <div className={cn("rounded-[14px] px-3 py-2.5", picked.balance_minor > 0 ? "bg-red-100 text-red-900" : picked.balance_minor < 0 ? "bg-green-100 text-green-900" : "bg-page")}>
                <div className="text-xs opacity-80">{picked.balance_minor > 0 ? "Owes" : picked.balance_minor < 0 ? "Advance" : "Balance"}</div>
                <div className="truncate text-[17px] font-bold tabular">{picked.balance_minor ? formatMoney(Math.abs(picked.balance_minor)) : "No dues"}</div>
              </div>
              <div className="rounded-[14px] bg-page px-3 py-2.5"><div className="text-xs text-fg-secondary">Last order</div><div className="truncate text-[15px] font-bold leading-[26px]">{picked.last_order_at ? formatDate(picked.last_order_at) : "None yet"}</div></div>
            </div>
            {picked.status !== "active" ? <p className="rounded-xl bg-red-100 px-3 py-2 text-sm font-semibold text-red-800">This customer is {picked.status.replace("_", " ")}.</p> : null}
            <button type="button" className={CTA} onClick={() => attach(picked)}><Check className="h-5 w-5" /> Use this customer</button>
            {lastOrder || (khataOn && !picked.is_walk_in) ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {lastOrder ? <ChoiceTile icon={<Repeat className="h-5 w-5" />} tint="bg-violet-100 text-violet-800" label="Repeat last order" sub={`${formatMoney(lastOrder.total_minor)} · ${lastOrder.items?.length ?? 0} items`} onClick={() => { onPick(toCartCustomer(picked)); onRepeat(lastOrder); onClose(); }} /> : null}
                {khataOn && !picked.is_walk_in ? <ChoiceTile icon={<Banknote className="h-5 w-5" />} tint="bg-green-100 text-green-800" label="Receive payment" sub="Khata payment" onClick={() => setReceiving(true)} /> : null}
              </div>
            ) : null}
            <button type="button" onClick={searchAgain} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-fg-secondary hover:bg-muted hover:text-fg"><Search className="h-4 w-4" />Search again</button>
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
 * The waiter who took the order (docs/FLOWS.md): the branch's active order takers as tiles, the
 * recently picked first, with a search for a long list. "No waiter" only when the order type does not need one.
 */
export function WaiterPicker({ open, onClose, options, current, allowNone, onPick, onRefresh }: { open: boolean; onClose: () => void; options: OrderTakerOption[]; current: string | null; allowNone: boolean; onPick: (w: OrderTakerOption | null) => void; onRefresh?: () => void }) {
  const [q, setQ] = useState("");
  useEffect(() => { if (open) { setQ(""); onRefresh?.(); } }, [open, onRefresh]);
  const shown = options.filter((o) => !q.trim() || o.name.toLowerCase().includes(q.trim().toLowerCase()));
  const choose = (w: OrderTakerOption | null) => { onPick(w); onClose(); };
  return (
    <Dialog open={open} onClose={onClose} title="Choose the waiter" description="Who took this order? The kitchen slip, the bill and the day's report carry the name." size="lg"
      tone="navy" icon={<Users className="h-6 w-6" />}
      footer={allowNone ? (
        <button type="button" onClick={() => choose(null)} className={cn("flex min-h-12 items-center gap-2 rounded-xl border px-4 text-sm font-bold transition", current === null ? "border-2 border-cta bg-cta-soft text-fg" : "border-border-strong bg-high text-fg hover:bg-muted")}>
          <UserX className="h-4.5 w-4.5" /> No waiter
        </button>
      ) : (
        <span className="flex items-center gap-2 rounded-xl bg-amber-100 px-3.5 py-2.5 text-sm font-semibold text-amber-900"><Info className="h-4.5 w-4.5 shrink-0" /> This order type needs a waiter.</span>
      )}>
      {options.length > 8 ? (
        <label className="mb-4 flex min-h-12 items-center gap-2 rounded-xl border border-border bg-page px-3 text-fg-muted focus-within:border-2 focus-within:border-pos-bar focus-within:bg-high">
          <Search className="h-4.5 w-4.5 shrink-0" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name" aria-label="Search waiters" autoFocus className="min-w-0 flex-1 bg-transparent text-base text-fg outline-none placeholder:text-fg-muted" />
        </label>
      ) : null}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {shown.map((w) => {
          const on = current === w.id;
          return (
            <button key={w.id} type="button" aria-pressed={on} onClick={() => choose(w)}
              className={cn("relative flex min-h-[76px] items-center gap-3 rounded-2xl p-3 text-left transition hover:-translate-y-0.5 hover:shadow-sm", on ? "border-2 border-cta bg-cta-soft" : "border border-border bg-high hover:border-primary/40")}>
              <span className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-full text-base font-bold", avatarTint(w.id))}>{initials(w.name)}</span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 break-words text-base font-bold leading-tight">{w.name}</span>
                <span className="mt-0.5 block truncate text-[13px] text-fg-muted">{w.role || "Waiter"}</span>
              </span>
              {on ? <span className="absolute -right-2 -top-2 grid h-7 w-7 place-items-center rounded-full bg-cta text-white ring-[3px] ring-high"><Check className="h-4 w-4" strokeWidth={3} /></span> : null}
            </button>
          );
        })}
      </div>
      {!options.length ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-sky-100 text-sky-800"><Users className="h-7 w-7" /></span>
          <p className="text-base font-bold">No waiters at this branch yet</p>
          <p className="max-w-md text-sm text-fg-secondary">Add them in the admin under Staff, Order Takers. This till lists them the next time it syncs.</p>
        </div>
      ) : null}
      {options.length && !shown.length ? <p className="py-8 text-center text-fg-muted">No waiter matches “{q}”.</p> : null}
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
