"use client";
// ARFAPOS Payroll > Employees (24 Dec 2026): Total Employees, Active, Monthly Payroll and Inactive cards; the
// Employees, Salary Components and Departments tabs; Search (name, designation, CNIC) and Department; Import CSV
// (no import endpoint yet, so it stays disabled), Add Employee, Edit and Delete (archive) on each row; the table reads
// Name, Contact, Designation, Department, Base Salary, Status, Actions, then EasAlpha's components, joined date and
// fingerprint. Pay shows only with the payroll permission: staff.manage alone gets the team, departments and
// fingerprints (L2, 7 Nov 2026).
import { useState } from "react";
import Link from "next/link";
import { Contact, Plus, Pencil, UserX, FileText, Upload } from "lucide-react";
import type { EmployeeFull } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate, isoDay } from "@/lib/dates";
import { useDebounced } from "@/lib/hooks";
import { useCan } from "@/store/auth";
import { Cards, FilterBar, PageHeader, SearchInput } from "@/components/admin/page";
import { useRemove } from "@/components/admin/crud";
import { PayrollGuard, useEmployees } from "@/components/admin/payroll-shared";
import { noAccessFor } from "@/components/admin/no-access";
import { blankEmployee, ComponentsPanel, DepartmentsPanel, EmployeeDialog, type EmployeeForm, employeeToForm, FingerprintBadge, PAY_PERMS, useDepartments } from "@/components/admin/payroll-employees";
import { isWageStaff, payrollMix, payTypeLabel, rateLabel } from "@/components/admin/wages-helpers";
import { Badge, Button, Card, CardBody, ConfirmDialog, EmptyRow, Loading, Select, SummaryCard, Table, Tabs, TBody, TD, TH, THead, TR } from "@/components/ui";

type Tab = "employees" | "components" | "departments";

export default function EmployeesPage() {
  return <PayrollGuard><Employees /></PayrollGuard>;
}

function Employees() {
  const [tab, setTab] = useState<Tab>("employees");
  const [department, setDepartment] = useState("");
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const list = useEmployees({ department_id: department || undefined, q: dq || undefined });
  const all = useEmployees();
  const departments = useDepartments();
  const [form, setForm] = useState<EmployeeForm | null>(null);
  const [editing, setEditing] = useState<EmployeeFull | null>(null);
  const [archive, setArchive] = useState<EmployeeFull | null>(null);
  const remove = useRemove(["employees", "payroll_overview", "attendance_enrolled"], (id) => `/employees/${id}`, "Employee archived");
  const rows = list.data ?? [];
  const everyone = all.data ?? [];
  const today = isoDay();
  const isActive = (e: EmployeeFull) => !e.left_on || e.left_on > today;
  const mix = payrollMix(everyone.filter(isActive));
  const can = useCan();
  const pay = can(...PAY_PERMS);
  // A statement shows pay: payroll opens any; wages.pay alone opens daily and weekly staff (as GET /employees/:id/statement).
  const hasStatement = (e: EmployeeFull) => pay || (can("wages.pay") && isWageStaff(e.pay_frequency));
  const denied = noAccessFor(list.error);
  if (denied) return denied;
  const tabs: { value: Tab; label: string }[] = [{ value: "employees", label: "Employees" }, ...(pay ? [{ value: "components" as Tab, label: "Salary Components" }] : []), { value: "departments", label: "Departments" }];
  return (
    <>
      <PageHeader icon={Contact} title="Employees" description={pay ? "Everyone payroll pays: a monthly salary or a daily or weekly wage, department, components and the fingerprint that feeds attendance." : "Everyone payroll pays: department, contact and the fingerprint that feeds attendance. Salaries and wages show to the payroll permission only."} actions={<>
        <Button variant="secondary" disabled title="Importing employees from a CSV file is not available yet"><Upload className="h-4 w-4" /> Import CSV</Button>
        <Button onClick={() => { setEditing(null); setForm(blankEmployee()); }}><Plus className="h-4 w-4" /> Add Employee</Button>
      </>} />
      <Cards>
        <SummaryCard label="Total Employees" value={everyone.length} sub={`${departments.data?.length ?? 0} departments`} tone="primary" />
        <SummaryCard label="Active" value={everyone.filter(isActive).length} sub={mix.wage_count ? `${mix.wage_count} on daily or weekly wages` : "On the payroll today"} tone="success" />
        <SummaryCard label="Monthly Payroll" value={pay ? formatMoney(mix.monthly_minor) : "Payroll permission"} sub={pay ? "Monthly salaries of active staff" : "Figures show to payroll only"} tone="info" />
        <SummaryCard label="Inactive" value={everyone.filter((e) => !isActive(e)).length} sub="Left, still listed for their payslips" tone="neutral" />
      </Cards>
      <Tabs value={tab} onChange={setTab} items={tabs} className="mb-4" />
      {tab === "employees" ? (
        <>
          <FilterBar>
            <SearchInput value={q} onChange={setQ} placeholder="Search name, designation or CNIC" />
            <Select className="w-auto" value={department} onChange={(e) => setDepartment(e.target.value)} aria-label="Department"><option value="">All departments</option>{departments.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
            <span className="ml-auto text-sm text-fg-secondary">{rows.length} employees</span>
          </FilterBar>
          {list.isLoading ? <Loading /> : (
            <Table>
              <THead><tr><TH>Name</TH><TH>Contact</TH><TH>Designation</TH><TH>Department</TH><TH right>Base Salary</TH><TH>Status</TH><TH right>Actions</TH>{pay ? <TH>Components</TH> : null}<TH>Joined</TH><TH>Fingerprint</TH></tr></THead>
              <TBody>
                {rows.length ? rows.map((e) => (
                  <TR key={e.id}>
                    <TD><Link href={`/admin/payroll/employees/${e.id}`} className="font-medium text-primary">{e.name}</Link></TD>
                    <TD className="text-fg-secondary">{e.phone ?? e.cnic ?? "-"}</TD>
                    <TD>{e.designation ?? <span className="text-fg-muted">-</span>}</TD>
                    <TD>{e.department ?? <span className="text-fg-muted">-</span>}</TD>
                    <TD right className="whitespace-nowrap">{pay ? rateLabel(e.base_salary_minor, e.pay_frequency) : null}<div className={pay ? "text-xs font-normal text-fg-muted" : "text-fg-secondary"}>{payTypeLabel(e.pay_frequency)}{isWageStaff(e.pay_frequency) ? <> · <Link href="/admin/payroll/wages" className="text-primary">Pay Wages</Link></> : null}</div></TD>
                    <TD>{isActive(e) ? <Badge variant="success">Active</Badge> : <Badge>Inactive</Badge>}{e.left_on ? <div className="text-xs text-danger">left {formatDate(e.left_on)}</div> : null}</TD>
                    <TD right className="whitespace-nowrap">
                      <Button variant="ghost" size="icon-sm" title="Edit" aria-label="Edit" onClick={() => { setEditing(e); setForm(employeeToForm(e)); }}><Pencil className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon-sm" title="Delete" aria-label="Delete" onClick={() => setArchive(e)}><UserX className="h-4 w-4 text-danger" /></Button>
                      {hasStatement(e) ? <Link href={`/admin/payroll/statement?employee_id=${e.id}`} title="Statement" aria-label={`Statement for ${e.name}`} className="inline-grid h-8 w-8 place-items-center rounded-full text-fg-secondary hover:bg-fg/8"><FileText className="h-4 w-4" /></Link> : null}
                    </TD>
                    {pay ? <TD>{e.components?.length ? <span className="flex flex-wrap gap-1">{e.components.map((c) => <Badge key={c.id ?? c.salary_component_id} variant={c.kind === "deduction" ? "warning" : "neutral"}>{c.name}{c.percent != null ? ` ${c.percent}%` : c.amount_minor != null ? ` ${formatMoney(c.amount_minor)}` : ""}</Badge>)}</span> : <span className="text-fg-muted">-</span>}</TD> : null}
                    <TD className="text-fg-secondary">{e.joined_on ? formatDate(e.joined_on) : "-"}</TD>
                    <TD><FingerprintBadge employee={e} /></TD>
                  </TR>
                )) : <EmptyRow colSpan={pay ? 10 : 9}>{dq || department ? "No employees match." : "No employees yet. Add the first one."}</EmptyRow>}
              </TBody>
            </Table>
          )}
        </>
      ) : null}
      {tab === "components" && pay ? <Card><CardBody><p className="mb-3 text-sm text-fg-secondary">Earnings (house rent, fuel, meal allowance) and deductions (EOBI, loan, uniform), fixed or a percent of base salary.</p><ComponentsPanel /></CardBody></Card> : null}
      {tab === "departments" ? <Card><CardBody><p className="mb-3 text-sm text-fg-secondary">Kitchen, Floor, Delivery, Admin. Removing one keeps its employees; they show as having no department.</p><DepartmentsPanel /></CardBody></Card> : null}
      <EmployeeDialog form={form} onClose={() => setForm(null)} employee={editing} />
      <ConfirmDialog open={!!archive} onClose={() => setArchive(null)} onConfirm={() => archive && remove.mutate(archive.id, { onSuccess: () => setArchive(null) })} title={`Delete ${archive?.name}?`} description="They are archived: they leave today and drop out of attendance and of every payroll run generated from now on, this month's included; their past payslips stay. If they are still owed salary, edit them and set Left on instead, and delete them after that month's run is paid." confirmLabel="Delete" destructive loading={remove.isPending} />
    </>
  );
}
