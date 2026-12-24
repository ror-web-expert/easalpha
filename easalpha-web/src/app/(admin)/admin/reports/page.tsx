"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, BarChart3, Boxes, Clock, DollarSign, LineChart, RefreshCw, ShoppingCart, Star, TrendingDown, TrendingUp, Users, UserCheck, CircleCheck, BookOpen, Wrench, CalendarDays, PackageMinus, Wallet, Landmark, type LucideIcon } from "lucide-react";
import { api } from "@/lib/api";
import type { BusinessOverview, ByDayRow, ByHourRow, ReportOverview } from "@/lib/types";
import { formatMoney, formatPercent } from "@/lib/money";
import { formatDate, formatDateTime, daysAgo, isoDay } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { Cards, DateRangePicker, type DateRange } from "@/components/admin/page";
import { ReportShell, useReport } from "@/components/admin/report-shell";
import { OverviewCards, OverviewCharts } from "@/components/admin/report-sections";
import { specStatusVariant } from "@/components/admin/order-helpers";
import { Badge, Card, CardBody, CardHeader, CardTitle, EmptyRow, ErrorState, Loading, SummaryCard, SummaryCardSkeleton, Table, TBody, TD, TH, THead, TR, Button } from "@/components/ui";

// ARFAPOS Reports > Business Overview: today's figures against yesterday, this week and month against the last, a
// four-point health score, quick-access tiles and the four lists. Below it, EasAlpha's period report (cards, charts
// and the by-day table) stays as an extra.

// The old tabbed page answered /admin/reports#items and friends; each tab is now its own sidebar entry.
const HASH_ROUTES: Record<string, string> = {
  items: "/admin/reports/products-deals", categories: "/admin/reports/categories", cashiers: "/admin/reports/cashiers", voids: "/admin/reports/cancelled-modified",
  discounts: "/admin/reports/cancelled-modified", modified: "/admin/reports/cancelled-modified", customers: "/admin/reports/customers", shifts: "/admin/reports/cashier-till", grand: "/admin/reports/grand",
};
const QUICK: { label: string; href: string; icon: LucideIcon; blurb: string }[] = [
  { label: "Sales", href: "/admin/reports/sales", icon: LineChart, blurb: "Revenue, orders and items" },
  { label: "Financial", href: "/admin/reports/financial", icon: Landmark, blurb: "Income, expenses and profit" },
  { label: "Inventory", href: "/admin/inventory-reports/stock-ledger", icon: Boxes, blurb: "Stock, usage and valuation" },
  { label: "Customer", href: "/admin/reports/customers", icon: Users, blurb: "Who buys and how often" },
  { label: "Customer Ledger", href: "/admin/reports/customer-ledger", icon: BookOpen, blurb: "Khata balances and payments" },
  { label: "Staff", href: "/admin/reports/cashiers", icon: UserCheck, blurb: "Cashiers and order takers" },
  { label: "Operations", href: "/admin/reports/operations", icon: Wrench, blurb: "Timing, tables and kitchen" },
];

const Change = ({ pct, label = "vs yesterday", none = "Nothing to compare yesterday" }: { pct: number | null; label?: string; none?: string }) => pct === null ? <span className="text-fg-muted">{none}</span>
  : <span className={`inline-flex items-center gap-1 font-medium ${pct >= 0 ? "text-success" : "text-danger"}`}>{pct >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}{pct >= 0 ? "+" : ""}{formatPercent(pct)} {label}</span>;

export default function BusinessOverviewPage() {
  const router = useRouter();
  const qc = useQueryClient();
  useEffect(() => {
    const to = HASH_ROUTES[window.location.hash.slice(1)];
    if (to) router.replace(to);
  }, [router]);
  const q = useQuery({ queryKey: ["business_overview"], queryFn: () => api<BusinessOverview>("/reports/business_overview"), refetchInterval: 60_000 });
  const d = q.data;
  const t = d?.today;
  const [range, setRange] = useState<DateRange>({ from: daysAgo(6), to: isoDay() });
  const o = useReport<ReportOverview>("overview", range);
  const byDay = useReport<{ data: ByDayRow[] }>("by_day", range);
  const byHour = useReport<{ data: ByHourRow[] }>("by_hour", range);
  const days = byDay.data?.data ?? [];
  const ov = o.data;
  return (
    <ReportShell icon={Activity} title="Business Overview" description={`Live business metrics and key indicators${d ? ` for ${formatDate(d.business_day)}` : ""}. Today against yesterday, this week and month against the last.`}
      actions={<Button variant="outline" onClick={() => qc.invalidateQueries({ queryKey: ["business_overview"] })} loading={q.isFetching}><RefreshCw className="h-4 w-4" /> Refresh</Button>}>
      {q.isError ? <ErrorState message="Could not load the overview" onRetry={() => q.refetch()} /> : null}
      {/* Cards counts its children for the column rule, so each card is a direct child. */}
      <Cards>
        {t ? <SummaryCard size="hero" label="Today's Revenue" value={formatMoney(t.revenue_minor)} sub={<Change pct={d!.change_vs_yesterday_percent} />} icon={DollarSign} tone="success" /> : <SummaryCardSkeleton />}
        {t ? <SummaryCard label="Today's Orders" value={t.orders} sub={`Yesterday: ${d!.yesterday.orders}`} icon={ShoppingCart} tone="primary" /> : <SummaryCardSkeleton />}
        {t ? <SummaryCard label="Gross Margin" value={t.gross_margin_percent === null ? "-" : `${t.gross_margin_percent}%`} sub={t.gross_profit_minor === null ? "Needs recipe stock costs" : `Gross profit ${formatMoney(t.gross_profit_minor)}`} icon={BarChart3} tone={t.gross_margin_percent !== null && t.gross_margin_percent < 0 ? "danger" : "info"} /> : <SummaryCardSkeleton />}
        {t ? <SummaryCard label="Active Customers" value={t.active_customers} sub={`Total: ${t.total_customers}`} icon={Users} tone="primary" /> : <SummaryCardSkeleton />}
      </Cards>
      <Cards className="-mt-2">
        {t ? <SummaryCard label="Avg Order Value" value={formatMoney(t.average_order_minor)} sub="Per order today" icon={Wallet} tone="success" /> : <SummaryCardSkeleton />}
        {t ? <SummaryCard label="Active Staff" value={t.active_staff} sub="Working today" icon={UserCheck} tone="warning" /> : <SummaryCardSkeleton />}
        {t ? <SummaryCard label="Completed" value={<span className="text-success">{t.completed}</span>} sub="Today's orders" icon={CircleCheck} tone="success" /> : <SummaryCardSkeleton />}
        {t ? <SummaryCard label="Pending/Cancelled" value={`${t.pending}/${t.cancelled}`} sub="Today's status" icon={Clock} tone={t.cancelled ? "danger" : "neutral"} /> : <SummaryCardSkeleton />}
      </Cards>
      {d ? (
        <div className="mb-6 grid gap-4 lg:grid-cols-3">
          <Compare title="This Week vs Last Week" a="This Week" b="Last Week" aMinor={d.week.this_minor} bMinor={d.week.last_minor} pct={d.week.change_percent} />
          <Compare title="This Month vs Last Month" a="This Month" b="Last Month" aMinor={d.month.this_minor} bMinor={d.month.last_minor} pct={d.month.change_percent} />
          <Card className="bg-primary text-primary-fg">
            <CardBody className="flex h-full flex-col">
              <div className="text-sm font-medium opacity-90">Business Health Score</div>
              <ul className="mt-3 space-y-1.5 text-sm">
                {([["Revenue Growth", d.health.revenue_growth], ["Gross Margin", d.health.gross_margin], ["Low Stock", d.health.low_stock], ["Order Volume", d.health.order_volume]] as [string, boolean][]).map(([k, ok]) => (
                  <li key={k} className="flex items-center justify-between gap-2"><span className="opacity-90">{k}</span><span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold ${ok ? "bg-white/90 text-success" : "bg-white/20"}`}>{ok ? "✓" : "–"}</span></li>
                ))}
              </ul>
              <div className="mt-auto pt-4"><div className="text-3xl font-bold leading-none">{d.health.positive}/{d.health.of}</div><div className="mt-1 text-sm opacity-90">Indicators Positive</div></div>
            </CardBody>
          </Card>
        </div>
      ) : null}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
        {QUICK.map((qa) => (
          <Link key={qa.href} href={qa.href} className="group flex flex-col gap-2 rounded-2xl border bg-card p-4 transition-colors hover:border-primary">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary-soft text-primary-ink"><qa.icon className="h-4.5 w-4.5" /></span>
            <span className="font-medium leading-tight group-hover:text-primary">{qa.label}</span>
            <span className="text-xs text-fg-secondary">{qa.blurb}</span>
          </Link>
        ))}
      </div>
      {d ? (
        <div className="mb-8 grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          <Card>
            <CardHeader><CardTitle><Star className="mr-1.5 inline h-4 w-4 text-warning" />Top Selling Products (Last 7 Days)</CardTitle><Link href="/admin/reports/products-deals" className="text-xs text-primary">Full report</Link></CardHeader>
            <Table><THead><tr><TH>#</TH><TH>PRODUCT</TH><TH right>SOLD</TH><TH right>REVENUE</TH></tr></THead>
              <TBody>{d.top_products.length ? d.top_products.map((i, idx) => <TR key={`${i.product_id}-${i.deal_id}-${i.name}`}><TD className="text-fg-muted tabular">{idx + 1}</TD><TD className="font-medium">{i.name}</TD><TD right>{i.quantity}</TD><TD right className="font-medium">{formatMoney(i.revenue_minor)}</TD></TR>) : <EmptyRow colSpan={4}>No completed sales in the last 7 days</EmptyRow>}</TBody></Table>
          </Card>
          <Card>
            <CardHeader><CardTitle><Clock className="mr-1.5 inline h-4 w-4 text-primary" />Recent Orders</CardTitle><Link href="/admin/orders" className="text-xs text-primary">All orders</Link></CardHeader>
            <Table><THead><tr><TH>ORDER</TH><TH>STATUS</TH><TH>WHEN</TH><TH right>TOTAL</TH></tr></THead>
              <TBody>{d.recent_orders.length ? d.recent_orders.map((o2) => <TR key={o2.id}><TD><Link href={`/admin/orders/${o2.id}`} className="font-mono font-medium hover:underline">{o2.label}</Link></TD><TD><Badge variant={specStatusVariant(o2.spec_status)}>{titleCase(o2.spec_status ?? o2.status)}</Badge></TD><TD className="text-fg-secondary">{formatDateTime(o2.created_at)}</TD><TD right>{formatMoney(o2.total_minor)}</TD></TR>) : <EmptyRow colSpan={4}>No orders yet</EmptyRow>}</TBody></Table>
          </Card>
          <Card>
            <CardHeader><CardTitle><PackageMinus className="mr-1.5 inline h-4 w-4 text-danger" />Low Stock Alerts</CardTitle><Link href="/admin/inventory/stock" className="text-xs text-primary">Stock in hand</Link></CardHeader>
            <Table><THead><tr><TH>ITEM</TH><TH right>IN HAND</TH><TH right>MINIMUM</TH></tr></THead>
              <TBody>{d.low_stock.length ? d.low_stock.map((i) => <TR key={i.id}><TD className="font-medium">{i.name}</TD><TD right className="text-danger">{i.quantity} {i.unit}</TD><TD right className="text-fg-secondary">{i.minimum_qty} {i.unit}</TD></TR>) : <EmptyRow colSpan={3} icon={CircleCheck}>Every item is above its minimum</EmptyRow>}</TBody></Table>
          </Card>
          <Card>
            <CardHeader><CardTitle><CalendarDays className="mr-1.5 inline h-4 w-4 text-warning" />Pending Payments</CardTitle><Link href="/admin/orders" className="text-xs text-primary">Unpaid orders</Link></CardHeader>
            <Table><THead><tr><TH>ORDER</TH><TH>CUSTOMER</TH><TH>WHEN</TH><TH right>DUE</TH></tr></THead>
              <TBody>{d.pending_payments.length ? d.pending_payments.map((o2) => <TR key={o2.id}><TD><Link href={`/admin/orders/${o2.id}`} className="font-mono font-medium hover:underline">{o2.label}</Link></TD><TD>{o2.customer_name ?? "-"}</TD><TD className="text-fg-secondary">{formatDateTime(o2.created_at)}</TD><TD right className="font-medium">{formatMoney(o2.due_minor)}</TD></TR>) : <EmptyRow colSpan={4} icon={CircleCheck}>Nothing owed on any order</EmptyRow>}</TBody></Table>
          </Card>
        </div>
      ) : q.isLoading ? <Loading /> : null}

      <PeriodReport range={range} onRange={setRange} ov={ov} days={days} hours={byHour.data?.data ?? []} loading={o.isLoading} />
    </ReportShell>
  );
}

function Compare({ title, a, b, aMinor, bMinor, pct }: { title: string; a: string; b: string; aMinor: number; bMinor: number; pct: number | null }) {
  return (
    <Card>
      <CardBody>
        <div className="text-sm font-medium text-fg-secondary">{title}</div>
        <div className="mt-3 text-xs uppercase tracking-wide text-fg-muted">{a}</div>
        <div className="text-2xl font-bold tabular">{formatMoney(aMinor)}</div>
        <div className="mt-3 text-xs uppercase tracking-wide text-fg-muted">{b}</div>
        <div className="text-lg font-medium tabular text-fg-secondary">{formatMoney(bMinor)}</div>
        <div className="mt-3 border-t pt-3 text-sm"><Change pct={pct} label="change" none={`Nothing to compare: ${b.toLowerCase()} had no sales`} /></div>
      </CardBody>
    </Card>
  );
}

/** EasAlpha extra under the ARFAPOS overview: the period report with its own date range, charts and by-day table. */
function PeriodReport({ range, onRange, ov, days, hours, loading }: { range: DateRange; onRange: (r: DateRange) => void; ov: ReportOverview | undefined; days: ByDayRow[]; hours: ByHourRow[]; loading: boolean }) {
  return (
    <section className="border-t pt-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold">Period report</h2><p className="text-sm text-fg-secondary">Paid orders by business day for the range you pick.</p></div>
        <DateRangePicker value={range} onChange={onRange} />
      </div>
      {loading ? <Loading /> : ov ? (
        <>
          <OverviewCards o={ov} />
          <OverviewCharts o={ov} byDay={days} byHour={hours} />
          <Card className="mt-4">
            <CardHeader><CardTitle>By day</CardTitle></CardHeader>
            <Table><THead><tr><TH>Day</TH><TH right>Orders</TH><TH right>Discounts</TH><TH right>Tax</TH><TH right>Revenue</TH></tr></THead>
              <TBody>{days.length ? days.map((r) => <TR key={r.business_day}><TD>{formatDate(r.business_day)}</TD><TD right>{r.orders}</TD><TD right>{formatMoney(r.discount_minor)}</TD><TD right>{formatMoney(r.tax_minor)}</TD><TD right className="font-medium">{formatMoney(r.revenue_minor)}</TD></TR>) : <EmptyRow colSpan={5} />}</TBody></Table>
          </Card>
        </>
      ) : null}
    </section>
  );
}
