"use client";
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BookOpen, ChevronDown, ChevronRight, FileDown, PieChart, RefreshCw, ShieldCheck } from "lucide-react";
import type { JournalEntry } from "@/lib/types";
import type { AccountLedgerEntry, AccountLedgerPage, AccountLedgerTotals, IntegrityReport } from "@/lib/types-finance";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime, isoDay } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { useDebounced, usePagedList } from "@/lib/hooks";
import { exportTablePdf, rangeLabel } from "@/lib/pdf";
import { api, errorMessage } from "@/lib/api";
import { fetchAllPages, truncatedNote } from "@/lib/paging";
import { toast } from "@/store/toast";
import { Cards, DateRangePicker, FilterBar, LoadMore, PageHeader, SearchInput, useBusinessToday, type DateRange } from "@/components/admin/page";
import { Badge, Button, Dialog, EmptyRow, KeyValue, Select, SummaryCard, Table, Tabs, TBody, TD, TH, THead, TR } from "@/components/ui";
import { accountLabel, accountOptionGroups, journalKindLabel, journalKindVariant, journalLineTotals } from "@/components/admin/finance-helpers";
import { findDuplicateEntries, ledgerCompareSub, type DuplicateGroup } from "@/components/admin/finance-ledger-helpers";
import { AccountCode, AccountLedgerPanel, useGlAccounts } from "@/components/admin/finance-widgets";
import { useQuery } from "@tanstack/react-query";
import type { PaymentAccount } from "@/lib/types";

// ARFAPOS Combined Ledger (24 Dec 2026): every payment-account entry in one register by business day, with the
// account's balance after each line, server totals, the ledger's order payments against the POS's paid orders and a
// duplicates-and-integrity check. The journal register of every double-entry posting (EasAlpha's own) is the second tab.
const ENTRY_KINDS = ["order_payment", "refund", "expense", "supplier_payment", "customer_payment", "customer_refund", "transfer_in", "transfer_out", "deposit", "withdrawal", "adjustment", "rider_float", "opening", "closing"];
type Tab = "ledger" | "journal";

export default function CombinedLedgerPage() {
  const [tab, setTab] = useState<Tab>("ledger");
  const [ledgerFor, setLedgerFor] = useState<string | null>(null);
  const [paymentAccount, setPaymentAccount] = useState("");
  // Other finance screens link here: ?payment_account=<id> filters the ledger; ?account=<id> opens a GL account's ledger panel.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const gl = p.get("account");
    if (gl) { setLedgerFor(gl); setTab("journal"); }
    const pa = p.get("payment_account");
    if (pa) setPaymentAccount(pa);
  }, []);
  const tabs = <Tabs value={tab} onChange={setTab} items={[{ value: "ledger", label: "Ledger" }, { value: "journal", label: "Journal postings" }]} className="mb-4" />;
  return (
    <>
      {tab === "ledger" ? <AccountLedger accountId={paymentAccount} onAccount={setPaymentAccount} tabs={tabs} /> : <JournalRegister onOpenAccount={setLedgerFor} tabs={tabs} />}
      <AccountLedgerPanel accountId={ledgerFor} onClose={() => setLedgerFor(null)} />
    </>
  );
}

function AccountLedger({ accountId, onAccount, tabs }: { accountId: string; onAccount: (id: string) => void; tabs: React.ReactNode }) {
  const today = useBusinessToday();
  const qc = useQueryClient();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [cashier, setCashier] = useState("");
  const [kind, setKind] = useState("");
  const [search, setSearch] = useState("");
  const q = useDebounced(search);
  const [breakdown, setBreakdown] = useState(false);
  const [check, setCheck] = useState<{ duplicates: DuplicateGroup[]; integrity: IntegrityReport | null; error?: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [exporting, setExporting] = useState(false);
  const query = { from: range.from, to: range.to, account_id: accountId, cashier_id: cashier, kind, q };
  const list = usePagedList<AccountLedgerEntry>(["account_ledger"], "/finance/account_ledger", query);
  const accounts = useQuery({ queryKey: ["payment_accounts"], queryFn: () => api<{ data: PaymentAccount[] }>("/payment_accounts"), select: (r) => r.data });
  // The totals ride on the first page of the same request.
  const totals = (list.data?.pages?.[0] as AccountLedgerPage | undefined)?.totals as AccountLedgerTotals | undefined;
  const refresh = () => qc.invalidateQueries({ queryKey: ["account_ledger"] });
  const nameOf = useMemo(() => new Map((accounts.data ?? []).map((a) => [a.id, a.name])), [accounts.data]);
  const runCheck = async () => {
    setChecking(true);
    try {
      const integrity = await api<IntegrityReport>("/finance/integrity", { query: { from: range.from, to: range.to } });
      setCheck({ duplicates: findDuplicateEntries(list.rows, (r) => r.account ?? nameOf.get(r.payment_account_id) ?? r.payment_account_id), integrity });
    } catch (e) { setCheck({ duplicates: findDuplicateEntries(list.rows, (r) => r.account ?? ""), integrity: null, error: errorMessage(e) }); }
    finally { setChecking(false); }
  };
  const exportPdf = async () => {
    setExporting(true);
    try {
      const all = await fetchAllPages<AccountLedgerEntry>("/finance/account_ledger", query);
      await exportTablePdf({
        title: "Combined Ledger", landscape: true,
        subtitle: [rangeLabel(range.from, range.to), accountId ? `Account: ${nameOf.get(accountId) ?? ""}` : "All accounts", kind ? titleCase(kind) : null, q ? `Description contains "${q}"` : null].filter(Boolean).join(" · "),
        columns: [{ header: "DATE & TIME", key: "at" }, { header: "ACCOUNT", key: "account" }, { header: "DESCRIPTION", key: "description" }, { header: "TYPE", key: "type" }, { header: "IN (+)", key: "in", align: "right" }, { header: "OUT (-)", key: "out", align: "right" }, { header: "ACC. BAL.", key: "bal", align: "right" }],
        rows: all.rows.map((r) => ({ at: formatDateTime(r.occurred_at), account: r.account ?? "", description: r.description ?? "", type: titleCase(r.kind), in: r.in_minor ? formatMoney(r.in_minor) : "", out: r.out_minor ? formatMoney(r.out_minor) : "", bal: formatMoney(r.balance_after_minor) })),
        footer: totals ? [`Total In ${formatMoney(totals.total_in_minor)} · Total Out ${formatMoney(totals.total_out_minor)} · Net Change ${formatMoney(totals.net_change_minor)} · Order Payments (Ledger) ${formatMoney(totals.order_payments_minor)} · Paid Orders (POS) ${formatMoney(totals.paid_orders_minor)}`, ...(all.truncated ? [truncatedNote(all.rows.length)] : [])] : undefined,
        filename: `combined-ledger-${range.from}-${range.to}.pdf`,
      });
    } catch (e) { toast.error("Could not export", errorMessage(e)); }
    finally { setExporting(false); }
  };
  const diff = totals?.ledger_minus_orders_minor ?? 0;
  return (
    <>
      <PageHeader icon={BookOpen} title="Combined Ledger" description="All payment account transactions in one view, by business day, with the balance each account held after every line." actions={<>
        <Button variant="danger-outline" onClick={exportPdf} loading={exporting} disabled={!list.rows.length}><FileDown className="h-4 w-4" /> PDF</Button>
        <Button variant="outline" onClick={() => setBreakdown(true)} disabled={!totals}><PieChart className="h-4 w-4" /> Breakdown</Button>
        <Button variant="outline" onClick={refresh} loading={list.isFetching && !list.isLoading}><RefreshCw className="h-4 w-4" /> Refresh</Button>
      </>} />
      {tabs}
      <Cards>
        <SummaryCard label="Total Balance" value={formatMoney(totals?.total_balance_minor)} sub={accountId ? nameOf.get(accountId) ?? "One account" : "Every active account, now"} tone="primary" />
        <SummaryCard label="Total In" value={formatMoney(totals?.total_in_minor)} sub={rangeLabel(range.from, range.to)} tone="success" />
        <SummaryCard label="Total Out" value={formatMoney(totals?.total_out_minor)} sub={rangeLabel(range.from, range.to)} tone="danger" />
        <SummaryCard label="Net Change" value={formatMoney(totals?.net_change_minor)} sub={`${totals?.entries ?? 0} entries`} tone={(totals?.net_change_minor ?? 0) < 0 ? "danger" : "info"} />
        <SummaryCard label="Order Payments (Ledger)" value={formatMoney(totals?.order_payments_minor)} sub="Payments and refunds posted" tone="neutral" />
        <SummaryCard label="Paid Orders (POS)" value={formatMoney(totals?.paid_orders_minor)} sub="Money methods only" tone="neutral" />
        <SummaryCard label="Ledger minus Orders" value={formatMoney(diff)} sub={ledgerCompareSub(diff, !!(accountId || cashier || kind || q))} tone={diff ? "warning" : "success"} />
        <button type="button" onClick={runCheck} disabled={checking} className="text-left" aria-label="Check Duplicates & Integrity">
          <SummaryCard label="Check Duplicates & Integrity" value={checking ? "Checking…" : check ? (check.duplicates.length || (check.integrity && !check.integrity.ok) ? "Issues found" : "All clear") : "Run check"} sub={check ? `${check.duplicates.length} duplicate groups · ${check.integrity?.issues.length ?? "?"} integrity issues` : "Click to check the loaded rows and the range"} icon={ShieldCheck} tone={check ? (check.duplicates.length || (check.integrity && !check.integrity.ok) ? "danger" : "success") : "info"} className="h-full cursor-pointer hover:shadow-[var(--elev-1)]" />
        </button>
      </Cards>
      <FilterBar>
        <DateRangePicker value={range} onChange={setRange} />
        <Select className="w-auto max-w-xs" value={accountId} onChange={(e) => onAccount(e.target.value)} aria-label="Account"><option value="">All accounts</option>{(accounts.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        <Select className="w-auto max-w-xs" value={cashier} onChange={(e) => setCashier(e.target.value)} aria-label="Cashier"><option value="">All cashiers</option>{(totals?.cashiers ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Select className="w-auto" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type"><option value="">All types</option>{ENTRY_KINDS.map((k) => <option key={k} value={k}>{titleCase(k)}</option>)}</Select>
        <SearchInput value={search} onChange={setSearch} placeholder="Search description" />
      </FilterBar>
      <Table>
        <THead><tr><TH>DATE &amp; TIME</TH><TH>ACCOUNT</TH><TH>DESCRIPTION</TH><TH>TYPE</TH><TH right>IN (+)</TH><TH right>OUT (-)</TH><TH right>ACC. BAL.</TH><TH>Cashier</TH></tr></THead>
        <TBody>
          {list.rows.length ? list.rows.map((r) => (
            <TR key={r.id}>
              <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(r.occurred_at)}</TD>
              <TD className="font-medium">{r.account ?? nameOf.get(r.payment_account_id) ?? "-"}</TD>
              <TD className="max-w-[22rem] truncate" title={r.description ?? ""}>{r.description ?? "-"}{r.reversed_by_entry_id ? <Badge variant="danger" className="ml-2">Reversed</Badge> : null}</TD>
              <TD><Badge>{titleCase(r.kind)}</Badge></TD>
              <TD right className="text-success">{r.in_minor ? formatMoney(r.in_minor) : ""}</TD>
              <TD right className="text-danger">{r.out_minor ? formatMoney(r.out_minor) : ""}</TD>
              <TD right className="font-medium">{formatMoney(r.balance_after_minor)}</TD>
              <TD className="text-fg-secondary">{r.cashier ?? "-"}</TD>
            </TR>
          )) : <EmptyRow colSpan={8}>{list.isLoading ? "Loading…" : "No entries match. Widen the dates or clear the filters."}</EmptyRow>}
        </TBody>
      </Table>
      <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />

      <Dialog open={breakdown} onClose={() => setBreakdown(false)} title="Breakdown" description={rangeLabel(range.from, range.to)} size="md" footer={<Button variant="secondary" onClick={() => setBreakdown(false)}>Close</Button>}>
        {totals ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-medium">By type</h3>
              <KeyValue items={Object.entries(totals.by_kind).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([k, v]) => ({ label: titleCase(k), value: <span className={v < 0 ? "text-danger" : ""}>{formatMoney(v)}</span> }))} />
              {!Object.keys(totals.by_kind).length ? <p className="text-sm text-fg-muted">Nothing in the range.</p> : null}
            </div>
            <div>
              <h3 className="mb-2 text-sm font-medium">By account (net)</h3>
              <KeyValue items={totals.by_account.map((a) => ({ label: a.account ?? "-", value: <span className={a.net_minor < 0 ? "text-danger" : ""}>{formatMoney(a.net_minor)}</span> }))} />
              {!totals.by_account.length ? <p className="text-sm text-fg-muted">Nothing in the range.</p> : null}
            </div>
          </div>
        ) : null}
      </Dialog>
      <Dialog open={!!check && !checking} onClose={() => setCheck(null)} title="Check Duplicates & Integrity" description={`Duplicates among the ${list.rows.length} loaded rows; integrity across ${rangeLabel(range.from, range.to)}.`} size="md" footer={<Button variant="secondary" onClick={() => setCheck(null)}>Close</Button>}>
        {check ? (
          <div className="space-y-4 text-sm">
            <div>
              <h3 className="mb-1 font-medium">Duplicates {check.duplicates.length ? <Badge variant="danger">{check.duplicates.length}</Badge> : <Badge variant="success">None</Badge>}</h3>
              {check.duplicates.length ? <ul className="list-disc space-y-1 pl-5">{check.duplicates.map((g) => <li key={g.key}>{g.count} entries of {formatMoney(g.amount_minor)} on {g.account} within {formatDateTime(g.minute + ":00")}{g.descriptions.length ? `: ${g.descriptions.join("; ")}` : ""}</li>)}</ul> : <p className="text-fg-secondary">No two unreversed entries share an account, amount and minute. Load more rows to check further back.</p>}
            </div>
            <div>
              <h3 className="mb-1 font-medium">Integrity {check.integrity ? (check.integrity.ok ? <Badge variant="success">OK</Badge> : <Badge variant="danger">{check.integrity.issues.length} issues</Badge>) : <Badge variant="warning">Not run</Badge>}</h3>
              {check.error ? <p className="text-danger">{check.error}</p> : null}
              {check.integrity?.issues.length ? <ul className="list-disc space-y-1 pl-5">{check.integrity.issues.map((i, n) => <li key={n}><span className="font-medium">{titleCase(i.kind)}</span>: {i.detail}</li>)}</ul> : check.integrity ? <p className="text-fg-secondary">Every paid order is fully paid, every captured payment is posted once, no drawer is negative and no ledger row was edited.</p> : null}
            </div>
          </div>
        ) : null}
      </Dialog>
    </>
  );
}

// EasAlpha's own register of every double-entry posting (automatic from orders, expenses, purchases and payments,
// manual vouchers and reversals), kept as the second tab.
const monthStart = () => { const d = new Date(); return isoDay(new Date(d.getFullYear(), d.getMonth(), 1)); };

function JournalRegister({ onOpenAccount, tabs }: { onOpenAccount: (id: string) => void; tabs: React.ReactNode }) {
  const [range, setRange] = useState<DateRange>({ from: monthStart(), to: isoDay() });
  const [kind, setKind] = useState("");
  const [accountId, setAccountId] = useState("");
  const [search, setSearch] = useState("");
  const q = useDebounced(search);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const accounts = useGlAccounts();
  const list = usePagedList<JournalEntry>(["journal"], "/finance/journal", { from: range.from, to: range.to, kind, account_id: accountId, q });
  const toggle = (id: string) => setOpen((o) => ({ ...o, [id]: !o[id] }));
  const [exporting, setExporting] = useState(false);
  const exportPdf = async () => {
    setExporting(true);
    try {
      const all = await fetchAllPages<JournalEntry>("/finance/journal", { from: range.from, to: range.to, kind, account_id: accountId, q });
      const account = accountId ? accounts.data?.find((a) => a.id === accountId) : null;
      const t = journalLineTotals(all.rows);
      await exportTablePdf({
        title: "Journal postings", landscape: true,
        subtitle: [rangeLabel(range.from, range.to), kind ? journalKindLabel(kind) : null, account ? `Account: ${accountLabel(account)}` : null, q ? `Description contains "${q}"` : null].filter(Boolean).join(" · "),
        columns: [{ header: "Day", key: "day" }, { header: "Voucher", key: "voucher" }, { header: "Kind", key: "kind" }, { header: "Account", key: "account" }, { header: "Description", key: "description" }, { header: "Debit", key: "debit", align: "right" }, { header: "Credit", key: "credit", align: "right" }],
        rows: all.rows.flatMap((e) => e.lines.map((l) => ({ day: formatDate(e.business_day), voucher: e.label, kind: journalKindLabel(e.kind), account: `${l.code} ${l.account}`, description: l.description ?? e.description ?? "", debit: l.debit_minor ? formatMoney(l.debit_minor) : "", credit: l.credit_minor ? formatMoney(l.credit_minor) : "" }))),
        footer: [`${all.rows.length} vouchers · Total debits ${formatMoney(t.debit_minor)} · Total credits ${formatMoney(t.credit_minor)}${t.difference_minor ? ` · Difference ${formatMoney(t.difference_minor)}` : ""}`, ...(all.truncated ? [truncatedNote(all.rows.length)] : [])],
        filename: `journal-postings-${range.from}-${range.to}.pdf`,
      });
    } catch (e) { toast.error("Could not export", errorMessage(e)); }
    finally { setExporting(false); }
  };
  return (
    <>
      <PageHeader icon={BookOpen} title="Journal postings" description="Every posting in the books: automatic entries from sales, purchases and payments, manual vouchers and reversals." actions={<Button variant="danger-outline" onClick={exportPdf} loading={exporting} disabled={!list.rows.length}><FileDown className="h-4 w-4" /> Export PDF</Button>} />
      {tabs}
      <FilterBar>
        <DateRangePicker value={range} onChange={setRange} />
        <Select className="w-auto" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind"><option value="">All kinds</option><option value="auto">Auto</option><option value="manual">Manual</option><option value="reversal">Reversal</option></Select>
        <Select className="w-auto max-w-xs" value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-label="GL account">
          <option value="">All accounts</option>
          {accountOptionGroups(accounts.data ?? []).map((g) => <optgroup key={g.kind} label={g.label}>{g.accounts.map((a) => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</optgroup>)}
        </Select>
        <SearchInput value={search} onChange={setSearch} placeholder="Search description" />
      </FilterBar>
      <Table>
        <THead><tr><TH className="w-8"></TH><TH>Day</TH><TH>Voucher</TH><TH>Kind</TH><TH>Description</TH><TH>Source</TH><TH right>Amount</TH></tr></THead>
        <TBody>
          {list.rows.length ? list.rows.map((e) => {
            const isOpen = !!open[e.id];
            return [
              <TR key={e.id} onClick={() => toggle(e.id)} aria-expanded={isOpen}>
                <TD className="pr-0 text-fg-muted">{isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</TD>
                <TD className="whitespace-nowrap text-fg-secondary">{formatDate(e.business_day)}</TD>
                <TD><span className="font-mono text-xs">{e.label}</span></TD>
                <TD><Badge variant={journalKindVariant(e.kind)}>{journalKindLabel(e.kind)}</Badge>{e.reversed_by_id ? <Badge variant="danger" className="ml-1">Reversed</Badge> : null}</TD>
                <TD className="max-w-[20rem] truncate" title={e.description ?? ""}>{e.description ?? "-"}</TD>
                <TD className="text-fg-secondary">{e.ref_table ? e.ref_table.replace(/_/g, " ") : "-"}</TD>
                <TD right className="font-medium">{formatMoney(e.debit_minor)}</TD>
              </TR>,
              isOpen ? (
                <tr key={`${e.id}-lines`} className="border-t bg-muted/40">
                  <td colSpan={7} className="px-4 py-2">
                    <table className="w-full text-sm">
                      <thead className="text-xs text-fg-secondary"><tr><th className="py-1 text-left font-medium">Account</th><th className="py-1 text-left font-medium">Line description</th><th className="py-1 text-right font-medium">Debit</th><th className="py-1 text-right font-medium">Credit</th></tr></thead>
                      <tbody>
                        {e.lines.map((l, i) => (
                          <tr key={l.id ?? i}>
                            <td className="py-1"><AccountCode account={{ id: l.gl_account_id, code: l.code, name: l.account }} onOpen={onOpenAccount} /> <span className={l.credit_minor ? "pl-4" : ""}>{l.account}</span></td>
                            <td className="py-1 text-fg-secondary">{l.description ?? ""}</td>
                            <td className="py-1 text-right tabular">{l.debit_minor ? formatMoney(l.debit_minor) : ""}</td>
                            <td className="py-1 text-right tabular">{l.credit_minor ? formatMoney(l.credit_minor) : ""}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </td>
                </tr>
              ) : null,
            ];
          }) : <EmptyRow colSpan={7}>{list.isLoading ? "Loading…" : "No postings match"}</EmptyRow>}
        </TBody>
      </Table>
      <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
    </>
  );
}
