"use client";
// ARFAPOS Payroll Overview (24 Dec 2026): Total Employees, Pending Advances, This Month's Payroll and Outstanding
// Advances; Sync to Expenses (pays this month's generated run as salary expenses, behind the manager PIN), Run Payroll
// and Quick Links; Recent Payroll Runs, Pending Advances and Quick Links sections, then EasAlpha's departments and
// last paid run.
import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Gauge, Users, CircleDollarSign, BadgeDollarSign, HandCoins, ArrowRight, Link2, Contact, BookOpen, Wallet2, Banknote } from "lucide-react";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { Advance, PayrollOverview, PayrollRun } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { Cards, PageHeader } from "@/components/admin/page";
import { AdvanceBadge, MethodSelect, PayFromWarning, PayrollGuard, RunBadge } from "@/components/admin/payroll-shared";
import { noAccessFor } from "@/components/admin/no-access";
import { monthLabel } from "@/components/admin/payroll-helpers";
import { useApproval } from "@/components/approval";
import { toast } from "@/store/toast";
import { Button, Card, CardBody, CardHeader, CardTitle, Dialog, EmptyRow, Field, KeyValue, Loading, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

const QUICK_LINKS = [
  { href: "/admin/payroll/employees", label: "Employees", icon: Contact }, { href: "/admin/payroll/advances", label: "Advances", icon: CircleDollarSign }, { href: "/admin/payroll/run", label: "Run Payroll", icon: BadgeDollarSign },
  { href: "/admin/payroll/ledger", label: "Ledger", icon: BookOpen }, { href: "/admin/payroll/settings", label: "Settings", icon: Wallet2 },
];

export default function PayrollOverviewPage() {
  return <PayrollGuard perms={["payroll.manage", "PAYROLL"]}><Overview /></PayrollGuard>;
}

function Overview() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["payroll_overview"], queryFn: () => api<PayrollOverview>("/payroll/overview") });
  const runs = useQuery({ queryKey: ["payroll_runs"], queryFn: () => api<{ data: PayrollRun[] }>("/payroll/runs"), select: (r) => r.data });
  const pending = useQuery({ queryKey: ["advances", { status: "pending" }], queryFn: () => api<{ data: Advance[] }>("/payroll/advances", { query: { status: "pending" } }), select: (r) => r.data });
  const [links, setLinks] = useState(false);
  const [sync, setSync] = useState(false);
  const [method, setMethod] = useState("");
  const [syncing, setSyncing] = useState(false);
  const { run: approve, dialog } = useApproval();
  const o = q.data;
  const run = o?.run && o.run.status !== "paid" ? o.run : null;
  const syncToExpenses = async () => {
    if (!run) return;
    setSyncing(true);
    try {
      await approve((pin) => api(`/payroll/runs/${run.id}/pay`, { method: "POST", body: { method_code: method || "cash", approver_pin: pin } }), `Pay ${run.label} (${formatMoney(run.net_minor)}) as salary expenses`);
      toast.success("Payroll synced to Expenses", `${run.employees_count} salary expenses recorded from ${run.label}`);
      setSync(false);
      ["payroll_overview", "payroll_runs", "payroll_ledger", "payroll_reports", "expenses", "payment_accounts"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    } catch (e) { if (!(e instanceof ApiError && e.code === "approval.cancelled")) toast.error("Could not sync", errorMessage(e)); }
    finally { setSyncing(false); }
  };
  const denied = noAccessFor(q.error);
  if (denied) return denied;
  const syncTitle = !o ? undefined : !o.run ? `${monthLabel(o.month)} has not been generated yet` : o.run.status === "paid" ? `${o.run.label} is already paid` : undefined;
  return (
    <>
      <PageHeader icon={Gauge} title="Payroll overview" description="Employees, advances waiting for a decision, this month's run and the advances still being recovered." actions={<>
        <Button variant="secondary" onClick={() => setSync(true)} disabled={!run} title={syncTitle}><Banknote className="h-4 w-4" /> Sync to Expenses</Button>
        <Link href="/admin/payroll/run"><Button><BadgeDollarSign className="h-4 w-4" /> Run Payroll</Button></Link>
        <Button variant="secondary" onClick={() => setLinks(true)}><Link2 className="h-4 w-4" /> Quick Links</Button>
      </>} />
      {q.isLoading || !o ? <Loading /> : (
        <>
          <Cards>
            <SummaryCard label="Total Employees" value={o.employees} sub={`${o.departments.length} departments`} icon={Users} tone="primary" />
            <SummaryCard label="Pending Advances" value={o.pending_advances} sub={`${formatMoney(o.pending_advances_minor)} requested`} icon={CircleDollarSign} tone={o.pending_advances ? "warning" : "neutral"} />
            <SummaryCard label="This Month's Payroll" value={o.month_generated ? "Generated" : "Not generated"} sub={o.run ? <span className="inline-flex items-center gap-1">{o.run.label} <RunBadge status={o.run.status} /> {formatMoney(o.run.net_minor)}</span> : <Link href="/admin/payroll/run" className="text-primary">Generate {monthLabel(o.month)} from Run Payroll</Link>} icon={BadgeDollarSign} tone={o.month_generated ? "success" : "info"} />
            <SummaryCard label="Outstanding Advances" value={formatMoney(o.outstanding_advances_minor)} sub={`${o.outstanding_advances} approved, not fully repaid`} icon={HandCoins} tone={o.outstanding_advances ? "danger" : "neutral"} />
          </Cards>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Recent Payroll Runs</CardTitle><Link href="/admin/payroll/run" className="inline-flex items-center gap-1 text-sm text-primary">Run Payroll <ArrowRight className="h-4 w-4" /></Link></CardHeader>
              <Table className="rounded-none border-0">
                <THead><tr><TH>Run</TH><TH>Month</TH><TH>Status</TH><TH right>Employees</TH><TH right>Net</TH></tr></THead>
                <TBody>
                  {runs.data?.length ? runs.data.slice(0, 5).map((r) => <TR key={r.id}><TD className="font-medium">{r.label}</TD><TD>{monthLabel(r.month)}</TD><TD><RunBadge status={r.status} />{r.paid_at ? <div className="text-xs text-fg-muted">paid {formatDate(r.paid_at)}</div> : null}</TD><TD right>{r.employees_count}</TD><TD right>{formatMoney(r.net_minor)}</TD></TR>) : <EmptyRow colSpan={5}>{runs.isLoading ? "Loading…" : "No payroll runs yet. Generate the first month from Run Payroll."}</EmptyRow>}
                </TBody>
              </Table>
            </Card>
            <Card>
              <CardHeader><CardTitle>Pending Advances</CardTitle><Link href="/admin/payroll/advances" className="inline-flex items-center gap-1 text-sm text-primary">Advances <ArrowRight className="h-4 w-4" /></Link></CardHeader>
              <Table className="rounded-none border-0">
                <THead><tr><TH>Employee</TH><TH>Reason</TH><TH>Requested</TH><TH right>Amount</TH><TH>Status</TH></tr></THead>
                <TBody>
                  {pending.data?.length ? pending.data.slice(0, 5).map((a) => <TR key={a.id}><TD className="font-medium">{a.employee_name}</TD><TD className="max-w-xs truncate text-fg-secondary" title={a.reason ?? ""}>{a.reason ?? "-"}</TD><TD className="text-fg-secondary">{formatDate(a.requested_on)}</TD><TD right>{formatMoney(a.amount_minor)}</TD><TD><AdvanceBadge status={a.status} /></TD></TR>) : <EmptyRow colSpan={5}>{pending.isLoading ? "Loading…" : "No advances are waiting for a decision."}</EmptyRow>}
                </TBody>
              </Table>
            </Card>
          </div>
          <Card className="mt-4">
            <CardHeader><CardTitle>Quick Links</CardTitle></CardHeader>
            <CardBody className="flex flex-wrap gap-2">
              {QUICK_LINKS.map((l) => <Link key={l.href} href={l.href}><Button variant="soft" size="sm"><l.icon className="h-4 w-4" /> {l.label}</Button></Link>)}
            </CardBody>
          </Card>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Departments</CardTitle><Link href="/admin/payroll/employees" className="inline-flex items-center gap-1 text-sm text-primary">Employees <ArrowRight className="h-4 w-4" /></Link></CardHeader>
              <Table className="rounded-none border-0">
                <THead><tr><TH>Department</TH><TH right>Employees</TH></tr></THead>
                <TBody>
                  {o.departments.length ? o.departments.map((d) => <TR key={d.id}><TD>{d.name}</TD><TD right>{d.employees}</TD></TR>) : <EmptyRow colSpan={2}>No departments yet. Add them from Employees.</EmptyRow>}
                </TBody>
              </Table>
            </Card>
            <Card>
              <CardHeader><CardTitle>Last paid run</CardTitle>{o.last_paid_run ? <RunBadge status={o.last_paid_run.status} /> : null}</CardHeader>
              <CardBody>
                {o.last_paid_run ? (
                  <KeyValue items={[
                    { label: "Run", value: <Link href="/admin/payroll/run" className="text-primary">{o.last_paid_run.label}</Link> }, { label: "Month", value: monthLabel(o.last_paid_run.month) }, { label: "Employees", value: o.last_paid_run.employees_count },
                    { label: "Gross", value: formatMoney(o.last_paid_run.gross_minor) }, { label: "Deductions", value: formatMoney(o.last_paid_run.deductions_minor) }, { label: "Net paid", value: formatMoney(o.last_paid_run.net_minor) },
                    { label: "Paid at", value: formatDateTime(o.last_paid_run.paid_at) },
                  ]} />
                ) : <p className="text-sm text-fg-secondary">No payroll has been paid yet. Generate a month from Run Payroll, then use Sync to Expenses to pay it.</p>}
              </CardBody>
            </Card>
          </div>
        </>
      )}
      <Dialog open={links} onClose={() => setLinks(false)} title="Quick Links" size="sm" footer={<Button variant="secondary" onClick={() => setLinks(false)}>Close</Button>}>
        <div className="grid gap-2">{QUICK_LINKS.map((l) => <Link key={l.href} href={l.href} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:bg-muted"><l.icon className="h-4 w-4 text-primary" /> {l.label}</Link>)}</div>
      </Dialog>
      <Dialog open={sync} onClose={() => setSync(false)} title={run ? `Sync ${run.label} to Expenses` : "Sync to Expenses"} description={run ? `Records one salary expense per payslip (${run.employees_count} payslips, net ${formatMoney(run.net_minor)}) on the chosen account and marks the run paid. A manager PIN is asked for.` : undefined} size="sm"
        footer={<><Button variant="secondary" onClick={() => setSync(false)}>Cancel</Button><Button onClick={syncToExpenses} loading={syncing} disabled={!run}>Pay {run ? formatMoney(run.net_minor) : ""}</Button></>}>
        <Field label="Paid from"><MethodSelect value={method} onChange={setMethod} /></Field>
        {run ? <PayFromWarning methodCode={method} amountMinor={run.net_minor} /> : null}
      </Dialog>
      {dialog}
    </>
  );
}
