"use client";
import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import type { ArfaGrandDetail, GrandReportFull } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { Cards, type DateRange, useBusinessToday } from "@/components/admin/page";
import { ReportShell, ShareBar, useArfa, useReport } from "@/components/admin/report-shell";
import { GrandSections } from "@/components/admin/report-sections";
import { methodTotalsText, pctOf } from "@/components/admin/report-helpers";
import { Badge, Card, CardBody, CardHeader, CardTitle, EmptyRow, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";
import { Breakdown, DonutChart } from "@/components/charts/charts";
import { MethodRefunds } from "@/components/method-refunds";

const BREAKDOWN_LABELS: Record<string, string> = { counted_in_sales: "Counted in Sales", still_open: "Still Open", complimentary: "Complimentary", cancelled: "Cancelled" };
const methodTone = (code: string) => (code === "cash" ? "success" : code === "account" ? "warning" : "info");

export default function GrandReportPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const q = useReport<GrandReportFull>("grand", range);
  const detail = useArfa<ArfaGrandDetail>("grand_detail", range);
  const g = q.data;
  const s = g?.spec;
  const d = detail.data;
  const methods = s?.methods ?? [];
  // A method's share is of the money collected (Reports::Catalogue.grand), so the shares add up to 100%; Unpaid and
  // Complimentary are measured against sales.
  const collected = s ? (s.collected_minor ?? s.methods_total_minor) : 0;
  const methodCodes = d?.method_codes ?? methods.map((m) => m.method);
  const exportRows = [
    ...methods.map((m) => ({ line: titleCase(m.method), count: m.count, amount: formatMoney(m.amount_minor), share: `${m.share_percent}% of collected` })),
    // What went back through each method, and what it keeps, when the period has a refund.
    ...methods.filter((m) => m.refunds_minor).flatMap((m) => [
      { line: `${titleCase(m.method)} refunds`, count: "", amount: `-${formatMoney(m.refunds_minor ?? 0)}`, share: "" },
      { line: `${titleCase(m.method)} net`, count: "", amount: formatMoney(m.net_minor ?? m.amount_minor), share: "" },
    ]),
    ...(s ? [
      { line: "Unpaid", count: s.unpaid.count, amount: formatMoney(s.unpaid.amount_minor), share: `${s.unpaid.share_percent}% of sales` },
      { line: "Complimentary", count: s.complimentary.count, amount: formatMoney(s.complimentary.amount_minor), share: `${s.complimentary.share_percent}% of sales` },
      { line: "Account receipts", count: s.account_receipts.count, amount: formatMoney(s.account_receipts.amount_minor), share: methodTotalsText(s.account_receipts.by_method) },
    ] : []),
  ];
  const refresh = () => { q.refetch(); detail.refetch(); };
  return (
    <ReportShell icon={FileSpreadsheet} title="Grand Report" description="Complete sales breakdown by payment method: what each method collected, what is still unpaid or complimentary, payments received on customer accounts, and the day-by-day split."
      range={range} onRange={setRange} loading={q.isLoading} error={q.isError} onRetry={refresh} onRefresh={refresh} refreshing={q.isFetching || detail.isFetching}
      exportData={{
        name: "grand-report",
        columns: [{ header: "Line", key: "line" }, { header: "Count", key: "count", align: "right" }, { header: "Amount", key: "amount", align: "right" }, { header: "Share", key: "share", align: "right" }],
        rows: exportRows,
        footer: s ? [`Sales ${formatMoney(s.sales_minor)}  |  ${s.orders} orders sold  |  Money collected ${formatMoney(collected)}${s.refunds_minor ? `  |  Refunds ${formatMoney(s.refunds_minor)}  |  Net collected ${formatMoney(s.net_collected_minor ?? collected - s.refunds_minor)}` : ""}  |  On account ${formatMoney(s.on_account_minor)}`] : undefined,
        sections: d ? [
          { title: "Payments Received (Customer Accounts)", columns: [{ header: "DATE", key: "date" }, { header: "CUSTOMER", key: "customer" }, { header: "METHOD", key: "method" }, { header: "NOTE", key: "note" }, { header: "AMOUNT", key: "amount", align: "right" }],
            rows: d.payments_received.map((p) => ({ date: formatDate(p.date), customer: p.customer ?? "", method: titleCase(p.method ?? ""), note: p.note ?? "", amount: formatMoney(p.amount_minor) })) },
          { title: "Daily Sales Breakdown", columns: [{ header: "DATE", key: "date" }, ...methodCodes.map((c) => ({ header: titleCase(c).toUpperCase(), key: c, align: "right" as const })), { header: "UNPAID", key: "unpaid", align: "right" }, { header: "TOTAL", key: "total", align: "right" }],
            rows: d.daily.map((r) => ({ date: formatDate(r.date), ...Object.fromEntries(methodCodes.map((c) => [c, r.refunds?.[c] ? `${formatMoney(r.methods[c] ?? 0)} (-${formatMoney(r.refunds[c])} refunded)` : formatMoney(r.methods[c] ?? 0)])), unpaid: formatMoney(r.unpaid_minor), total: formatMoney(r.total_minor) })) },
        ] : undefined,
      }}>
      {g && s ? (
        <div className="space-y-4">
          <Cards>
            <SummaryCard label="Total Sales" value={formatMoney(s.sales_minor)} sub={`${s.orders} orders sold`} tone="primary" />
            {methods.map((m) => <SummaryCard key={m.method} label={titleCase(m.method)} value={formatMoney(m.amount_minor)} sub={`${m.count} orders · ${m.share_percent}%`} tone={methodTone(m.method)} />)}
            <SummaryCard label="Unpaid" value={formatMoney(s.unpaid.amount_minor)} sub={`${s.unpaid.count} orders · ${s.unpaid.share_percent}% of sales`} tone={s.unpaid.count ? "danger" : "neutral"} />
            <SummaryCard label="Complimentary" value={formatMoney(s.complimentary.amount_minor)} sub={`${s.complimentary.count} orders · ${s.complimentary.share_percent}% of sales`} tone="neutral" />
          </Cards>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card><CardHeader><CardTitle>Sales by Payment Method</CardTitle><span className="text-sm text-fg-secondary">Rs collected</span></CardHeader><CardBody><Breakdown data={Object.fromEntries(methods.map((m) => [titleCase(m.method), m.amount_minor]))} /><MethodRefunds collected={Object.fromEntries(methods.map((m) => [m.method, m.amount_minor]))} refunds={Object.fromEntries(methods.map((m) => [m.method, m.refunds_minor ?? 0]))} /></CardBody></Card>
            <Card><CardHeader><CardTitle>Payment Distribution</CardTitle><span className="text-sm text-fg-secondary">Share of money collected</span></CardHeader><CardBody><DonutChart data={Object.fromEntries(methods.map((m) => [titleCase(m.method), m.amount_minor]))} money empty="No payments in this period" /></CardBody></Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Order Breakdown</CardTitle></CardHeader>
              <Table>
                <THead><tr><TH>GROUP</TH><TH right>ORDERS</TH><TH right>AMOUNT</TH></tr></THead>
                <TBody>
                  {d ? (Object.keys(BREAKDOWN_LABELS) as (keyof ArfaGrandDetail["order_breakdown"])[]).map((k) => (
                    <TR key={k}><TD className="font-medium">{BREAKDOWN_LABELS[k]}</TD><TD right>{d.order_breakdown[k].count}</TD><TD right>{formatMoney(d.order_breakdown[k].amount_minor)}</TD></TR>
                  )) : <EmptyRow colSpan={3}>Loading…</EmptyRow>}
                </TBody>
              </Table>
            </Card>
            <Card>
              <CardHeader><CardTitle>By Order Status</CardTitle></CardHeader>
              <Table>
                <THead><tr><TH>STATUS</TH><TH right>ORDERS</TH><TH>SHARE</TH></tr></THead>
                <TBody>
                  {d?.by_status.length ? d.by_status.map((r) => {
                    const total = d.by_status.reduce((a, x) => a + x.orders, 0);
                    return <TR key={r.status}><TD><Badge variant="outline">{titleCase(r.status)}</Badge></TD><TD right>{r.orders}</TD><TD><ShareBar percent={pctOf(r.orders, total)} /></TD></TR>;
                  }) : <EmptyRow colSpan={3}>No orders in this period</EmptyRow>}
                </TBody>
              </Table>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle>Payments Received (Customer Accounts)</CardTitle><Badge variant="outline">{s.account_receipts.count} received · {formatMoney(s.account_receipts.amount_minor)}</Badge></CardHeader>
            <Table>
              <THead><tr><TH>DATE</TH><TH>CUSTOMER</TH><TH>METHOD</TH><TH>NOTE</TH><TH right>AMOUNT</TH></tr></THead>
              <TBody>
                {d?.payments_received.length ? d.payments_received.map((p) => (
                  <TR key={p.id}><TD className="text-fg-secondary">{formatDate(p.date)}</TD><TD className="font-medium">{p.customer ?? "-"}</TD><TD>{titleCase(p.method ?? "-")}</TD><TD className="text-fg-secondary">{p.note ?? "-"}</TD><TD right className="font-medium">{formatMoney(p.amount_minor)}</TD></TR>
                )) : <EmptyRow colSpan={5}>No account payments received in this period</EmptyRow>}
              </TBody>
            </Table>
          </Card>

          <Card>
            <CardHeader><CardTitle>Daily Sales Breakdown</CardTitle><span className="text-sm text-fg-secondary">One row per business day</span></CardHeader>
            <Table>
              <THead><tr><TH>DATE</TH>{methodCodes.map((c) => <TH key={c} right>{titleCase(c).toUpperCase()}</TH>)}<TH right>UNPAID</TH><TH right>TOTAL</TH></tr></THead>
              <TBody>
                {d?.daily.length ? d.daily.map((r) => (
                  <TR key={r.date}><TD className="font-medium">{formatDate(r.date)}</TD>{methodCodes.map((c) => <TD key={c} right className={r.methods[c] ? "" : "text-fg-muted"}>{r.methods[c] ? formatMoney(r.methods[c]) : "-"}{r.refunds?.[c] ? <span className="block text-xs text-danger">-{formatMoney(r.refunds[c])} refunded</span> : null}</TD>)}<TD right className={r.unpaid_minor ? "text-danger" : "text-fg-muted"}>{r.unpaid_minor ? formatMoney(r.unpaid_minor) : "-"}</TD><TD right className="font-medium">{formatMoney(r.total_minor)}</TD></TR>
                )) : <EmptyRow colSpan={methodCodes.length + 3}>No sales in this period</EmptyRow>}
              </TBody>
              {d?.daily.length ? <tfoot><tr className="border-t bg-muted/40 font-medium"><TD>Total</TD>{methodCodes.map((c) => { const back = d.daily.reduce((a, r) => a + (r.refunds?.[c] ?? 0), 0); return <TD key={c} right>{formatMoney(d.daily.reduce((a, r) => a + (r.methods[c] ?? 0), 0))}{back ? <span className="block text-xs font-normal text-danger">-{formatMoney(back)} refunded</span> : null}</TD>; })}<TD right>{formatMoney(d.daily.reduce((a, r) => a + r.unpaid_minor, 0))}</TD><TD right>{formatMoney(d.daily.reduce((a, r) => a + r.total_minor, 0))}</TD></tr></tfoot> : null}
            </Table>
          </Card>

          <h2 className="pt-2 text-lg font-semibold">More detail</h2>
          <GrandSections g={g} heading={false} />
        </div>
      ) : null}
    </ReportShell>
  );
}
