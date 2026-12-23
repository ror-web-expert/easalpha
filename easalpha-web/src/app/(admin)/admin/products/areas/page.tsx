"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LayoutGrid, Plus, Pencil, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import type { Catalog, Membership, Page, SellingArea, SellingAreas } from "@/lib/types";
import { Cards, PageHeader } from "@/components/admin/page";
import { useAction, useRemove, useSave } from "@/components/admin/crud";
import { ReadOnly } from "@/components/admin/read-only";
import { Badge, Button, Card, CardBody, Checkbox, ConfirmDialog, Dialog, EmptyState, Field, Input, Loading, SummaryCard, Switch } from "@/components/ui";

// ARFAPOS Products > Areas: counters the shop sells from, each with its own categories and staff. A till assigned to an
// area (Settings, Signed-in devices) sees only the area's categories when "Limit this area's tills" is on.

interface Form { id?: string; name: string; category_ids: string[]; membership_ids: string[]; limit_tills: boolean; sort_order: number }
const blank: Form = { name: "", category_ids: [], membership_ids: [], limit_tills: false, sort_order: 0 };

export default function AreasPage() {
  const q = useQuery({ queryKey: ["selling_areas"], queryFn: () => api<SellingAreas>("/selling_areas") });
  const catalog = useQuery({ queryKey: ["catalog"], queryFn: () => api<Catalog>("/catalog") });
  const staff = useQuery({ queryKey: ["staff", "all"], queryFn: () => api<Page<Membership>>("/staff", { query: { limit: 200 } }), staleTime: 5 * 60_000 });
  const [form, setForm] = useState<Form | null>(null);
  const [del, setDel] = useState<SellingArea | null>(null);
  const save = useSave<Form>(["selling_areas"], (f) => (f.id ? `/selling_areas/${f.id}` : "/selling_areas"), { onSuccess: () => setForm(null) });
  const remove = useRemove(["selling_areas"], (id) => `/selling_areas/${id}`, "Area removed");
  const setting = useAction<Record<string, unknown>>(["selling_areas", "settings", "catalog"], (values) => api("/settings", { method: "PATCH", body: { values } }), "Saved");
  const categories = (catalog.data?.categories ?? []).filter((c) => !c.archived_at);
  const members = (staff.data?.data ?? []).map((m) => ({ id: m.id, name: m.user?.name ?? m.user_id.slice(0, 8) })).sort((a, b) => a.name.localeCompare(b.name));
  const nameOf = (id: string) => categories.find((c) => c.id === id)?.name ?? "?";
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const s = q.data?.summary;
  const areas = q.data?.data ?? [];
  return (
    <ReadOnly perms={["settings.manage", "menu.edit"]}>
      <PageHeader icon={LayoutGrid} title="Areas" description="Counters the shop sells from, each with its own categories and staff. A till assigned to an area shows that area's categories."
        actions={<Button onClick={() => setForm(blank)}><Plus className="h-4 w-4" /> New area</Button>} />
      <Cards>
        <SummaryCard label="Areas" value={s?.areas ?? 0} tone="primary" />
        <SummaryCard label="Categories in an area" value={s?.categories_in_area ?? 0} tone="info" />
        <SummaryCard label="Staff in an area" value={s?.staff_in_area ?? 0} tone="neutral" />
        <SummaryCard label="Sold at every area" value={s?.sold_everywhere ?? 0} sub="Categories in no area" tone="success" />
      </Cards>
      <Card className="mb-4">
        <CardBody className="flex flex-wrap items-center gap-x-8 gap-y-3">
          <Switch checked={q.data?.enabled === true} onChange={(v) => setting.mutate({ "pos.areas.enabled": v })} label="Use selling areas" />
          <Switch checked={q.data?.sell_only_own === true} onChange={(v) => setting.mutate({ "pos.areas.sell_only_own_categories": v })} label="Sell only this area's categories" disabled={q.data?.enabled !== true} />
        </CardBody>
      </Card>
      {q.isLoading ? <Loading /> : areas.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {areas.map((a) => (
            <Card key={a.id}>
              <CardBody className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-medium">{a.name}</h3>
                    <p className="text-sm text-fg-secondary">{a.categories_count} categories · {a.staff_count} staff · {a.tills_count} tills</p>
                  </div>
                  <div className="flex shrink-0">
                    <Button variant="ghost" size="icon-sm" aria-label="Edit" onClick={() => setForm({ id: a.id, name: a.name, category_ids: a.category_ids, membership_ids: a.membership_ids, limit_tills: a.limit_tills, sort_order: a.sort_order })}><Pencil className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon-sm" aria-label="Delete" onClick={() => setDel(a)}><Trash2 className="h-4 w-4 text-danger" /></Button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">{a.category_ids.length ? a.category_ids.map((id) => <Badge key={id} variant="outline">{nameOf(id)}</Badge>) : <span className="text-xs text-fg-muted">No categories yet</span>}</div>
                <Switch checked={a.limit_tills} onChange={(v) => save.mutate({ id: a.id, name: a.name, category_ids: a.category_ids, membership_ids: a.membership_ids, limit_tills: v, sort_order: a.sort_order })} label="Limit this area's tills to its categories" />
              </CardBody>
            </Card>
          ))}
        </div>
      ) : <EmptyState icon={LayoutGrid} title="No areas yet" hint="An area is a counter with its own categories and staff, such as Tuck shop or BBQ." action={<Button onClick={() => setForm(blank)}><Plus className="h-4 w-4" /> New area</Button>} />}
      <Dialog open={!!form} onClose={() => setForm(null)} title={form?.id ? "Edit area" : "New area"} size="md"
        footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={save.isPending} disabled={!form?.name} onClick={() => form && save.mutate(form)}>Save</Button></>}>
        {form ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
              <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Tuck shop" autoFocus /></Field>
              <Field label="Sort order"><Input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })} /></Field>
            </div>
            <Field label="Categories" hint="What this counter sells">
              <div className="grid max-h-48 gap-1 overflow-y-auto rounded-md border p-2 sm:grid-cols-2">
                {categories.map((c) => <Checkbox key={c.id} label={c.name} checked={form.category_ids.includes(c.id)} onChange={() => setForm({ ...form, category_ids: toggle(form.category_ids, c.id) })} />)}
                {!categories.length ? <span className="text-sm text-fg-muted">No categories in the catalog</span> : null}
              </div>
            </Field>
            <Field label="Staff" hint="Who works this counter">
              <div className="grid max-h-48 gap-1 overflow-y-auto rounded-md border p-2 sm:grid-cols-2">
                {members.map((m) => <Checkbox key={m.id} label={m.name} checked={form.membership_ids.includes(m.id)} onChange={() => setForm({ ...form, membership_ids: toggle(form.membership_ids, m.id) })} />)}
              </div>
            </Field>
            <Switch checked={form.limit_tills} onChange={(v) => setForm({ ...form, limit_tills: v })} label="Limit this area's tills to its categories" />
          </div>
        ) : null}
      </Dialog>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={() => { if (del) remove.mutate(del.id, { onSuccess: () => setDel(null) }); }} title={`Remove ${del?.name}?`} description="Its tills go back to selling every category." confirmLabel="Remove" destructive loading={remove.isPending} />
    </ReadOnly>
  );
}
