"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, FileDown, RefreshCw, Scale } from "lucide-react";
import { api } from "@/lib/api";
import type { BalanceLine, BalanceSheet, ProfitLoss } from "@/lib/types";
import type { CashFlow } from "@/lib/types-finance";
import { formatMoney } from "@/lib/money";
import { formatDate, isoDay } from "@/lib/dates";
import { exportTablePdf, rangeLabel } from "@/lib/pdf";
import { titleCase } from "@/lib/utils";
import { DateRangePicker, FilterBar, PageHeader, type DateRange } from "@/components/admin/page";
import { Button, Card, CardBody, CardHeader, CardTitle, Loading, Tabs } from "@/components/ui";
import { balanceSheetBalanced } from "@/components/admin/finance-helpers";
import { groupAssets } from "@/components/admin/finance-ledger-helpers";
import { AccountCode, AccountLedgerPanel, AsOfPicker, BalancedBadge } from "@/components/admin/finance-widgets";

// ARFAPOS Financial Statements (24 Dec 2026): Balance Sheet, Income Statement and Cash Flow tabs; Balance Sheet PDF
// and Refresh. The balance sheet lists Assets (non-current, then the current groups Inventory, Accounts Receivable,
// Advances to Suppliers, Advances to Employees, Cash & Cash Equivalents), Equity and Liabilities as expandable lines,
// with the period's profit carried into equity as current earnings so the two sides agree. The income statement is
// the books' profit and loss (GET /finance/profit_loss); the cash flow is the money that moved through the payment
// accounts (GET /finance/cash_flow).
type Tab = "balance" | "income" | "cash";
const monthStart = () => { const d = new Date(); return isoDay(new Date(d.getFullYear(), d.getMonth(), 1)); };

export default function FinancialStatementsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("balance");
  const [asOf, setAsOf] = useState(isoDay());
  const [range, setRange] = useState<DateRange>({ from: monthStart(), to: isoDay() });
  const [ledgerFor, setLedgerFor] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["balance_sheet", asOf], queryFn: () => api<BalanceSheet>("/finance/balance_sheet", { query: { as_of: asOf } }) });
  const pl = useQuery({ queryKey: ["profit_loss", range], queryFn: () => api<ProfitLoss>("/finance/profit_loss", { query: { from: range.from, to: range.to } }), enabled: tab === "income" });
  const cf = useQuery({ queryKey: ["cash_flow", range], queryFn: () => api<CashFlow>("/finance/cash_flow", { query: { from: range.from, to: range.to } }), enabled: tab === "cash" });
  const d = q.data;
  const balanced = d ? balanceSheetBalanced(d) : undefined;
  const refresh = () => ["balance_sheet", "profit_loss", "cash_flow"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const exportPdf = () => d && exportTablePdf({
    title: "Balance Sheet", subtitle: `As of ${formatDate(asOf)} · ${balanced ? "Balanced" : "Out of balance"}`,
    columns: [{ header: "Section", key: "section" }, { header: "Group", key: "group" }, { header: "Code", key: "code" }, { header: "Account", key: "name" }, { header: "Balance", key: "balance", align: "right" }],
    rows: [
      ...groupAssets(d.assets).flatMap((g) => g.rows.map((r) => ({ section: "Assets", group: g.group, code: r.account.code, name: r.account.name, balance: formatMoney(r.balance_minor) }))),
      { section: "Assets", group: "", code: "", name: "Total assets", balance: formatMoney(d.total_assets_minor) },
      ...d.equity.map((r) => ({ section: "Equity", group: "", code: r.account.code, name: r.account.name, balance: formatMoney(r.balance_minor) })),
      { section: "Equity", group: "", code: "", name: "Current earnings", balance: formatMoney(d.current_earnings_minor) },
      { section: "Equity", group: "", code: "", name: "Total equity", balance: formatMoney(d.total_equity_minor) },
      ...d.liabilities.map((r) => ({ section: "Liabilities", group: "", code: r.account.code, name: r.account.name, balance: formatMoney(r.balance_minor) })),
      { section: "Liabilities", group: "", code: "", name: "Total liabilities", balance: formatMoney(d.total_liabilities_minor) },
    ],
    footer: [`Assets ${formatMoney(d.total_assets_minor)} = Liabilities ${formatMoney(d.total_liabilities_minor)} + Equity ${formatMoney(d.total_equity_minor)}`],
    filename: `balance-sheet-${asOf}.pdf`,
  });
  return (
    <>
      <PageHeader icon={Scale} title="Financial Statements" description="Statement of financial position with expandable lines, the income statement and the cash flow." actions={<>
        <Button variant="danger-outline" onClick={exportPdf} disabled={!d}><FileDown className="h-4 w-4" /> Balance Sheet PDF</Button>
        <Button variant="outline" onClick={refresh} loading={q.isFetching || pl.isFetching || cf.isFetching}><RefreshCw className="h-4 w-4" /> Refresh</Button>
      </>} />
      <Tabs value={tab} onChange={setTab} items={[{ value: "balance", label: "Balance Sheet" }, { value: "income", label: "Income Statement" }, { value: "cash", label: "Cash Flow" }]} className="mb-4" />
      <FilterBar>
        {tab === "balance" ? <><AsOfPicker value={asOf} onChange={setAsOf} /><BalancedBadge balanced={balanced} /></> : <DateRangePicker value={range} onChange={setRange} />}
      </FilterBar>
      {tab === "balance" ? (q.isLoading || !d ? <Loading /> : (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader><CardTitle>Assets</CardTitle><span className="text-sm text-fg-secondary">{d.assets.length} accounts</span></CardHeader>
              <CardBody className="divide-y">
                {groupAssets(d.assets).map((g) => <Group key={g.group} label={g.group} rows={g.rows} total={g.total_minor} onOpen={setLedgerFor} current={g.group !== "Non-current assets"} />)}
                <Total label="Total assets" value={d.total_assets_minor} />
              </CardBody>
            </Card>
            <Card>
              <CardHeader><CardTitle>Equity</CardTitle><span className="text-sm text-fg-secondary">{d.equity.length} accounts</span></CardHeader>
              <CardBody className="divide-y">
                <Group label="Owner's equity" rows={d.equity} total={d.equity.reduce((s, r) => s + r.balance_minor, 0)} onOpen={setLedgerFor} />
                <Line label="Current earnings" sub={`Income ${formatMoney(d.income_minor)} less expenses ${formatMoney(d.expenses_minor)}`} value={d.current_earnings_minor} />
                <Total label="Total equity" value={d.total_equity_minor} />
              </CardBody>
            </Card>
            <Card>
              <CardHeader><CardTitle>Liabilities</CardTitle><span className="text-sm text-fg-secondary">{d.liabilities.length} accounts</span></CardHeader>
              <CardBody className="divide-y">
                <Group label="Current liabilities" rows={d.liabilities.filter((r) => r.account.code < "2500")} total={d.liabilities.filter((r) => r.account.code < "2500").reduce((s, r) => s + r.balance_minor, 0)} onOpen={setLedgerFor} />
                <Group label="Long-term liabilities" rows={d.liabilities.filter((r) => r.account.code >= "2500")} total={d.liabilities.filter((r) => r.account.code >= "2500").reduce((s, r) => s + r.balance_minor, 0)} onOpen={setLedgerFor} />
                <Total label="Total liabilities" value={d.total_liabilities_minor} />
              </CardBody>
            </Card>
          </div>
          <Card className="mt-4">
            <CardBody className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <span className="tabular">Assets <span className="font-semibold">{formatMoney(d.total_assets_minor)}</span> = Liabilities <span className="font-semibold">{formatMoney(d.total_liabilities_minor)}</span> + Equity <span className="font-semibold">{formatMoney(d.total_equity_minor)}</span></span>
              <span className="flex items-center gap-2"><BalancedBadge balanced={balanced} />{!balanced ? <span className="text-xs text-fg-muted">Difference {formatMoney(d.total_assets_minor - d.total_liabilities_minor - d.total_equity_minor)}</span> : null}</span>
            </CardBody>
          </Card>
        </>
      )) : null}
      {tab === "income" ? (pl.isLoading || !pl.data ? <Loading /> : <IncomeStatement p={pl.data} range={range} />) : null}
      {tab === "cash" ? (cf.isLoading || !cf.data ? <Loading /> : <CashFlowStatement c={cf.data} range={range} />) : null}
      <AccountLedgerPanel accountId={ledgerFor} onClose={() => setLedgerFor(null)} />
    </>
  );
}

function Line({ label, sub, value, code, indent }: { label: React.ReactNode; sub?: string; value: number; code?: React.ReactNode; indent?: boolean }) {
  return (
    <div className={`flex items-start justify-between gap-3 py-1.5 text-sm ${indent ? "pl-6" : ""}`}>
      <span className="min-w-0">{code ? <span className="mr-2">{code}</span> : null}<span>{label}</span>{sub ? <span className="block text-xs text-fg-muted">{sub}</span> : null}</span>
      <span className={`shrink-0 font-medium tabular ${value < 0 ? "text-danger" : ""}`}>{formatMoney(value)}</span>
    </div>
  );
}

function Total({ label, value }: { label: string; value: number }) {
  return <div className="flex items-center justify-between pt-2 text-sm font-semibold"><span>{label}</span><span className="tabular">{formatMoney(value)}</span></div>;
}

/** One expandable statement line: the group's total with its accounts underneath on click. Empty groups stay as a
 *  zero line, so the statement always shows the spec's groups. */
function Group({ label, rows, total, onOpen, current }: { label: string; rows: BalanceLine[]; total: number; onOpen: (id: string) => void; current?: boolean }) {
  const [open, setOpen] = useState(rows.length > 0 && rows.length <= 6);
  return (
    <div className="py-1">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between gap-3 py-1 text-left text-sm font-medium" aria-expanded={open} disabled={!rows.length}>
        <span className="flex min-w-0 items-start gap-1">{rows.length ? (open ? <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-fg-muted" /> : <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-fg-muted" />) : <span className="inline-block h-4 w-4 shrink-0" />}<span className="min-w-0">{label}<span className="block text-xs font-normal text-fg-muted">{current !== undefined ? `${current ? "Current" : "Non-current"} · ` : ""}{rows.length} accounts</span></span></span>
        <span className={`shrink-0 whitespace-nowrap tabular ${total < 0 ? "text-danger" : ""}`}>{formatMoney(total)}</span>
      </button>
      {open ? rows.map((r) => <Line key={r.account.id} indent code={<AccountCode account={r.account} onOpen={onOpen} />} label={r.account.name} value={r.balance_minor} />) : null}
    </div>
  );
}

function IncomeStatement({ p, range }: { p: ProfitLoss; range: DateRange }) {
  const r = p.revenue;
  const exportPdf = () => exportTablePdf({
    title: "Income Statement", subtitle: rangeLabel(range.from, range.to),
    columns: [{ header: "Line", key: "line" }, { header: "Amount", key: "amount", align: "right" }],
    rows: [
      { line: "Gross sales", amount: formatMoney(r.gross_sales_minor) }, { line: "Discounts", amount: formatMoney(-r.discounts_minor) }, { line: "Refunds", amount: formatMoney(-r.refunds_minor) },
      { line: "Service charges", amount: formatMoney(r.service_charge_minor) }, { line: "Delivery charges", amount: formatMoney(r.delivery_charge_minor) }, { line: "Rounding", amount: formatMoney(r.rounding_minor) },
      { line: "Net sales (revenue)", amount: formatMoney(r.net_sales_minor) }, { line: "Cost of goods sold", amount: formatMoney(-p.cost_of_goods_minor) }, { line: "Gross profit", amount: formatMoney(p.gross_profit_minor) },
      ...p.operating.expenses_by_category.map((c) => ({ line: `Expenses: ${c.category}`, amount: formatMoney(-c.amount_minor) })),
      { line: "Waste and spoilage", amount: formatMoney(-p.operating.waste_minor) }, { line: "Stock differences", amount: formatMoney(-p.operating.stock_differences_minor) },
      ...p.operating.other.map((o) => ({ line: `${o.code} ${o.name}`, amount: formatMoney(-o.amount_minor) })),
      { line: "Total operating costs", amount: formatMoney(-p.operating.total_minor) }, { line: "Net profit", amount: formatMoney(p.net_profit_minor) },
    ],
    footer: [`Gross margin ${p.gross_margin_percent ?? "-"}% · Net margin ${p.net_margin_percent ?? "-"}% · ${p.orders} orders`],
    filename: `income-statement-${range.from}-${range.to}.pdf`,
  });
  const payroll = p.operating.expenses_by_category.filter((c) => /salar|wage|payroll|advance/i.test(c.category));
  const otherExpenses = p.operating.expenses_by_category.filter((c) => !payroll.includes(c));
  const depreciation = p.operating.other.filter((o) => /depreciation/i.test(o.name));
  const otherBooks = p.operating.other.filter((o) => !depreciation.includes(o));
  return (
    <>
      <div className="mb-3 flex justify-end"><Button variant="danger-outline" size="sm" onClick={exportPdf}><FileDown className="h-4 w-4" /> Income Statement PDF</Button></div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Revenue and gross profit</CardTitle><span className="text-sm text-fg-secondary">{p.orders} orders</span></CardHeader>
          <CardBody className="divide-y">
            <Line label="Gross sales" value={r.gross_sales_minor} />
            <Line label="Discounts" value={-r.discounts_minor} indent />
            <Line label="Refunds" value={-r.refunds_minor} indent />
            <Line label="Service charges" value={r.service_charge_minor} indent />
            <Line label="Delivery charges" value={r.delivery_charge_minor} indent />
            <Line label="Rounding" value={r.rounding_minor} indent />
            <Total label="Net sales (revenue)" value={r.net_sales_minor} />
            <Line label="Cost of goods sold" sub="Stock cost of what was sold, at average cost" value={-p.cost_of_goods_minor} />
            <Total label="Gross profit" value={p.gross_profit_minor} />
            <p className="pt-2 text-xs text-fg-muted">Gross margin {p.gross_margin_percent ?? "-"}%. Tax collected {formatMoney(r.tax_collected_minor)} and tips {formatMoney(r.tips_minor)} are not income.</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader><CardTitle>Expenses and net profit</CardTitle><span className="text-sm text-fg-secondary">{rangeLabel(range.from, range.to)}</span></CardHeader>
          <CardBody className="divide-y">
            {otherExpenses.map((c) => <Line key={c.category} label={c.category} sub={`${c.count} expenses`} value={-c.amount_minor} />)}
            <Line label="Payroll" sub={payroll.length ? payroll.map((c) => c.category).join(", ") : "Salaries, wages and advances recorded as expenses"} value={-payroll.reduce((s, c) => s + c.amount_minor, 0)} />
            <Line label="Depreciation" sub="Posted from Fixed Assets" value={-depreciation.reduce((s, o) => s + o.amount_minor, 0)} />
            <Line label="Waste and spoilage" value={-p.operating.waste_minor} />
            <Line label="Stock count and adjustment differences" value={-p.operating.stock_differences_minor} />
            {otherBooks.map((o) => <Line key={o.code} label={`${o.code} ${o.name}`} sub="Other entries in the books" value={-o.amount_minor} />)}
            <Total label="Total operating costs" value={-p.operating.total_minor} />
            <Total label="Net profit" value={p.net_profit_minor} />
            <p className="pt-2 text-xs text-fg-muted">Net margin {p.net_margin_percent ?? "-"}%. Not in the books: overheads {formatMoney(p.not_booked.overheads_minor)}, commissions {formatMoney(p.not_booked.commissions_minor)}, platform commission {formatMoney(p.not_booked.aggregator_commission_minor)}; profit after them {formatMoney(p.not_booked.net_after_minor)}.</p>
          </CardBody>
        </Card>
      </div>
    </>
  );
}

function CashFlowStatement({ c, range }: { c: CashFlow; range: DateRange }) {
  const o = c.operating;
  const exportPdf = () => exportTablePdf({
    title: "Cash Flow", subtitle: rangeLabel(range.from, range.to),
    columns: [{ header: "Line", key: "line" }, { header: "Amount", key: "amount", align: "right" }],
    rows: [
      { line: "Opening cash", amount: formatMoney(c.opening_cash_minor) },
      ...o.sales_by_account.map((a) => ({ line: `Cash from sales: ${a.account ?? "-"}`, amount: formatMoney(a.amount_minor) })),
      { line: "Customer account collections", amount: formatMoney(o.customer_accounts_minor) }, { line: "Paid to suppliers", amount: formatMoney(o.suppliers_minor) }, { line: "Expenses", amount: formatMoney(o.expenses_minor) }, { line: "Payroll", amount: formatMoney(o.payroll_minor) }, { line: "Other operating", amount: formatMoney(o.other_minor) },
      { line: "Net cash from operating activities", amount: formatMoney(o.total_minor) },
      { line: "Fixed asset purchases", amount: formatMoney(c.investing.purchases_minor) }, { line: "Fixed asset disposals", amount: formatMoney(c.investing.disposals_minor) }, { line: "Net cash from investing activities", amount: formatMoney(c.investing.total_minor) },
      { line: "Owner contributions", amount: formatMoney(c.financing.contributions_minor) }, { line: "Owner withdrawals", amount: formatMoney(c.financing.withdrawals_minor) }, { line: "Loans", amount: formatMoney(c.financing.liabilities_minor) }, { line: "Net cash from financing activities", amount: formatMoney(c.financing.total_minor) },
      { line: "Net change in cash", amount: formatMoney(c.net_change_minor) }, { line: "Closing cash", amount: formatMoney(c.closing_cash_minor) },
    ],
    filename: `cash-flow-${range.from}-${range.to}.pdf`,
  });
  return (
    <>
      <div className="mb-3 flex justify-end"><Button variant="danger-outline" size="sm" onClick={exportPdf}><FileDown className="h-4 w-4" /> Cash Flow PDF</Button></div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Operating activities</CardTitle></CardHeader>
          <CardBody className="divide-y">
            <Line label="Cash from sales" sub="Order payments less refunds" value={o.sales_minor} />
            {o.sales_by_account.map((a) => <Line key={a.account_id} indent label={a.account ?? "-"} sub={a.kind ? titleCase(a.kind) : undefined} value={a.amount_minor} />)}
            <Line label="Customer account collections" sub="Khata payments less refunds" value={o.customer_accounts_minor} />
            <Line label="Paid to suppliers" value={o.suppliers_minor} />
            <Line label="Expenses" value={o.expenses_minor} />
            <Line label="Payroll" sub="Salaries, wages and advances paid" value={o.payroll_minor} />
            <Line label="Other operating" sub={Object.keys(o.other_by_kind).map(titleCase).join(", ") || "Adjustments and floats"} value={o.other_minor} />
            <Total label="Net cash from operating activities" value={o.total_minor} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader><CardTitle>Investing activities</CardTitle></CardHeader>
          <CardBody className="divide-y">
            <Line label="Fixed asset purchases" value={c.investing.purchases_minor} />
            <Line label="Fixed asset disposals" sub="Proceeds received" value={c.investing.disposals_minor} />
            <Total label="Net cash from investing activities" value={c.investing.total_minor} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader><CardTitle>Financing activities</CardTitle></CardHeader>
          <CardBody className="divide-y">
            <Line label="Owner contributions" sub="Deposits and opening balances" value={c.financing.contributions_minor} />
            <Line label="Owner withdrawals" sub="Withdrawals and cash outs" value={c.financing.withdrawals_minor} />
            <Line label="Loans" sub="No loan records yet" value={c.financing.liabilities_minor} />
            <Total label="Net cash from financing activities" value={c.financing.total_minor} />
          </CardBody>
        </Card>
      </div>
      <Card className="mt-4">
        <CardBody className="grid gap-3 text-sm sm:grid-cols-4">
          <div><div className="text-xs text-fg-secondary">Opening cash</div><div className="text-lg font-semibold tabular">{formatMoney(c.opening_cash_minor)}</div></div>
          <div><div className="text-xs text-fg-secondary">Net change in cash</div><div className={`text-lg font-semibold tabular ${c.net_change_minor < 0 ? "text-danger" : ""}`}>{formatMoney(c.net_change_minor)}</div></div>
          <div><div className="text-xs text-fg-secondary">Closing cash</div><div className="text-lg font-semibold tabular">{formatMoney(c.closing_cash_minor)}</div>{c.transfers_net_minor ? <div className="text-xs text-fg-muted">includes transfers net {formatMoney(c.transfers_net_minor)}</div> : null}</div>
          <div><div className="text-xs text-fg-secondary">Accounts hold now</div><div className="text-lg font-semibold tabular">{formatMoney(c.accounts_balance_minor)}</div><div className="text-xs text-fg-muted">every active payment account, tills included</div></div>
        </CardBody>
      </Card>
    </>
  );
}
