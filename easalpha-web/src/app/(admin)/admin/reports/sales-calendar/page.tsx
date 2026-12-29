"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarRange, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { api } from "@/lib/api";
import type { ArfaCalendarDay, ArfaCalendarExtras, SalesCalendar } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { cn, titleCase } from "@/lib/utils";
import { Cards, useBusinessToday } from "@/components/admin/page";
import { ReportShell, StatementLine, useArfa } from "@/components/admin/report-shell";
import { WEEKDAYS, buildCalendarGrid, currentMonth, monthLabel, shiftMonth } from "@/components/admin/report-helpers";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Dialog, Input, Loading, SummaryCard } from "@/components/ui";
import { Breakdown } from "@/components/charts/charts";
import { MethodRefunds } from "@/components/method-refunds";

/** Colour scale from a quiet day to the best day, in the primary tone. */
function heat(revenue: number, max: number): string {
  if (!revenue) return "";
  const r = revenue / max;
  if (r > 0.75) return "bg-primary/20";
  if (r > 0.5) return "bg-primary/[0.13]";
  if (r > 0.25) return "bg-primary/[0.07]";
  return "bg-primary/[0.03]";
}

function DayDialog({ day, onClose }: { day: string | null; onClose: () => void }) {
  const q = useArfa<ArfaCalendarDay>("calendar_day", null, { day }, !!day);
  const [showReceived, setShowReceived] = useState(false);
  const d = q.data;
  return (
    <Dialog open={!!day} onClose={onClose} title={day ? formatDate(day) : ""} description="One business day in full" size="xl"
      footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
      {!d ? <Loading /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <SummaryCard size="compact" label="TOTAL SALES" value={formatMoney(d.cards.total_sales_minor)} tone="primary" />
            <SummaryCard size="compact" label="ORDERS" value={d.cards.orders} tone="info" />
            <SummaryCard size="compact" label="AVG ORDER" value={formatMoney(d.cards.avg_order_minor)} tone="neutral" />
            <SummaryCard size="compact" label="CASH IN HAND (DAY END)" value={formatMoney(d.cards.cash_in_hand_minor)} tone="success" />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Sales breakdown</CardTitle></CardHeader>
              <CardBody>
                <StatementLine label="Cash Sales" value={formatMoney(d.sales.cash_minor)} />
                <StatementLine label="Bank / Card / Other" value={formatMoney(d.sales.bank_other_minor)} />
                <StatementLine label="On Account (Khata)" value={formatMoney(d.sales.on_account_minor)} />
                <StatementLine label="Total Sales" value={formatMoney(d.sales.total_minor)} strong />
                <StatementLine label={`Open / unpaid orders (not in sales) · ${d.sales.open_orders}`} value={formatMoney(d.sales.open_minor)} indent tone={d.sales.open_orders ? "danger" : undefined} />
                <StatementLine label="Discounts Given" value={formatMoney(d.sales.discounts_minor)} indent />
              </CardBody>
            </Card>
            <Card>
              <CardHeader><CardTitle>Finance (money in / out)</CardTitle></CardHeader>
              <CardBody>
                <StatementLine label="Expenses (recorded)" value={formatMoney(-d.finance.expenses_minor)} />
                <StatementLine label="Payorders (suppliers)" value={formatMoney(-d.finance.payorders_minor)} />
                <StatementLine label="Finance Received (ledger)" value={formatMoney(d.finance.received_minor)} right={d.finance.received_rows.length ? <button type="button" className="inline-flex items-center gap-1 text-xs text-primary" onClick={() => setShowReceived((v) => !v)}>{showReceived ? "Hide" : "Expand"} <ChevronDown className={cn("h-3 w-3 transition", showReceived && "rotate-180")} /></button> : undefined} />
                {showReceived ? d.finance.received_rows.map((r, i) => <StatementLine key={i} label={`${r.customer ?? "Customer"}${r.reference ? ` · ${r.reference}` : ""}`} value={formatMoney(r.amount_minor)} indent />) : null}
                <StatementLine label="Finance Paid (ledger)" value={formatMoney(-d.finance.paid_minor)} />
                <StatementLine label="Finance Net (this day)" value={formatMoney(d.finance.net_minor)} strong tone={d.finance.net_minor < 0 ? "danger" : "success"} />
                <StatementLine label="Opening Balance (day start)" value={formatMoney(d.finance.opening_minor)} indent />
                <StatementLine label="Cash in Hand (Day End)" value={formatMoney(d.finance.cash_in_hand_minor)} strong />
              </CardBody>
            </Card>
          </div>
          <Card><CardHeader><CardTitle>Payment methods</CardTitle></CardHeader><CardBody><Breakdown data={Object.fromEntries(d.methods.map((m) => [titleCase(m.method), m.amount_minor]))} /><MethodRefunds collected={Object.fromEntries(d.methods.map((m) => [m.method, m.amount_minor]))} refunds={Object.fromEntries(d.methods.map((m) => [m.method, m.refunds_minor ?? 0]))} /></CardBody></Card>
        </div>
      )}
    </Dialog>
  );
}

export default function SalesCalendarPage() {
  const today = useBusinessToday();
  const [month, setMonth] = useState(currentMonth());
  const [day, setDay] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["report", "sales_calendar", month], queryFn: () => api<SalesCalendar>("/reports/sales_calendar", { query: { month } }) });
  const extras = useArfa<ArfaCalendarExtras>("calendar_extras", null, { month });
  const d = q.data;
  const x = extras.data;
  const days = d?.days ?? [];
  const grid = buildCalendarGrid(days);
  const best = d?.totals.best_day ?? null;
  const max = Math.max(1, ...days.map((v) => v.revenue_minor));
  const openTotal = Object.values(x?.open_by_day ?? {}).reduce((a, b) => a + b, 0);
  const unpaidTotal = Object.values(x?.unpaid_by_day ?? {}).reduce((a, b) => a + b, 0);
  const refresh = () => { q.refetch(); extras.refetch(); };
  return (
    <ReportShell icon={CalendarRange} title="Sales Calendar" description="The month at a glance. Every day is a business day, so late-night sales count on the day the shift began. Click a day for its full picture."
      loading={q.isLoading} error={q.isError} onRetry={refresh} onRefresh={refresh} refreshing={q.isFetching}
      filters={<div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft className="h-5 w-5" /></Button>
        <Input type="month" className="w-auto" value={month} onChange={(e) => { if (e.target.value) setMonth(e.target.value); }} aria-label="Month" />
        <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight className="h-5 w-5" /></Button>
        <span className="text-sm text-fg-secondary">{monthLabel(month)}</span>
      </div>}
      exportData={{
        name: `sales-calendar-${month}`, subtitle: monthLabel(month),
        columns: [{ header: "Date", key: "date" }, { header: "Weekday", key: "weekday" }, { header: "Orders", key: "orders", align: "right" }, { header: "Sales", key: "revenue", align: "right" }, { header: "Open", key: "open", align: "right" }, { header: "Best day", key: "best" }],
        rows: days.map((v) => ({ date: formatDate(v.date), weekday: WEEKDAYS[(v.wday + 6) % 7], orders: v.orders, revenue: formatMoney(v.revenue_minor), open: x?.open_by_day[v.date] ?? 0, best: v.date === best ? "Yes" : "" })),
        footer: d ? [`${d.totals.orders} orders  |  Sales ${formatMoney(d.totals.revenue_minor)}  |  Average trading day ${formatMoney(d.totals.average_day_minor)}  |  Best day ${best ? formatDate(best) : "-"}`] : undefined,
      }}>
      {d ? (
        <>
          <Cards>
            <SummaryCard label="Total Sales" value={formatMoney(d.totals.revenue_minor)} sub={`Best day ${best ? formatDate(best) : "-"} · ${openTotal} open, ${unpaidTotal} unpaid`} tone="success" />
            <SummaryCard label="Total Orders" value={d.totals.orders} sub={`Avg ${formatMoney(d.totals.orders ? Math.round(d.totals.revenue_minor / d.totals.orders) : 0)} per order`} tone="info" />
            <SummaryCard label="Expenses + Payorders" value={formatMoney((x?.expenses_minor ?? 0) + (x?.payorders_minor ?? 0))} sub={`Expenses ${formatMoney(x?.expenses_minor)} · payorders ${formatMoney(x?.payorders_minor)}`} tone="warning" />
            <SummaryCard label="Finance Net (Month)" value={formatMoney(x?.finance_net_minor)} sub="Sales less expenses and payorders" tone={(x?.finance_net_minor ?? 0) < 0 ? "danger" : "primary"} />
            <SummaryCard label="Available Balance" value={formatMoney(x?.available_balance_minor)} sub="All active payment accounts" tone="neutral" />
          </Cards>
          <Card className="overflow-hidden">
            <div className="grid grid-cols-7 border-b bg-muted/40 text-center text-xs font-medium tracking-[0.4px] text-fg-secondary">{WEEKDAYS.map((w) => <div key={w} className="py-2">{w}</div>)}</div>
            {grid.map((week, wi) => (
              <div key={wi} className="grid grid-cols-7 border-b last:border-b-0">
                {week.map((v, di) => v ? (
                  <button type="button" key={v.date} onClick={() => setDay(v.date)} className={cn("min-h-24 border-r p-2 text-left transition hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary last:border-r-0", heat(v.revenue_minor, max), v.date === best && "ring-1 ring-inset ring-warning", !v.orders && "text-fg-muted")}>
                    <div className="flex items-center justify-between gap-1 text-xs">
                      <span className={cn("font-medium", v.date === today && "rounded bg-primary px-1.5 text-primary-fg")}>{Number(v.date.slice(-2))}{v.date === today ? " TODAY" : ""}</span>
                      <span className="flex gap-1">
                        {x?.open_by_day[v.date] ? <Badge variant="warning">{x.open_by_day[v.date]} open</Badge> : null}
                        {v.date === best ? <Badge variant="accent">Best</Badge> : null}
                      </span>
                    </div>
                    <div className="mt-2 truncate text-sm font-medium tabular">{v.orders ? formatMoney(v.revenue_minor) : "-"}</div>
                    <div className="text-xs text-fg-secondary">{v.orders ? `${v.orders} order${v.orders === 1 ? "" : "s"}` : "No sales"}</div>
                  </button>
                ) : <div key={`blank-${wi}-${di}`} className="min-h-24 border-r bg-muted/20 last:border-r-0" />)}
              </div>
            ))}
            <div className="flex items-center justify-end gap-2 border-t px-3 py-2 text-xs text-fg-secondary">Low {["bg-primary/[0.03]", "bg-primary/[0.07]", "bg-primary/[0.13]", "bg-primary/20"].map((c) => <span key={c} className={cn("h-3 w-6 rounded border", c)} />)} High</div>
          </Card>
          <DayDialog day={day} onClose={() => setDay(null)} />
        </>
      ) : null}
    </ReportShell>
  );
}
