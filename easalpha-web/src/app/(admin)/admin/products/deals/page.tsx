"use client";
// ARFAPOS spec "Deals & Offers": cards Deals | Active; Search deals | Grid or list view; buttons Create Deal | Fav | View | Add |
// Edit | Delete; deal card Image | Active badge | Price | Name | Description | Products included (qty and name).
import { useMemo, useState } from "react";
import { Eye, Gift, LayoutGrid, List, Plus, Pencil, Star, Trash2 } from "lucide-react";
import type { Deal, Product } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { api } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";
import { Cards, FilterBar, PageHeader, SearchInput } from "@/components/admin/page";
import { useLocalState } from "@/lib/hooks";
import { TileImage } from "@/components/admin/catalog-grid";
import { useAction, useList, useRemove, useSave } from "@/components/admin/crud";
import { ImageUpload } from "@/components/admin/image-upload";
import { dealDatesProblem, dealDay } from "@/components/admin/catalog-helpers";
import { Badge, Button, Checkbox, ConfirmDialog, Dialog, EmptyState, Field, Input, KeyValue, Loading, MoneyInput, Select, SummaryCard, Table, Tabs, TBody, TD, TH, THead, TR, Textarea } from "@/components/ui";
import { cn } from "@/lib/utils";

interface ItemForm { product_id: string; variant_id: string; quantity: number; choice_group: string }
interface Form { id?: string; name: string; description: string; image_key: string; price_minor: number; active: boolean; show_online: boolean; is_favourite: boolean; valid_from: string; valid_to: string; items: ItemForm[] }
const blank: Form = { name: "", description: "", image_key: "", price_minor: 0, active: true, show_online: true, is_favourite: false, valid_from: "", valid_to: "", items: [{ product_id: "", variant_id: "", quantity: 1, choice_group: "" }] };
const blankItem: ItemForm = { product_id: "", variant_id: "", quantity: 1, choice_group: "" };
type View = "grid" | "list";
const toForm = (d: Deal): Form => ({ id: d.id, name: d.name, description: d.description ?? "", image_key: d.image_key ?? "", price_minor: d.price_minor, active: d.active, show_online: d.show_online, is_favourite: !!d.is_favourite, valid_from: dealDay(d.valid_from), valid_to: dealDay(d.valid_to), items: d.items.map((i) => ({ product_id: i.product_id, variant_id: i.variant_id ?? "", quantity: i.quantity, choice_group: i.choice_group ?? "" })) });

export default function DealsPage() {
  const list = useList<Deal>("deals", "/deals");
  const products = useQuery({ queryKey: ["products", "all"], queryFn: () => api<{ data: Product[] }>("/products", { query: { limit: 200 } }), select: (r) => r.data });
  const save = useSave<Record<string, unknown>>(["deals"], (f) => (f.id ? `/deals/${f.id}` : "/deals"), { onSuccess: () => setForm(null) });
  const remove = useRemove(["deals"], (id) => `/deals/${id}`);
  const favM = useAction<{ id: string; value: boolean }>(["deals"], ({ id, value }) => api(`/deals/${id}`, { method: "PATCH", body: { is_favourite: value } }));
  const [form, setForm] = useState<Form | null>(null);
  const [del, setDel] = useState<Deal | null>(null);
  const [view_, setView] = useState<Deal | null>(null);
  const [q, setQ] = useState("");
  const [layout, setLayout] = useLocalState<View>("deals.view", "grid");
  const pname = (id: string) => products.data?.find((p) => p.id === id)?.name ?? "?";
  const included = (d: Deal) => d.items.map((i) => `${i.quantity}× ${pname(i.product_id)}${i.choice_group ? ` [${i.choice_group}]` : ""}`);
  const rows = useMemo(() => {
    const all = list.data ?? [];
    const needle = q.trim().toLowerCase();
    return needle ? all.filter((d) => d.name.toLowerCase().includes(needle) || (d.description ?? "").toLowerCase().includes(needle) || d.items.some((i) => pname(i.product_id).toLowerCase().includes(needle))) : all;
  }, [list.data, q, products.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const activeCount = (list.data ?? []).filter((d) => d.active).length;
  // SPEC Add: one more product row on the deal, straight into the form.
  const addProduct = (d: Deal) => setForm({ ...toForm(d), items: [...toForm(d).items, { ...blankItem }] });
  const favBtn = (d: Deal) => <Button variant="ghost" size="icon-sm" onClick={() => favM.mutate({ id: d.id, value: !d.is_favourite })} aria-label={d.is_favourite ? "Remove from favourites" : "Fav"} aria-pressed={!!d.is_favourite} title="Fav" disabled={favM.isPending}><Star className={cn("h-4 w-4", d.is_favourite ? "fill-accent text-accent" : "text-fg-muted")} /></Button>;
  const rowButtons = (d: Deal) => (
    <>
      {favBtn(d)}
      <Button variant="ghost" size="icon-sm" onClick={() => setView(d)} aria-label="View" title="View"><Eye className="h-4 w-4" /></Button>
      <Button variant="ghost" size="icon-sm" onClick={() => addProduct(d)} aria-label="Add" title="Add a product to this deal"><Plus className="h-4 w-4" /></Button>
      <Button variant="ghost" size="icon-sm" onClick={() => setForm(toForm(d))} aria-label="Edit" title="Edit"><Pencil className="h-4 w-4" /></Button>
      <Button variant="ghost" size="icon-sm" onClick={() => setDel(d)} aria-label="Delete" title="Delete"><Trash2 className="h-4 w-4 text-danger" /></Button>
    </>
  );
  // Why Save is greyed, and Valid to before Valid from (S9: it was accepted).
  const datesProblem = form ? dealDatesProblem(form.valid_from, form.valid_to) : null;
  const blocker = !form ? null : !form.name.trim() ? "Enter a name to save." : !form.items.some((i) => i.product_id) ? "Add at least one product to save." : datesProblem;
  return (
    <>
      <PageHeader icon={Gift} title="Deals & Offers" description="Combo deals with an image, a price and the products included. Starred deals sit at the front of the till." actions={<Button onClick={() => setForm(blank)}><Plus className="h-4 w-4" /> Create Deal</Button>} />
      <Cards>
        <SummaryCard label="Deals" value={list.data?.length ?? 0} sub="combos on the till" />
        <SummaryCard label="Active" value={activeCount} sub={`${(list.data?.length ?? 0) - activeCount} inactive`} tone="success" />
      </Cards>
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder="Search deals" />
        <Tabs<View> value={layout} onChange={setLayout} className="ml-auto" items={[
          { value: "grid", label: <span className="flex items-center gap-1.5"><LayoutGrid className="h-4 w-4" /> Grid</span> },
          { value: "list", label: <span className="flex items-center gap-1.5"><List className="h-4 w-4" /> List</span> },
        ]} />
      </FilterBar>
      {list.isLoading ? <Loading /> : !rows.length ? (
        <EmptyState icon={Gift} title={q ? "No deals match" : "No deals yet"} hint={q ? "Try another name or product." : "A deal sells a few products together at one price, like a family meal."} action={q ? undefined : <Button size="sm" onClick={() => setForm(blank)}><Plus className="h-4 w-4" /> Create Deal</Button>} />
      ) : layout === "grid" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {rows.map((d) => (
            <div key={d.id} className={cn("group relative flex flex-col overflow-hidden rounded-2xl border bg-card transition-shadow hover:shadow-[var(--shadow-pop)]", !d.active && "opacity-80")}>
              <button type="button" onClick={() => setView(d)} className="relative block aspect-[16/9] overflow-hidden bg-muted text-left" aria-label={`View ${d.name}`}>
                <TileImage src={d.image_key} name={d.name} className={cn("h-full w-full transition-transform duration-300 group-hover:scale-[1.03]", !d.active && "grayscale")} />
                <Badge variant={d.active ? "success" : "neutral"} className="absolute left-2 top-2 shadow-[var(--elev-1)]">{d.active ? "Active" : "Inactive"}</Badge>
                <span className="absolute bottom-2 right-2 rounded-full bg-card px-2.5 py-1 text-sm font-bold text-heading shadow-[var(--elev-1)] tabular">{formatMoney(d.price_minor)}</span>
              </button>
              <div className="flex flex-1 flex-col px-3.5 pb-3 pt-3">
                <h3 className="line-clamp-1 text-[15px] font-semibold leading-5 text-heading">{d.name}</h3>
                <p className="mt-0.5 line-clamp-2 min-h-[2rem] text-xs text-fg-secondary">{d.description || "No description"}</p>
                <ul className="mt-2 space-y-0.5 text-xs text-fg-muted">
                  {included(d).slice(0, 4).map((line, i) => <li key={i} className="truncate">{line}</li>)}
                  {d.items.length > 4 ? <li>+{d.items.length - 4} more</li> : null}
                </ul>
                {d.valid_from || d.valid_to ? <p className="mt-2 text-[11px] text-fg-muted">{formatDate(d.valid_from) || "…"} – {formatDate(d.valid_to) || "…"}</p> : null}
              </div>
              <div className="flex items-center justify-end border-t px-2 py-1.5">{rowButtons(d)}</div>
            </div>
          ))}
        </div>
      ) : (
        <Table>
          <THead><tr><TH></TH><TH>Deal</TH><TH>Status</TH><TH right>Price</TH><TH>Products included</TH><TH>Valid</TH><TH right>Actions</TH></tr></THead>
          <TBody>
            {rows.map((d) => (
              <TR key={d.id}>
                <TD className="w-12"><TileImage src={d.image_key} name={d.name} className="h-9 w-9 shrink-0 rounded-md border [&>span]:text-xs" /></TD>
                <TD className="font-medium">{d.name}{d.description ? <div className="max-w-xs truncate text-xs font-normal text-fg-secondary">{d.description}</div> : null}</TD>
                <TD>{d.active ? <Badge variant="success">Active</Badge> : <Badge>Inactive</Badge>}</TD>
                <TD right className="font-medium">{formatMoney(d.price_minor)}</TD>
                <TD className="text-fg-secondary">{included(d).join(", ")}</TD>
                <TD className="text-fg-secondary">{d.valid_from || d.valid_to ? `${formatDate(d.valid_from) || "…"} – ${formatDate(d.valid_to) || "…"}` : "Always"}</TD>
                <TD right className="whitespace-nowrap">{rowButtons(d)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
      <Dialog open={!!view_} onClose={() => setView(null)} title={view_?.name ?? "Deal"} size="md"
        footer={<>{view_ ? <Button variant="secondary" onClick={() => { const d = view_; setView(null); setForm(toForm(d)); }}><Pencil className="h-4 w-4" /> Edit</Button> : null}<Button onClick={() => setView(null)}>Close</Button></>}>
        {view_ ? (
          <div className="space-y-3">
            <TileImage src={view_.image_key} name={view_.name} className="aspect-[16/9] w-full rounded-xl border" />
            <KeyValue items={[
              { label: "Price", value: <span className="font-semibold">{formatMoney(view_.price_minor)}</span> },
              { label: "Status", value: view_.active ? <Badge variant="success">Active</Badge> : <Badge>Inactive</Badge> },
              { label: "Online", value: view_.show_online ? "Shown on the website and app" : "Till only" },
              { label: "Valid", value: view_.valid_from || view_.valid_to ? `${formatDate(view_.valid_from) || "…"} – ${formatDate(view_.valid_to) || "…"}` : "Always" },
              { label: "Description", value: view_.description || "-" },
            ]} />
            <div>
              <div className="mb-1 text-xs font-medium text-fg-secondary">Products included</div>
              <ul className="divide-y rounded-lg border text-sm">{included(view_).map((line, i) => <li key={i} className="px-3 py-1.5">{line}</li>)}</ul>
            </div>
          </div>
        ) : null}
      </Dialog>
      <Dialog open={!!form} onClose={() => setForm(null)} title={form?.id ? "Edit deal" : "Create Deal"} size="lg"
        footer={<>{blocker ? <span className="mr-auto text-xs text-fg-muted" role="status">{blocker}</span> : null}<Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={save.isPending} disabled={!!blocker} title={blocker ?? undefined} onClick={() => form && save.mutate({ ...form, image_key: form.image_key || null, valid_from: form.valid_from || null, valid_to: form.valid_to || null, items: form.items.filter((i) => i.product_id) })}>Save</Button></>}>
        {form ? (
          <div className="space-y-3">
            <ImageUpload label="Deal image" value={form.image_key} onChange={(k) => setForm({ ...form, image_key: k ?? "" })} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
              <Field label="Price"><MoneyInput value={form.price_minor} onChange={(v) => setForm({ ...form, price_minor: v })} /></Field>
              <Field label="Valid from"><Input type="date" value={form.valid_from} onChange={(e) => setForm({ ...form, valid_from: e.target.value })} /></Field>
              <Field label="Valid to" error={datesProblem ?? undefined} hint={datesProblem ? undefined : "Both days count in full, in your time zone"}><Input type="date" min={form.valid_from || undefined} value={form.valid_to} onChange={(e) => setForm({ ...form, valid_to: e.target.value })} /></Field>
            </div>
            <Field label="Description" hint="Shown to customers on the website and the receipt"><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
            <div className="flex flex-wrap gap-4">
              <Checkbox label="Active" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
              <Checkbox label="Show online" checked={form.show_online} onChange={(e) => setForm({ ...form, show_online: e.target.checked })} />
              <Checkbox label="Favourite" checked={form.is_favourite} onChange={(e) => setForm({ ...form, is_favourite: e.target.checked })} />
            </div>
            <div className="flex items-center justify-between"><span className="text-xs font-medium text-fg-secondary">Items</span><Button size="sm" variant="secondary" onClick={() => setForm({ ...form, items: [...form.items, { ...blankItem }] })}><Plus className="h-4 w-4" /> Add</Button></div>
            {form.items.map((it, i) => {
              const prod = products.data?.find((p) => p.id === it.product_id);
              return (
                <div key={i} className="grid grid-cols-[2fr_1fr_80px_1fr_36px] gap-2">
                  <Select value={it.product_id} onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === i ? { ...x, product_id: e.target.value, variant_id: "" } : x)) })}><option value="">Product…</option>{products.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
                  <Select value={it.variant_id} disabled={!prod?.variants?.length} onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === i ? { ...x, variant_id: e.target.value } : x)) })}><option value="">Any variant</option>{prod?.variants?.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select>
                  <Input type="number" min={1} value={it.quantity} onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === i ? { ...x, quantity: Number(e.target.value) } : x)) })} />
                  <Input placeholder="Choice group" value={it.choice_group} onChange={(e) => setForm({ ...form, items: form.items.map((x, j) => (j === i ? { ...x, choice_group: e.target.value } : x)) })} />
                  <Button variant="ghost" size="icon-sm" onClick={() => setForm({ ...form, items: form.items.filter((_, j) => j !== i) })} aria-label="Remove"><Trash2 className="h-4 w-4 text-danger" /></Button>
                </div>
              );
            })}
            <p className="text-xs text-fg-muted">Items with the same choice group are alternatives: the cashier picks one.</p>
          </div>
        ) : null}
      </Dialog>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={() => { if (del) remove.mutate(del.id, { onSuccess: () => setDel(null) }); }} title={`Delete ${del?.name}?`} description="The deal is archived: past orders keep it and it leaves the till at the next sync." confirmLabel="Delete" destructive loading={remove.isPending} />
    </>
  );
}
