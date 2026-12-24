"use client";
// ARFAPOS Payroll Reports (24 Dec 2026): Base Salary, Gross Salary, Deductions + Advances and Net Payroll for one
// payroll run; Payroll Run, Department and Search Employee filters; Download PDF; the employee breakdown of the run.
// EasAlpha's monthly summary (cost by month and by department, with a chart) follows underneath.
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, FileText } from "lucide-react";
import { api } from "@/lib/api";
import type { PayrollReport, PayrollRun, PayrollRunDetail } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { exportTablePdf } from "@/lib/pdf";
import { useDebounced } from "@/lib/hooks";
import { Cards, FilterBar, PageHeader, SearchInput } from "@/components/admin/page";
import { BarsChart } from "@/components/charts/charts";
import { MonthPicker, PayrollGuard, RunBadge } from "@/components/admin/payroll-shared";
import { noAccessFor } from "@/components/admin/no-access";
import { useDepartments } from "@/components/admin/payroll-employees";
import { monthKey, monthLabel, shiftMonth } from "@/components/admin/payroll-helpers";
import { Button, Card, CardHeader, CardTitle, EmptyRow, Loading, Select, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

export default function PayrollReportsPage() {
  return <PayrollGuard perms={["payroll.manage", "PAYROLL"]}><Reports /></PayrollGuard>;
}

function Reports() {
  const runs = useQuery({ queryKey: ["payroll_runs"], queryFn: () => api<{ data: PayrollRun[] }>("/payroll/runs"), select: (r) => r.data.filter((x) => x.status !== "cancelled") });
  const [runId, setRunId] = useState("");
  useEffect(() => { if (!runId && runs.data?.length) setRunId(runs.data[0].id); }, [runs.data, runId]);
  const run = useQuery({ queryKey: ["payroll_run", runId], queryFn: () => api<PayrollRunDetail>(`/payroll/runs/${runId}`), enabled: !!runId });
  const departments = useDepartments();
  const [department, setDepartment] = useState("");
  const [search, setSearch] = useState("");
  const q = useDebounced(search);
  const slips = useMemo(() => run.data?.payslips ?? [], [run.data]);
  // Payslips carry the employee's name and designation; the department comes from the employees list.
  const employees = useQuery({ queryKey: ["employees", {}], queryFn: () => api<{ data: { id: string; department_id: string | null; department: string | null }[] }>("/employees"), select: (r) => r.data });
  const deptOf = useMemo(() => new Map((employees.data ?? []).map((e) => [e.id, e])), [employees.data]);
  const needle = q.trim().toLowerCase();
  const rows = slips.filter((p) => (!department || deptOf.get(p.employee_id)?.department_id === department) && (!needle || `${p.employee_name} ${p.designation ?? ""}`.toLowerCase().includes(needle)));
  const sum = (f: (p: (typeof rows)[number]) => number) => rows.reduce((s, p) => s + f(p), 0);
  const base = sum((p) => p.base_minor);
  const gross = sum((p) => p.base_minor + p.earnings_minor);
  const deductions = sum((p) => p.deductions_minor + p.absence_minor + p.late_fines_minor + p.advances_recovered_minor);
  const net = sum((p) => p.net_minor);
  const selected = runs.data?.find((r) => r.id === runId);
  const downloadPdf = () => selected && exportTablePdf({
    title: "Payroll report", subtitle: `${selected.label} · ${monthLabel(selected.month)}${department ? ` · ${departments.data?.find((d) => d.id === department)?.name ?? ""}` : ""}`, landscape: true,
    columns: [{ header: "Employee", key: "employee" }, { header: "Department", key: "department" }, { header: "Base Salary", key: "base", align: "right" }, { header: "Gross Salary", key: "gross", align: "right" }, { header: "Deductions + Advances", key: "deductions", align: "right" }, { header: "Net Payroll", key: "net", align: "right" }],
    rows: rows.map((p) => ({ employee: p.employee_name, department: deptOf.get(p.employee_id)?.department ?? "-", base: formatMoney(p.base_minor), gross: formatMoney(p.base_minor + p.earnings_minor), deductions: formatMoney(p.deductions_minor + p.absence_minor + p.late_fines_minor + p.advances_recovered_minor), net: formatMoney(p.net_minor) })),
    footer: [`Base Salary ${formatMoney(base)} · Gross Salary ${formatMoney(gross)} · Deductions + Advances ${formatMoney(deductions)} · Net Payroll ${formatMoney(net)} · ${rows.length} employees`],
    filename: `payroll-report-${selected.label}.pdf`,
  });
  const denied = noAccessFor(runs.error);
  if (denied) return denied;
  return (
    <>
      <PageHeader icon={BarChart3} title="Payroll reports" description="Monthly summaries and employee breakdowns across the generated and paid runs. Cancelled runs are left out." actions={<Button variant="danger-outline" onClick={downloadPdf} disabled={!rows.length}><FileText className="h-4 w-4" /> Download PDF</Button>} />
      <Cards>
        <SummaryCard label="Base Salary" value={formatMoney(base)} sub={selected ? `${selected.label} · ${rows.length} employees` : "Pick a payroll run"} tone="neutral" />
        <SummaryCard label="Gross Salary" value={formatMoney(gross)} sub="Base plus earnings" tone="primary" />
        <SummaryCard label="Deductions + Advances" value={formatMoney(deductions)} sub="Components, absence, fines and advances recovered" tone="warning" />
        <SummaryCard label="Net Payroll" value={formatMoney(net)} sub={selected ? <span className="inline-flex items-center gap-1">Run <RunBadge status={selected.status} /></span> : "What is paid out"} tone="success" />
      </Cards>
      <FilterBar>
        <Select className="w-auto" value={runId} onChange={(e) => setRunId(e.target.value)} aria-label="Payroll Run">{runs.data?.length ? runs.data.map((r) => <option key={r.id} value={r.id}>{r.label} · {monthLabel(r.month)}</option>) : <option value="">No payroll runs yet</option>}</Select>
        <Select className="w-auto" value={department} onChange={(e) => setDepartment(e.target.value)} aria-label="Department"><option value="">All departments</option>{departments.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
        <SearchInput value={search} onChange={setSearch} placeholder="Search Employee" />
      </FilterBar>
      {run.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>Employee</TH><TH>Department</TH><TH right>Base Salary</TH><TH right>Gross Salary</TH><TH right>Deductions + Advances</TH><TH right>Net Payroll</TH><TH right>Days present</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map((p) => (
              <TR key={p.id}>
                <TD className="font-medium">{p.employee_name}<div className="text-xs font-normal text-fg-muted">{p.designation}</div></TD>
                <TD>{deptOf.get(p.employee_id)?.department ?? <span className="text-fg-muted">-</span>}</TD>
                <TD right>{formatMoney(p.base_minor)}</TD>
                <TD right>{formatMoney(p.base_minor + p.earnings_minor)}</TD>
                <TD right>{formatMoney(p.deductions_minor + p.absence_minor + p.late_fines_minor + p.advances_recovered_minor)}</TD>
                <TD right className="font-medium">{formatMoney(p.net_minor)}</TD>
                <TD right>{p.days_present}</TD>
              </TR>
            )) : <EmptyRow colSpan={7}>{runId ? "No payslips match." : "No payroll runs yet. Generate one from Run Payroll to see the breakdown."}</EmptyRow>}
            {rows.length ? <TR className="font-medium"><TD colSpan={2}>Total</TD><TD right>{formatMoney(base)}</TD><TD right>{formatMoney(gross)}</TD><TD right>{formatMoney(deductions)}</TD><TD right>{formatMoney(net)}</TD><TD /></TR> : null}
          </TBody>
        </Table>
      )}
      <MonthlySummary />
    </>
  );
}

function MonthlySummary() {
  const [to, setTo] = useState(monthKey());
  const [from, setFrom] = useState(shiftMonth(monthKey(), -5));
  const q = useQuery({ queryKey: ["payroll_reports", from, to], queryFn: () => api<PayrollReport>("/payroll/reports", { query: { from, to } }) });
  const r = q.data;
  const exportPdf = () => {
    if (!r) return;
    exportTablePdf({
      title: "Payroll by month", subtitle: `${monthLabel(from)} to ${monthLabel(to)}`,
      columns: [{ header: "Month", key: "month" }, { header: "Run", key: "label" }, { header: "Status", key: "status" }, { header: "Employees", key: "employees", align: "right" }, { header: "Gross", key: "gross", align: "right" }, { header: "Deductions", key: "deductions", align: "right" }, { header: "Net", key: "net", align: "right" }],
      rows: r.by_month.map((m) => ({ month: monthLabel(m.month), label: m.label, status: m.status, employees: m.employees, gross: formatMoney(m.gross_minor), deductions: formatMoney(m.deductions_minor), net: formatMoney(m.net_minor) })),
      footer: [`Gross ${formatMoney(r.totals.gross_minor)}  |  Net ${formatMoney(r.totals.net_minor)}  |  Fines ${formatMoney(r.totals.fines_minor)}  |  Absence ${formatMoney(r.totals.absence_minor)}  |  Advances recovered ${formatMoney(r.totals.advances_recovered_minor)}`,
        "", "By department:", ...r.by_department.map((d) => `${d.department}: ${d.employees} employees, net ${formatMoney(d.net_minor)}, fines ${formatMoney(d.fines_minor)}, absence ${formatMoney(d.absence_minor)}`)],
      filename: `payroll-by-month-${from}-${to}.pdf`,
    });
  };
  const chart = (r?.by_month ?? []).map((m) => ({ month: monthLabel(m.month).slice(0, 3) + " " + m.month.slice(2, 4), gross: m.gross_minor, net: m.net_minor, deductions: m.deductions_minor }));
  return (
    <div className="mt-8">
      <h2 className="mb-3 text-base font-medium">Monthly summaries</h2>
      <FilterBar>
        <span className="text-xs text-fg-muted">From</span><MonthPicker value={from} onChange={(v) => { setFrom(v); if (v > to) setTo(v); }} />
        <span className="text-xs text-fg-muted">to</span><MonthPicker value={to} onChange={(v) => { setTo(v); if (v < from) setFrom(v); }} />
        <Button variant="danger-outline" size="sm" className="ml-auto" onClick={exportPdf} disabled={!r?.by_month.length}><FileText className="h-4 w-4" /> Monthly PDF</Button>
      </FilterBar>
      {q.isLoading || !r ? <Loading /> : (
        <>
          <Cards>
            <SummaryCard label="Gross" value={formatMoney(r.totals.gross_minor)} sub={`${r.by_month.length} runs`} tone="primary" />
            <SummaryCard label="Net paid" value={formatMoney(r.totals.net_minor)} tone="success" />
            <SummaryCard label="Fines" value={formatMoney(r.totals.fines_minor)} sub={`Absence ${formatMoney(r.totals.absence_minor)}`} tone="warning" />
            <SummaryCard label="Advances recovered" value={formatMoney(r.totals.advances_recovered_minor)} tone="info" />
          </Cards>
          <Card className="mb-4">
            <CardHeader><CardTitle>Gross and net by month</CardTitle></CardHeader>
            <BarsChart data={chart} x="month" money series={[{ key: "gross", label: "Gross", money: true }, { key: "net", label: "Net", money: true }]} className="p-4" />
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>By month</CardTitle></CardHeader>
              <Table className="rounded-none border-0">
                <THead><tr><TH>Month</TH><TH>Run</TH><TH right>Employees</TH><TH right>Gross</TH><TH right>Deductions</TH><TH right>Net</TH></tr></THead>
                <TBody>
                  {r.by_month.length ? r.by_month.map((m) => (
                    <TR key={m.label}><TD>{monthLabel(m.month)}</TD><TD><span className="inline-flex items-center gap-2">{m.label} <RunBadge status={m.status} /></span></TD><TD right>{m.employees}</TD><TD right>{formatMoney(m.gross_minor)}</TD><TD right>{formatMoney(m.deductions_minor)}</TD><TD right className="font-medium">{formatMoney(m.net_minor)}</TD></TR>
                  )) : <EmptyRow colSpan={6}>No payroll runs in this range.</EmptyRow>}
                  {r.by_month.length ? <TR className="font-medium"><TD colSpan={3}>Total</TD><TD right>{formatMoney(r.totals.gross_minor)}</TD><TD right>{formatMoney(r.totals.gross_minor - r.totals.net_minor)}</TD><TD right>{formatMoney(r.totals.net_minor)}</TD></TR> : null}
                </TBody>
              </Table>
            </Card>
            <Card>
              <CardHeader><CardTitle>By department</CardTitle></CardHeader>
              <Table className="rounded-none border-0">
                <THead><tr><TH>Department</TH><TH right>Employees</TH><TH right>Fines</TH><TH right>Absence</TH><TH right>Net</TH></tr></THead>
                <TBody>
                  {r.by_department.length ? r.by_department.map((d) => (
                    <TR key={d.department}><TD>{d.department}</TD><TD right>{d.employees}</TD><TD right>{formatMoney(d.fines_minor)}</TD><TD right>{formatMoney(d.absence_minor)}</TD><TD right className="font-medium">{formatMoney(d.net_minor)}</TD></TR>
                  )) : <EmptyRow colSpan={5}>No payslips in this range.</EmptyRow>}
                </TBody>
              </Table>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
