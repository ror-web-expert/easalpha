"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Contact, Plus, Pencil, Trash2, UserMinus, UserCheck } from "lucide-react";
import { api } from "@/lib/api";
import type { Membership, Page, Purchaser, Purchasers } from "@/lib/types";
import { formatDate } from "@/lib/dates";
import { Cards, FilterBar, PageHeader, SearchInput } from "@/components/admin/page";
import { useAction, useRemove, useSave } from "@/components/admin/crud";
import { ReadOnly } from "@/components/admin/read-only";
import { Badge, Button, ConfirmDialog, Dialog, EmptyRow, Field, Input, Loading, Select, SummaryCard, Table, TBody, TD, TH, THead, TR, Tabs } from "@/components/ui";

// ARFAPOS Purchasing > Purchasers: the people who do the buying, named on each purchase order.

type Status = "active" | "retired" | "all";
interface Form { id?: string; name: string; phone: string; membership_id: string }
const blank: Form = { name: "", phone: "", membership_id: "" };

export default function PurchasersPage() {
  const [status, setStatus] = useState<Status>("active");
  const [search, setSearch] = useState("");
  const q = useQuery({ queryKey: ["purchasers", status, search], queryFn: () => api<Purchasers>("/purchasers", { query: { status, q: search || undefined } }) });
  const staff = useQuery({ queryKey: ["staff", "all"], queryFn: () => api<Page<Membership>>("/staff", { query: { limit: 200 } }), staleTime: 5 * 60_000 });
  const [form, setForm] = useState<Form | null>(null);
  const [del, setDel] = useState<Purchaser | null>(null);
  const save = useSave<Record<string, unknown>>(["purchasers"], (f) => (f.id ? `/purchasers/${f.id}` : "/purchasers"), { onSuccess: () => setForm(null) });
  const retire = useAction<{ id: string; active: boolean }>(["purchasers"], ({ id, active }) => api(`/purchasers/${id}`, { method: "PATCH", body: { active } }), "Saved");
  const remove = useRemove(["purchasers"], (id) => `/purchasers/${id}`, "Purchaser removed");
  const members = (staff.data?.data ?? []).map((m) => ({ id: m.id, name: m.user?.name ?? m.user_id.slice(0, 8) })).sort((a, b) => a.name.localeCompare(b.name));
  const s = q.data?.summary;
  const rows = q.data?.data ?? [];
  return (
    <ReadOnly perms={["purchasing.manage", "suppliers.manage", "settings.manage"]}>
      <PageHeader icon={Contact} title="Purchasers" description="The people who do the buying. Each purchase order names one, so the ledger shows who bought what."
        actions={<Button onClick={() => setForm(blank)}><Plus className="h-4 w-4" /> Add Purchaser</Button>} />
      <Cards>
        <SummaryCard label="Purchasers" value={s?.purchasers ?? 0} tone="primary" />
        <SummaryCard label="Active" value={s?.active ?? 0} tone="success" />
        <SummaryCard label="Linked to staff" value={s?.linked_to_staff ?? 0} sub="Purchasers who are also staff" tone="info" />
      </Cards>
      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search by name or phone" className="w-72" />
        <Tabs value={status} onChange={setStatus} items={[{ value: "active", label: "Active" }, { value: "retired", label: "Retired" }, { value: "all", label: "All" }]} />
      </FilterBar>
      {q.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>Name</TH><TH>Phone</TH><TH>Staff</TH><TH right>Purchase orders</TH><TH>Status</TH><TH>Since</TH><TH right>Actions</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map((p) => (
              <TR key={p.id}>
                <TD className="font-medium">{p.name}</TD>
                <TD className="text-fg-secondary">{p.phone ?? "-"}</TD>
                <TD className="text-fg-secondary">{p.staff_name ?? "-"}</TD>
                <TD right>{p.purchase_orders}</TD>
                <TD><Badge variant={p.active ? "success" : "neutral"}>{p.active ? "Active" : "Retired"}</Badge></TD>
                <TD className="text-fg-secondary">{formatDate(p.created_at)}</TD>
                <TD right className="whitespace-nowrap">
                  <Button variant="ghost" size="icon-sm" aria-label="Edit" onClick={() => setForm({ id: p.id, name: p.name, phone: p.phone ?? "", membership_id: p.membership_id ?? "" })}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon-sm" aria-label={p.active ? "Retire" : "Reactivate"} title={p.active ? "Retire" : "Reactivate"} onClick={() => retire.mutate({ id: p.id, active: !p.active })}>{p.active ? <UserMinus className="h-4 w-4" /> : <UserCheck className="h-4 w-4 text-success" />}</Button>
                  <Button variant="ghost" size="icon-sm" aria-label="Delete" onClick={() => setDel(p)} disabled={p.purchase_orders > 0} title={p.purchase_orders > 0 ? "Named on purchase orders: retire instead" : "Delete"}><Trash2 className="h-4 w-4 text-danger" /></Button>
                </TD>
              </TR>
            )) : <EmptyRow colSpan={7}>No purchasers{status !== "all" ? ` ${status}` : ""}. Add the people who buy stock for the shop.</EmptyRow>}
          </TBody>
        </Table>
      )}
      <Dialog open={!!form} onClose={() => setForm(null)} title={form?.id ? "Edit purchaser" : "Add Purchaser"} size="sm"
        footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={save.isPending} disabled={!form?.name} onClick={() => form && save.mutate({ id: form.id, name: form.name, phone: form.phone || null, membership_id: form.membership_id || null })}>Save</Button></>}>
        {form ? (
          <div className="space-y-3">
            <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
            <Field label="Phone"><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="tel" /></Field>
            <Field label="Staff member" hint="Optional: link to a staff login">
              <Select value={form.membership_id} onChange={(e) => setForm({ ...form, membership_id: e.target.value })}><option value="">Not staff</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>
            </Field>
          </div>
        ) : null}
      </Dialog>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={() => { if (del) remove.mutate(del.id, { onSuccess: () => setDel(null) }); }} title={`Delete ${del?.name}?`} confirmLabel="Delete" destructive loading={remove.isPending} />
    </ReadOnly>
  );
}
