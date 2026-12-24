"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Undo2, Plus } from "lucide-react";
import { api } from "@/lib/api";
import type { PurchaseReturn } from "@/lib/types";
import type { PurchaseReturnsSummary } from "@/lib/types-purchasing";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { useDebounced, usePagedList } from "@/lib/hooks";
import { Cards, DateRangePicker, FilterBar, LoadMore, PageHeader, SearchInput, useBusinessToday, type DateRange } from "@/components/admin/page";
import { postedStatusVariant, SupplierSelect } from "@/components/admin/purchasing";
import { Badge, Button, EmptyRow, Loading, Select, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

// ARFAPOS Purchase Returns: cards Total Returns | Total Returned | Credit Notes | Cash Refunds; filters Date | Search |
// Type (Credit Notes, Cash Refunds); button New Return. The supplier filter is EasAlpha's own.
export default function PurchaseReturnsPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [settlement, setSettlement] = useState("");
  const [supplier, setSupplier] = useState("");
  const query = { supplier_id: supplier, settlement, q: dq, from: range.from, to: range.to };
  const list = usePagedList<PurchaseReturn>(["purchase_returns"], "/purchase_returns", query);
  const summary = useQuery({ queryKey: ["purchase_returns_summary", query], queryFn: () => api<PurchaseReturnsSummary>("/purchase_returns/summary", { query }) });
  const s = summary.data;
  return (
    <>
      <PageHeader icon={Undo2} title="Purchase Returns" description="Goods sent back. A credit note lowers what you owe; a cash refund puts money back in the drawer or account." actions={<Link href="/admin/purchasing/purchase-returns/new"><Button><Plus className="h-4 w-4" /> New Return</Button></Link>} />
      <Cards>
        <SummaryCard label="Total Returns" value={s?.total ?? 0} sub={range.from || range.to ? `${formatDate(range.from)} to ${formatDate(range.to)}` : "All time"} tone="primary" />
        <SummaryCard label="Total Returned" value={formatMoney(s?.returned_minor)} sub="Value of goods sent back" tone="warning" />
        <SummaryCard label="Credit Notes" value={formatMoney(s?.credit_notes_minor)} sub={`${s?.credit_notes ?? 0} return${s?.credit_notes === 1 ? "" : "s"} taken off what you owe`} tone="info" />
        <SummaryCard label="Cash Refunds" value={formatMoney(s?.cash_refunds_minor)} sub={`${s?.cash_refunds ?? 0} return${s?.cash_refunds === 1 ? "" : "s"} paid back in cash`} tone="success" />
      </Cards>
      <FilterBar>
        <DateRangePicker value={range} onChange={setRange} />
        {range.from || range.to ? <Button variant="ghost" size="sm" onClick={() => setRange({ from: "", to: "" })}>All time</Button> : null}
        <SearchInput value={q} onChange={setQ} placeholder="Return number, supplier or reason" className="w-64" />
        <Select className="w-auto" value={settlement} onChange={(e) => setSettlement(e.target.value)} aria-label="Type"><option value="">Type: all</option><option value="credit_note">Credit Notes</option><option value="cash_refund">Cash Refunds</option></Select>
        <SupplierSelect className="w-auto" value={supplier} onChange={(id) => setSupplier(id)} />
      </FilterBar>
      {list.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>Return</TH><TH>Supplier</TH><TH>Status</TH><TH>Returned</TH><TH>Settlement</TH><TH>Reason</TH><TH>Links</TH><TH right>Amount</TH><TH>Created</TH></tr></THead>
          <TBody>
            {list.rows.length ? list.rows.map((r) => (
              <TR key={r.id}>
                <TD className="font-mono font-medium">{r.label}</TD>
                <TD><Link href={`/admin/suppliers/${r.supplier_id}`} className="hover:underline">{r.supplier_name}</Link></TD>
                <TD><Badge variant={postedStatusVariant(r.status)}>{r.status}</Badge></TD>
                <TD className="text-fg-secondary">{formatDate(r.returned_on)}</TD>
                <TD><Badge variant={r.settlement === "cash_refund" ? "success" : "info"}>{r.settlement === "cash_refund" ? "Cash refund" : "Credit note"}</Badge></TD>
                <TD className="max-w-56 truncate text-fg-secondary">{r.reason ?? "-"}</TD>
                <TD className="whitespace-nowrap text-xs">{r.goods_receipt_id ? <Link href={`/admin/purchasing/goods-received/${r.goods_receipt_id}`} className="text-primary hover:underline">Receipt</Link> : null}{r.goods_receipt_id && r.stock_document_id ? " · " : null}{r.stock_document_id ? <Link href={`/admin/inventory/stock-actions/${r.stock_document_id}`} className="text-primary hover:underline">Document</Link> : null}</TD>
                <TD right className="font-medium">{formatMoney(r.amount_minor)}</TD>
                <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(r.created_at)}</TD>
              </TR>
            )) : <EmptyRow colSpan={9}>No returns {range.from || range.to ? "in this range. Pick a wider date range or All time." : "yet."}</EmptyRow>}
          </TBody>
        </Table>
      )}
      <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
    </>
  );
}
