"use client";
import { useState } from "react";
import Link from "next/link";
import { UserCircle } from "lucide-react";
import type { ArfaCashiers, CashierRow } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { Cards, type DateRange, useBusinessToday } from "@/components/admin/page";
import { ReportShell, useArfa, useReport } from "@/components/admin/report-shell";
import { CashiersTable } from "@/components/admin/report-sections";
import { Badge, Card, CardBody, CardHeader, CardTitle, EmptyRow, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";
import { BarsChart, TrendChart } from "@/components/charts/charts";

export default function CashiersReportPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const q = useArfa<ArfaCashiers>("cashiers", range);
  const extra = useReport<{ data: CashierRow[] }>("cashiers", range);
  const d = q.data;
  const c = d?.cards;
  const rows = d?.rows ?? [];
  const refresh = () => { q.refetch(); extra.refetch(); };
  return (
    <ReportShell icon={UserCircle} title="Cashier Reports" description="Cashier performance, sessions and sales: orders paid to each cashier, their till sessions and hours, and how many orders an hour they handle."
      range={range} onRange={setRange} loading={q.isLoading} error={q.isError} onRetry={refresh} onRefresh={refresh} refreshing={q.isFetching}
      exportData={{
        name: "cashiers", landscape: true,
        columns: [{ header: "RANK", key: "rank", align: "right" }, { header: "CASHIER", key: "name" }, { header: "ROLE", key: "role" }, { header: "ORDERS", key: "orders", align: "right" }, { header: "TOTAL SALES", key: "sales", align: "right" }, { header: "AVG ORDER", key: "avg", align: "right" }, { header: "SESSIONS", key: "sessions", align: "right" }, { header: "TOTAL HOURS", key: "hours", align: "right" }, { header: "ORDERS/HOUR", key: "oph", align: "right" }, { header: "STATUS", key: "status" }],
        rows: rows.map((r) => ({ rank: r.rank, name: r.name, role: titleCase(r.role ?? ""), orders: r.orders, sales: formatMoney(r.sales_minor), avg: formatMoney(r.avg_order_minor), sessions: r.sessions, hours: r.hours, oph: r.orders_per_hour ?? "-", status: titleCase(r.status) })),
        footer: c ? [`${c.staff} staff, ${c.active} active  |  Sales ${formatMoney(c.sales_minor)}  |  ${c.orders} orders  |  Average ${formatMoney(c.avg_order_minor)}`] : undefined,
      }}>
      <Cards>
        <SummaryCard label="Total Staff" value={c?.staff ?? 0} sub="Cashiers and managers who can take payment" tone="info" />
        <SummaryCard label="Active Staff" value={c?.active ?? 0} sub="Took a payment in the period" tone="success" />
        <SummaryCard label="Total Sales" value={formatMoney(c?.sales_minor)} tone="primary" />
        <SummaryCard label="Total Orders" value={c?.orders ?? 0} tone="neutral" />
        <SummaryCard label="Avg Order" value={formatMoney(c?.avg_order_minor)} tone="neutral" />
      </Cards>
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Top 10 Staff by Efficiency</CardTitle><span className="text-sm text-fg-secondary">Orders per hour on the till</span></CardHeader><CardBody><BarsChart data={(d?.efficiency ?? []).map((r) => ({ name: r.name, oph: r.orders_per_hour }))} x="name" series={[{ key: "oph", label: "Orders/hour" }]} empty="No till sessions in this period" /></CardBody></Card>
        <Card><CardHeader><CardTitle>Session Activity Trend</CardTitle><span className="text-sm text-fg-secondary">Till sessions per day</span></CardHeader><CardBody><TrendChart data={(d?.sessions_by_day ?? []).map((r) => ({ day: formatDate(r.date).slice(0, 6), sessions: r.sessions }))} x="day" series={[{ key: "sessions", label: "Sessions" }]} empty="No till sessions in this period" /></CardBody></Card>
      </div>
      <Card>
        <CardHeader><CardTitle>Cashier Performance</CardTitle><Badge variant="outline">{rows.length}</Badge></CardHeader>
        <Table>
          <THead><tr><TH>RANK</TH><TH>CASHIER</TH><TH>ROLE</TH><TH right>ORDERS</TH><TH right>TOTAL SALES</TH><TH right>AVG ORDER</TH><TH right>SESSIONS</TH><TH right>TOTAL HOURS</TH><TH right>ORDERS/HOUR</TH><TH>STATUS</TH></tr></THead>
          <TBody>{rows.length ? rows.map((r) => <TR key={r.membership_id ?? r.name}><TD className="text-fg-secondary">#{r.rank}</TD><TD className="font-medium">{r.name}</TD><TD className="text-fg-secondary">{titleCase(r.role ?? "-")}</TD><TD right>{r.orders}</TD><TD right className="font-medium">{formatMoney(r.sales_minor)}</TD><TD right className="text-fg-secondary">{formatMoney(r.avg_order_minor)}</TD><TD right>{r.sessions}</TD><TD right>{r.hours}</TD><TD right>{r.orders_per_hour ?? "-"}</TD><TD><Badge variant={r.status === "active" ? "success" : "neutral"}>{titleCase(r.status)}</Badge></TD></TR>) : <EmptyRow colSpan={10}>No payments taken in this period</EmptyRow>}</TBody>
        </Table>
      </Card>
      <Card className="mt-4">
        <CardHeader><CardTitle>Discounts and voids by cashier</CardTitle><span className="text-sm text-fg-secondary">For money held against money collected see the <Link href="/admin/reports/cashier-till" className="text-primary underline-offset-2 hover:underline">Cashier Till Report</Link></span></CardHeader>
        <CashiersTable rows={extra.data?.data ?? []} />
      </Card>
    </ReportShell>
  );
}
