"use client";
// ARFAPOS Payroll Ledger (24 Dec 2026): Advance Balance (all staff), Advances Given, Advances Repaid and Total Salary
// Paid; Employee, Period and Transaction Type filters (Wage Earned, Salary Paid, Unpaid Absence, Late Fine, Payslip
// Deduction, Advance Given, Advance Repaid, Advance Reversed, Adjustment Credit, Adjustment Debit, then EasAlpha's
// Salary Earned); Export CSV and Export PDF; Employee, Date & Time, Type, Notes / Description, Debit, Credit. The
// payslip-per-month ledger EasAlpha had is the Payslips tab.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, FileSpreadsheet, FileText } from "lucide-react";
import { api } from "@/lib/api";
import type { PayrollLedger } from "@/lib/types";
import type { PayrollLedgerEntries, PayrollLedgerType } from "@/lib/types-finance";
import { formatMoney } from "@/lib/money";
import { formatDateTime, isoDay } from "@/lib/dates";
import { downloadCsv } from "@/lib/csv";
import { exportTablePdf, rangeLabel } from "@/lib/pdf";
import { titleCase } from "@/lib/utils";
import { Cards, DateRangePicker, FilterBar, PageHeader, type DateRange } from "@/components/admin/page";
import { EmployeeSelect, MonthPicker, PayrollGuard, RunBadge } from "@/components/admin/payroll-shared";
import { noAccessFor } from "@/components/admin/no-access";
import { monthKey, monthLabel, PAYSLIP_PDF_COLUMNS, payrollLedgerFooter, payslipPdfRow, shiftMonth } from "@/components/admin/payroll-helpers";
import { PayslipDetailPanel } from "@/components/admin/payroll-run";
import { Badge, Button, Dialog, EmptyRow, Loading, Select, SummaryCard, Table, Tabs, TBody, TD, TH, THead, TR } from "@/components/ui";

const TYPE_LABELS: Record<PayrollLedgerType, string> = {
  wage_earned: "Wage Earned", salary_paid: "Salary Paid", unpaid_absence: "Unpaid Absence", late_fine: "Late Fine", payslip_deduction: "Payslip Deduction", advance_given: "Advance Given",
  advance_repaid: "Advance Repaid", advance_reversed: "Advance Reversed", adjustment_credit: "Adjustment Credit", adjustment_debit: "Adjustment Debit", salary_earned: "Salary Earned",
};
const TYPES = Object.keys(TYPE_LABELS) as PayrollLedgerType[];
const typeVariant = (t: PayrollLedgerType) => (t === "wage_earned" || t === "salary_earned" || t === "adjustment_credit" ? "success" : t === "advance_given" || t === "advance_repaid" || t === "advance_reversed" ? "info" : t === "salary_paid" ? "primary" : "warning");
const monthStart = () => { const d = new Date(); return isoDay(new Date(d.getFullYear(), d.getMonth(), 1)); };
type Tab = "entries" | "payslips";

export default function PayrollLedgerPage() {
  return <PayrollGuard perms={["payroll.manage", "PAYROLL"]}><Ledger /></PayrollGuard>;
}

const DESCRIPTION = "Employee ledger of salary, advances and repayments: every movement on every employee's account, with payslips per month on the second tab.";

function Ledger() {
  const [tab, setTab] = useState<Tab>("entries");
  const tabs = <Tabs value={tab} onChange={setTab} items={[{ value: "entries", label: "Ledger" }, { value: "payslips", label: "Payslips" }]} className="mb-4" />;
  return tab === "entries" ? <Entries tabs={tabs} /> : <Payslips tabs={tabs} />;
}

function Entries({ tabs }: { tabs: React.ReactNode }) {
  const [employee, setEmployee] = useState("");
  const [range, setRange] = useState<DateRange>({ from: monthStart(), to: isoDay() });
  const [type, setType] = useState("");
  const q = useQuery({ queryKey: ["payroll_ledger_entries", employee, range, type], queryFn: () => api<PayrollLedgerEntries>("/payroll/ledger_entries", { query: { employee_id: employee, from: range.from, to: range.to, type } }) });
  const d = q.data;
  const rows = d?.data ?? [];
  const columns = [{ header: "Employee", key: "employee" }, { header: "Date & Time", key: "at" }, { header: "Type", key: "type" }, { header: "Notes / Description", key: "note" }, { header: "Debit", key: "debit", align: "right" as const }, { header: "Credit", key: "credit", align: "right" as const }];
  const exportRows = rows.map((r) => ({ employee: r.employee_name, at: formatDateTime(r.at), type: TYPE_LABELS[r.type] ?? titleCase(r.type), note: r.note, debit: r.debit_minor ? formatMoney(r.debit_minor) : "", credit: r.credit_minor ? formatMoney(r.credit_minor) : "" }));
  const subtitle = `${rangeLabel(range.from, range.to)}${employee ? `  |  ${rows[0]?.employee_name ?? "one employee"}` : "  |  All employees"}${type ? `  |  ${TYPE_LABELS[type as PayrollLedgerType]}` : ""}`;
  const footer = d ? [`Debits ${formatMoney(d.totals.debit_minor)} · Credits ${formatMoney(d.totals.credit_minor)} · Advances Given ${formatMoney(d.totals.advances_given_minor)} · Advances Repaid ${formatMoney(d.totals.advances_repaid_minor)} · Total Salary Paid ${formatMoney(d.totals.salary_paid_minor)}`, `Advance Balance (all staff) ${formatMoney(d.advance_balance_minor)}`] : undefined;
  const denied = noAccessFor(q.error);
  if (denied) return denied;
  return (
    <>
      <PageHeader icon={BookOpen} title="Payroll ledger" description={DESCRIPTION} actions={<>
        <Button variant="success-outline" onClick={() => downloadCsv(`payroll-ledger-${range.from}-${range.to}.csv`, columns, exportRows)} disabled={!rows.length}><FileSpreadsheet className="h-4 w-4" /> Export CSV</Button>
        <Button variant="danger-outline" onClick={() => exportTablePdf({ title: "Payroll ledger", subtitle, columns, rows: exportRows, footer, filename: `payroll-ledger-${range.from}-${range.to}.pdf`, landscape: true })} disabled={!rows.length}><FileText className="h-4 w-4" /> Export PDF</Button>
      </>} />
      {tabs}
      <Cards>
        <SummaryCard label="Advance Balance (all staff)" value={formatMoney(d?.advance_balance_minor)} sub={employee ? "This employee still owes" : "Still owed by every employee today"} tone={(d?.advance_balance_minor ?? 0) > 0 ? "warning" : "neutral"} />
        <SummaryCard label="Advances Given" value={formatMoney(d?.totals.advances_given_minor)} sub={rangeLabel(range.from, range.to)} tone="info" />
        <SummaryCard label="Advances Repaid" value={formatMoney(d?.totals.advances_repaid_minor)} sub="Recovered from pay in the period" tone="success" />
        <SummaryCard label="Total Salary Paid" value={formatMoney(d?.totals.salary_paid_minor)} sub="Salaries and wages paid in the period" tone="primary" />
      </Cards>
      <FilterBar>
        <EmployeeSelect value={employee} onChange={setEmployee} allLabel="All employees" />
        <DateRangePicker value={range} onChange={setRange} />
        <Select className="w-auto" value={type} onChange={(e) => setType(e.target.value)} aria-label="Transaction Type"><option value="">All transaction types</option>{TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}</Select>
      </FilterBar>
      {d?.truncated ? <p className="mb-3 text-sm text-warning-ink" role="status">Only the latest {rows.length} of {d.count} entries are listed; the totals cover all of them. Narrow the period or pick an employee to list the rest.</p> : null}
      {q.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>Employee</TH><TH>Date &amp; Time</TH><TH>Type</TH><TH>Notes / Description</TH><TH right>Debit</TH><TH right>Credit</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map((r) => (
              <TR key={r.id}>
                <TD className="font-medium">{r.employee_name}</TD>
                <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(r.at)}</TD>
                <TD><Badge variant={typeVariant(r.type)}>{TYPE_LABELS[r.type] ?? titleCase(r.type)}</Badge></TD>
                <TD className="min-w-[16rem] whitespace-normal">{r.note}{r.ref ? <span className="ml-2 font-mono text-xs text-fg-muted">{r.ref}</span> : null}</TD>
                <TD right className={r.debit_minor ? "text-danger" : ""}>{r.debit_minor ? formatMoney(r.debit_minor) : ""}</TD>
                <TD right className={r.credit_minor ? "text-success" : ""}>{r.credit_minor ? formatMoney(r.credit_minor) : ""}</TD>
              </TR>
            )) : <EmptyRow colSpan={6}>No ledger entries in this period. Salaries post when a run is generated and paid, wages from Pay Wages, advances when they are paid out.</EmptyRow>}
            {d && rows.length ? <TR className="font-medium"><TD colSpan={4}>Totals{d.truncated ? ` (all ${d.count})` : ""}</TD><TD right>{formatMoney(d.totals.debit_minor)}</TD><TD right>{formatMoney(d.totals.credit_minor)}</TD></TR> : null}
          </TBody>
        </Table>
      )}
    </>
  );
}

function Payslips({ tabs }: { tabs: React.ReactNode }) {
  const [employee, setEmployee] = useState("");
  const [to, setTo] = useState(monthKey());
  const [from, setFrom] = useState(shiftMonth(monthKey(), -11));
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["payroll_ledger", employee, from, to], queryFn: () => api<PayrollLedger>("/payroll/ledger", { query: { employee_id: employee, from, to } }) });
  const rows = q.data?.data ?? [];
  const t = q.data?.totals;
  const exportPdf = () => exportTablePdf({
    title: "Payroll ledger: payslips", subtitle: `${monthLabel(from)} to ${monthLabel(to)}${employee ? `  |  ${rows[0]?.employee_name ?? "one employee"}` : "  |  All employees"}`,
    columns: [{ header: "Month", key: "month" }, { header: "Run", key: "run" }, ...PAYSLIP_PDF_COLUMNS],
    rows: rows.map((p) => payslipPdfRow(p, { month: monthLabel(p.month), run: `${p.run_label} (${titleCase(p.run_status)})` })),
    footer: q.data ? payrollLedgerFooter(q.data, rows.length) : undefined,
    filename: `payroll-payslips-${from}-${to}.pdf`, landscape: true,
  });
  const selected = rows.find((p) => p.id === open) ?? null;
  const denied = noAccessFor(q.error);
  if (denied) return denied;
  return (
    <>
      <PageHeader icon={BookOpen} title="Payroll ledger" description={DESCRIPTION} actions={<Button variant="danger-outline" onClick={exportPdf} disabled={!rows.length}><FileText className="h-4 w-4" /> Export PDF</Button>} />
      {tabs}
      <Cards>
        <SummaryCard label="Gross" value={formatMoney(t?.gross_minor)} sub={`${q.data?.count ?? rows.length} payslips`} tone="primary" />
        <SummaryCard label="All deductions" value={formatMoney(t?.deductions_minor)} sub={t ? `Components ${formatMoney(t.component_deductions_minor ?? 0)}, absence ${formatMoney(t.absence_minor ?? 0)}, fines ${formatMoney(t.fines_minor ?? 0)}, advances ${formatMoney(t.advances_minor ?? 0)}` : "components, absence, fines and advances"} tone="warning" />
        <SummaryCard label="Net" value={formatMoney(t?.net_minor)} tone="success" />
      </Cards>
      <FilterBar>
        <EmployeeSelect value={employee} onChange={setEmployee} allLabel="All employees" />
        <span className="text-xs text-fg-muted">From</span><MonthPicker value={from} onChange={(v) => { setFrom(v); if (v > to) setTo(v); }} />
        <span className="text-xs text-fg-muted">to</span><MonthPicker value={to} onChange={(v) => { setTo(v); if (v < from) setFrom(v); }} />
      </FilterBar>
      {q.data?.truncated ? <p className="mb-3 text-sm text-warning-ink" role="status">Only the latest {rows.length} of {q.data.count} payslips are listed; the totals cover all {q.data.count}. Narrow the months or pick an employee to list the rest.</p> : null}
      {q.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>Month</TH><TH>Run</TH><TH>Employee</TH><TH right>Base</TH><TH right>Earnings</TH><TH right title="Salary components deducted; absence, fines and advances have their own columns">Deductions</TH><TH right>Absence</TH><TH right>Fines</TH><TH right>Advances</TH><TH right>Net</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map((p) => (
              <TR key={p.id} onClick={() => setOpen(p.id)}>
                <TD>{monthLabel(p.month)}</TD>
                <TD><span className="inline-flex items-center gap-2">{p.run_label} <RunBadge status={p.run_status} /></span></TD>
                <TD className="font-medium">{p.employee_name}<div className="text-xs text-fg-muted">{p.designation}</div></TD>
                <TD right>{formatMoney(p.base_minor)}</TD><TD right>{formatMoney(p.earnings_minor)}</TD><TD right>{formatMoney(p.deductions_minor)}</TD><TD right>{formatMoney(p.absence_minor)}</TD><TD right>{formatMoney(p.late_fines_minor)}</TD><TD right>{formatMoney(p.advances_recovered_minor)}</TD>
                <TD right className="font-medium">{formatMoney(p.net_minor)}</TD>
              </TR>
            )) : <EmptyRow colSpan={10}>No payslips for this range.</EmptyRow>}
            {t && rows.length ? (
              <TR className="font-medium">
                <TD colSpan={3}>Totals{q.data?.truncated ? ` (all ${q.data.count})` : ""}</TD>
                <TD right>{formatMoney(t.base_minor ?? 0)}</TD><TD right>{formatMoney(t.earnings_minor ?? 0)}</TD><TD right>{formatMoney(t.component_deductions_minor ?? 0)}</TD>
                <TD right>{formatMoney(t.absence_minor ?? 0)}</TD><TD right>{formatMoney(t.fines_minor ?? 0)}</TD><TD right>{formatMoney(t.advances_minor ?? 0)}</TD><TD right>{formatMoney(t.net_minor)}</TD>
              </TR>
            ) : null}
          </TBody>
        </Table>
      )}
      <Dialog open={!!selected} onClose={() => setOpen(null)} title={selected ? `${selected.employee_name}: ${selected.run_label}` : ""} description={selected ? `${monthLabel(selected.month)} payslip` : undefined} size="lg">
        {selected ? <PayslipDetailPanel payslip={selected} /> : null}
      </Dialog>
    </>
  );
}
