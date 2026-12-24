"use client";
import { useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { Coins, Download, HandCoins, RefreshCw } from "lucide-react";
import type { SupplierPaymentRow } from "@/lib/types";
import type { SupplierPaymentsPageV2 } from "@/lib/types-purchasing";
import { downloadCsv } from "@/lib/csv";
import { formatMoney } from "@/lib/money";
import { formatDate, isoDay } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { useDebounced, usePagedList } from "@/lib/hooks";
import { useCan } from "@/store/auth";
import { Cards, DateRangePicker, FilterBar, LoadMore, PageHeader, SearchInput, useBusinessToday, type DateRange } from "@/components/admin/page";
import { RecordSupplierPaymentDialog, SupplierSearchSelect, useUsableMethods } from "@/components/admin/purchasing-dialogs";
import { SUPPLIER_PERMS } from "@/components/admin/purchasing-helpers";
import { Badge, Button, EmptyRow, Loading, Select, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

// ARFAPOS Supplier Payments: cards Total Payments | This Month | Pending Settlement; filters Search | Method | Supplier |
// Status (Active, Reversed) | Date; buttons Refresh | Export CSV | Add Payment. Pending settlement is paid money not yet
// tied to a purchase order or goods receipt. Nothing records a reversal yet, so Reversed always lists nothing.
export default function SupplierPaymentsPage() {
  const can = useCan();
  const qc = useQueryClient();
  const today = useBusinessToday();
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [supplierId, setSupplierId] = useState("");
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [method, setMethod] = useState("");
  const [status, setStatus] = useState("active");
  const [direction, setDirection] = useState("");
  const [recording, setRecording] = useState(false);
  const methods = useUsableMethods();
  const list = usePagedList<SupplierPaymentRow>(["supplier_payments_all"], "/supplier_payments", { q: dq, supplier_id: supplierId, from: range.from, to: range.to, method_code: method, direction, status });
  const totals = (list.data?.pages[0] as SupplierPaymentsPageV2 | undefined)?.totals;
  const methodName = (code: string | null) => methods.find((m) => m.code === code)?.name ?? (code ? titleCase(code) : "-");
  const rangeText = range.from || range.to ? `${formatDate(range.from)} to ${formatDate(range.to)}` : "All time";
  const exportCsv = () => downloadCsv(`supplier-payments-${isoDay()}.csv`,
    [{ header: "Date", key: "date" }, { header: "Supplier", key: "supplier" }, { header: "Payment", key: "label" }, { header: "Direction", key: "direction" }, { header: "Purchase order", key: "po" }, { header: "Method", key: "method" }, { header: "Reference", key: "reference" }, { header: "Amount", key: "amount" }],
    list.rows.map((p) => ({ date: p.paid_on, supplier: p.supplier_name, label: p.label, direction: p.direction === "paid" ? "Paid" : "Received", po: p.purchase_order_label ?? "", method: methodName(p.method_code), reference: [p.reference, p.note].filter(Boolean).join(" · "), amount: (p.direction === "received" ? -p.amount_minor : p.amount_minor) / 100 })));
  return (
    <>
      <PageHeader icon={Coins} title="Supplier Payments" description="Every payment to a supplier, and any money received back, with its method and the order it settles." actions={<>
        <Button variant="secondary" onClick={() => qc.invalidateQueries({ queryKey: ["supplier_payments_all"] })}><RefreshCw className="h-4 w-4" /> Refresh</Button>
        <Button variant="success-outline" onClick={exportCsv} disabled={!list.rows.length}><Download className="h-4 w-4" /> Export CSV</Button>
        {can(...SUPPLIER_PERMS.recordPayment) ? <Button onClick={() => setRecording(true)}><HandCoins className="h-4 w-4" /> Add Payment</Button> : null}
      </>} />
      <Cards>
        <SummaryCard label="Total Payments" value={formatMoney(totals?.paid_minor)} sub={`${totals?.count ?? 0} payment${totals?.count === 1 ? "" : "s"} · ${rangeText}`} tone="success" />
        <SummaryCard label="This Month" value={formatMoney(totals?.this_month_minor)} sub="Paid to suppliers since the 1st" tone="info" />
        <SummaryCard label="Pending Settlement" value={formatMoney(totals?.pending_minor)} sub={`${totals?.pending_count ?? 0} not tied to an order or receipt`} tone={totals?.pending_minor ? "warning" : "neutral"} />
        <SummaryCard label="Received from suppliers" value={formatMoney(totals?.received_minor)} sub={totals ? `Net ${formatMoney(totals.paid_minor - totals.received_minor)}` : "Refunds and money back"} tone="warning" />
      </Cards>
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder="Payment number, supplier, reference" className="w-64" />
        <Select className="w-auto" value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Method"><option value="">Method: any</option>{methods.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}</Select>
        <SupplierSearchSelect value={supplierId} onChange={(id) => setSupplierId(id)} placeholder="All suppliers" allowClear />
        <Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="active">Active</option><option value="reversed">Reversed</option></Select>
        <DateRangePicker value={range} onChange={setRange} />
        {range.from || range.to ? <Button variant="ghost" size="sm" onClick={() => setRange({ from: "", to: "" })}>All time</Button> : null}
        <Select className="w-auto" value={direction} onChange={(e) => setDirection(e.target.value)} aria-label="Direction"><option value="">Paid and received</option><option value="paid">Paid to supplier</option><option value="received">Received from supplier</option></Select>
      </FilterBar>
      {list.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>Date</TH><TH>Supplier</TH><TH>Payment</TH><TH>Purchase order</TH><TH>Method</TH><TH>Reference</TH><TH right>Amount</TH></tr></THead>
          <TBody>
            {list.rows.length ? list.rows.map((p) => (
              <TR key={p.id}>
                <TD className="whitespace-nowrap text-fg-secondary">{formatDate(p.paid_on)}</TD>
                <TD><Link href={`/admin/suppliers/ledger?supplier_id=${p.supplier_id}`} className="font-medium text-primary hover:underline">{p.supplier_name}</Link></TD>
                <TD><span className="font-mono text-xs">{p.label}</span><Badge variant={p.direction === "paid" ? "success" : "warning"} className="ml-2">{p.direction === "paid" ? "Paid" : "Received"}</Badge></TD>
                <TD>{p.purchase_order_id ? <Link href={`/admin/purchasing/purchase-orders/${p.purchase_order_id}`} className="font-mono text-xs text-primary hover:underline">{p.purchase_order_label ?? "PO"}</Link> : p.goods_receipt_id ? <Link href={`/admin/purchasing/goods-received/${p.goods_receipt_id}`} className="text-xs text-primary hover:underline">Goods receipt</Link> : <span className="text-xs text-fg-muted">Pending settlement</span>}</TD>
                <TD className="text-fg-secondary">{methodName(p.method_code)}</TD>
                <TD className="max-w-56 truncate text-fg-secondary" title={[p.reference, p.note].filter(Boolean).join(" · ") || undefined}>{[p.reference, p.note].filter(Boolean).join(" · ") || "-"}</TD>
                <TD right className={`font-medium ${p.direction === "received" ? "text-warning" : ""}`}>{p.direction === "received" ? "-" : ""}{formatMoney(p.amount_minor)}</TD>
              </TR>
            )) : <EmptyRow colSpan={7}>{status === "reversed" ? "No reversed payments. Payments cannot be reversed yet; record a Received payment to take money back." : `No supplier payments ${range.from || range.to ? "in this range. Pick a wider date range or All time." : "yet."}`}</EmptyRow>}
          </TBody>
        </Table>
      )}
      <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
      <RecordSupplierPaymentDialog open={recording} onClose={() => setRecording(false)} supplierId={supplierId || undefined} />
    </>
  );
}
