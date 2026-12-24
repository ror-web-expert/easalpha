"use client";
// ARFAPOS Dashboard Overview: title and welcome line, low-stock badge and the date picker (Today by default) with
// Refresh on the right; six KPI cards in one row (Total Products, Total Revenue, Incl. Open Orders, Total Orders,
// Total Customers, Expenses); then the six widgets (Sales Trend, Orders by hour, Products by Category and Order Status
// Distribution as donuts, Expenses by category, Top Selling Products). EasAlpha's extras (khata, shifts, needs
// attention, tax queue, recent orders, setup checklist) sit in their own row and card below.
import { useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LayoutDashboard, ReceiptText, Wallet, AlertTriangle, PiggyBank, FileCheck2, Lock, Package, Users, Banknote, RefreshCw, BarChart3, TrendingUp, PackageMinus, CalendarDays, Layers, Clock, Star } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { Dashboard, DashboardPeriod, DashboardSpec } from "@/lib/types";
import { formatMoney, formatPercent } from "@/lib/money";
import { formatDate, formatDateTime, isoDay } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { Cards, DateRangePicker, FilterBar, PageHeader, type DateRange } from "@/components/admin/page";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, ErrorState, SummaryCard, SummaryCardSkeleton, Table, TBody, TD, TH, THead, TR, EmptyRow, Tabs } from "@/components/ui";
import { TrendChart, BarsChart, Breakdown, DonutChart } from "@/components/charts/charts";
import { useAuthStore } from "@/store/auth";
import { DASHBOARD_PERIODS, hourLabel, specStatusVariant } from "@/components/admin/order-helpers";
import { useVisibleNav } from "@/components/admin/sidebar";
import { accessDenial } from "@/components/admin/no-access";
import { canReadDashboard } from "@/components/admin/dashboard-access";

// The landing page for every admin login. A role without the dashboard's codes (a stock clerk) got a raw "Missing
// permission" and cards that never loaded (QA of 6 Nov 2026, P5): it is greeted with the pages it opens instead.
export default function DashboardPage() {
  const perms = useAuthStore((s) => s.session?.permissions);
  return canReadDashboard(perms) ? <DashboardBoard /> : <Welcome />;
}

function Welcome() {
  const business = useAuthStore((s) => s.session?.business);
  const items = useVisibleNav().flatMap((g) => g.items.filter((it) => it.href !== "/admin" && !it.soon).map((it) => ({ ...it, group: g.flat ? null : g.label })));
  return (
    <>
      <PageHeader icon={LayoutDashboard} title={`Good day, ${business?.name ?? ""}`} description="Your role does not include the sales dashboard. These are the pages you can open." />
      {items.length ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-welcome>
          {items.map((it) => (
            <Link key={it.href} href={it.href} className="flex items-center gap-3 rounded-2xl border bg-card p-4 transition-colors hover:border-primary">
              <it.icon className="h-5 w-5 shrink-0 text-primary" />
              <span className="min-w-0"><span className="block truncate font-medium">{it.label}</span>{it.group ? <span className="block truncate text-xs text-fg-secondary">{it.group}</span> : null}</span>
            </Link>
          ))}
        </div>
      ) : <EmptyState icon={LayoutDashboard} title="Nothing to open yet" hint="Ask the owner to add what you need to your role in Staff, Roles." />}
    </>
  );
}

function DashboardBoard() {
  const qc = useQueryClient();
  const business = useAuthStore((s) => s.session?.business);
  const [period, setPeriodState] = useState<DashboardPeriod>("today");
  // ARFAPOS opens on Today. When nothing has sold yet, the empty state offers the last 7 days instead of switching by itself.
  const setPeriod = (p: DashboardPeriod) => setPeriodState(p);
  const [custom, setCustom] = useState<DateRange>({ from: isoDay(), to: isoDay() });
  const query = period === "custom" ? { period, from: custom.from, to: custom.to } : { period };
  // Review 6: the cards and the extras arrive in one call (cached on the server for up to a minute, and at once when
  // an order changes); Refresh asks for a fresh copy.
  const fresh = useRef(false);
  const all = useQuery({
    queryKey: ["dashboard", "all", query],
    queryFn: () => api<{ spec: DashboardSpec; extras: Dashboard | null }>("/reports/dashboard/all", { query: fresh.current ? { ...query, fresh: 1 } : query }).finally(() => { fresh.current = false; }),
    refetchInterval: 60_000,
  });
  const refresh = () => { fresh.current = true; return qc.invalidateQueries({ queryKey: ["dashboard"] }); };
  const d = all.data?.spec;
  const x = all.data?.extras ?? undefined;
  const cards = d?.cards;
  const trend = (d?.charts.sales_by_hour ?? []).map((r) => ({ hour: hourLabel(r.hour), revenue: r.revenue_minor, orders: r.orders }));
  const hasSales = trend.some((r) => r.revenue > 0 || r.orders > 0);
  const checklistDone = x?.checklist?.filter((c) => c.done).length ?? 0;
  // No percentage when there is nothing to compare: no sales yet, or no baseline last week (review 4.1: Rs 0 showed
  // as a red -100%).
  const pct = (v: number | null | undefined, current: number) => (current <= 0 ? "No completed sales yet" : v === null || v === undefined ? "Nothing to compare last week" : `${v >= 0 ? "+" : ""}${formatPercent(v)} vs last week`);
  const paymentRows = x?.today?.by_payment_method ?? [];
  const hasPayments = Array.isArray(paymentRows) ? paymentRows.length > 0 : Object.keys(paymentRows).length > 0;
  const expenses = d?.charts.expenses_by_category ?? [];
  const statuses = d?.charts.order_status ?? [];
  const rangeLabel = d ? (d.from === d.to ? formatDate(d.from) : `${formatDate(d.from)} to ${formatDate(d.to)}`) : "";
  // The session's codes were out of date and the API refused the dashboard: the same greeting, not a raw error.
  if (accessDenial(all.error)) return <Welcome />;
  return (
    <>
      <PageHeader icon={LayoutDashboard} title="Dashboard Overview" description={`Welcome back. Here is what is happening at ${business?.name ?? "your business"}: ${rangeLabel}${x?.day_locked ? " · day locked" : ""}.`}
        actions={<>
          {d?.pills.low_stock_items ? <Link href="/admin/inventory/stock" className="inline-flex h-10 items-center gap-1.5 rounded-full border border-warning/40 bg-warning-soft px-4 text-sm font-medium text-warning-ink"><PackageMinus className="h-4 w-4" /> {d.pills.low_stock_items} low stock</Link> : null}
          <Button variant="outline" onClick={refresh} loading={all.isFetching}><RefreshCw className="h-4 w-4" /> Refresh</Button>
        </>} />
      <FilterBar>
        <CalendarDays className="h-4 w-4 text-fg-muted" aria-hidden />
        <Tabs value={period} onChange={setPeriod} items={DASHBOARD_PERIODS} />
        {period === "custom" ? <DateRangePicker value={custom} onChange={setCustom} /> : null}
      </FilterBar>
      {x?.checklist && checklistDone < x.checklist.length ? (
        <Link href="/admin/settings/checklist" className="mb-4 flex items-center justify-between rounded-lg border border-accent bg-accent-soft/50 px-4 py-3 text-sm">
          <span>Setup checklist: {checklistDone} of {x.checklist.length} done.</span>
          <span className="font-medium text-primary">Continue setup</span>
        </Link>
      ) : null}
      {all.error ? <ErrorState message={errorMessage(all.error)} onRetry={() => all.refetch()} /> : null}
      {/* The six ARFAPOS cards in one row (two columns on a phone). Skeletons hold their place while the figures
          load, so nobody reads a false Rs 0. */}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {cards ? <SummaryCard label="Total Products" value={cards.total_products} sub="Active in the catalog" icon={Package} tone="info" /> : <SummaryCardSkeleton />}
        {cards ? <SummaryCard size="hero" label="Total Revenue" value={formatMoney(cards.total_revenue_minor)} sub={period === "today" && x ? pct(x.change_vs_last_week_percent, cards.total_revenue_minor) : "Completed orders"} icon={Wallet} tone="success" /> : <SummaryCardSkeleton />}
        {cards ? <SummaryCard label="Incl. Open Orders" value={formatMoney(cards.incl_open_minor)} sub={`Revenue + ${formatMoney(cards.open_minor)} still open`} icon={TrendingUp} tone="success" /> : <SummaryCardSkeleton />}
        {cards ? <SummaryCard label="Total Orders" value={cards.total_orders} sub={cards.cancelled_orders ? `All orders created · ${cards.cancelled_orders} cancelled` : "All orders created"} icon={ReceiptText} tone={cards.cancelled_orders ? "warning" : "primary"} /> : <SummaryCardSkeleton />}
        {cards ? <SummaryCard label="Total Customers" value={cards.total_customers} sub="Registered" icon={Users} tone="primary" /> : <SummaryCardSkeleton />}
        {cards ? <SummaryCard label="Expenses" value={formatMoney(cards.expenses_minor)} sub="For the period" icon={Banknote} tone={cards.expenses_minor ? "danger" : "neutral"} /> : <SummaryCardSkeleton />}
      </div>
      {/* EasAlpha extras: the business day's operations, which the spec does not have. */}
      <Cards className="-mt-1">
        {x ? <SummaryCard size="compact" label="Khata outstanding" value={formatMoney(x.khata_outstanding_minor)} sub="Customer credit to collect" icon={PiggyBank} tone="warning" /> : <SummaryCardSkeleton size="compact" />}
        {x ? <SummaryCard size="compact" label="Shifts open" value={x.shifts_open ?? 0} sub={x.day_locked ? `${formatDate(x.business_day)} · locked` : `${formatDate(x.business_day)} · open`} icon={x.day_locked ? Lock : Wallet} tone="neutral" /> : <SummaryCardSkeleton size="compact" />}
        {x ? <SummaryCard size="compact" label="Needs attention" value={x.needs_attention ?? 0} sub="Records that failed to sync" icon={AlertTriangle} tone={x.needs_attention ? "danger" : "neutral"} /> : <SummaryCardSkeleton size="compact" />}
        {x?.tax_enabled === false ? null : x ? <SummaryCard size="compact" label="Tax queue" value={`${x.tax_queue?.queued ?? 0} queued`} sub={`${x.tax_queue?.failed ?? 0} failed`} icon={FileCheck2} tone={x.tax_queue?.failed ? "danger" : "neutral"} /> : <SummaryCardSkeleton size="compact" />}
      </Cards>
      {cards ? (
        <>
          {/* Charts with nothing to draw are left out rather than drawn as empty boxes; when nothing at all has sold in
              the period, one message says so. */}
          {!hasSales && !hasPayments ? <EmptyState icon={BarChart3} className="mb-6" title="No completed sales in this period" hint="Sales charts appear here as soon as orders are paid." action={period === "today" ? <Button variant="secondary" size="sm" onClick={() => setPeriod("7d")}>Show the last 7 days</Button> : undefined} /> : null}
          {/* Which charts show depends on the data, so when their count is odd the last card takes the full row
              instead of sitting alone beside an empty half (review 1.1). */}
          <div className="mb-6 grid gap-4 lg:grid-cols-2 [&>*]:min-w-0 lg:[&>*:last-child:nth-child(odd)]:col-span-2">
            {hasSales ? (
              <Card>
                <CardHeader><CardTitle><TrendingUp className="mr-1.5 inline h-4 w-4 text-primary" />Sales Trend</CardTitle><span className="text-xs text-fg-muted">Completed revenue by hour</span></CardHeader>
                <CardBody><TrendChart data={trend} x="hour" series={[{ key: "revenue", label: "Revenue", money: true }]} money /></CardBody>
              </Card>
            ) : null}
            {hasSales ? (
              <Card>
                <CardHeader><CardTitle><CalendarDays className="mr-1.5 inline h-4 w-4 text-success" />Orders by hour</CardTitle><span className="text-xs text-fg-muted">Completed orders by hour</span></CardHeader>
                <CardBody><BarsChart data={trend} x="hour" series={[{ key: "orders", label: "Orders" }]} /></CardBody>
              </Card>
            ) : null}
            {hasPayments ? (
              <Card>
                <CardHeader><CardTitle>Today by payment method</CardTitle><span className="text-xs text-fg-muted">{x ? `Business day ${formatDate(x.business_day)}` : ""}</span></CardHeader>
                <CardBody><Breakdown data={paymentRows} /></CardBody>
              </Card>
            ) : null}
            <Card>
              <CardHeader><CardTitle>Recent orders</CardTitle><Link href="/admin/orders" className="text-xs text-primary">All orders</Link></CardHeader>
              <Table>
                <THead><tr><TH>Order</TH><TH>Status</TH><TH>When</TH><TH right>Total</TH></tr></THead>
                <TBody>
                  {x?.recent_orders?.length ? x.recent_orders.map((o) => (
                    <TR key={o.id}>
                      <TD className="font-mono">{o.label}</TD>
                      <TD><Badge variant={specStatusVariant(o.spec_status)}>{titleCase(o.spec_status ?? o.status)}</Badge></TD>
                      <TD className="text-fg-secondary">{formatDateTime(o.created_at)}</TD>
                      <TD right>{formatMoney(o.total_minor)}</TD>
                    </TR>
                  )) : <EmptyRow colSpan={4} />}
                </TBody>
              </Table>
            </Card>
            <Card>
              <CardHeader><CardTitle><Layers className="mr-1.5 inline h-4 w-4 text-accent" />Products by Category</CardTitle><span className="text-xs text-fg-muted">Product distribution across categories</span></CardHeader>
              <CardBody><DonutChart data={d!.charts.products_by_category.map((r) => ({ label: r.category, value: r.products }))} empty="No active products yet" /></CardBody>
            </Card>
            {statuses.some((r) => r.orders > 0) ? (
              <Card>
                <CardHeader><CardTitle><Clock className="mr-1.5 inline h-4 w-4 text-primary" />Order Status Distribution</CardTitle><span className="text-xs text-fg-muted">Order statuses for the period</span></CardHeader>
                <CardBody><DonutChart data={statuses.map((r) => ({ label: titleCase(r.status), value: r.orders }))} colorBy="status" /></CardBody>
              </Card>
            ) : null}
            {expenses.length ? (
              <Card>
                <CardHeader><CardTitle>Expenses by category</CardTitle><Link href="/admin/expenses" className="text-xs text-primary">All expenses</Link></CardHeader>
                <CardBody><Breakdown data={expenses.map((r) => ({ label: `${r.category} (${r.count})`, value: r.amount_minor }))} /></CardBody>
              </Card>
            ) : null}
            <Card>
              <CardHeader><CardTitle><Star className="mr-1.5 inline h-4 w-4 text-warning" />Top Selling Products</CardTitle><span className="text-xs text-fg-muted">Ranked by revenue</span></CardHeader>
              <Table>
                <THead><tr><TH>#</TH><TH>Product</TH><TH right>Sold</TH><TH right>Orders</TH><TH right>Revenue</TH></tr></THead>
                <TBody>
                  {d!.top_selling.length ? d!.top_selling.map((i, idx) => (
                    <TR key={`${i.product_id}-${i.deal_id}-${i.name}`}><TD className="text-fg-muted tabular">{idx + 1}</TD><TD>{i.name}</TD><TD right>{i.quantity}</TD><TD right>{i.orders}</TD><TD right className="font-medium">{formatMoney(i.revenue_minor)}</TD></TR>
                  )) : <EmptyRow colSpan={5}>No completed sales in this period</EmptyRow>}
                </TBody>
              </Table>
            </Card>
          </div>
        </>
      ) : null}
    </>
  );
}
