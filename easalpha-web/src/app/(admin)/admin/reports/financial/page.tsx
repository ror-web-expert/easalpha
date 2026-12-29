"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Landmark } from "lucide-react";
import { api } from "@/lib/api";
import type { ArfaFinancial, ProfitLoss } from "@/lib/types";
import { formatMoney, formatPercent } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { Cards, type DateRange, useBusinessToday } from "@/components/admin/page";
import { ReportShell, StatementLine, useArfa } from "@/components/admin/report-shell";
import { marginTone, revenueLines, taxAndTips } from "@/components/admin/report-helpers";
import { Badge, Card, CardBody, CardHeader, CardTitle, EmptyRow, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";
import { Breakdown, DonutChart, TrendChart } from "@/components/charts/charts";

const AGING_LABELS: Record<string, string> = { current: "Current", "31_60": "31-60 days", "61_90": "61-90 days", "90_plus": "90+ days", over_90: "90+ days" };
const pct = (v: number | null) => (v === null ? "-" : formatPercent(v));
const withPct = (label: string, v: number | null) => (v === null ? label : `${label} (${formatPercent(v)})`);

export default function FinancialReportPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const f = useArfa<ArfaFinancial>("financial", range);
  const q = useQuery({ queryKey: ["finance", "profit_loss", range], queryFn: () => api<ProfitLoss>("/finance/profit_loss", { query: { from: range.from, to: range.to } }) });
  const a = f.data;
  const p = q.data;
  const revenue = p ? revenueLines(p.revenue) : [];
  const beside = p ? taxAndTips(p.revenue) : [];
  const nb = p?.not_booked;
  const pnl = a ? [
    ["Total Sales", a.pnl.sales_minor], ["Less sales tax", -a.pnl.tax_minor], ["Revenue (net)", a.pnl.net_minor], ["COGS", -a.pnl.cogs_minor], ["Wastage", -a.pnl.waste_minor],
    [withPct("Gross Profit", a.pnl.gross_margin_percent), a.pnl.gross_profit_minor], ["General Expenses", -a.pnl.expenses_minor], ["Total Operating Expenses", -a.pnl.operating_minor], [withPct("Net Profit", a.cards.net_margin_percent), a.pnl.net_profit_minor],
  ] as [string, number][] : [];
  const trend = (a?.daily ?? []).map((r) => ({ day: formatDate(r.date).slice(0, 6), revenue: r.revenue_minor, expenses: r.expenses_minor, profit: r.profit_minor }));
  const refresh = () => { f.refetch(); q.refetch(); };
  return (
    <ReportShell icon={Landmark} title="Financial Reports" description="Profit and loss, expenses, customer receivables aging and tax for the period, with cost of goods from the stock ledger."
      range={range} onRange={setRange} loading={f.isLoading} error={f.isError} onRetry={refresh} onRefresh={refresh} refreshing={f.isFetching || q.isFetching}
      exportData={{
        name: "financial",
        columns: [{ header: "Line", key: "line" }, { header: "Amount", key: "amount", align: "right" }],
        rows: pnl.map(([line, minor]) => ({ line, amount: formatMoney(minor) })),
        footer: a ? [`Sales ${formatMoney(a.cards.sales_minor)}  |  Expenses ${formatMoney(a.cards.expenses_minor)}  |  COGS ${formatMoney(a.cards.cogs_minor)}  |  Net profit ${formatMoney(a.cards.net_profit_minor)} (${pct(a.cards.net_margin_percent)})`] : undefined,
        sections: a ? [
          { title: "Customer Receivables (Khata)", columns: [{ header: "CUSTOMER", key: "customer" }, { header: "KHATA #", key: "khata" }, { header: "OWED NOW", key: "owed", align: "right" }, { header: "OVER 30 DAYS", key: "o30", align: "right" }, { header: "OVER 90 DAYS", key: "o90", align: "right" }],
            rows: a.receivables.map((r) => ({ customer: r.customer ?? "", khata: r.khata_no ?? "", owed: formatMoney(r.owed_minor), o30: formatMoney(r.over_30_minor), o90: formatMoney(r.over_90_minor) })) },
          { title: "Expense Breakdown by Category", columns: [{ header: "#", key: "n", align: "right" }, { header: "CATEGORY", key: "category" }, { header: "AMOUNT", key: "amount", align: "right" }, { header: "% OF TOTAL", key: "percent", align: "right" }],
            rows: a.expenses_by_category.map((r, i) => ({ n: i + 1, category: r.category, amount: formatMoney(r.amount_minor), percent: `${r.percent}%` })) },
          { title: "Orders COGS Breakdown", columns: [{ header: "ORDER", key: "order" }, { header: "DATE", key: "date" }, { header: "TYPE", key: "type" }, { header: "REVENUE", key: "revenue", align: "right" }, { header: "NET SALES", key: "net", align: "right" }, { header: "KITCHEN", key: "kitchen", align: "right" }, { header: "RECIPE", key: "recipe", align: "right" }, { header: "OTHER", key: "other", align: "right" }, { header: "TOTAL COGS", key: "cogs", align: "right" }, { header: "PROFIT", key: "profit", align: "right" }, { header: "MARGIN", key: "margin", align: "right" }],
            rows: a.orders_cogs.map((r) => ({ order: r.order, date: formatDate(r.date), type: titleCase(r.order_type), revenue: formatMoney(r.revenue_minor), net: formatMoney(r.net_minor), kitchen: formatMoney(r.kitchen_minor), recipe: formatMoney(r.recipe_minor), other: formatMoney(r.other_minor), cogs: formatMoney(r.cogs_minor), profit: formatMoney(r.profit_minor), margin: pct(r.margin_percent) })) },
        ] : undefined,
      }}>
      {a ? (
        <div className="space-y-4">
          <Cards>
            <SummaryCard label="Total Sales" value={formatMoney(a.cards.sales_minor)} sub="Including tax" tone="success" />
            <SummaryCard label="Total Expenses" value={formatMoney(a.cards.expenses_minor)} sub={`${a.expenses_by_category.length} categories`} tone="warning" />
            <SummaryCard label="COGS" value={formatMoney(a.cards.cogs_minor)} sub="Stock used by sales, from the ledger" tone="info" />
            <SummaryCard label="Net Profit" value={formatMoney(a.cards.net_profit_minor)} sub={<span className="inline-flex items-center gap-1">Margin <Badge variant={marginTone(a.cards.net_margin_percent)}>{pct(a.cards.net_margin_percent)}</Badge></span>} tone={a.cards.net_profit_minor < 0 ? "danger" : "primary"} />
          </Cards>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <Card>
              <CardHeader><CardTitle>Profit & Loss Statement</CardTitle><span className="text-sm text-fg-secondary">{formatDate(a.from)} – {formatDate(a.to)}</span></CardHeader>
              <CardBody>{pnl.map(([line, minor], i) => <StatementLine key={line} label={line} value={formatMoney(minor)} strong={[2, 5, 8].includes(i)} indent={[1, 3, 4, 6].includes(i)} tone={i === 8 ? (minor < 0 ? "danger" : "success") : undefined} />)}</CardBody>
            </Card>
            <div className="grid gap-4 sm:grid-cols-2">
              <Card className="sm:col-span-2"><CardHeader><CardTitle>Daily Profit/Loss Trend</CardTitle></CardHeader><CardBody><TrendChart data={trend} x="day" series={[{ key: "revenue", label: "Revenue", money: true }, { key: "expenses", label: "Expenses", money: true }, { key: "profit", label: "Profit", money: true }]} money empty="No sales or expenses in this period" /></CardBody></Card>
              <Card><CardHeader><CardTitle>Expenses by Category</CardTitle></CardHeader><CardBody><DonutChart data={Object.fromEntries(a.expenses_by_category.map((r) => [r.category, r.amount_minor]))} money height={200} empty="No expenses in this period" /></CardBody></Card>
              <Card><CardHeader><CardTitle>Sales by Payment Method</CardTitle></CardHeader><CardBody><Breakdown data={a.by_payment_method} labelFor={titleCase} /></CardBody></Card>
              <Card className="sm:col-span-2"><CardHeader><CardTitle>Receivables Aging</CardTitle><span className="text-sm text-fg-secondary">Customer accounts as of {formatDate(a.to)}</span></CardHeader><CardBody><Breakdown data={a.aging} labelFor={(k) => AGING_LABELS[k] ?? titleCase(k)} empty="No customer owes anything" /></CardBody></Card>
            </div>
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Customer Receivables (Khata)</CardTitle><Badge variant="outline">{a.receivables.length}</Badge></CardHeader>
              <Table>
                <THead><tr><TH>CUSTOMER</TH><TH>KHATA #</TH><TH right>OWED NOW</TH><TH right>OVER 30 DAYS</TH><TH right>OVER 90 DAYS</TH></tr></THead>
                <TBody>{a.receivables.length ? a.receivables.map((r) => <TR key={r.customer_id}><TD className="font-medium">{r.customer ?? "-"}</TD><TD className="text-fg-secondary">{r.khata_no ?? "-"}</TD><TD right className="font-medium">{formatMoney(r.owed_minor)}</TD><TD right className={r.over_30_minor ? "text-warning-ink" : "text-fg-muted"}>{formatMoney(r.over_30_minor)}</TD><TD right className={r.over_90_minor ? "text-danger" : "text-fg-muted"}>{formatMoney(r.over_90_minor)}</TD></TR>) : <EmptyRow colSpan={5}>No customer owes anything</EmptyRow>}</TBody>
              </Table>
            </Card>
            <Card>
              <CardHeader><CardTitle>Expense Breakdown by Category</CardTitle><Badge variant="outline">{formatMoney(a.cards.expenses_minor)}</Badge></CardHeader>
              <Table>
                <THead><tr><TH>#</TH><TH>CATEGORY</TH><TH right>AMOUNT</TH><TH right>% OF TOTAL</TH></tr></THead>
                <TBody>{a.expenses_by_category.length ? a.expenses_by_category.map((r, i) => <TR key={r.category}><TD className="text-fg-secondary">{i + 1}</TD><TD className="font-medium">{r.category} <span className="text-xs text-fg-muted">({r.count})</span></TD><TD right className="font-medium">{formatMoney(r.amount_minor)}</TD><TD right>{r.percent}%</TD></TR>) : <EmptyRow colSpan={4}>No expenses in this period</EmptyRow>}</TBody>
              </Table>
            </Card>
          </div>
          <Card>
            <CardHeader><CardTitle>Orders COGS Breakdown</CardTitle><span className="text-sm text-fg-secondary">Latest {a.orders_cogs.length} orders · kitchen, recipe and other stock used · profit and margin on net sales (before tax)</span></CardHeader>
            <Table>
              <THead><tr><TH>ORDER</TH><TH>DATE</TH><TH>TYPE</TH><TH right>REVENUE</TH><TH right>NET SALES</TH><TH right>KITCHEN</TH><TH right>RECIPE</TH><TH right>OTHER</TH><TH right>TOTAL COGS</TH><TH right>PROFIT</TH><TH right>MARGIN</TH></tr></THead>
              <TBody>{a.orders_cogs.length ? a.orders_cogs.map((r) => <TR key={r.order_id}><TD className="font-mono">{r.order}</TD><TD className="text-fg-secondary">{formatDate(r.date)}</TD><TD>{titleCase(r.order_type)}</TD><TD right>{formatMoney(r.revenue_minor)}</TD><TD right>{formatMoney(r.net_minor)}</TD><TD right>{formatMoney(r.kitchen_minor)}</TD><TD right>{formatMoney(r.recipe_minor)}</TD><TD right>{formatMoney(r.other_minor)}</TD><TD right className="font-medium">{formatMoney(r.cogs_minor)}</TD><TD right className={r.profit_minor < 0 ? "text-danger" : ""}>{formatMoney(r.profit_minor)}</TD><TD right><Badge variant={marginTone(r.margin_percent)}>{pct(r.margin_percent)}</Badge></TD></TR>) : <EmptyRow colSpan={11}>No sold orders in this period</EmptyRow>}</TBody>
            </Table>
          </Card>
          {p && nb ? (<details className="group"><summary className="cursor-pointer text-sm font-medium text-primary">Statement as the books hold it (EasAlpha detail)</summary><div className="pt-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Revenue</CardTitle></CardHeader>
              <CardBody>
                {revenue.map((l) => <StatementLine key={l.label} label={l.label} value={formatMoney(l.minor)} indent={l.indent} strong={l.strong} />)}
                {beside.map((l) => <StatementLine key={l.label} label={l.label} value={formatMoney(l.minor)} indent right={<Badge variant="outline">not income</Badge>} />)}
                <StatementLine label="Customers paid" value={formatMoney(p.revenue.revenue_minor)} strong />
              </CardBody>
            </Card>
            <Card>
              <CardHeader><CardTitle>Cost of goods and gross profit</CardTitle></CardHeader>
              <CardBody>
                <StatementLine label="Net sales" value={formatMoney(p.revenue.net_sales_minor)} />
                <StatementLine label="Cost of goods sold" value={formatMoney(-p.cost_of_goods_minor)} indent />
                <StatementLine label="Gross profit" value={formatMoney(p.gross_profit_minor)} strong tone={p.gross_profit_minor < 0 ? "danger" : "success"} right={<Badge variant={marginTone(p.gross_margin_percent)}>{p.gross_margin_percent === null ? "-" : formatPercent(p.gross_margin_percent)}</Badge>} />
              </CardBody>
            </Card>
            <Card>
              <CardHeader><CardTitle>Operating expenses</CardTitle><span className="text-sm text-fg-secondary">By category</span></CardHeader>
              <CardBody>
                {p.operating.expenses_by_category.map((c) => <StatementLine key={c.category} label={`${c.category}`} value={formatMoney(-c.amount_minor)} indent right={<span className="text-xs text-fg-muted">{c.count}</span>} />)}
                <StatementLine label="Expenses" value={formatMoney(-p.operating.expenses_minor)} strong />
                <StatementLine label="Waste" value={formatMoney(-p.operating.waste_minor)} indent />
                <StatementLine label="Stock count and adjustment differences" value={formatMoney(-p.operating.stock_differences_minor)} indent />
                {p.operating.other.length ? <p className="pt-2 text-xs text-fg-muted">Other entries in the books: drawer payouts, depreciation, adjustments, manual vouchers, and money booked on another day than its order</p> : null}
                {p.operating.other.map((o) => <StatementLine key={o.code} label={`${o.code} ${o.name}`} value={formatMoney(-o.amount_minor)} indent />)}
                <StatementLine label="Total operating" value={formatMoney(-p.operating.total_minor)} strong />
              </CardBody>
            </Card>
            <Card>
              <CardHeader><CardTitle>Net profit</CardTitle><span className="text-sm text-fg-secondary">As the books hold it</span></CardHeader>
              <CardBody>
                <StatementLine label="Gross profit" value={formatMoney(p.gross_profit_minor)} />
                <StatementLine label="Operating expenses" value={formatMoney(-p.operating.total_minor)} indent />
                <StatementLine label="Net profit" value={formatMoney(p.net_profit_minor)} strong tone={p.net_profit_minor < 0 ? "danger" : "success"} right={<Badge variant={marginTone(p.net_margin_percent)}>{p.net_margin_percent === null ? "-" : formatPercent(p.net_margin_percent)}</Badge>} />
              </CardBody>
            </Card>
            <Card>
              <CardHeader><CardTitle>Not in the books</CardTitle><span className="text-sm text-fg-secondary">Allocations and costs booked later</span></CardHeader>
              <CardBody>
                {nb.overheads.map((o) => <StatementLine key={o.id} label={`Overhead: ${o.name}`} value={formatMoney(-o.allocated_minor)} indent />)}
                <StatementLine label="Staff commissions due" value={formatMoney(-nb.commissions_minor)} indent right={<Badge variant="outline">booked with salaries</Badge>} />
                <StatementLine label="Aggregator commission" value={formatMoney(-nb.aggregator_commission_minor)} indent />
                <StatementLine label="Net after these" value={formatMoney(nb.net_after_minor)} strong tone={nb.net_after_minor < 0 ? "danger" : "success"} />
              </CardBody>
            </Card>
          </div>
          </div></details>) : null}
        </div>
      ) : null}
    </ReportShell>
  );
}
