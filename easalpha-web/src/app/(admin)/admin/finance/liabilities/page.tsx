"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { FileDown, FileSpreadsheet, Plus } from "lucide-react";
import { api } from "@/lib/api";
import type { KindStatement, TrialBalance } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate, isoDay } from "@/lib/dates";
import { exportTablePdf } from "@/lib/pdf";
import { Cards, FilterBar, PageHeader, SearchInput } from "@/components/admin/page";
import { Badge, Button, EmptyRow, Loading, Select, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";
import { AccountCode, AccountLedgerPanel, AsOfPicker, useGlAccounts } from "@/components/admin/finance-widgets";

// ARFAPOS Liabilities (24 Dec 2026): Total Liabilities, Outstanding, Total Paid and Interest Paid; Search, Type and
// Status; Add Liability. EasAlpha keeps no loan records with schedules, so the page reads the liability accounts of
// the chart: what each owes as of a day, what has been paid against it (its debits) and whether it is settled.
// Interest Paid is the debits on any expense account named for interest (the standard chart has none).
const EPOCH = "2000-01-01";

export default function LiabilitiesPage() {
  const [asOf, setAsOf] = useState(isoDay());
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [ledgerFor, setLedgerFor] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["liabilities", asOf], queryFn: () => api<KindStatement>("/finance/liabilities", { query: { as_of: asOf } }) });
  const tb = useQuery({ queryKey: ["trial_balance", { from: EPOCH, to: asOf }], queryFn: () => api<TrialBalance>("/finance/trial_balance", { query: { from: EPOCH, to: asOf } }) });
  const all = useGlAccounts();
  const parentName = useMemo(() => new Map((all.data ?? []).map((a) => [a.id, a.name])), [all.data]);
  const paid = useMemo(() => new Map((tb.data?.rows ?? []).map((r) => [r.account.id, r.debit_minor])), [tb.data]);
  const interestPaid = (tb.data?.rows ?? []).filter((r) => r.account.kind === "expense" && /interest/i.test(r.account.name)).reduce((s, r) => s + r.debit_minor - r.credit_minor, 0);
  const hasInterestAccount = (all.data ?? []).some((a) => a.kind === "expense" && /interest/i.test(a.name));
  const rows = useMemo(() => q.data?.rows ?? [], [q.data]);
  const types = useMemo(() => [...new Set(rows.map((r) => (r.account.parent_id ? parentName.get(r.account.parent_id) : null) ?? "Other"))].sort(), [rows, parentName]);
  const typeOf = (r: (typeof rows)[number]) => (r.account.parent_id ? parentName.get(r.account.parent_id) : null) ?? "Other";
  const needle = search.trim().toLowerCase();
  const visible = rows.filter((r) => (!type || typeOf(r) === type) && (!status || (status === "outstanding" ? r.balance_minor > 0 : r.balance_minor <= 0)) && (!needle || `${r.account.code} ${r.account.name}`.toLowerCase().includes(needle)));
  const outstanding = rows.filter((r) => r.balance_minor > 0).reduce((s, r) => s + r.balance_minor, 0);
  const totalPaid = rows.reduce((s, r) => s + (paid.get(r.account.id) ?? 0), 0);
  const exportPdf = () => q.data && exportTablePdf({
    title: "Liabilities", subtitle: `As of ${formatDate(asOf)}`,
    columns: [{ header: "Code", key: "code" }, { header: "Account", key: "name" }, { header: "Type", key: "type" }, { header: "Paid", key: "paid", align: "right" }, { header: "Balance", key: "balance", align: "right" }, { header: "Status", key: "status" }],
    rows: visible.map((r) => ({ code: r.account.code, name: r.account.name, type: typeOf(r), paid: formatMoney(paid.get(r.account.id) ?? 0), balance: formatMoney(r.balance_minor), status: r.balance_minor > 0 ? "Outstanding" : "Settled" })),
    footer: [`Total Liabilities ${formatMoney(q.data.total_minor)} · Outstanding ${formatMoney(outstanding)} · Total Paid ${formatMoney(totalPaid)}`],
    filename: `liabilities-${asOf}.pdf`,
  });
  return (
    <>
      <PageHeader icon={FileSpreadsheet} title="Liabilities" description="What the business owes: supplier balances, customer deposits, taxes due and loans, as of a day." actions={<>
        <Link href="/admin/finance/chart-of-accounts?add=liability"><Button><Plus className="h-4 w-4" /> Add Liability</Button></Link>
        <Button variant="danger-outline" onClick={exportPdf} disabled={!q.data}><FileDown className="h-4 w-4" /> Export PDF</Button>
      </>} />
      <Cards>
        <SummaryCard label="Total Liabilities" value={formatMoney(q.data?.total_minor)} sub={`${rows.length} accounts as of ${formatDate(asOf)}`} tone="primary" />
        <SummaryCard label="Outstanding" value={formatMoney(outstanding)} sub={`${rows.filter((r) => r.balance_minor > 0).length} accounts with a balance`} tone={outstanding ? "warning" : "neutral"} />
        <SummaryCard label="Total Paid" value={formatMoney(totalPaid)} sub="Debits on liability accounts to date" tone="success" />
        <SummaryCard label="Interest Paid" value={formatMoney(interestPaid)} sub={hasInterestAccount ? "Interest expense to date" : "No interest expense account in the chart"} tone="neutral" />
      </Cards>
      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search liabilities" />
        <Select className="w-auto" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type"><option value="">All types</option>{types.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
        <Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All statuses</option><option value="outstanding">Outstanding</option><option value="settled">Settled</option></Select>
        <AsOfPicker value={asOf} onChange={setAsOf} />
        <Link href="/admin/finance/balance-sheet" className="text-sm text-primary hover:underline">Financial Statements</Link>
      </FilterBar>
      {q.isLoading || !q.data ? <Loading /> : (
        <Table>
          <THead><tr><TH>Code</TH><TH>Account</TH><TH>Type</TH><TH>Normal side</TH><TH right>Paid</TH><TH right>Balance</TH><TH>Status</TH></tr></THead>
          <TBody>
            {visible.length ? visible.map((r) => (
              <TR key={r.account.id}>
                <TD><AccountCode account={r.account} onOpen={setLedgerFor} /></TD>
                <TD>{r.account.name}</TD>
                <TD className="text-fg-secondary">{typeOf(r)}</TD>
                <TD className="capitalize text-fg-secondary">{r.account.normal_side}</TD>
                <TD right>{formatMoney(paid.get(r.account.id) ?? 0)}</TD>
                <TD right className={r.balance_minor < 0 ? "text-danger" : "font-medium"}>{formatMoney(r.balance_minor)}</TD>
                <TD>{r.balance_minor > 0 ? <Badge variant="warning">Outstanding</Badge> : <Badge variant="success">Settled</Badge>}</TD>
              </TR>
            )) : <EmptyRow colSpan={7}>{rows.length ? "No liabilities match the filters" : "No liability accounts"}</EmptyRow>}
            <tr className="border-t font-semibold"><td className="h-12 px-4" colSpan={4}>Total Liabilities</td><td className="h-12 px-4 text-right tabular">{formatMoney(totalPaid)}</td><td className="h-12 px-4 text-right tabular">{formatMoney(q.data.total_minor)}</td><td /></tr>
          </TBody>
        </Table>
      )}
      <p className="mt-3 text-xs text-fg-muted">Click an account code to open its ledger. Loans with repayment schedules and interest are not recorded yet; a loan is an account under 2500 Long-term Liabilities whose repayments post through Journal Voucher.</p>
      <AccountLedgerPanel accountId={ledgerFor} onClose={() => setLedgerFor(null)} />
    </>
  );
}
