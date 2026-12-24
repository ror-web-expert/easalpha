"use client";
import { useState } from "react";
import Link from "next/link";
import { SupplierDrawer } from "@/components/admin/detail-views";
import { useQuery } from "@tanstack/react-query";
import { Truck, Plus, Upload, Download, Eye, Pencil, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import type { PurchasingSummary, Supplier, SupplierRow } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { isoDay } from "@/lib/dates";
import { usePagedList, useDebounced } from "@/lib/hooks";
import { useCan } from "@/store/auth";
import { Cards, FilterBar, LoadMore, PageHeader, SearchInput } from "@/components/admin/page";
import { useRemove } from "@/components/admin/crud";
import { SupplierDialog } from "@/components/admin/purchasing";
import { balanceLabel, downloadText, PO_PERMS, SUPPLIER_PERMS, suppliersCsv } from "@/components/admin/purchasing-helpers";
import { Badge, Button, Checkbox, ConfirmDialog, EmptyRow, Loading, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

// ARFAPOS Suppliers: cards Total Suppliers | Active | Purchases (then EasAlpha's owed, paid this month and aging);
// search; buttons Export CSV | Import CSV | Add Supplier; table Supplier | Phone / Email | Address | Balance | Status |
// Items | Purchases | Actions (View opens the drawer, Edit the dialog, Delete archives a settled supplier).
export default function SuppliersPage() {
  const can = useCan();
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const dq = useDebounced(q);
  const [withBalance, setWithBalance] = useState(false);
  const list = usePagedList<SupplierRow>(["suppliers"], "/suppliers", { q: dq, with_balance: withBalance ? "true" : "" });
  const summary = useQuery({ queryKey: ["purchasing_summary"], queryFn: () => api<PurchasingSummary & { active_suppliers?: number; purchases?: number }>("/purchasing/summary") });
  const [dialog, setDialog] = useState<Supplier | "new" | null>(null);
  const [del, setDel] = useState<SupplierRow | null>(null);
  const remove = useRemove(["suppliers", "purchasing_summary"], (id) => `/suppliers/${id}`, "Supplier archived");
  const s = summary.data;
  const canManage = can(...SUPPLIER_PERMS.manage);
  const exportCsv = () => downloadText(`suppliers-${isoDay()}.csv`, suppliersCsv(list.rows));
  return (
    <>
      <PageHeader icon={Truck} title="Suppliers" description="Who you buy from, what you owe them (To Pay) or they owe you (To Receive), how many items they supply and how often." actions={<>
        <Button variant="success-outline" onClick={exportCsv} disabled={!list.rows.length}><Download className="h-4 w-4" /> Export CSV</Button>
        {canManage ? <Link href="/admin/suppliers/import"><Button variant="secondary"><Upload className="h-4 w-4" /> Import CSV</Button></Link> : null}
        {canManage || can(...PO_PERMS.addSupplier) ? <Button onClick={() => setDialog("new")}><Plus className="h-4 w-4" /> Add Supplier</Button> : null}
      </>} />
      <Cards>
        <SummaryCard label="Total Suppliers" value={s?.suppliers ?? 0} sub={`${s?.suppliers_with_due ?? 0} with a balance`} />
        <SummaryCard label="Active" value={s?.active_suppliers ?? s?.suppliers ?? 0} sub="Still being bought from" tone="success" />
        <SummaryCard label="Purchases" value={s?.purchases ?? 0} sub="Posted goods receipts, all time" tone="primary" />
        <SummaryCard label="Owed to suppliers" value={formatMoney(s?.payables_minor)} tone={s?.payables_minor ? "danger" : "success"} />
        <SummaryCard label="Paid this month" value={formatMoney(s?.paid_this_month_minor)} tone="success" />
        <Link href="/admin/purchasing/payables-aging"><SummaryCard label="Payables aging" value="Open" sub="Who is owed for how long" tone="neutral" className="h-full hover:border-primary" /></Link>
      </Cards>
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder="Search suppliers" className="w-64" />
        <Checkbox label="With balance" checked={withBalance} onChange={(e) => setWithBalance(e.target.checked)} />
      </FilterBar>
      {list.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>Supplier</TH><TH>Phone / Email</TH><TH>Address</TH><TH right>Balance</TH><TH>Status</TH><TH right>Items</TH><TH right>Purchases</TH><TH right>Actions</TH></tr></THead>
          <TBody>
            {list.rows.length ? list.rows.map((sup) => {
              const dir = balanceLabel(sup.balance_label, sup.balance_minor);
              return (
                <TR key={sup.id}>
                  <TD>
                    <button type="button" className="font-medium text-primary hover:underline" onClick={() => setOpenId(sup.id)}>{sup.name}</button>{sup.ntn ? <span className="ml-2 font-mono text-xs text-fg-muted">NTN {sup.ntn}</span> : null}
                    {sup.contact_name ? <div className="text-xs text-fg-muted">{sup.contact_name}</div> : null}
                  </TD>
                  <TD className="text-fg-secondary">{sup.phone ?? "-"}{sup.email ? <div className="text-xs text-fg-muted">{sup.email}</div> : null}</TD>
                  <TD className="max-w-56 truncate text-fg-secondary" title={sup.address ?? undefined}>{sup.address ?? "-"}</TD>
                  <TD right className="whitespace-nowrap"><span className={sup.balance_minor > 0 ? "font-medium text-danger" : sup.balance_minor < 0 ? "font-medium text-success" : "text-fg-muted"}>{sup.balance_minor ? formatMoney(Math.abs(sup.balance_minor)) : "-"}</span><Badge variant={dir.variant} className="ml-2">{dir.text}</Badge></TD>
                  <TD><Badge variant={sup.active ? "success" : "neutral"}>{sup.active ? "Active" : "Inactive"}</Badge></TD>
                  <TD right>{sup.items_count ?? 0}</TD>
                  <TD right>{sup.purchases_count ?? 0}</TD>
                  <TD right className="whitespace-nowrap">
                    <Button variant="ghost" size="icon-sm" aria-label="View" title="View" onClick={() => setOpenId(sup.id)}><Eye className="h-4 w-4" /></Button>
                    {canManage ? <Button variant="ghost" size="icon-sm" aria-label="Edit" title="Edit" onClick={() => setDialog(sup)}><Pencil className="h-4 w-4" /></Button> : null}
                    {canManage ? <Button variant="ghost" size="icon-sm" aria-label="Delete" title={sup.balance_minor ? "Settle the balance before archiving" : "Delete (archive)"} disabled={!!sup.balance_minor} onClick={() => setDel(sup)}><Trash2 className="h-4 w-4 text-danger" /></Button> : null}
                  </TD>
                </TR>
              );
            }) : <EmptyRow colSpan={8}>No suppliers yet. Add one or import a CSV.</EmptyRow>}
          </TBody>
        </Table>
      )}
      <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
      <SupplierDialog supplier={dialog} onClose={() => setDialog(null)} />
      <SupplierDrawer supplierId={openId} onClose={() => setOpenId(null)} />
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={() => { if (del) remove.mutate(del.id, { onSuccess: () => setDel(null) }); }} title={`Archive ${del?.name}?`} description="The supplier leaves the lists; purchase orders, receipts and payments stay in the books." confirmLabel="Delete" destructive loading={remove.isPending} />
    </>
  );
}
