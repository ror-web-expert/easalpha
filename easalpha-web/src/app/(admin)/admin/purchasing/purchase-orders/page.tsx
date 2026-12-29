"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ShoppingCart, Plus, FileDown, RefreshCw, Eye } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { PurchaseOrderRow, PurchaseOrdersSummary } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate, isoDay } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { useDebounced, usePagedList } from "@/lib/hooks";
import { exportTablePdf } from "@/lib/pdf";
import { fetchAllPages, truncatedNote } from "@/lib/paging";
import { toast } from "@/store/toast";
import { useCan } from "@/store/auth";
import { Cards, DateRangePicker, FilterBar, LoadMore, PageHeader, SearchInput, useBusinessToday, type DateRange } from "@/components/admin/page";
import { PO_STATUSES, poStatusVariant, PurchaserSelect, SupplierSelect } from "@/components/admin/purchasing";
import { PO_PERMS, poListFooter, poListTotals, poPaymentLabel } from "@/components/admin/purchasing-helpers";
import { Badge, Button, EmptyRow, Loading, Select, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

const PAYMENTS = ["unpaid", "partial", "paid"] as const;

// ARFAPOS Purchase Orders: cards Total POs | Draft | Received | Total Value; filters Search PO number, product or SKU |
// Status | Supplier | Date; buttons Refresh | Export PDF | Create PO; table ... | Actions. EasAlpha's purchaser and
// payment filters follow the spec's.
export default function PurchaseOrdersPage() {
  const can = useCan();
  const qc = useQueryClient();
  const today = useBusinessToday();
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [status, setStatus] = useState("");
  const [supplier, setSupplier] = useState("");
  const [payment, setPayment] = useState("");
  // Today by default; "All time" blanks the dates and the API skips empty filters.
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [exporting, setExporting] = useState(false);
  const [purchaser, setPurchaser] = useState("");
  const query = { q: dq, status, supplier_id: supplier, purchaser_id: purchaser, payment, from: range.from, to: range.to };
  const list = usePagedList<PurchaseOrderRow>(["purchase_orders"], "/purchase_orders", query);
  const summary = useQuery({ queryKey: ["purchase_orders_summary", range], queryFn: () => api<PurchaseOrdersSummary>("/purchase_orders/summary", { query: { from: range.from, to: range.to } }) });
  const s = summary.data;
  const rangeText = range.from || range.to ? `${range.from ? formatDate(range.from) : "start"} to ${range.to ? formatDate(range.to) : "today"}` : "All time";
  const refresh = () => { qc.invalidateQueries({ queryKey: ["purchase_orders"] }); qc.invalidateQueries({ queryKey: ["purchase_orders_summary"] }); };
  // The screen shows a page at a time; the PDF prints every order the filters match, so its totals cover what it lists.
  const exportPdf = async () => {
    setExporting(true);
    try {
      const all = await fetchAllPages<PurchaseOrderRow>("/purchase_orders", query);
      const supplierName = supplier ? all.rows.find((po) => po.supplier_id === supplier)?.supplier_name ?? "One supplier" : null;
      await exportTablePdf({
        title: "Purchase orders",
        subtitle: [rangeText, status ? titleCase(status) : null, supplierName ? `Supplier: ${supplierName}` : null, payment ? poPaymentLabel(payment as typeof PAYMENTS[number]).text : null, dq ? `Search: ${dq}` : null].filter(Boolean).join(" | "),
        columns: [{ header: "PO Number", key: "label" }, { header: "Date", key: "date" }, { header: "Supplier", key: "supplier" }, { header: "Purchaser", key: "purchaser" }, { header: "Items", key: "items", align: "right" }, { header: "Total Amount", key: "total", align: "right" }, { header: "Paid", key: "paid", align: "right" }, { header: "Status", key: "status" }, { header: "Payment", key: "payment" }],
        rows: all.rows.map((po) => ({ label: po.label, date: formatDate(po.created_at), supplier: po.supplier_name, purchaser: po.purchaser_name ?? "", items: po.line_count, total: formatMoney(po.total_minor), paid: formatMoney(po.paid_minor), status: titleCase(po.status), payment: poPaymentLabel(po.payment_status).text })),
        footer: [...poListFooter(poListTotals(all.rows)), ...(all.truncated ? [truncatedNote(all.rows.length)] : [])],
        filename: `purchase-orders-${isoDay()}.pdf`, landscape: true,
      });
    } catch (e) { toast.error("Could not export", errorMessage(e)); }
    finally { setExporting(false); }
  };
  return (
    <>
      <PageHeader icon={ShoppingCart} title="Purchase Orders" description="Create an order, receive the stock against it (which writes a GRN stock action), then pay. Each step has its own permission." actions={<>
        <Button variant="secondary" onClick={refresh}><RefreshCw className="h-4 w-4" /> Refresh</Button>
        <Button variant="danger-outline" onClick={exportPdf} loading={exporting} disabled={!list.rows.length}><FileDown className="h-4 w-4" /> Export PDF</Button>
        {can(...PO_PERMS.create) ? <Link href="/admin/purchasing/purchase-orders/new"><Button><Plus className="h-4 w-4" /> Create PO</Button></Link> : null}
      </>} />
      <Cards>
        <SummaryCard label="Total POs" value={s?.total ?? 0} sub={`${rangeText} · ${s?.open ?? 0} open`} />
        <SummaryCard label="Draft" value={s?.drafts ?? 0} sub="Not yet sent to the supplier" tone="neutral" />
        <SummaryCard label="Received" value={s?.received ?? 0} sub={`${s?.cancelled ?? 0} cancelled`} tone="success" />
        <SummaryCard label="Total Value" value={formatMoney(s?.total_value_minor)} sub={`Paid ${formatMoney(s?.paid_minor)}${s?.cancelled_paid_minor ? ` · ${formatMoney(s.cancelled_paid_minor)} on cancelled` : ""}`} tone="warning" />
      </Cards>
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder="Search PO number, product or SKU" className="w-72" />
        <Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">Status: any</option>{PO_STATUSES.map((x) => <option key={x} value={x}>{titleCase(x)}</option>)}</Select>
        <SupplierSelect className="w-auto" value={supplier} onChange={(id) => setSupplier(id)} />
        <DateRangePicker value={range} onChange={setRange} />
        {range.from || range.to ? <Button variant="ghost" size="sm" onClick={() => setRange({ from: "", to: "" })}>All time</Button> : null}
        <PurchaserSelect className="w-auto" value={purchaser} onChange={setPurchaser} />
        <Select className="w-auto" value={payment} onChange={(e) => setPayment(e.target.value)} aria-label="Payment"><option value="">Any payment</option>{PAYMENTS.map((x) => <option key={x} value={x}>{poPaymentLabel(x).text}</option>)}</Select>
      </FilterBar>
      {list.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>PO Number</TH><TH>Date</TH><TH>Supplier</TH><TH>Purchaser</TH><TH right>Items</TH><TH right>Total Amount</TH><TH>Status</TH><TH>Payment</TH><TH right>Actions</TH></tr></THead>
          <TBody>
            {list.rows.length ? list.rows.map((po) => {
              const pay = poPaymentLabel(po.payment_status);
              return (
                <TR key={po.id}>
                  <TD><Link href={`/admin/purchasing/purchase-orders/${po.id}`} className="font-mono font-medium text-primary hover:underline">{po.label}</Link></TD>
                  <TD className="whitespace-nowrap text-fg-secondary">{formatDate(po.created_at)}{po.expected_on ? <div className="text-xs text-fg-muted">Expected {formatDate(po.expected_on)}</div> : null}</TD>
                  <TD><Link href={`/admin/suppliers/${po.supplier_id}`} className="hover:underline">{po.supplier_name}</Link></TD>
                  <TD className="text-fg-secondary">{po.purchaser_name ?? "-"}</TD>
                  <TD right>{po.line_count}</TD>
                  <TD right className="font-medium">{formatMoney(po.total_minor)}{/* The Payment badge is measured against what the receipts billed, so that figure is shown when it is not the ordered total. */}{po.payable_minor !== po.total_minor ? <div className="text-xs font-normal text-fg-muted">Payable as received {formatMoney(po.payable_minor)}</div> : null}{po.paid_minor && po.payment_status !== "paid" ? <div className="text-xs font-normal text-fg-muted">Paid {formatMoney(po.paid_minor)}</div> : null}</TD>
                  <TD><Badge variant={poStatusVariant(po.status)}>{titleCase(po.status)}</Badge></TD>
                  <TD>{po.status === "cancelled" && !po.paid_minor ? <span className="text-fg-muted">-</span> : <Badge variant={pay.variant}>{pay.text}</Badge>}</TD>
                  <TD right className="whitespace-nowrap"><Link href={`/admin/purchasing/purchase-orders/${po.id}`}><Button variant="ghost" size="sm"><Eye className="h-4 w-4" /> View</Button></Link></TD>
                </TR>
              );
            }) : <EmptyRow colSpan={9}>No purchase orders match{range.from || range.to ? ". Pick a wider date range or All time" : ""}.</EmptyRow>}
          </TBody>
        </Table>
      )}
      <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
    </>
  );
}
