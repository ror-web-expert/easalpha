"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Download, FileDown, RefreshCw, SlidersHorizontal } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { Supplier, SupplierAgingReport } from "@/lib/types";
import type { SupplierLedgerAllReport } from "@/lib/types-purchasing";
import { downloadCsv } from "@/lib/csv";
import { exportTablePdf } from "@/lib/pdf";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime, isoDay } from "@/lib/dates";
import { toast } from "@/store/toast";
import { useCan } from "@/store/auth";
import { Cards, DateRangePicker, FilterBar, PageHeader, useBusinessToday, type DateRange } from "@/components/admin/page";
import { AdjustmentDialog, SupplierSearchSelect } from "@/components/admin/purchasing-dialogs";
import { ledgerTypeVariant, SUPPLIER_PERMS } from "@/components/admin/purchasing-helpers";
import { Badge, Button, EmptyRow, Loading, Select, SummaryCard, Table, TBody, TD, TH, THead, TR, Tabs } from "@/components/ui";

type Tab = "ledger" | "aging";
const TYPES = ["Opening", "Purchase", "Payment", "Return", "Adjustment"] as const;
const LEDGER_COLUMNS = [{ header: "Date", key: "date" }, { header: "Supplier", key: "supplier" }, { header: "Type", key: "type" }, { header: "Number / PO", key: "number" }, { header: "Description", key: "description" }, { header: "Dr", key: "dr", align: "right" as const }, { header: "Cr", key: "cr", align: "right" as const }, { header: "Balance", key: "balance", align: "right" as const }];

// ARFAPOS Supplier Ledger: cards Total Opening Balance | Total Purchases | Total Payments | Net Balance; tabs
// Transaction Ledger, Aging Summary; filters Supplier | Type | Date; buttons Refresh | Export PDF | Export CSV |
// Add Adjustment. Every supplier is listed until one is chosen; the spec's own ledger headings were not visible, so
// the Dr / Cr / running balance columns are EasAlpha's.
function LedgerScreen() {
  const can = useCan();
  const params = useSearchParams();
  const today = useBusinessToday();
  const [supplierId, setSupplierId] = useState(params.get("supplier_id") ?? "");
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  useEffect(() => { const sid = params.get("supplier_id"); if (sid) setSupplierId(sid); }, [params]);
  const [tab, setTab] = useState<Tab>("ledger");
  const [type, setType] = useState("");
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [adjusting, setAdjusting] = useState(false);
  const query = { supplier_id: supplierId, type, from: range.from, to: range.to };
  const ledger = useQuery({ queryKey: ["supplier_ledger_all", query], queryFn: () => api<SupplierLedgerAllReport>("/supplier_ledger", { query }) });
  const aging = useQuery({ queryKey: ["supplier_aging_report"], queryFn: () => api<SupplierAgingReport>("/suppliers/aging_report"), enabled: tab === "aging" });
  const chosen = useQuery({ queryKey: ["supplier", supplierId], queryFn: () => api<Supplier>(`/suppliers/${supplierId}`), enabled: !!supplierId && !supplier });
  const current = supplier ?? chosen.data ?? null;
  const r = ledger.data;
  const t = r?.tiles;
  const rangeText = range.from || range.to ? `${formatDate(range.from)} to ${formatDate(range.to)}` : "All time";
  const agingRows = (aging.data?.rows ?? []).filter((row) => !supplierId || row.supplier.id === supplierId);
  const exportRows = () => (r?.entries ?? []).map((e) => ({ date: formatDate(e.business_day ?? e.at), supplier: e.supplier_name, type: e.type, number: [e.number, e.purchase_order_label].filter(Boolean).join(" "), description: e.description ?? e.method ?? "", dr: e.debit_minor ? formatMoney(e.debit_minor) : "", cr: e.credit_minor ? formatMoney(e.credit_minor) : "", balance: formatMoney(e.balance_minor) }));
  const exportCsv = () => downloadCsv(`supplier-ledger-${isoDay()}.csv`, LEDGER_COLUMNS, exportRows());
  const exportPdf = async () => {
    try {
      await exportTablePdf({ title: "Supplier Ledger", subtitle: [current?.name ?? "All suppliers", type || null, rangeText].filter(Boolean).join(" | "), columns: LEDGER_COLUMNS, rows: exportRows(),
        footer: t ? [`Opening ${formatMoney(t.opening_minor)} | Purchases ${formatMoney(t.purchases_minor)} | Payments ${formatMoney(t.payments_minor)} | Net balance ${formatMoney(t.balance_minor)}`] : [], filename: `supplier-ledger-${isoDay()}.pdf`, landscape: true });
    } catch (e) { toast.error("Could not export", errorMessage(e)); }
  };
  return (
    <>
      <PageHeader icon={BookOpen} title="Supplier Ledger" description="Every purchase, payment, return and adjustment as a Dr or Cr line with each supplier's running balance, plus how old the unpaid amounts are." actions={<>
        <Button variant="secondary" onClick={() => { ledger.refetch(); aging.refetch(); }}><RefreshCw className="h-4 w-4" /> Refresh</Button>
        <Button variant="danger-outline" onClick={exportPdf} disabled={!r?.entries.length}><FileDown className="h-4 w-4" /> Export PDF</Button>
        <Button variant="success-outline" onClick={exportCsv} disabled={!r?.entries.length}><Download className="h-4 w-4" /> Export CSV</Button>
        {can(...SUPPLIER_PERMS.ledger) ? <Button onClick={() => setAdjusting(true)} disabled={!current} title={current ? undefined : "Choose a supplier first"}><SlidersHorizontal className="h-4 w-4" /> Add Adjustment</Button> : null}
      </>} />
      <Cards>
        <SummaryCard label="Total Opening Balance" value={formatMoney(t?.opening_minor)} sub={`${t?.suppliers ?? 0} supplier${t?.suppliers === 1 ? "" : "s"}`} tone="neutral" />
        <SummaryCard label="Total Purchases" value={formatMoney(t?.purchases_minor)} sub={t?.returns_minor ? `${rangeText} · less returns ${formatMoney(t.returns_minor)}` : rangeText} tone="warning" />
        <SummaryCard label="Total Payments" value={formatMoney(t?.payments_minor)} sub={t?.adjustments_minor ? `Adjustments ${formatMoney(t.adjustments_minor)}` : "Paid to suppliers"} tone="success" />
        <SummaryCard label="Net Balance" value={formatMoney(Math.abs(t?.balance_minor ?? 0))} sub={(t?.balance_minor ?? 0) < 0 ? "Suppliers owe you" : "Owed to suppliers today"} tone={(t?.balance_minor ?? 0) > 0 ? "danger" : "success"} />
      </Cards>
      <FilterBar>
        <Tabs value={tab} onChange={setTab} items={[{ value: "ledger", label: "Transaction Ledger", count: r?.entries.length }, { value: "aging", label: "Aging Summary" }]} />
        <SupplierSearchSelect value={supplierId} onChange={(id, s) => { setSupplierId(id); setSupplier(s); }} placeholder="All suppliers" allowClear />
        <Select className="w-auto" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type"><option value="">Type: all</option>{TYPES.map((x) => <option key={x} value={x}>{x}</option>)}</Select>
        <DateRangePicker value={range} onChange={setRange} />
        {range.from || range.to ? <Button variant="ghost" size="sm" onClick={() => setRange({ from: "", to: "" })}>All time</Button> : null}
        {current ? <Link href={`/admin/suppliers/${current.id}`} className="text-sm text-primary hover:underline">{[current.contact_name, current.phone, current.payment_terms_days ? `${current.payment_terms_days} day terms` : "Pay on delivery"].filter(Boolean).join(" · ")}</Link> : null}
      </FilterBar>
      {tab === "ledger" ? (ledger.isLoading || !r ? <Loading /> : (
        <Table>
          <THead><tr><TH>Date</TH><TH>Supplier</TH><TH>Type</TH><TH>Number / PO</TH><TH>Description</TH><TH right>Dr</TH><TH right>Cr</TH><TH right>Balance</TH></tr></THead>
          <TBody>
            {r.entries.length ? r.entries.map((e, i) => (
              <TR key={`${e.supplier_id}-${e.kind}-${e.ref ?? i}-${e.at}`}>
                <TD className="whitespace-nowrap text-fg-secondary" title={formatDateTime(e.at)}>{formatDate(e.business_day ?? e.at)}</TD>
                <TD><Link href={`/admin/suppliers/${e.supplier_id}`} className="font-medium hover:underline">{e.supplier_name}</Link></TD>
                <TD><Badge variant={ledgerTypeVariant(e.type)}>{e.type}</Badge>{e.kind === "received" || e.kind === "refund_received" ? <span className="ml-2 text-xs text-fg-muted">received</span> : null}</TD>
                <TD className="whitespace-nowrap">
                  {e.number ? <span className="font-mono text-xs">{e.number}</span> : null}
                  {e.purchase_order_id ? <Link href={`/admin/purchasing/purchase-orders/${e.purchase_order_id}`} className={`font-mono text-xs text-primary hover:underline${e.number ? " ml-2" : ""}`}>{e.purchase_order_label ?? "PO"}</Link> : null}
                  {!e.number && !e.purchase_order_id ? <span className="text-fg-muted">-</span> : null}
                </TD>
                <TD className="max-w-72 truncate text-fg-secondary" title={e.description ?? undefined}>{e.description || (e.method ?? "-")}</TD>
                <TD right className={e.debit_minor ? "text-success" : "text-fg-muted"}>{e.debit_minor ? formatMoney(e.debit_minor) : "-"}</TD>
                <TD right className={e.credit_minor ? "text-danger" : "text-fg-muted"}>{e.credit_minor ? formatMoney(e.credit_minor) : "-"}</TD>
                <TD right className="font-medium">{formatMoney(e.balance_minor)}</TD>
              </TR>
            )) : <EmptyRow colSpan={8}>No entries {range.from || range.to ? "in this range. Pick a wider date range or All time." : "yet. Receive goods, record a payment or post an adjustment."}</EmptyRow>}
          </TBody>
        </Table>
      )) : (aging.isLoading ? <Loading /> : (
        <>
          <Table>
            <THead><tr><TH>Supplier</TH><TH right>Current</TH><TH right>31-60</TH><TH right>61-90</TH><TH right>90+</TH><TH right>Total</TH></tr></THead>
            <TBody>
              {agingRows.length ? agingRows.map((row) => (
                <TR key={row.supplier.id}>
                  <TD><Link href={`/admin/suppliers/${row.supplier.id}`} className="font-medium text-primary hover:underline">{row.supplier.name}</Link></TD>
                  <TD right>{row.aging.current ? formatMoney(row.aging.current) : "-"}</TD>
                  <TD right className={row.aging["31_60"] ? "text-warning" : ""}>{row.aging["31_60"] ? formatMoney(row.aging["31_60"]) : "-"}</TD>
                  <TD right className={row.aging["61_90"] ? "text-warning" : ""}>{row.aging["61_90"] ? formatMoney(row.aging["61_90"]) : "-"}</TD>
                  <TD right className={row.aging.over_90 ? "font-medium text-danger" : ""}>{row.aging.over_90 ? formatMoney(row.aging.over_90) : "-"}</TD>
                  <TD right className="font-medium">{formatMoney(row.aging.total)}</TD>
                </TR>
              )) : <EmptyRow colSpan={6}>Nothing unpaid{supplierId ? " for this supplier" : ""}.</EmptyRow>}
              {agingRows.length && !supplierId && aging.data ? (
                <TR className="bg-muted/40 font-medium"><TD>Total ({aging.data.suppliers_with_due} suppliers)</TD><TD right>{formatMoney(aging.data.totals.current)}</TD><TD right>{formatMoney(aging.data.totals["31_60"])}</TD><TD right>{formatMoney(aging.data.totals["61_90"])}</TD><TD right>{formatMoney(aging.data.totals.over_90)}</TD><TD right>{formatMoney(aging.data.totals.total)}</TD></TR>
              ) : null}
            </TBody>
          </Table>
          <p className="mt-3 text-xs text-fg-muted">As of {aging.data ? formatDate(aging.data.as_of) : "today"}. Payments and credit notes settle the oldest purchases first, so what remains is the newest unpaid stock. Current means 30 days or younger.</p>
        </>
      ))}
      {current ? <AdjustmentDialog supplier={current} open={adjusting} onClose={() => setAdjusting(false)} /> : null}
    </>
  );
}

export default function SupplierLedgerPage() {
  return <Suspense fallback={<Loading />}><LedgerScreen /></Suspense>;
}
