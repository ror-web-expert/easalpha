"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CreditCard, BarChart3, Plus, Pencil, Trash2, UserPlus } from "lucide-react";
import { api } from "@/lib/api";
import type { Customer, MembershipCard, MembershipCardState, MembershipCardType, MembershipCardTypes, Page } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { Cards, FilterBar, PageHeader, SearchInput } from "@/components/admin/page";
import { useAction, useRemove, useSave } from "@/components/admin/crud";
import { CustomerPicker } from "@/components/admin/customers-picker";
import { ReadOnly, ReadOnlyNotice } from "@/components/admin/read-only";
import { useCan } from "@/store/auth";
import { Badge, Button, Card, CardBody, ConfirmDialog, Dialog, EmptyRow, Field, Input, Loading, MoneyInput, Select, SummaryCard, Switch, Table, TBody, TD, TH, THead, TR, Tabs } from "@/components/ui";

// ARFAPOS Settings > Membership Cards: card types (Gold, Platinum...) with their discount, the customers holding one,
// and ready-made cards to start from. A live card takes its discount off every till order for that customer.

type Tab = "holders" | "types" | "ready";
type StateFilter = MembershipCardState | "all";
interface TypeForm { id?: string; name: string; kind: "percent" | "fixed"; value: number; validity_months: string; max_discount_minor: number; min_order_minor: number; colour: string; active: boolean }
const blankType: TypeForm = { name: "", kind: "percent", value: 10, validity_months: "12", max_discount_minor: 0, min_order_minor: 0, colour: "#C9A227", active: true };
const READY: { name: string; kind: "percent" | "fixed"; value: number; validity_months: string; colour: string; blurb: string }[] = [
  { name: "Gold", kind: "percent", value: 10, validity_months: "12", colour: "#C9A227", blurb: "10% off every order for a year" },
  { name: "Platinum", kind: "percent", value: 15, validity_months: "12", colour: "#8A8D91", blurb: "15% off every order for a year" },
  { name: "Silver", kind: "percent", value: 5, validity_months: "12", colour: "#A7B0BA", blurb: "5% off every order for a year" },
  { name: "Student", kind: "percent", value: 10, validity_months: "6", colour: "#1976D2", blurb: "10% off for a term" },
  { name: "Staff family", kind: "percent", value: 20, validity_months: "", colour: "#2E7D32", blurb: "20% off, never expires" },
  { name: "Corporate", kind: "fixed", value: 100, validity_months: "12", colour: "#6A1B9A", blurb: "Rs 100 off each order for a year" },
];
const STATE_BADGE: Record<MembershipCardState, { label: string; variant: "success" | "warning" | "neutral" | "danger" }> = {
  live: { label: "Live", variant: "success" }, expiring: { label: "Expiring soon", variant: "warning" }, expired: { label: "Expired", variant: "neutral" }, suspended: { label: "Suspended", variant: "danger" }, cancelled: { label: "Cancelled", variant: "neutral" },
};
const discountOf = (t: Pick<MembershipCardType, "kind" | "value">) => t.kind === "percent" ? `${t.value}%` : `${formatMoney(Math.round(t.value * 100))} off`;

export default function MembershipCardsPage() {
  const [tab, setTab] = useState<Tab>("holders");
  const [state, setState] = useState<StateFilter>("live");
  const [typeId, setTypeId] = useState("");
  const [search, setSearch] = useState("");
  const types = useQuery({ queryKey: ["membership_card_types"], queryFn: () => api<MembershipCardTypes>("/membership_card_types") });
  const holders = useQuery({ queryKey: ["membership_cards", state, typeId, search], queryFn: () => api<Page<MembershipCard>>("/membership_cards", { query: { state, card_type_id: typeId || undefined, q: search || undefined, limit: 100 } }), enabled: tab === "holders" });
  const [typeForm, setTypeForm] = useState<TypeForm | null>(null);
  const [delType, setDelType] = useState<MembershipCardType | null>(null);
  const [assign, setAssign] = useState<{ customer: Customer | null; card_type_id: string; number: string; note: string } | null>(null);
  const [edit, setEdit] = useState<MembershipCard | null>(null);
  const KEYS = ["membership_card_types", "membership_cards"];
  const saveType = useSave<Record<string, unknown>>(KEYS, (f) => (f.id ? `/membership_card_types/${f.id}` : "/membership_card_types"), { onSuccess: () => setTypeForm(null) });
  const removeType = useRemove(KEYS, (id) => `/membership_card_types/${id}`, "Card type removed");
  const giveCard = useAction<Record<string, unknown>>(KEYS, (body) => api("/membership_cards", { method: "POST", body }), "Card assigned");
  const updateCard = useAction<{ id: string } & Record<string, unknown>>(KEYS, ({ id, ...body }) => api(`/membership_cards/${id}`, { method: "PATCH", body }), "Saved");
  const s = types.data?.summary;
  const typeList = types.data?.data ?? [];
  const openType = (f: TypeForm) => { setTypeForm(f); setTab("types"); };
  // A card type is a discount rule: the API saves one for Settings, Manage or Marketing only, as it does regular
  // discounts and vouchers. customers.manage alone assigns and suspends cards (29 Dec 2026 review: a cashier made a 99%
  // card). Without either, the card types show with their controls off.
  const TYPE_PERMS = ["settings.manage", "MARKETING"];
  const can = useCan();
  const canTypes = can(...TYPE_PERMS);
  const canCards = can("settings.manage", "customers.manage"); // the page's own ReadOnly, which has its note
  return (
    <ReadOnly perms={["settings.manage", "customers.manage"]}>
      <PageHeader icon={CreditCard} title="Membership Cards" description="Card types with their discount, and the customers who hold one. A live card takes its discount off every till order for that customer."
        actions={<>
          <Link href="/admin/reports/membership-cards" className="inline-flex h-10 items-center gap-2 rounded-full border border-primary px-5 text-sm font-medium text-primary hover:bg-primary-soft"><BarChart3 className="h-4 w-4" /> Report</Link>
          <Button variant="secondary" onClick={() => openType(blankType)} disabled={!canTypes} title={canTypes ? undefined : "Card types need Settings, Manage or Marketing"}><Plus className="h-4 w-4" /> New card type</Button>
          <Button onClick={() => setAssign({ customer: null, card_type_id: typeList.find((t) => t.active)?.id ?? "", number: "", note: "" })} disabled={!typeList.some((t) => t.active)} title={typeList.some((t) => t.active) ? undefined : "Make a card type first"}><UserPlus className="h-4 w-4" /> Assign card to customer</Button>
        </>} />
      <Cards>
        <SummaryCard label="Active card holders" value={s?.active_holders ?? 0} tone="primary" />
        <SummaryCard label="Expiring in 30 days" value={s?.expiring_30 ?? 0} tone="warning" />
        <SummaryCard label="Card types on" value={s?.types_on ?? 0} tone="info" />
        <SummaryCard label="Card discount this month" value={formatMoney(s?.discount_this_month_minor)} tone="success" />
      </Cards>
      <Tabs value={tab} onChange={setTab} className="mb-4" items={[{ value: "holders", label: "Card holders" }, { value: "types", label: "Card types" }, { value: "ready", label: "Ready-made cards" }]} />

      {tab === "holders" ? (
        <>
          <FilterBar>
            <SearchInput value={search} onChange={setSearch} placeholder="Search customer, phone or card no" />
            <Select value={typeId} onChange={(e) => setTypeId(e.target.value)} className="w-44"><option value="">All cards</option>{typeList.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
            <Tabs value={state} onChange={setState} items={[{ value: "live", label: "Live" }, { value: "expiring", label: "Expiring soon" }, { value: "expired", label: "Expired" }, { value: "suspended", label: "Suspended" }, { value: "cancelled", label: "Cancelled" }, { value: "all", label: "All" }]} />
          </FilterBar>
          {holders.isLoading ? <Loading /> : (
            <Table>
              <THead><tr><TH>Card No</TH><TH>Customer</TH><TH>Phone</TH><TH>Card</TH><TH>Issued</TH><TH>Expires</TH><TH>Status</TH><TH right>Actions</TH></tr></THead>
              <TBody>
                {holders.data?.data.length ? holders.data.data.map((c) => (
                  <TR key={c.id}>
                    <TD className="font-mono text-sm">{c.number}</TD>
                    <TD className="font-medium"><Link href={`/admin/customers/${c.customer_id}`} className="hover:underline">{c.customer_name ?? "Customer"}</Link></TD>
                    <TD className="text-fg-secondary">{c.customer_phone ?? "-"}</TD>
                    <TD>{c.card ?? "-"}</TD>
                    <TD className="text-fg-secondary">{formatDate(c.issued_on)}</TD>
                    <TD className="text-fg-secondary">{c.expires_on ? formatDate(c.expires_on) : "Never"}</TD>
                    <TD><Badge variant={STATE_BADGE[c.state].variant}>{STATE_BADGE[c.state].label}</Badge></TD>
                    <TD right className="whitespace-nowrap">
                      <Button variant="ghost" size="icon-sm" aria-label="Edit card" onClick={() => setEdit(c)}><Pencil className="h-4 w-4" /></Button>
                      {c.status === "live" ? <Button variant="ghost" size="sm" onClick={() => updateCard.mutate({ id: c.id, status: "suspended" })}>Suspend</Button> : c.status === "suspended" ? <Button variant="ghost" size="sm" onClick={() => updateCard.mutate({ id: c.id, status: "live" })}>Resume</Button> : null}
                    </TD>
                  </TR>
                )) : <EmptyRow colSpan={8} icon={CreditCard} action={typeList.some((t) => t.active) ? <Button size="sm" onClick={() => setAssign({ customer: null, card_type_id: typeList.find((t) => t.active)?.id ?? "", number: "", note: "" })}>Assign card to customer</Button> : undefined}>No {state === "all" ? "" : STATE_BADGE[state as MembershipCardState]?.label.toLowerCase() + " "}cards{search ? " match this search" : ""}</EmptyRow>}
              </TBody>
            </Table>
          )}
        </>
      ) : null}

      {tab !== "holders" && !canTypes && canCards ? <ReadOnlyNotice perms={TYPE_PERMS} /> : null}
      <fieldset disabled={!canTypes} className="contents">
      {tab === "types" ? (
        types.isLoading ? <Loading /> : (
          <Table>
            <THead><tr><TH>Card</TH><TH>Discount</TH><TH>Validity</TH><TH right>Max discount</TH><TH right>Min order</TH><TH right>Live holders</TH><TH>Status</TH><TH right>Actions</TH></tr></THead>
            <TBody>
              {typeList.length ? typeList.map((t) => (
                <TR key={t.id}>
                  <TD className="font-medium"><span className="mr-2 inline-block h-3 w-3 rounded-full align-middle" style={{ background: t.colour ?? "#999" }} />{t.name}</TD>
                  <TD>{discountOf(t)}</TD>
                  <TD>{t.validity_months ? `${t.validity_months} months` : "No expiry"}</TD>
                  <TD right>{t.max_discount_minor ? formatMoney(t.max_discount_minor) : "-"}</TD>
                  <TD right>{t.min_order_minor ? formatMoney(t.min_order_minor) : "-"}</TD>
                  <TD right>{t.live_holders ?? 0}</TD>
                  <TD><Switch checked={t.active} onChange={(v) => saveType.mutate({ id: t.id, active: v })} label={t.active ? "On" : "Off"} /></TD>
                  <TD right className="whitespace-nowrap">
                    <Button variant="ghost" size="icon-sm" aria-label="Edit" onClick={() => setTypeForm({ id: t.id, name: t.name, kind: t.kind, value: t.value, validity_months: t.validity_months?.toString() ?? "", max_discount_minor: t.max_discount_minor ?? 0, min_order_minor: t.min_order_minor, colour: t.colour ?? "#C9A227", active: t.active })}><Pencil className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon-sm" aria-label="Delete" onClick={() => setDelType(t)}><Trash2 className="h-4 w-4 text-danger" /></Button>
                  </TD>
                </TR>
              )) : <EmptyRow colSpan={8} icon={CreditCard} action={<Button size="sm" onClick={() => setTab("ready")}>Pick a ready-made card</Button>}>No card types yet</EmptyRow>}
            </TBody>
          </Table>
        )
      ) : null}

      {tab === "ready" ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {READY.map((r) => (
            <Card key={r.name}>
              <CardBody className="space-y-3">
                <div className="flex items-center gap-3">
                  <span className="grid h-12 w-20 place-items-center rounded-lg text-sm font-semibold text-white shadow-sm" style={{ background: r.colour }}>{r.name}</span>
                  <div><h3 className="font-medium">{r.name}</h3><p className="text-sm text-fg-secondary">{r.blurb}</p></div>
                </div>
                <Button variant="secondary" size="sm" className="w-full" onClick={() => openType({ ...blankType, ...r })}>Use this card</Button>
              </CardBody>
            </Card>
          ))}
          <Card className="border-dashed">
            <CardBody className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <p className="text-sm text-fg-secondary">Your own name, discount, colour and validity.</p>
              <Button size="sm" onClick={() => openType(blankType)}><Plus className="h-4 w-4" /> Design your own</Button>
            </CardBody>
          </Card>
        </div>
      ) : null}
      </fieldset>

      <Dialog open={!!typeForm} onClose={() => setTypeForm(null)} title={typeForm?.id ? "Edit card type" : "New card type"} size="md"
        footer={<><Button variant="secondary" onClick={() => setTypeForm(null)}>Cancel</Button><Button loading={saveType.isPending} disabled={!typeForm?.name || !typeForm.value} onClick={() => typeForm && saveType.mutate({ ...typeForm, validity_months: typeForm.validity_months || null, max_discount_minor: typeForm.max_discount_minor || null })}>Save</Button></>}>
        {typeForm ? (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[1fr_100px]">
              <Field label="Name"><Input value={typeForm.name} onChange={(e) => setTypeForm({ ...typeForm, name: e.target.value })} placeholder="Gold" autoFocus /></Field>
              <Field label="Colour"><Input type="color" value={typeForm.colour} onChange={(e) => setTypeForm({ ...typeForm, colour: e.target.value })} className="h-10 p-1" /></Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Discount type"><Select value={typeForm.kind} onChange={(e) => setTypeForm({ ...typeForm, kind: e.target.value as "percent" | "fixed" })}><option value="percent">Percent off</option><option value="fixed">Fixed amount off</option></Select></Field>
              <Field label={typeForm.kind === "percent" ? "Percent" : "Amount (Rs)"}><Input type="number" min={0} value={typeForm.value} onChange={(e) => setTypeForm({ ...typeForm, value: Number(e.target.value) })} /></Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Validity (months)" hint="Blank: never expires"><Input type="number" min={1} value={typeForm.validity_months} onChange={(e) => setTypeForm({ ...typeForm, validity_months: e.target.value })} /></Field>
              <Field label="Max discount per order" hint="0: no cap"><MoneyInput value={typeForm.max_discount_minor} onChange={(v) => setTypeForm({ ...typeForm, max_discount_minor: v })} /></Field>
              <Field label="Minimum order" hint="0: any order"><MoneyInput value={typeForm.min_order_minor} onChange={(v) => setTypeForm({ ...typeForm, min_order_minor: v })} /></Field>
            </div>
            <Switch checked={typeForm.active} onChange={(v) => setTypeForm({ ...typeForm, active: v })} label="Card type is on" />
          </div>
        ) : null}
      </Dialog>
      <ConfirmDialog open={!!delType} onClose={() => setDelType(null)} onConfirm={() => { if (delType) removeType.mutate(delType.id, { onSuccess: () => setDelType(null) }); }} title={`Remove ${delType?.name}?`} description="Cards of this type stop giving a discount." confirmLabel="Remove" destructive loading={removeType.isPending} />

      <Dialog open={!!assign} onClose={() => setAssign(null)} title="Assign card to customer" size="sm"
        footer={<><Button variant="secondary" onClick={() => setAssign(null)}>Cancel</Button><Button loading={giveCard.isPending} disabled={!assign?.customer || !assign.card_type_id} onClick={() => assign && giveCard.mutate({ customer_id: assign.customer!.id, card_type_id: assign.card_type_id, number: assign.number || undefined, note: assign.note || undefined }, { onSuccess: () => { setAssign(null); setTab("holders"); } })}>Assign</Button></>}>
        {assign ? (
          <div className="space-y-3">
            <Field label="Customer"><CustomerPicker value={assign.customer} onChange={(c) => setAssign({ ...assign, customer: c })} autoFocus /></Field>
            <Field label="Card"><Select value={assign.card_type_id} onChange={(e) => setAssign({ ...assign, card_type_id: e.target.value })}>{typeList.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name} ({discountOf(t)})</option>)}</Select></Field>
            <Field label="Card number" hint="Blank: next number, like MC-0001"><Input value={assign.number} onChange={(e) => setAssign({ ...assign, number: e.target.value })} /></Field>
            <Field label="Note"><Input value={assign.note} onChange={(e) => setAssign({ ...assign, note: e.target.value })} /></Field>
          </div>
        ) : null}
      </Dialog>

      <Dialog open={!!edit} onClose={() => setEdit(null)} title={`Card ${edit?.number ?? ""}`} description={edit?.customer_name ?? undefined} size="sm"
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Close</Button><Button loading={updateCard.isPending} onClick={() => edit && updateCard.mutate({ id: edit.id, status: edit.status, expires_on: edit.expires_on, note: edit.note }, { onSuccess: () => setEdit(null) })}>Save</Button></>}>
        {edit ? (
          <div className="space-y-3">
            <Field label="Status"><Select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as MembershipCard["status"] })}><option value="live">Live</option><option value="suspended">Suspended</option><option value="cancelled">Cancelled</option></Select></Field>
            <Field label="Expires on" hint="Blank: never"><Input type="date" value={edit.expires_on ?? ""} onChange={(e) => setEdit({ ...edit, expires_on: e.target.value || null })} /></Field>
            <Field label="Note"><Input value={edit.note ?? ""} onChange={(e) => setEdit({ ...edit, note: e.target.value || null })} /></Field>
          </div>
        ) : null}
      </Dialog>
    </ReadOnly>
  );
}
