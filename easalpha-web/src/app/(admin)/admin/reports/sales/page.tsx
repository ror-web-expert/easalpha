"use client";
import { useState } from "react";
import { LineChart } from "lucide-react";
import type { ArfaSales, ItemRow, SalesDetailPage, SalesDetailRow } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { paymentMethods } from "@/components/admin/order-helpers";
import { usePagedList } from "@/lib/hooks";
import { Cards, LoadMore, type DateRange, useBusinessToday } from "@/components/admin/page";
import { ReportShell, useArfa } from "@/components/admin/report-shell";
import { hourLabel, quantityText } from "@/components/admin/report-helpers";
import { Badge, Card, CardBody, CardHeader, CardTitle, EmptyRow, Select, SummaryCard, Table, TBody, TD, TH, THead, TR, orderTypeVariant, paymentStatusVariant } from "@/components/ui";
import { BarsChart, Breakdown, DonutChart, TrendChart } from "@/components/charts/charts";
import { MethodRefunds } from "@/components/method-refunds";

const ORDER_TYPES = ["dine_in", "takeaway", "delivery"];
const SOURCES = ["till", "qr", "online", "app", "phone", "foodpanda", "kiosk"];
const itemRows = (rows: ItemRow[]) => rows.map((r) => ({ name: r.name, qty: quantityText(r.quantity, r.unit), revenue: formatMoney(r.revenue_minor) }));

function SoldTable({ title, label, rows, ranked }: { title: string; label: string; rows: ItemRow[]; ranked?: boolean }) {
  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle><Badge variant="outline">{rows.length}</Badge></CardHeader>
      <Table>
        <THead><tr>{ranked ? <TH>#</TH> : null}<TH>{label}</TH><TH right>Qty</TH><TH right>Revenue</TH></tr></THead>
        <TBody>
          {rows.length ? rows.map((r, i) => (
            <TR key={`${r.product_id ?? "d"}-${r.deal_id ?? "p"}-${r.name}`}>{ranked ? <TD className="text-fg-secondary">{i + 1}</TD> : null}<TD className="font-medium">{r.name}</TD><TD right>{quantityText(r.quantity, r.unit)}</TD><TD right className="font-medium">{formatMoney(r.revenue_minor)}</TD></TR>
          )) : <EmptyRow colSpan={ranked ? 4 : 3}>Nothing sold in this period</EmptyRow>}
        </TBody>
      </Table>
    </Card>
  );
}

export default function SalesReportPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [orderType, setOrderType] = useState("");
  const [source, setSource] = useState("");
  const q = useArfa<ArfaSales>("sales", range);
  const list = usePagedList<SalesDetailRow>(["report", "sales"], "/reports/sales", { from: range.from, to: range.to, order_type: orderType || undefined, source: source || undefined });
  const s = q.data;
  const c = s?.cards;
  const totals = (list.data?.pages[0] as SalesDetailPage | undefined)?.totals;
  const rows = list.rows;
  const days = (s?.by_day ?? []).map((r) => ({ day: formatDate(r.business_day).slice(0, 6), revenue: r.revenue_minor, orders: r.orders }));
  const hours = (s?.by_hour ?? []).map((r) => ({ hour: hourLabel(r.hour), revenue: r.revenue_minor, orders: r.orders }));
  const refresh = () => { q.refetch(); list.refetch(); };
  return (
    <ReportShell icon={LineChart} title="Sales Reports" description="Sales analysis and product performance: revenue, orders and average ticket for the period, the daily and hourly pattern, and what sold."
      range={range} onRange={setRange} loading={q.isLoading} error={q.isError} onRetry={refresh} onRefresh={refresh} refreshing={q.isFetching}
      exportData={{
        name: "sales",
        columns: [{ header: "#", key: "rank", align: "right" }, { header: "Product", key: "name" }, { header: "Qty", key: "qty", align: "right" }, { header: "Revenue", key: "revenue", align: "right" }],
        rows: itemRows(s?.top ?? []).map((r, i) => ({ rank: i + 1, ...r })),
        footer: c ? [`Revenue ${formatMoney(c.revenue_minor)}  |  ${c.orders} orders  |  ${c.customers} customers  |  Average order ${formatMoney(c.average_order_minor)}  |  ${c.products_sold} products and ${c.deals_sold} deals sold`] : undefined,
        sections: s ? [
          { title: "All Products Sold", columns: [{ header: "Product", key: "name" }, { header: "Qty", key: "qty", align: "right" }, { header: "Revenue", key: "revenue", align: "right" }], rows: itemRows(s.products) },
          { title: "All Deals Sold", columns: [{ header: "Deal", key: "name" }, { header: "Qty", key: "qty", align: "right" }, { header: "Revenue", key: "revenue", align: "right" }], rows: itemRows(s.deals) },
        ] : undefined,
      }}>
      <Cards>
        <SummaryCard label="Total Revenue" value={formatMoney(c?.revenue_minor)} sub="Paid, closed or refunded orders" tone="success" />
        <SummaryCard label="Total Orders" value={c?.orders ?? 0} sub={`${c?.customers ?? 0} unique customers`} tone="info" />
        <SummaryCard label="Avg Order Value" value={formatMoney(c?.average_order_minor)} tone="primary" />
        <SummaryCard label="Items Sold" value={(c?.products_sold ?? 0) + (c?.deals_sold ?? 0)} sub={`${c?.products_sold ?? 0} products, ${c?.deals_sold ?? 0} deals`} tone="neutral" />
      </Cards>
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Daily Sales Trend</CardTitle></CardHeader><CardBody><TrendChart data={days} x="day" series={[{ key: "revenue", label: "Revenue", money: true }]} money empty="No sales in this period" /></CardBody></Card>
        <Card><CardHeader><CardTitle>Hourly Sales Distribution</CardTitle></CardHeader><CardBody><BarsChart data={hours} x="hour" series={[{ key: "revenue", label: "Revenue", money: true }]} money empty="No sales in this period" /></CardBody></Card>
        <Card><CardHeader><CardTitle>Orders by Type</CardTitle></CardHeader><CardBody><DonutChart data={s?.by_type} labelFor={titleCase} empty="No orders in this period" /></CardBody></Card>
        <Card><CardHeader><CardTitle>Payment Methods</CardTitle></CardHeader><CardBody><Breakdown data={s?.by_payment_method} labelFor={titleCase} /><MethodRefunds collected={s?.by_payment_method} refunds={s?.refunds_by_payment_method} /></CardBody></Card>
      </div>
      <div className="mb-4 grid gap-4 xl:grid-cols-3">
        <SoldTable title="Top Selling Products" label="Product" rows={s?.top ?? []} ranked />
        <SoldTable title="All Products Sold" label="Product" rows={s?.products ?? []} />
        <SoldTable title="All Deals Sold" label="Deal" rows={s?.deals ?? []} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Order detail</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Select className="w-auto" value={orderType} onChange={(e) => setOrderType(e.target.value)} aria-label="Order type"><option value="">All order types</option>{ORDER_TYPES.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}</Select>
            <Select className="w-auto" value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source"><option value="">All sources</option>{SOURCES.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}</Select>
            {totals ? <span className="text-sm text-fg-secondary">{totals.orders} orders · discounts {formatMoney(totals.discount_minor)} · tax {formatMoney(totals.tax_minor)}</span> : null}
          </div>
        </CardHeader>
        <Table>
          <THead><tr><TH>Order</TH><TH>Placed</TH><TH>Type</TH><TH>Source</TH><TH>Payment</TH><TH>Customer</TH><TH>Taken by</TH><TH>Completed by</TH><TH right>Items</TH><TH right>Discount</TH><TH right>Total</TH><TH>Paid by</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map((r) => (
              <TR key={r.id}>
                <TD className="font-mono">{r.label}</TD>
                <TD className="text-fg-secondary">{formatDateTime(r.placed_at)}</TD>
                <TD><Badge variant={orderTypeVariant(r.order_type)}>{titleCase(r.order_type)}</Badge></TD>
                <TD className="text-fg-secondary">{titleCase(r.source)}</TD>
                <TD><Badge variant={paymentStatusVariant(r.payment_status)}>{titleCase(r.payment_status)}</Badge></TD>
                <TD>{r.customer ?? "-"}</TD>
                <TD className="text-fg-secondary">{r.taken_by ?? "-"}</TD>
                <TD className="text-fg-secondary">{r.completed_by ?? "-"}</TD>
                <TD right>{r.items}</TD>
                <TD right className="text-fg-secondary">{r.discount_minor ? formatMoney(r.discount_minor) : "-"}</TD>
                <TD right className="font-medium">{formatMoney(r.total_minor)}</TD>
                <TD className="text-xs text-fg-secondary">{paymentMethods(r.payment_method_summary) || "-"}</TD>
              </TR>
            )) : <EmptyRow colSpan={12}>No paid orders match this period and filters</EmptyRow>}
          </TBody>
        </Table>
        <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
      </Card>
    </ReportShell>
  );
}
