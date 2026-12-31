"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Coins, Download, FileText, HandCoins } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { Customer, CustomerPaymentsPage, Page, PaymentMethod } from "@/lib/types";
import type { PeoplePaymentRow, PeoplePaymentsTotals } from "@/lib/types-people";
import { formatMoney } from "@/lib/money";
import { daysAgo, formatDate, formatDateTime, isoDay } from "@/lib/dates";
import { usePagedList, useDebounced } from "@/lib/hooks";
import { downloadCsv } from "@/lib/csv";
import { exportTablePdf, rangeLabel } from "@/lib/pdf";
import { fetchAllPages, truncatedNote } from "@/lib/paging";
import { toast } from "@/store/toast";
import { Cards, DateRangePicker, FilterBar, LoadMore, PageHeader, SearchInput } from "@/components/admin/page";
import { useList } from "@/components/admin/crud";
import { CustomerPicker } from "@/components/admin/customers-picker";
import { RecordPaymentDialog, type PayDirection } from "@/components/admin/record-payment-dialog";
import { Badge, Button, EmptyRow, Loading, Select, SummaryCard, Table, TBody, TD, TH, THead, TR, Tabs } from "@/components/ui";

// ARFAPOS Customer Payments (24 Dec 2026): cards Total Collected | Payments | Customers Paid; tabs Received from customers,
// Paid to customers; Date | Payment method | Search; Export CSV | Pay to Customer | Record Payment; the table DATE | PAYMENT # |
// CUSTOMER | METHOD | REFERENCE | COLLECTED BY | AMOUNT. EasAlpha's Paid out and Net cards, PDF export and customer filter stay after.
// SPEC Customer Payments: every khata payment across customers, filtered by date, method and direction, with a
// Record payment action that posts to the customer's account (POST /customers/:id/payments).

const columns = [
  { header: "Date", key: "at" }, { header: "Payment #", key: "number" }, { header: "Customer", key: "customer" }, { header: "Method", key: "method" }, { header: "Reference", key: "reference" },
  { header: "Collected by", key: "collector" }, { header: "Amount", key: "amount", align: "right" as const }, { header: "Business day", key: "day" }, { header: "Khata No.", key: "khata" }, { header: "Direction", key: "direction" },
];
type PaymentsAnswer = Page<PeoplePaymentRow> & { totals: PeoplePaymentsTotals };

function PaymentsScreen() {
  const params = useSearchParams();
  const presetCustomer = params.get("customer_id");
  const [range, setRange] = useState({ from: daysAgo(29), to: isoDay() });
  const [method, setMethod] = useState("");
  const [direction, setDirection] = useState<"received" | "paid">("received");
  const [search, setSearch] = useState("");
  const dq = useDebounced(search);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const preset = useQuery({ queryKey: ["customer", presetCustomer], queryFn: () => api<Customer>(`/customers/${presetCustomer}`), enabled: !!presetCustomer && !customer });
  useEffect(() => { if (preset.data && !customer) setCustomer(preset.data); }, [preset.data, customer]);
  const methods = useList<PaymentMethod>("payment_methods", "/payment_methods");
  const list = usePagedList<PeoplePaymentRow>(["customer_payments"], "/customer_payments", { from: range.from, to: range.to, method_code: method, direction, q: dq, customer_id: customer?.id });
  const totals = (list.data?.pages[0] as PaymentsAnswer | undefined)?.totals;
  const [pay, setPay] = useState<PayDirection | null>(null);
  const methodName = (code: string | null) => methods.data?.find((m) => m.code === code)?.name ?? code ?? "-";
  const toRow = (p: PeoplePaymentRow) => ({ number: p.number, at: formatDateTime(p.received_at), day: formatDate(p.business_day), customer: p.customer_name, khata: p.khata_no ?? "", direction: p.direction === "paid" ? "Paid out" : "Received", method: methodName(p.method_code), reference: p.reference ?? "", collector: p.collected_by_name ?? "", amount: p.direction === "paid" ? `-${formatMoney(p.amount_minor)}` : formatMoney(p.amount_minor) });
  const rows = list.rows.map(toRow);
  const subtitle = [rangeLabel(range.from, range.to), method ? `Method: ${methodName(method)}` : null, direction === "paid" ? "Paid to customers" : "Received from customers", dq ? `Search: ${dq}` : null, customer ? `Customer: ${customer.name}` : null].filter(Boolean).join(" · ");
  const [exporting, setExporting] = useState<"csv" | "pdf" | null>(null);
  // The list shows a page at a time; an export prints every payment the filters match, so its rows add up to the totals.
  const exportAll = async (kind: "csv" | "pdf") => {
    setExporting(kind);
    try {
      const all = await fetchAllPages<PeoplePaymentRow, CustomerPaymentsPage>("/customer_payments", { from: range.from, to: range.to, method_code: method, direction, q: dq, customer_id: customer?.id });
      const out = all.rows.map(toRow);
      if (kind === "csv") { downloadCsv(`customer-payments-${range.from}-${range.to}`, columns, out); return; }
      const t = all.first?.totals;
      await exportTablePdf({ title: "Customer payments", subtitle, columns, rows: out, landscape: true, filename: `customer-payments-${range.from}-${range.to}.pdf`,
        footer: [...(t ? [`Received ${formatMoney(t.received_minor)} · Paid out ${formatMoney(t.paid_minor)} · Net ${formatMoney(t.received_minor - t.paid_minor)} · ${t.count} payments`] : []), ...(all.truncated ? [truncatedNote(out.length)] : [])] });
    } catch (e) { toast.error("Could not export", errorMessage(e)); }
    finally { setExporting(null); }
  };
  return (
    <>
      <PageHeader icon={Coins} title="Customer Payments" description="Khata payments received and paid out across every customer. Recording one here posts it to the customer's ledger." actions={<>
        <Button variant="secondary" disabled={!rows.length} loading={exporting === "csv"} onClick={() => exportAll("csv")}><Download className="h-4 w-4" /> Export CSV</Button>
        <Button variant="secondary" onClick={() => setPay("paid")}><HandCoins className="h-4 w-4" /> Pay to Customer</Button>
        <Button onClick={() => setPay("received")}><HandCoins className="h-4 w-4" /> Record Payment</Button>
        <Button variant="secondary" disabled={!rows.length} loading={exporting === "pdf"} onClick={() => exportAll("pdf")}><FileText className="h-4 w-4" /> PDF</Button>
      </>} />
      <Cards>
        <SummaryCard label="Total Collected" value={formatMoney(totals?.received_minor)} tone="success" />
        <SummaryCard label="Payments" value={totals?.count ?? 0} tone="neutral" />
        <SummaryCard label="Customers Paid" value={totals?.customers ?? 0} sub={direction === "paid" ? "Customers paid out to" : "Customers who paid"} />
        <SummaryCard label="Paid out" value={formatMoney(totals?.paid_minor)} tone="warning" />
        <SummaryCard label="Net collected" value={formatMoney((totals?.received_minor ?? 0) - (totals?.paid_minor ?? 0))} />
      </Cards>
      <Tabs value={direction} onChange={setDirection} className="mb-4" items={[{ value: "received", label: "Received from customers" }, { value: "paid", label: "Paid to customers" }]} />
      <FilterBar>
        <DateRangePicker value={range} onChange={setRange} />
        <Select className="w-auto" value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Payment method"><option value="">Any method</option>{methods.data?.filter((m) => m.kind !== "khata" && !m.internal).map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}</Select>
        <SearchInput value={search} onChange={setSearch} placeholder="Payment #, customer, phone, khata no, reference" />
        <CustomerPicker value={customer} onChange={setCustomer} placeholder="Any customer" className="w-full sm:w-80" />
      </FilterBar>
      {list.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>DATE</TH><TH>PAYMENT #</TH><TH>CUSTOMER</TH><TH>METHOD</TH><TH>REFERENCE</TH><TH>COLLECTED BY</TH><TH right>AMOUNT</TH></tr></THead>
          <TBody>
            {list.rows.length ? list.rows.map((p) => (
              <TR key={p.id}>
                <TD className="text-fg-secondary">{formatDateTime(p.received_at)}<span className="block text-xs text-fg-muted">Day {formatDate(p.business_day)}</span></TD>
                <TD className="font-mono text-xs">{p.number}</TD>
                <TD><Link href={`/admin/customers/${p.customer_id}`} className="font-medium text-primary hover:underline">{p.customer_name}</Link>{p.khata_no ? <span className="ml-2 font-mono text-xs text-fg-muted">{p.khata_no}</span> : null}</TD>
                <TD className="text-fg-secondary">{methodName(p.method_code)}</TD>
                <TD className="text-fg-secondary">{p.reference ?? "-"}</TD>
                <TD className="text-fg-secondary">{p.collected_by_name ?? "-"}</TD>
                <TD right className={p.direction === "paid" ? "text-danger" : "font-medium"}>{p.direction === "paid" ? "-" : ""}{formatMoney(p.amount_minor)} {p.direction === "paid" ? <Badge variant="warning">Paid out</Badge> : null}</TD>
              </TR>
            )) : <EmptyRow colSpan={7}>{direction === "paid" ? "Nothing paid out to customers in this range." : "No payments in this range."}</EmptyRow>}
          </TBody>
        </Table>
      )}
      <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
      <RecordPaymentDialog open={!!pay} onClose={() => setPay(null)} pick customer={customer} direction={pay ?? "received"} methods={methods.data} />
    </>
  );
}

export default function CustomerPaymentsPage() {
  return <Suspense fallback={<Loading />}><PaymentsScreen /></Suspense>;
}
