"use client";
// ARFAPOS spec "Promotions": cards Total | Active | Sold Out | Units Sold; Search promotions | Grid or list view; Create Promotion.
// Units Sold is how often a promotion was applied; Sold Out means the unit limit is reached.
import { useMemo, useState } from "react";
import { LayoutGrid, List, Percent, Plus, Pencil, Trash2 } from "lucide-react";
import type { Promotion } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { COUPON_CODE_HINT, NO_CODE_BADGE, NO_CODE_CELL, promotionHasCode } from "@/lib/promotion-labels";
import { useLocalState } from "@/lib/hooks";
import { Cards, FilterBar, PageHeader, SearchInput } from "@/components/admin/page";
import { useList, useRemove, useSave } from "@/components/admin/crud";
import { Badge, Button, Checkbox, ConfirmDialog, Dialog, EmptyState, Field, Input, Loading, MoneyInput, Select, SummaryCard, Table, Tabs, TBody, TD, TH, THead, TR } from "@/components/ui";
import { cn } from "@/lib/utils";

type View = "grid" | "list";
const discountOf = (p: Promotion) => `${p.kind === "percent" ? `${p.value}%` : formatMoney(p.value * 100)} off`;
const whenOf = (p: Promotion) => `${p.days?.length ? p.days.join(", ") : "Any day"}${p.start_time ? ` ${p.start_time}–${p.end_time}` : ""}${p.valid_from ? ` · ${p.valid_from} → ${p.valid_to ?? "…"}` : ""}`;
const statusBadge = (p: Promotion) => p.sold_out ? <Badge variant="danger">Sold out</Badge> : p.active ? <Badge variant="success">Active</Badge> : <Badge>Inactive</Badge>;
const toForm = (p: Promotion): Form => ({ id: p.id, name: p.name, kind: p.kind, value: p.value, coupon_code: p.coupon_code ?? "", applies_to: p.applies_to ?? "order", days: p.days ?? [], start_time: p.start_time ?? "", end_time: p.end_time ?? "", valid_from: p.valid_from ?? "", valid_to: p.valid_to ?? "", unit_limit: p.unit_limit ?? "", min_order_minor: p.min_order_minor ?? 0, active: p.active });

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
interface Form { id?: string; name: string; kind: string; value: number; coupon_code: string; applies_to: string; days: string[]; start_time: string; end_time: string; valid_from: string; valid_to: string; unit_limit: number | ""; min_order_minor: number; active: boolean }
const blank: Form = { name: "", kind: "percent", value: 10, coupon_code: "", applies_to: "order", days: [], start_time: "", end_time: "", valid_from: "", valid_to: "", unit_limit: "", min_order_minor: 0, active: true };

export default function PromotionsPage() {
  const list = useList<Promotion>("promotions", "/promotions");
  const save = useSave<Form>(["promotions"], (f) => (f.id ? `/promotions/${f.id}` : "/promotions"), { onSuccess: () => setForm(null) });
  const remove = useRemove(["promotions"], (id) => `/promotions/${id}`);
  const [form, setForm] = useState<Form | null>(null);
  const [del, setDel] = useState<Promotion | null>(null);
  const [q, setQ] = useState("");
  const [layout, setLayout] = useLocalState<View>("promotions.view", "grid");
  const nul = (s: string) => (s ? s : (null as unknown as string));
  const all = useMemo(() => list.data ?? [], [list.data]);
  const rows = useMemo(() => { const n = q.trim().toLowerCase(); return n ? all.filter((p) => p.name.toLowerCase().includes(n) || (p.coupon_code ?? "").toLowerCase().includes(n)) : all; }, [all, q]);
  const totals = useMemo(() => ({ total: all.length, active: all.filter((p) => p.active && !p.sold_out).length, soldOut: all.filter((p) => p.sold_out).length, unitsSold: all.reduce((s, p) => s + (p.units_sold ?? 0), 0) }), [all]);
  const rowButtons = (p: Promotion) => (
    <>
      <Button variant="ghost" size="icon-sm" onClick={() => setForm(toForm(p))} aria-label="Edit" title="Edit"><Pencil className="h-4 w-4" /></Button>
      <Button variant="ghost" size="icon-sm" onClick={() => setDel(p)} aria-label="Delete" title="Delete"><Trash2 className="h-4 w-4 text-danger" /></Button>
    </>
  );
  return (
    <>
      <PageHeader icon={Percent} title="Promotions" description="Limited promotional offers with a stock of units: percent or fixed discounts, coupons and happy hours." actions={<Button onClick={() => setForm(blank)}><Plus className="h-4 w-4" /> Create Promotion</Button>} />
      <Cards>
        <SummaryCard label="Total" value={totals.total} sub="promotions" />
        <SummaryCard label="Active" value={totals.active} sub="running now" tone="success" />
        <SummaryCard label="Sold Out" value={totals.soldOut} sub="unit limit reached" tone="danger" />
        <SummaryCard label="Units Sold" value={totals.unitsSold} sub="times applied to orders" tone="info" />
      </Cards>
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder="Search promotions" />
        <Tabs<View> value={layout} onChange={setLayout} className="ml-auto" items={[
          { value: "grid", label: <span className="flex items-center gap-1.5"><LayoutGrid className="h-4 w-4" /> Grid</span> },
          { value: "list", label: <span className="flex items-center gap-1.5"><List className="h-4 w-4" /> List</span> },
        ]} />
      </FilterBar>
      {list.isLoading ? <Loading /> : !rows.length ? (
        <EmptyState icon={Percent} title={q ? "No promotions match" : "No promotions yet"} hint={q ? "Try another name or coupon code." : "A promotion is a discount for a time, a coupon code or a happy hour."} action={q ? undefined : <Button size="sm" onClick={() => setForm(blank)}><Plus className="h-4 w-4" /> Create Promotion</Button>} />
      ) : layout === "grid" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {rows.map((p) => {
            const pct = p.unit_limit ? Math.min(100, Math.round((p.units_sold / p.unit_limit) * 100)) : null;
            return (
              <div key={p.id} className={cn("flex flex-col rounded-2xl border bg-card p-4 transition-shadow hover:shadow-[var(--shadow-pop)]", !p.active && "opacity-80")}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-2xl font-bold leading-7 text-heading tabular">{discountOf(p)}</div>
                    <h3 className="mt-0.5 truncate text-[15px] font-semibold text-heading">{p.name}</h3>
                  </div>
                  {statusBadge(p)}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                  {promotionHasCode(p) ? <Badge variant="info" className="font-mono">{p.coupon_code}</Badge> : <Badge variant="warning">{NO_CODE_BADGE}</Badge>}
                  {p.min_order_minor ? <Badge variant="outline">min {formatMoney(p.min_order_minor)}</Badge> : null}
                </div>
                <p className="mt-2 text-xs text-fg-secondary">{whenOf(p)}</p>
                <div className="mt-auto pt-3">
                  <div className="flex items-center justify-between text-xs text-fg-muted"><span>Units sold</span><span className="tabular">{p.units_sold}{p.unit_limit ? ` / ${p.unit_limit}` : " · unlimited"}</span></div>
                  {pct !== null ? <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", p.sold_out ? "bg-danger" : "bg-primary")} style={{ width: `${pct}%` }} /></div> : null}
                </div>
                <div className="mt-3 flex items-center justify-end border-t pt-1.5">{rowButtons(p)}</div>
              </div>
            );
          })}
        </div>
      ) : (
        <Table>
          <THead><tr><TH>Name</TH><TH>Discount</TH><TH>Coupon</TH><TH>When</TH><TH>Status</TH><TH right>Units sold</TH><TH right>Actions</TH></tr></THead>
          <TBody>
            {rows.map((p) => (
              <TR key={p.id}>
                <TD className="font-medium">{p.name}</TD>
                <TD>{discountOf(p)}{p.min_order_minor ? <span className="text-xs text-fg-muted"> min {formatMoney(p.min_order_minor)}</span> : null}</TD>
                <TD className="font-mono text-xs">{promotionHasCode(p) ? p.coupon_code : <span className="font-sans text-warning-ink">{NO_CODE_CELL}</span>}</TD>
                <TD className="text-xs text-fg-secondary">{whenOf(p)}</TD>
                <TD>{statusBadge(p)}</TD>
                <TD right>{p.units_sold}{p.unit_limit ? ` / ${p.unit_limit}` : ""}</TD>
                <TD right className="whitespace-nowrap">{rowButtons(p)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <Dialog open={!!form} onClose={() => setForm(null)} title={form?.id ? "Edit promotion" : "Create Promotion"}
        footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={save.isPending} disabled={!form?.name} onClick={() => form && save.mutate({ ...form, coupon_code: nul(form.coupon_code), start_time: nul(form.start_time), end_time: nul(form.end_time), valid_from: nul(form.valid_from), valid_to: nul(form.valid_to), unit_limit: form.unit_limit === "" ? (null as unknown as number) : form.unit_limit })}>Save</Button></>}>
        {form ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" className="sm:col-span-2"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
            <Field label="Kind"><Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}><option value="percent">Percent off</option><option value="fixed">Fixed amount off</option></Select></Field>
            <Field label={form.kind === "percent" ? "Percent" : "Amount (Rs)"}><Input type="number" min={0} value={form.value} onChange={(e) => setForm({ ...form, value: Number(e.target.value) })} /></Field>
            <Field label="Coupon code" hint={COUPON_CODE_HINT}><Input className="font-mono uppercase" value={form.coupon_code} onChange={(e) => setForm({ ...form, coupon_code: e.target.value.toUpperCase() })} /></Field>
            <Field label="Minimum order"><MoneyInput value={form.min_order_minor} onChange={(v) => setForm({ ...form, min_order_minor: v })} /></Field>
            <Field label="Start time"><Input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} /></Field>
            <Field label="End time"><Input type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} /></Field>
            <Field label="Valid from"><Input type="date" value={form.valid_from} onChange={(e) => setForm({ ...form, valid_from: e.target.value })} /></Field>
            <Field label="Valid to"><Input type="date" value={form.valid_to} onChange={(e) => setForm({ ...form, valid_to: e.target.value })} /></Field>
            <Field label="Unit limit" hint="Blank for unlimited"><Input type="number" min={0} value={form.unit_limit} onChange={(e) => setForm({ ...form, unit_limit: e.target.value === "" ? "" : Number(e.target.value) })} /></Field>
            <div className="flex items-end pb-2"><Checkbox label="Active" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /></div>
            <div className="flex flex-wrap gap-3 sm:col-span-2">{DAYS.map((d) => <Checkbox key={d} label={d} checked={form.days.includes(d)} onChange={(e) => setForm({ ...form, days: e.target.checked ? [...form.days, d] : form.days.filter((x) => x !== d) })} />)}</div>
          </div>
        ) : null}
      </Dialog>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={() => { if (del) remove.mutate(del.id, { onSuccess: () => setDel(null) }); }} title={`Delete ${del?.name}?`} description="The promotion is archived; past orders keep the discount they got." confirmLabel="Delete" destructive loading={remove.isPending} />
    </>
  );
}
