"use client";
// ARFAPOS "Order Taker Reports" (docs/FLOWS.md) on the waiter's daily sheet: the till picks the waiter
// who took each order, so rows count the waiter's orders whoever rang them up. Defaults to today, the owner's closing question.
import { useState } from "react";
import { ClipboardSignature } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import type { ArfaOrderTakers, OrderTakerDailyRow } from "@/lib/types";
import { Cards, type DateRange, useBusinessToday } from "@/components/admin/page";
import { ReportShell, ShareBar, useArfa, useReport } from "@/components/admin/report-shell";
import { Badge, Card, CardBody, CardHeader, CardTitle, EmptyRow, Select, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";
import { Breakdown, DonutChart } from "@/components/charts/charts";

const statusTone = (s: string) => (s === "active" ? "success" : s === "inactive" ? "neutral" : "warning");
// The API's row for orders nobody at the till took (a guest's QR order, an online order) has no member behind it:
// it is counted in every total, and has no staff status to show (29 Dec 2026 check; it was left out of the totals).
const NO_ORDER_TAKER = "No order taker (online and QR)";

export default function OrderTakersPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [category, setCategory] = useState("");
  const q = useArfa<ArfaOrderTakers>("order_takers", range, { category: category || undefined });
  const daily = useReport<{ data: OrderTakerDailyRow[] }>("order_takers/daily", range);
  const d = q.data;
  const c = d?.cards;
  const rows = d?.rows ?? [];
  const totalOrders = (r: ArfaOrderTakers["rows"][number]) => r.completed + r.pending + r.cancelled;
  const dailyRows = daily.data?.data ?? [];
  const multiDay = new Set(dailyRows.map((r) => r.business_day)).size > 1;
  const refresh = () => { q.refetch(); daily.refetch(); };
  return (
    <ReportShell icon={ClipboardSignature} title="Order Taker Reports" description="Order taker performance and sales attribution: the waiter picked on the order at the till, or whoever punched it when none was picked. Online and QR orders nobody took stand in a row of their own. Sales count settled orders."
      range={range} onRange={setRange} loading={q.isLoading} error={q.isError} onRetry={refresh} onRefresh={refresh} refreshing={q.isFetching}
      filters={<Select className="w-auto" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category"><option value="">All categories</option>{(d?.categories ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}
      exportData={{
        name: "order-takers", landscape: true,
        columns: [{ header: "#", key: "n", align: "right" }, { header: "ORDER TAKER", key: "name" }, { header: "COMPLETED", key: "completed", align: "right" }, { header: "PENDING", key: "pending", align: "right" }, { header: "CANCELLED", key: "cancelled", align: "right" }, { header: "TOTAL SALES", key: "sales", align: "right" }, { header: "SERVICE CHARGE", key: "svc", align: "right" }, { header: "AVG ORDER", key: "avg", align: "right" }, { header: "STATUS", key: "status" }],
        rows: rows.map((r, i) => ({ n: i + 1, name: r.name, completed: r.completed, pending: r.pending, cancelled: r.cancelled, sales: formatMoney(r.sales_minor), svc: formatMoney(r.service_charge_minor), avg: formatMoney(r.avg_order_minor), status: r.membership_id ? titleCase(r.status) : "-" })),
        footer: c ? [`${c.order_takers} order takers, ${c.active} active  |  Sales ${formatMoney(c.sales_minor)}  |  ${c.orders} orders  |  Service charges ${formatMoney(c.service_charge_minor)}  |  Discounts ${formatMoney(c.discount_minor)} (${c.discount_rate_percent}%)`] : undefined,
        sections: [
          { title: "Discount Analysis by Order Taker", columns: [{ header: "ORDER TAKER", key: "name" }, { header: "DISCOUNTED ORDERS", key: "disc_orders", align: "right" }, { header: "TOTAL ORDERS", key: "orders", align: "right" }, { header: "DISCOUNT %", key: "pct", align: "right" }, { header: "TOTAL DISCOUNT", key: "disc", align: "right" }, { header: "GROSS SALES", key: "gross", align: "right" }, { header: "NET SALES", key: "net", align: "right" }, { header: "IMPACT", key: "impact", align: "right" }],
            rows: rows.map((r) => ({ name: r.name, disc_orders: r.discounted_orders, orders: totalOrders(r), pct: `${r.discount_percent}%`, disc: formatMoney(r.discount_minor), gross: formatMoney(r.gross_minor), net: formatMoney(r.net_minor), impact: `${r.impact_percent}%` })) },
          { title: "Service Charge Analysis", columns: [{ header: "ORDER TAKER", key: "name" }, { header: "ORDERS W/ SVC CHARGE", key: "with", align: "right" }, { header: "ORDERS W/O SVC CHARGE", key: "without", align: "right" }, { header: "TOTAL ORDERS", key: "orders", align: "right" }, { header: "COVERAGE", key: "coverage", align: "right" }, { header: "SVC CHARGE COLLECTED", key: "svc", align: "right" }, { header: "STATUS", key: "status" }],
            rows: rows.map((r) => ({ name: r.name, with: r.with_service_charge, without: r.without_service_charge, orders: totalOrders(r), coverage: `${r.coverage_percent}%`, svc: formatMoney(r.service_charge_minor), status: r.membership_id ? titleCase(r.status) : "-" })) },
        ],
      }}>
      <Cards>
        <SummaryCard label="Total Order Takers" value={c?.order_takers ?? 0} tone="info" />
        <SummaryCard label="Active This Period" value={c?.active ?? 0} tone="success" />
        <SummaryCard label="Total Sales" value={formatMoney(c?.sales_minor)} tone="primary" />
        <SummaryCard label="Total Orders" value={c?.orders ?? 0} tone="neutral" />
        <SummaryCard label="Avg Order" value={formatMoney(c?.avg_order_minor)} tone="neutral" />
        <SummaryCard label="Service Charges" value={formatMoney(c?.service_charge_minor)} tone="success" />
        <SummaryCard label="Total Discounts Given" value={formatMoney(c?.discount_minor)} tone="warning" />
        <SummaryCard label="No Service Charge" value={c?.no_service_charge ?? 0} sub="Orders without a service charge" tone={c?.no_service_charge ? "warning" : "neutral"} />
        <SummaryCard label="Discount Rate" value={`${c?.discount_rate_percent ?? 0}%`} sub="Discounts as a share of gross sales" tone="info" />
      </Cards>
      {d?.by_category.length ? (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-fg-secondary">Sales by Category</span>
          {d.by_category.map((r) => <Badge key={r.category} variant="outline">{r.category} <span className="ml-1 font-medium">{formatMoney(r.revenue_minor)}</span></Badge>)}
        </div>
      ) : null}
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Sales by Order Taker</CardTitle></CardHeader><CardBody><Breakdown data={rows.map((r) => ({ label: r.name, value: r.sales_minor }))} /></CardBody></Card>
        <Card><CardHeader><CardTitle>Order Type Distribution</CardTitle></CardHeader><CardBody><DonutChart data={d?.by_type} labelFor={titleCase} empty="No orders in this period" /></CardBody></Card>
      </div>
      <div className="space-y-4">
        <Card>
          <CardHeader><CardTitle>Order Taker Performance</CardTitle><Badge variant="outline">{rows.length}</Badge></CardHeader>
          <Table>
            <THead><tr><TH>#</TH><TH>ORDER TAKER</TH><TH right>COMPLETED</TH><TH right>PENDING</TH><TH right>CANCELLED</TH><TH right>TOTAL SALES</TH><TH right>SERVICE CHARGE</TH><TH right>AVG ORDER</TH><TH>STATUS</TH></tr></THead>
            <TBody>{rows.length ? rows.map((r, i) => <TR key={r.membership_id ?? r.name}><TD className="text-fg-secondary">{i + 1}</TD><TD className="font-medium">{r.name}</TD><TD right>{r.completed}</TD><TD right className={r.pending ? "text-warning-ink" : ""}>{r.pending}</TD><TD right className={r.cancelled ? "text-danger" : ""}>{r.cancelled}</TD><TD right className="font-medium">{formatMoney(r.sales_minor)}</TD><TD right>{formatMoney(r.service_charge_minor)}</TD><TD right className="text-fg-secondary">{formatMoney(r.avg_order_minor)}</TD><TD>{r.membership_id ? <Badge variant={statusTone(r.status)}>{titleCase(r.status)}</Badge> : <span className="text-fg-muted">-</span>}</TD></TR>) : <EmptyRow colSpan={9}>No orders taken in this period</EmptyRow>}</TBody>
          </Table>
        </Card>
        <Card>
          <CardHeader><CardTitle>Discount Analysis by Order Taker</CardTitle></CardHeader>
          <Table>
            <THead><tr><TH>ORDER TAKER</TH><TH right>DISCOUNTED ORDERS</TH><TH right>TOTAL ORDERS</TH><TH right>DISCOUNT %</TH><TH right>TOTAL DISCOUNT</TH><TH right>GROSS SALES</TH><TH right>NET SALES</TH><TH>IMPACT</TH></tr></THead>
            <TBody>{rows.length ? rows.map((r) => <TR key={r.membership_id ?? r.name}><TD className="font-medium">{r.name}</TD><TD right>{r.discounted_orders}</TD><TD right>{totalOrders(r)}</TD><TD right>{r.discount_percent}%</TD><TD right className="font-medium">{formatMoney(r.discount_minor)}</TD><TD right>{formatMoney(r.gross_minor)}</TD><TD right>{formatMoney(r.net_minor)}</TD><TD className="min-w-28"><ShareBar percent={r.impact_percent} /></TD></TR>) : <EmptyRow colSpan={8}>No orders in this period</EmptyRow>}</TBody>
          </Table>
        </Card>
        <Card>
          <CardHeader><CardTitle>Service Charge Analysis</CardTitle></CardHeader>
          <Table>
            <THead><tr><TH>ORDER TAKER</TH><TH right>ORDERS W/ SVC CHARGE</TH><TH right>ORDERS W/O SVC CHARGE</TH><TH right>TOTAL ORDERS</TH><TH>COVERAGE</TH><TH right>SVC CHARGE COLLECTED</TH><TH>STATUS</TH></tr></THead>
            <TBody>{rows.length ? rows.map((r) => <TR key={r.membership_id ?? r.name}><TD className="font-medium">{r.name}</TD><TD right>{r.with_service_charge}</TD><TD right>{r.without_service_charge}</TD><TD right>{totalOrders(r)}</TD><TD className="min-w-28"><ShareBar percent={r.coverage_percent} /></TD><TD right className="font-medium">{formatMoney(r.service_charge_minor)}</TD><TD><Badge variant={r.coverage_percent >= 90 ? "success" : r.coverage_percent >= 50 ? "warning" : "neutral"}>{r.coverage_percent >= 90 ? "Full" : r.coverage_percent >= 50 ? "Partial" : "Low"}</Badge></TD></TR>) : <EmptyRow colSpan={7}>No orders in this period</EmptyRow>}</TBody>
          </Table>
        </Card>
        {multiDay ? (
          <Card>
            <CardHeader><CardTitle>Day by day</CardTitle><span className="text-sm text-fg-secondary">Each order taker per business day</span></CardHeader>
            <Table><THead><tr><TH>Day</TH><TH>Order taker</TH><TH right>Orders</TH><TH right>Revenue</TH></tr></THead>
              <TBody>{dailyRows.length ? dailyRows.map((r, i) => <TR key={i}><TD>{formatDate(r.business_day)}</TD><TD>{r.name ?? (r.membership_id ? "Unknown" : NO_ORDER_TAKER)}</TD><TD right>{r.orders}</TD><TD right className="font-medium">{formatMoney(r.revenue_minor)}</TD></TR>) : <EmptyRow colSpan={4}>No orders in this period</EmptyRow>}</TBody></Table>
          </Card>
        ) : null}
      </div>
    </ReportShell>
  );
}
