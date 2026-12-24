"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CreditCard, Plus, Pencil, X } from "lucide-react";
import { api } from "@/lib/api";
import type { PaymentAccount, PaymentMethod, PaymentMethodCatalogueEntry } from "@/lib/types";
import { methodKindLabel } from "@/components/admin/settings-screen";
import { PageHeader } from "@/components/admin/page";
import { useAction, useList, useSave } from "@/components/admin/crud";
import { noAccessFor, RequirePermission } from "@/components/admin/no-access";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Checkbox, ConfirmDialog, Dialog, Field, Input, Loading, Select } from "@/components/ui";

interface Form { id?: string; code: string; name: string; kind: string; payment_account_id: string; active: boolean; works_offline: boolean; needs_reference: boolean; sort_order: number }
const blank: Form = { code: "", name: "", kind: "wallet", payment_account_id: "", active: true, works_offline: false, needs_reference: true, sort_order: 10 };

// Every change here and the catalogue need settings.manage on the API (review R5: a manager opening this by URL got a
// list they could not change, a dead New button and "Catalogue unavailable").
export default function PaymentMethodsPage() {
  return <RequirePermission perms={["settings.manage"]}><PaymentMethods /></RequirePermission>;
}

const SYSTEM_CODES = ["cash", "easypaisa", "jazzcash", "bank", "card", "khata"];
const isSystem = (m: PaymentMethod) => SYSTEM_CODES.includes(m.code);
const systemOrder = (a: PaymentMethod, b: PaymentMethod) => SYSTEM_CODES.indexOf(a.code) - SYSTEM_CODES.indexOf(b.code);

// ARFAPOS Payment Methods (24 Dec 2026): three groups of tiles. System Default Methods (Cash, EasyPaisa, JazzCash, Bank,
// then EasAlpha's Card and Khata), Added Methods (hover a tile to remove it: the method is switched off, its finance
// account and history stay) and Available Methods (the catalogue of mobile wallets and bank accounts: click to add).
function PaymentMethods() {
  const list = useList<PaymentMethod>("payment_methods", "/payment_methods");
  const accounts = useQuery({ queryKey: ["payment_accounts"], queryFn: () => api<{ data: PaymentAccount[] }>("/payment_accounts"), select: (r) => r.data });
  const save = useSave<Partial<Form> & { id?: string }>(["payment_methods", "payment_methods_catalogue"], (f) => (f.id ? `/payment_methods/${f.id}` : "/payment_methods"), { onSuccess: () => setForm(null) });
  const [form, setForm] = useState<Form | null>(null);
  const [removing, setRemoving] = useState<PaymentMethod | null>(null);
  // SPEC: a catalogue of Pakistani wallets and banks; adding one creates the matching finance account and syncs to every active cashier.
  const catalogue = useQuery({ queryKey: ["payment_methods_catalogue"], queryFn: () => api<{ data: PaymentMethodCatalogueEntry[] }>("/payment_methods/catalogue"), select: (r) => r.data });
  const addFromCatalogue = useAction<string>(["payment_methods", "payment_methods_catalogue", "payment_accounts", "gl_accounts"], (catalogue_code) => api("/payment_methods", { method: "POST", body: { catalogue_code } }), "Method and finance account added");
  const [adding, setAdding] = useState<string | null>(null);
  const denied = noAccessFor(catalogue.error, list.error);
  if (denied) return denied;
  const methods = (list.data ?? []).filter((m) => !m.internal);
  const system = methods.filter(isSystem).sort(systemOrder);
  const added = methods.filter((m) => !isSystem(m));
  const available = (catalogue.data ?? []).filter((c) => !c.added);
  const edit = (m: PaymentMethod) => setForm({ id: m.id, code: m.code, name: m.name, kind: m.kind, payment_account_id: m.payment_account_id ?? "", active: m.active, works_offline: m.works_offline, needs_reference: m.needs_reference, sort_order: m.sort_order });
  const accountName = (m: PaymentMethod) => accounts.data?.find((a) => a.id === m.payment_account_id)?.name;
  const Tile = ({ m, removable }: { m: PaymentMethod; removable?: boolean }) => (
    <div className={`group relative flex items-start justify-between gap-3 rounded-xl border p-3 text-sm ${m.active ? "bg-card" : "bg-muted/40 opacity-70"}`}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5 font-medium">{m.name}{!m.active ? <Badge>inactive</Badge> : null}</div>
        <div className="mt-0.5 text-xs text-fg-muted">{methodKindLabel(m.kind)} · <span className="font-mono">{m.code}</span>{accountName(m) ? ` · ${accountName(m)}` : ""}</div>
        <div className="mt-1 flex flex-wrap gap-1">
          {m.works_offline ? <Badge variant="success">offline</Badge> : null}
          {m.needs_reference ? <Badge variant="warning">reference</Badge> : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-0.5 opacity-70 transition-opacity group-hover:opacity-100">
        <Button variant="ghost" size="icon-sm" onClick={() => edit(m)} aria-label={`Edit ${m.name}`}><Pencil className="h-4 w-4" /></Button>
        {removable ? (m.active
          ? <Button variant="ghost" size="icon-sm" className="text-danger" title="Hover to remove" onClick={() => setRemoving(m)} aria-label={`Remove ${m.name}`}><X className="h-4 w-4" /></Button>
          : <Button variant="ghost" size="sm" onClick={() => save.mutate({ id: m.id, active: true })}>Restore</Button>) : null}
      </div>
    </div>
  );
  return (
    <>
      <PageHeader icon={CreditCard} title="Payment Methods" description="Payment methods available to accounts. Cash, EasyPaisa, JazzCash and Bank ship with every account; every method is also a finance account with a running balance, so a method with history is switched off rather than deleted."
        actions={<Button onClick={() => setForm(blank)}><Plus className="h-4 w-4" /> New method</Button>} />
      {list.isLoading ? <Loading /> : (
        <div className="grid gap-4">
          <Card>
            <CardHeader><div><CardTitle>System Default Methods</CardTitle><p className="mt-0.5 text-sm text-fg-secondary">Cash, EasyPaisa, JazzCash and Bank, then EasAlpha&apos;s Card and Khata. Always present; edit the account each posts to.</p></div></CardHeader>
            <CardBody className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {system.length ? system.map((m) => <Tile key={m.id} m={m} />) : <p className="text-sm text-fg-muted">The default methods have not been seeded for this account.</p>}
            </CardBody>
          </Card>
          <Card>
            <CardHeader><div><CardTitle>Added Methods</CardTitle><p className="mt-0.5 text-sm text-fg-secondary">Methods added from the catalogue or by hand. Hover to remove.</p></div><Badge variant="neutral">{added.length}</Badge></CardHeader>
            <CardBody className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {added.length ? added.map((m) => <Tile key={m.id} m={m} removable />) : <p className="text-sm text-fg-muted">Nothing added yet. Click a method below to add it.</p>}
            </CardBody>
          </Card>
          <Card>
            <CardHeader><div><CardTitle>Available Methods</CardTitle><p className="mt-0.5 text-sm text-fg-secondary">Mobile wallets and bank accounts. Click to add: the matching finance account is created in the chart and the method syncs to every active cashier on its next connection.</p></div></CardHeader>
            <CardBody className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {catalogue.isLoading ? <Loading /> : available.map((c) => (
                <button key={c.code} type="button" disabled={addFromCatalogue.isPending} onClick={() => { setAdding(c.code); addFromCatalogue.mutate(c.code, { onSettled: () => setAdding(null) }); }}
                  className="flex items-center justify-between gap-3 rounded-xl border border-dashed px-3 py-2 text-left text-sm transition-colors hover:border-primary hover:bg-primary-soft/40 disabled:opacity-60">
                  <span><span className="font-medium">{c.name}</span><span className="block text-xs text-fg-muted">{methodKindLabel(c.kind)} · <span className="font-mono">{c.code}</span></span></span>
                  <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary">{addFromCatalogue.isPending && adding === c.code ? "Adding..." : <><Plus className="h-4 w-4" /> Click to add</>}</span>
                </button>
              ))}
              {!catalogue.isLoading && !available.length ? <p className="text-sm text-fg-muted">{catalogue.data?.length ? "Every catalogue method is already added." : "Catalogue unavailable."}</p> : null}
            </CardBody>
          </Card>
        </div>
      )}
      <ConfirmDialog open={!!removing} onClose={() => setRemoving(null)} onConfirm={() => removing && save.mutate({ id: removing.id, active: false }, { onSuccess: () => setRemoving(null) })}
        title={`Remove ${removing?.name}?`} description="The till stops offering it at once. Its finance account and every past payment stay in the books; Restore brings it back." confirmLabel="Remove" destructive loading={save.isPending} />
      <Dialog open={!!form} onClose={() => setForm(null)} title={form?.id ? "Edit method" : "New method"} size="sm"
        footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={save.isPending} disabled={!form?.name || !form?.code} onClick={() => form && save.mutate({ ...form, payment_account_id: form.payment_account_id || (null as unknown as string) })}>Save</Button></>}>
        {form ? (
          <div className="space-y-3">
            <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
            <Field label="Code" hint="Lowercase, no spaces; cannot change later"><Input className="font-mono" value={form.code} disabled={!!form.id} onChange={(e) => setForm({ ...form, code: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })} /></Field>
            <Field label="Kind"><Select value={form.kind} disabled={!!form.id} onChange={(e) => setForm({ ...form, kind: e.target.value })}>{["cash", "card", "wallet", "bank", "khata", "qr", "custom"].map((k) => <option key={k} value={k}>{methodKindLabel(k)}</option>)}</Select></Field>
            <Field label="Posts to account"><Select value={form.payment_account_id} onChange={(e) => setForm({ ...form, payment_account_id: e.target.value })}><option value="">None</option>{accounts.data?.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
            <Field label="Sort order"><Input type="number" value={form.sort_order} onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })} /></Field>
            <Checkbox label="Active" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
            <Checkbox label="Works offline" checked={form.works_offline} onChange={(e) => setForm({ ...form, works_offline: e.target.checked })} />
            <Checkbox label="Needs a reference" checked={form.needs_reference} onChange={(e) => setForm({ ...form, needs_reference: e.target.checked })} />
          </div>
        ) : null}
      </Dialog>
    </>
  );
}
