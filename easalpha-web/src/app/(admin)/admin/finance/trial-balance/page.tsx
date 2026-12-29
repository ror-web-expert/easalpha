"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Calculator, FileDown, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import type { BalanceSheet, TrialBalance } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate, isoDay } from "@/lib/dates";
import { exportTablePdf } from "@/lib/pdf";
import { Cards, DateRangePicker, FilterBar, PageHeader, type DateRange } from "@/components/admin/page";
import { Button, EmptyRow, Loading, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";
import { AccountCode, AccountLedgerPanel, BalancedBadge, KindBadge } from "@/components/admin/finance-widgets";
import { trialBalanceCheck } from "@/components/admin/finance-helpers";

// ARFAPOS Trial Balance (24 Dec 2026): Total Debit, Total Credit, Owner's Equity (derived from the balance sheet at
// the range's end) and Net Profit (the period's income less expenses); the date defaults to this month as the spec
// shows; Download PDF and Refresh; ACCOUNT, DEBIT and CREDIT first, then EasAlpha's code, type, opening and closing
// columns. Period debits must equal period credits, and so must the opening and the closing totals: the Balanced badge
// is the API's verdict on all three pairs (29 Dec 2026 review), the Total Credit card speaks of the period only.
const monthStart = () => { const d = new Date(); return isoDay(new Date(d.getFullYear(), d.getMonth(), 1)); };
const cell = (v: number) => (v ? formatMoney(v) : "");

export default function TrialBalancePage() {
  const qc = useQueryClient();
  const [range, setRange] = useState<DateRange>({ from: monthStart(), to: isoDay() });
  const [ledgerFor, setLedgerFor] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["trial_balance", range], queryFn: () => api<TrialBalance>("/finance/trial_balance", { query: { from: range.from, to: range.to } }) });
  const bs = useQuery({ queryKey: ["balance_sheet", range.to], queryFn: () => api<BalanceSheet>("/finance/balance_sheet", { query: { as_of: range.to } }) });
  const d = q.data;
  const check = d ? trialBalanceCheck(d.totals) : null;
  const netProfit = (d?.rows ?? []).reduce((s, r) => s + (r.account.kind === "income" ? r.credit_minor - r.debit_minor : r.account.kind === "expense" ? -(r.debit_minor - r.credit_minor) : 0), 0);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["trial_balance"] }); qc.invalidateQueries({ queryKey: ["balance_sheet"] }); };
  const exportPdf = () => d && exportTablePdf({
    title: "Trial Balance", subtitle: `${formatDate(range.from)} to ${formatDate(range.to)} · ${d.balanced ? "Balanced" : "Out of balance"}`, landscape: true,
    columns: [{ header: "ACCOUNT", key: "name" }, { header: "DEBIT", key: "d", align: "right" }, { header: "CREDIT", key: "c", align: "right" }, { header: "Code", key: "code" }, { header: "Opening Dr", key: "od", align: "right" }, { header: "Opening Cr", key: "oc", align: "right" }, { header: "Closing Dr", key: "cd", align: "right" }, { header: "Closing Cr", key: "cc", align: "right" }],
    rows: [
      ...d.rows.map((r) => ({ name: r.account.name, d: cell(r.debit_minor), c: cell(r.credit_minor), code: r.account.code, od: cell(r.opening_debit_minor), oc: cell(r.opening_credit_minor), cd: cell(r.closing_debit_minor), cc: cell(r.closing_credit_minor) })),
      { name: "Totals", d: formatMoney(d.totals.debit_minor), c: formatMoney(d.totals.credit_minor), code: "", od: formatMoney(d.totals.opening_debit_minor), oc: formatMoney(d.totals.opening_credit_minor), cd: formatMoney(d.totals.closing_debit_minor), cc: formatMoney(d.totals.closing_credit_minor) },
    ],
    footer: [`Owner's Equity (derived) ${formatMoney(bs.data?.total_equity_minor)} · Net Profit (period) ${formatMoney(netProfit)}`],
    filename: `trial-balance-${range.from}-${range.to}.pdf`,
  });
  return (
    <>
      <PageHeader icon={Calculator} title="Trial Balance" description="Debit and credit balances from live data: opening, period and closing for every account with activity." actions={<>
        <Button variant="danger-outline" onClick={exportPdf} disabled={!d}><FileDown className="h-4 w-4" /> Download PDF</Button>
        <Button variant="outline" onClick={refresh} loading={q.isFetching && !q.isLoading}><RefreshCw className="h-4 w-4" /> Refresh</Button>
      </>} />
      <Cards>
        <SummaryCard label="Total Debit" value={formatMoney(d?.totals.debit_minor)} sub="Period debits" tone="primary" />
        <SummaryCard label="Total Credit" value={formatMoney(d?.totals.credit_minor)} sub={check ? (check.periodBalanced ? "Equal to the debits" : "Does not equal the debits") : "Period credits"} tone={check && !check.periodBalanced ? "danger" : "info"} />
        <SummaryCard label="Owner's Equity (derived)" value={formatMoney(bs.data?.total_equity_minor)} sub={`Balance sheet equity as of ${formatDate(range.to)}`} tone="success" />
        <SummaryCard label="Net Profit (period)" value={formatMoney(netProfit)} sub="Income less expenses in the range" tone={netProfit < 0 ? "danger" : "success"} />
      </Cards>
      <FilterBar><DateRangePicker value={range} onChange={setRange} /><BalancedBadge balanced={d?.balanced} />{check?.note ? <span className="basis-full text-sm text-danger">{check.note}</span> : null}</FilterBar>
      {q.isLoading || !d ? <Loading /> : (
        <Table>
          <THead>
            <tr><TH rowSpan={2}>ACCOUNT</TH><TH right rowSpan={2}>DEBIT</TH><TH right rowSpan={2}>CREDIT</TH><TH rowSpan={2}>Code</TH><TH rowSpan={2}>Type</TH><TH colSpan={2} className="h-8 text-center">Opening</TH><TH colSpan={2} className="h-8 text-center">Closing</TH></tr>
            <tr><TH right className="h-8">Dr</TH><TH right className="h-8">Cr</TH><TH right className="h-8">Dr</TH><TH right className="h-8">Cr</TH></tr>
          </THead>
          <TBody>
            {d.rows.length ? d.rows.map((r) => (
              <TR key={r.account.id}>
                <TD className="font-medium">{r.account.name}</TD>
                <TD right>{cell(r.debit_minor)}</TD><TD right>{cell(r.credit_minor)}</TD>
                <TD><AccountCode account={r.account} onOpen={setLedgerFor} /></TD>
                <TD><KindBadge kind={r.account.kind} /></TD>
                <TD right>{cell(r.opening_debit_minor)}</TD><TD right>{cell(r.opening_credit_minor)}</TD>
                <TD right>{cell(r.closing_debit_minor)}</TD><TD right>{cell(r.closing_credit_minor)}</TD>
              </TR>
            )) : <EmptyRow colSpan={9}>No postings in this range</EmptyRow>}
            <tr className="border-t bg-muted/40 font-semibold">
              <td className="h-12 px-4">Totals</td>
              <td className="h-12 px-4 text-right tabular">{formatMoney(d.totals.debit_minor)}</td><td className="h-12 px-4 text-right tabular">{formatMoney(d.totals.credit_minor)}</td>
              <td colSpan={2} />
              <td className="h-12 px-4 text-right tabular">{formatMoney(d.totals.opening_debit_minor)}</td><td className="h-12 px-4 text-right tabular">{formatMoney(d.totals.opening_credit_minor)}</td>
              <td className="h-12 px-4 text-right tabular">{formatMoney(d.totals.closing_debit_minor)}</td><td className="h-12 px-4 text-right tabular">{formatMoney(d.totals.closing_credit_minor)}</td>
            </tr>
          </TBody>
        </Table>
      )}
      <AccountLedgerPanel accountId={ledgerFor} onClose={() => setLedgerFor(null)} range={range} />
    </>
  );
}
