"use client";
// SPEC "Order Takers" report, now the waiter's daily sheet (docs/WAITER-ORDERS-PLAN-2026-12.md): the till picks the waiter
// who took each order, so the rows count the waiter's orders whoever rang them up. Defaults to today, the question the
// owner asks at closing; the daily table shows each waiter per business day over a longer range.
import { useState } from "react";
import { ClipboardSignature } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import type { OrderTakerDailyRow } from "@/lib/types";
import { Cards, type DateRange, useBusinessToday } from "@/components/admin/page";
import { ReportShell, useReport } from "@/components/admin/report-shell";
import { ORDER_TAKER_COLUMNS, OrderTakersTable, type OrderTakerRow, orderTakerExportRows } from "@/components/admin/report-sections";
import { Card, CardBody, CardHeader, CardTitle, EmptyRow, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";
import { Breakdown } from "@/components/charts/charts";

export default function OrderTakersPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const q = useReport<{ data: OrderTakerRow[] }>("order_takers", range);
  const daily = useReport<{ data: OrderTakerDailyRow[] }>("order_takers/daily", range);
  const rows = q.data?.data ?? [];
  const orders = rows.reduce((a, r) => a + r.orders, 0);
  const revenue = rows.reduce((a, r) => a + r.revenue_minor, 0);
  const open = rows.reduce((a, r) => a + (r.open_orders ?? 0), 0);
  const openMinor = rows.reduce((a, r) => a + (r.open_minor ?? 0), 0);
  const dailyRows = daily.data?.data ?? [];
  const multiDay = new Set(dailyRows.map((r) => r.business_day)).size > 1;
  return (
    <ReportShell icon={ClipboardSignature} title="Order Taker Reports" description="Orders per waiter: the waiter picked on the order at the till, or whoever punched it when none was picked. Revenue counts settled orders; open bills are still with the customer."
      range={range} onRange={setRange} loading={q.isLoading} error={q.isError} onRetry={() => q.refetch()}
      exportData={{ name: "order-takers", columns: ORDER_TAKER_COLUMNS, rows: orderTakerExportRows(rows), footer: [`${rows.length} waiters  |  ${orders} orders  |  ${formatMoney(revenue)}  |  ${open} open bills ${formatMoney(openMinor)}`] }}>
      <Cards>
        <SummaryCard label="Waiters" value={rows.length} tone="info" />
        <SummaryCard label="Orders taken" value={orders} sub={`Average ${formatMoney(orders ? Math.round(revenue / orders) : 0)}`} tone="primary" />
        <SummaryCard label="Revenue" value={formatMoney(revenue)} sub="Settled orders" tone="success" />
        <SummaryCard label="Open bills" value={open} sub={open ? `${formatMoney(openMinor)} still to collect` : "Everything collected"} tone={open ? "warning" : "neutral"} />
      </Cards>
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Card><CardHeader><CardTitle>Orders by waiter</CardTitle></CardHeader><CardBody><Breakdown money={false} data={rows.map((r) => ({ label: r.name ?? "Unknown", value: r.orders }))} /></CardBody></Card>
        <OrderTakersTable rows={rows} />
      </div>
      {multiDay ? (
        <Card>
          <CardHeader><CardTitle>Day by day</CardTitle><span className="text-sm text-fg-secondary">Each waiter per business day</span></CardHeader>
          <Table><THead><tr><TH>Day</TH><TH>Waiter</TH><TH right>Orders</TH><TH right>Revenue</TH></tr></THead>
            <TBody>{dailyRows.length ? dailyRows.map((r, i) => <TR key={i}><TD>{formatDate(r.business_day)}</TD><TD>{r.name ?? "Unknown"}</TD><TD right>{r.orders}</TD><TD right className="font-medium">{formatMoney(r.revenue_minor)}</TD></TR>) : <EmptyRow colSpan={4} />}</TBody></Table>
        </Card>
      ) : null}
    </ReportShell>
  );
}
