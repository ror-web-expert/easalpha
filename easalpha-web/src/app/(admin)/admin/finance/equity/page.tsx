"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { FileDown, PieChart, Plus } from "lucide-react";
import { api } from "@/lib/api";
import type { KindStatement } from "@/lib/types";
import type { EquityPage, EquityTotals, EquityTransaction } from "@/lib/types-finance";
import { formatMoney } from "@/lib/money";
import { formatDate, isoDay } from "@/lib/dates";
import { useDebounced, usePagedList } from "@/lib/hooks";
import { exportTablePdf } from "@/lib/pdf";
import { Cards, FilterBar, LoadMore, PageHeader, SearchInput } from "@/components/admin/page";
import { Badge, Button, Card, CardHeader, CardTitle, EmptyRow, Select, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";
import { AccountCode, AccountLedgerPanel, useGlAccounts } from "@/components/admin/finance-widgets";
import { journalKindLabel, journalKindVariant } from "@/components/admin/finance-helpers";

// ARFAPOS Equity (24 Dec 2026): Total Transactions, Contributions, Withdrawals and Net Equity; Search and Type;
// Add Transaction (a journal voucher on an equity account). Every journal line on an equity account is a transaction:
// a credit grows the owner's stake, a debit is a drawing. The equity accounts with their balances sit underneath.
export default function EquityPage() {
  const [type, setType] = useState("");
  const [accountId, setAccountId] = useState("");
  const [search, setSearch] = useState("");
  const q = useDebounced(search);
  const [ledgerFor, setLedgerFor] = useState<string | null>(null);
  const list = usePagedList<EquityTransaction>(["equity_transactions"], "/finance/equity_transactions", { type, account_id: accountId, q });
  const totals = (list.data?.pages?.[0] as EquityPage | undefined)?.totals as EquityTotals | undefined;
  const accounts = useGlAccounts("equity");
  const statement = useQuery({ queryKey: ["equity", isoDay()], queryFn: () => api<KindStatement>("/finance/equity", { query: { as_of: isoDay() } }) });
  const exportPdf = () => exportTablePdf({
    title: "Equity", subtitle: `Transactions as of ${formatDate(isoDay())}${type ? ` · ${type === "contribution" ? "Contributions" : "Withdrawals"}` : ""}`,
    columns: [{ header: "Date", key: "day" }, { header: "Voucher", key: "voucher" }, { header: "Account", key: "account" }, { header: "Description", key: "description" }, { header: "Type", key: "type" }, { header: "Debit", key: "debit", align: "right" }, { header: "Credit", key: "credit", align: "right" }],
    rows: list.rows.map((r) => ({ day: formatDate(r.business_day), voucher: r.voucher, account: `${r.code} ${r.account}`, description: r.description ?? "", type: r.type === "contribution" ? "Contribution" : "Withdrawal", debit: r.debit_minor ? formatMoney(r.debit_minor) : "", credit: r.credit_minor ? formatMoney(r.credit_minor) : "" })),
    footer: totals ? [`${totals.transactions} transactions · Contributions ${formatMoney(totals.contributions_minor)} · Withdrawals ${formatMoney(totals.withdrawals_minor)} · Net Equity ${formatMoney(totals.net_equity_minor)}`] : undefined,
    filename: `equity-${isoDay()}.pdf`,
  });
  return (
    <>
      <PageHeader icon={PieChart} title="Equity" description="Capital contributions, drawings and partner equity, with the profit earned so far." actions={<>
        <Link href="/admin/finance/journal-voucher?new=1"><Button><Plus className="h-4 w-4" /> Add Transaction</Button></Link>
        <Button variant="danger-outline" onClick={exportPdf} disabled={!list.rows.length}><FileDown className="h-4 w-4" /> Export PDF</Button>
      </>} />
      <Cards>
        <SummaryCard label="Total Transactions" value={totals?.transactions ?? 0} sub="Journal lines on equity accounts" tone="primary" />
        <SummaryCard label="Contributions" value={formatMoney(totals?.contributions_minor)} sub="Credits: capital put in" tone="success" />
        <SummaryCard label="Withdrawals" value={formatMoney(totals?.withdrawals_minor)} sub="Debits: drawings taken out" tone="warning" />
        <SummaryCard label="Net Equity" value={formatMoney(totals?.net_equity_minor)} sub={totals ? `Accounts ${formatMoney(totals.equity_accounts_minor)} + current earnings ${formatMoney(totals.current_earnings_minor)}` : "Accounts plus current earnings"} tone="info" />
      </Cards>
      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search description or account" />
        <Select className="w-auto" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type"><option value="">All types</option><option value="contribution">Contribution</option><option value="withdrawal">Withdrawal</option></Select>
        <Select className="w-auto max-w-xs" value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-label="Account"><option value="">All equity accounts</option>{(accounts.data ?? []).filter((a) => !a.is_header).map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</Select>
      </FilterBar>
      <Table>
        <THead><tr><TH>Date</TH><TH>Voucher</TH><TH>Account</TH><TH>Description</TH><TH>Type</TH><TH right>Debit</TH><TH right>Credit</TH></tr></THead>
        <TBody>
          {list.rows.length ? list.rows.map((r) => (
            <TR key={r.id}>
              <TD className="whitespace-nowrap text-fg-secondary">{formatDate(r.business_day)}</TD>
              <TD><span className="font-mono text-xs">{r.voucher}</span> <Badge variant={journalKindVariant(r.kind)} className="ml-1">{journalKindLabel(r.kind)}</Badge>{r.reversed ? <Badge variant="danger" className="ml-1">Reversed</Badge> : null}</TD>
              <TD><AccountCode account={{ id: r.account_id, code: r.code, name: r.account }} onOpen={setLedgerFor} /> {r.account}</TD>
              <TD className="max-w-[20rem] truncate" title={r.description ?? ""}>{r.description ?? "-"}</TD>
              <TD>{r.type === "contribution" ? <Badge variant="success">Contribution</Badge> : <Badge variant="warning">Withdrawal</Badge>}</TD>
              <TD right>{r.debit_minor ? formatMoney(r.debit_minor) : ""}</TD>
              <TD right>{r.credit_minor ? formatMoney(r.credit_minor) : ""}</TD>
            </TR>
          )) : <EmptyRow colSpan={7}>{list.isLoading ? "Loading…" : "No equity transactions yet. Owner's capital, drawings and opening balances post here; Add Transaction opens a voucher."}</EmptyRow>}
        </TBody>
      </Table>
      <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
      <Card className="mt-6">
        <CardHeader><CardTitle>Equity accounts</CardTitle><span className="text-sm text-fg-secondary">Balances as of {formatDate(isoDay())}</span></CardHeader>
        <Table className="rounded-none border-0">
          <THead><tr><TH>Code</TH><TH>Account</TH><TH>Normal side</TH><TH right>Balance</TH></tr></THead>
          <TBody>
            {(statement.data?.rows ?? []).map((r) => (
              <TR key={r.account.id}><TD><AccountCode account={r.account} onOpen={setLedgerFor} /></TD><TD>{r.account.name}</TD><TD className="capitalize text-fg-secondary">{r.account.normal_side}</TD><TD right className={r.balance_minor < 0 ? "text-danger" : ""}>{formatMoney(r.balance_minor)}</TD></TR>
            ))}
            {statement.data ? <>
              <TR className="bg-muted/40"><TD></TD><TD className="font-medium">Current earnings</TD><TD className="text-fg-secondary">income less expenses</TD><TD right className="font-medium">{formatMoney(statement.data.current_earnings_minor)}</TD></TR>
              <tr className="border-t font-semibold"><td className="h-12 px-4" colSpan={3}>Total Equity with current earnings</td><td className="h-12 px-4 text-right tabular">{formatMoney(statement.data.total_with_earnings_minor)}</td></tr>
            </> : <EmptyRow colSpan={4}>Loading…</EmptyRow>}
          </TBody>
        </Table>
      </Card>
      <AccountLedgerPanel accountId={ledgerFor} onClose={() => setLedgerFor(null)} />
    </>
  );
}
