"use client";
import { useState } from "react";
import { Activity } from "lucide-react";
import type { ArfaOperations, OperationsReport } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { titleCase } from "@/lib/utils";
import { Cards, type DateRange, useBusinessToday } from "@/components/admin/page";
import { ReportShell, ShareBar, useArfa, useReport } from "@/components/admin/report-shell";
import { hourLabel, minutesLabel, pctOf } from "@/components/admin/report-helpers";
import { Badge, Card, CardBody, CardHeader, CardTitle, EmptyRow, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";
import { BarsChart, Breakdown, DonutChart } from "@/components/charts/charts";

export default function OperationsReportPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const q = useArfa<ArfaOperations>("operations", range);
  const timing = useReport<OperationsReport>("operations", range);
  const d = q.data;
  const c = d?.cards;
  const t = timing.data;
  const top5 = [...(d?.riders ?? [])].sort((a, b) => b.revenue_minor - a.revenue_minor).slice(0, 5);
  const refresh = () => { q.refetch(); timing.refetch(); };
  return (
    <ReportShell icon={Activity} title="Operations Reports" description="Delivery, tables and supplier balances for the period, with the kitchen's timing underneath."
      range={range} onRange={setRange} loading={q.isLoading} error={q.isError} onRetry={refresh} onRefresh={refresh} refreshing={q.isFetching}
      exportData={{
        name: "operations",
        columns: [{ header: "DELIVERY BOY", key: "name" }, { header: "TOTAL", key: "total", align: "right" }, { header: "COMPLETED", key: "completed", align: "right" }, { header: "SUCCESS RATE", key: "rate", align: "right" }, { header: "REVENUE", key: "revenue", align: "right" }, { header: "AVG ORDER", key: "avg", align: "right" }, { header: "STATUS", key: "status" }],
        rows: (d?.riders ?? []).map((r) => ({ name: r.name, total: r.total, completed: r.completed, rate: `${r.success_percent}%`, revenue: formatMoney(r.revenue_minor), avg: formatMoney(r.avg_order_minor), status: titleCase(r.status) })),
        footer: c ? [`${c.deliveries} deliveries  |  ${c.tables_occupied} of ${c.tables} tables used (${c.occupancy_percent}%)  |  ${c.cancelled} of ${c.orders} orders cancelled`] : undefined,
        sections: d ? [
          { title: "Table Performance", columns: [{ header: "TABLE", key: "table" }, { header: "ORDERS", key: "orders", align: "right" }, { header: "REVENUE", key: "revenue", align: "right" }, { header: "STATUS", key: "status" }], rows: d.tables.map((r) => ({ table: r.table, orders: r.orders, revenue: formatMoney(r.revenue_minor), status: titleCase(r.status) })) },
          { title: "Supplier Outstanding Balances", columns: [{ header: "SUPPLIER", key: "supplier" }, { header: "PURCHASES", key: "purchases", align: "right" }, { header: "PAYMENTS", key: "payments", align: "right" }, { header: "BALANCE", key: "balance", align: "right" }], rows: d.suppliers.map((r) => ({ supplier: r.supplier, purchases: formatMoney(r.purchases_minor), payments: formatMoney(r.payments_minor), balance: formatMoney(r.balance_minor) })) },
        ] : undefined,
      }}>
      <Cards>
        <SummaryCard label="Total Deliveries" value={c?.deliveries ?? 0} sub="Delivery orders in the period" tone="info" />
        <SummaryCard label="Table Occupancy" value={`${c?.occupancy_percent ?? 0}%`} sub={`${c?.tables_occupied ?? 0} of ${c?.tables ?? 0} tables took an order`} tone="primary" />
        <SummaryCard label="Order Status" value={c?.cancelled ?? 0} sub={`cancelled of ${c?.orders ?? 0} orders`} tone={c?.cancelled ? "danger" : "neutral"} />
      </Cards>
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Order Status Distribution</CardTitle></CardHeader><CardBody><DonutChart data={(d?.by_status ?? []).map((r) => ({ label: titleCase(r.status), value: r.orders }))} colorBy="status" empty="No orders in this period" /></CardBody></Card>
        <Card><CardHeader><CardTitle>Top 5 Delivery Boys by Revenue</CardTitle></CardHeader><CardBody><Breakdown data={top5.map((r) => ({ label: r.name, value: r.revenue_minor }))} empty="No deliveries in this period" /></CardBody></Card>
      </div>
      <div className="space-y-4">
        <Card>
          <CardHeader><CardTitle>Delivery Boy Performance</CardTitle><Badge variant="outline">{d?.riders.length ?? 0}</Badge></CardHeader>
          <Table>
            <THead><tr><TH>DELIVERY BOY</TH><TH right>TOTAL</TH><TH right>COMPLETED</TH><TH>SUCCESS RATE</TH><TH right>REVENUE</TH><TH right>AVG ORDER</TH><TH>STATUS</TH></tr></THead>
            <TBody>{d?.riders.length ? d.riders.map((r) => <TR key={r.rider_id}><TD className="font-medium">{r.name}</TD><TD right>{r.total}</TD><TD right>{r.completed}</TD><TD className="min-w-28"><ShareBar percent={r.success_percent} /></TD><TD right className="font-medium">{formatMoney(r.revenue_minor)}</TD><TD right className="text-fg-secondary">{formatMoney(r.avg_order_minor)}</TD><TD><Badge variant={r.status === "active" ? "success" : "neutral"}>{titleCase(r.status)}</Badge></TD></TR>) : <EmptyRow colSpan={7}>No deliveries in this period</EmptyRow>}</TBody>
          </Table>
        </Card>
        <div className="grid gap-4 xl:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Table Performance</CardTitle></CardHeader>
            <Table>
              <THead><tr><TH>TABLE</TH><TH right>ORDERS</TH><TH right>REVENUE</TH><TH>STATUS</TH></tr></THead>
              <TBody>{d?.tables.length ? d.tables.map((r) => <TR key={r.table_id}><TD className="font-medium">{r.table}</TD><TD right>{r.orders}</TD><TD right className="font-medium">{formatMoney(r.revenue_minor)}</TD><TD><Badge variant={r.status === "occupied" ? "warning" : r.status === "available" ? "success" : "neutral"}>{titleCase(r.status)}</Badge></TD></TR>) : <EmptyRow colSpan={4}>No tables set up</EmptyRow>}</TBody>
            </Table>
          </Card>
          <Card>
            <CardHeader><CardTitle>Supplier Outstanding Balances</CardTitle></CardHeader>
            <Table>
              <THead><tr><TH>SUPPLIER</TH><TH right>PURCHASES</TH><TH right>PAYMENTS</TH><TH right>BALANCE</TH></tr></THead>
              <TBody>{d?.suppliers.length ? d.suppliers.map((r) => <TR key={r.supplier_id}><TD className="font-medium">{r.supplier}</TD><TD right>{formatMoney(r.purchases_minor)}</TD><TD right className="text-fg-secondary">{formatMoney(r.payments_minor)}</TD><TD right className={r.balance_minor > 0 ? "font-medium text-danger" : "font-medium"}>{formatMoney(r.balance_minor)}</TD></TR>) : <EmptyRow colSpan={4}>No supplier balances</EmptyRow>}</TBody>
            </Table>
          </Card>
        </div>
        {t ? (
          <Card>
            <CardHeader><CardTitle>Kitchen and service timing</CardTitle><span className="text-sm text-fg-secondary">EasAlpha detail</span></CardHeader>
            <CardBody>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <SummaryCard size="compact" label="Orders" value={t.orders} sub={`${t.orders_per_day} per day · ${t.items_per_order} items per order`} tone="primary" />
                <SummaryCard size="compact" label="Time to ready" value={minutesLabel(t.avg_prep_minutes)} sub="Placed to ready, average" tone="info" />
                <SummaryCard size="compact" label="Time to complete" value={minutesLabel(t.avg_complete_minutes)} sub="Placed to closed, average" tone="info" />
                <SummaryCard size="compact" label="Delivery time" value={minutesLabel(t.avg_delivery_minutes)} sub="Assigned to delivered, average" tone="info" />
                <SummaryCard size="compact" label="Peak hour" value={hourLabel(t.peak_hour)} sub={`${t.tables_turned} tables turned`} tone="success" />
                <SummaryCard size="compact" label="Cancelled" value={t.cancelled} sub={`${pctOf(t.cancelled, t.orders + t.cancelled)}% of orders`} tone={t.cancelled ? "danger" : "neutral"} />
                <SummaryCard size="compact" label="Modified" value={t.modified} sub="Edited after sending" tone={t.modified ? "warning" : "neutral"} />
                <SummaryCard size="compact" label="Reopened" value={t.reopened} sub="Reopened after payment" tone={t.reopened ? "warning" : "neutral"} />
              </div>
              <div className="mt-4 grid gap-4 lg:grid-cols-3">
                <div className="lg:col-span-1"><div className="mb-2 text-sm font-medium">Orders by hour</div><BarsChart data={t.by_hour.map((h) => ({ hour: hourLabel(h.hour), orders: h.orders }))} x="hour" series={[{ key: "orders", label: "Orders" }]} height={180} /></div>
                <div><div className="mb-2 text-sm font-medium">By order type</div><Breakdown money={false} data={t.by_type} labelFor={titleCase} empty="No orders in this period" /></div>
                <div><div className="mb-2 text-sm font-medium">By source</div><Breakdown money={false} data={t.by_source} labelFor={titleCase} empty="No orders in this period" /></div>
              </div>
            </CardBody>
          </Card>
        ) : null}
      </div>
    </ReportShell>
  );
}
