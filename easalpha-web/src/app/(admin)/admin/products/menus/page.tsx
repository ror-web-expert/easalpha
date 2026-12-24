"use client";
// ARFAPOS spec "Menus" (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md): one card per menu with its name, a Hidden online badge,
// the created date and the category count; Add Menu | Edit | Delete | Show on website & app toggle.
import { useState } from "react";
import { UtensilsCrossed, Plus, Pencil, Trash2, LayoutGrid, CalendarDays } from "lucide-react";
import type { Menu } from "@/lib/types";
import { formatDate } from "@/lib/dates";
import { PageHeader } from "@/components/admin/page";
import { useList, useRemove, useSave } from "@/components/admin/crud";
import { SampleMenuButton } from "@/components/admin/menu-start";
import { Badge, Button, Checkbox, ConfirmDialog, Dialog, EmptyState, Field, Input, Loading, Switch } from "@/components/ui";
import { cn } from "@/lib/utils";

type Form = { id?: string; name: string; show_online: boolean; is_default: boolean };
const empty: Form = { name: "", show_online: true, is_default: false };

export default function MenusPage() {
  const list = useList<Menu>("menus", "/menus");
  const save = useSave<Form>(["menus"], (f) => (f.id ? `/menus/${f.id}` : "/menus"), { onSuccess: () => setForm(null) });
  // The card's switch: one PATCH with show_online only, so the till and the website pick it up at the next sync.
  const toggle = useSave<{ id: string; show_online: boolean }>(["menus"], (f) => `/menus/${f.id}`, { success: "Menu updated" });
  const remove = useRemove(["menus"], (id) => `/menus/${id}`);
  const [form, setForm] = useState<Form | null>(null);
  const [del, setDel] = useState<Menu | null>(null);
  const addMenu = <Button onClick={() => setForm(empty)}><Plus className="h-4 w-4" /> Add Menu</Button>;
  return (
    <>
      <PageHeader icon={UtensilsCrossed} title="Menus" description="Several menus, for example a default and a Ramadan menu; each has a switch that shows it on the website and app." actions={addMenu} />
      {list.isLoading ? <Loading /> : list.data?.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.data.map((m) => (
            <div key={m.id} className={cn("flex flex-col rounded-2xl border bg-card p-4 transition-shadow hover:shadow-[var(--shadow-pop)]", !m.show_online && "border-dashed")}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="truncate text-base font-semibold text-heading">{m.name}</h3>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {m.is_default ? <Badge variant="primary">Default</Badge> : null}
                    {!m.show_online ? <Badge variant="warning">Hidden online</Badge> : <Badge variant="success">Online</Badge>}
                  </div>
                </div>
                <span className="flex shrink-0 items-center">
                  <Button variant="ghost" size="icon-sm" onClick={() => setForm({ id: m.id, name: m.name, show_online: m.show_online, is_default: m.is_default })} aria-label="Edit" title="Edit"><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon-sm" onClick={() => setDel(m)} aria-label="Delete" title="Delete"><Trash2 className="h-4 w-4 text-danger" /></Button>
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-lg bg-muted/60 px-3 py-2"><dt className="flex items-center gap-1 text-xs text-fg-muted"><CalendarDays className="h-3.5 w-3.5" /> Created</dt><dd className="font-medium text-heading">{formatDate(m.created_at)}</dd></div>
                <div className="rounded-lg bg-muted/60 px-3 py-2"><dt className="flex items-center gap-1 text-xs text-fg-muted"><LayoutGrid className="h-3.5 w-3.5" /> Categories</dt><dd className="font-medium text-heading tabular">{m.category_count ?? 0}</dd></div>
              </dl>
              <div className="mt-3 flex items-center justify-between border-t pt-3">
                <Switch checked={m.show_online} onChange={(v) => toggle.mutate({ id: m.id, show_online: v })} label="Show on website & app" disabled={toggle.isPending} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState icon={UtensilsCrossed} title="No menus yet" hint="One menu is enough for most restaurants: create it here, add a category (which makes a Main menu for you), or start from the sample menu."
          action={<span className="flex flex-wrap justify-center gap-2">{addMenu}<SampleMenuButton size="sm" /></span>} />
      )}
      <Dialog open={!!form} onClose={() => setForm(null)} title={form?.id ? "Edit menu" : "Add Menu"} size="sm"
        footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={save.isPending} disabled={!form?.name} title={!form?.name ? "Enter a name to save" : undefined} onClick={() => form && save.mutate(form)}>Save</Button></>}>
        {form ? (
          <div className="space-y-3">
            <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
            <Checkbox label="Show on website & app" checked={form.show_online} onChange={(e) => setForm({ ...form, show_online: e.target.checked })} />
            <Checkbox label="Default menu" checked={form.is_default} onChange={(e) => setForm({ ...form, is_default: e.target.checked })} />
          </div>
        ) : null}
      </Dialog>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={() => { if (del) remove.mutate(del.id, { onSuccess: () => setDel(null) }); }} title={`Delete ${del?.name}?`} description="The menu is archived: its categories keep their products but the menu disappears from tills and the website." confirmLabel="Delete" destructive loading={remove.isPending} />
    </>
  );
}
