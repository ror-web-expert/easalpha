"use client";
// ARFAPOS Salary Advances (24 Dec 2026): Total Pending, Outstanding, Repaid This Month and Total Given (All Time);
// Search; the All, Pending, Approved, Rejected and Repaid tabs (Paid, EasAlpha's own state between approved and
// repaid, after them); Reset All, New Advance, and View, Record Repayment and Delete on each row. Request, approve
// or reject, pay (records a Salaries / Advance expense), then payroll recovers the instalment each month until the
// outstanding amount is repaid. There is no endpoint to reset, repay by hand or delete an advance yet, so those
// buttons stay disabled and say so.
import { useState } from "react";
import { CircleDollarSign, Plus, Check, X, Banknote, Eye, HandCoins, Trash2, RotateCcw } from "lucide-react";
import { api } from "@/lib/api";
import type { Advance, AdvanceStatus } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { Cards, FilterBar, PageHeader, SearchInput } from "@/components/admin/page";
import { useAction, useList, useSave } from "@/components/admin/crud";
import { AdvanceBadge, EmployeeSelect, MethodSelect, PayFromWarning, PayrollGuard } from "@/components/admin/payroll-shared";
import { noAccessFor } from "@/components/admin/no-access";
import { Button, Dialog, EmptyRow, Field, Input, KeyValue, Loading, MoneyInput, SummaryCard, Table, Tabs, TBody, TD, TH, THead, TR } from "@/components/ui";

interface Form { employee_id: string; amount_minor: number; installment_minor: number; reason: string }
type Tab = "" | AdvanceStatus;
const TABS: { value: Tab; label: string }[] = [{ value: "", label: "All" }, { value: "pending", label: "Pending" }, { value: "approved", label: "Approved" }, { value: "rejected", label: "Rejected" }, { value: "repaid", label: "Repaid" }, { value: "paid", label: "Paid" }];

export default function AdvancesPage() {
  return <PayrollGuard perms={["payroll.manage", "PAYROLL"]}><Advances /></PayrollGuard>;
}

function Advances() {
  const [status, setStatus] = useState<Tab>("");
  const [employee, setEmployee] = useState("");
  const [search, setSearch] = useState("");
  const list = useList<Advance>("advances", "/payroll/advances", { status, employee_id: employee });
  const all = useList<Advance>("advances", "/payroll/advances");
  const [form, setForm] = useState<Form | null>(null);
  const [payFor, setPayFor] = useState<Advance | null>(null);
  const [view, setView] = useState<Advance | null>(null);
  const [method, setMethod] = useState("");
  const keys = ["advances", "payroll_overview", "expenses", "accounts", "payroll_ledger_entries"];
  const create = useSave<Omit<Form, "installment_minor"> & { installment_minor: number | null }>(keys, () => "/payroll/advances", { onSuccess: () => setForm(null), success: "Advance requested" });
  const decide = useAction<{ id: string; approve: boolean }>(keys, ({ id, approve }) => api(`/payroll/advances/${id}/decide`, { method: "POST", body: { approve } }));
  const pay = useAction<{ id: string; method_code: string }>(keys, ({ id, method_code }) => api(`/payroll/advances/${id}/pay`, { method: "POST", body: { method_code } }), "Advance paid and recorded as an expense");
  const needle = search.trim().toLowerCase();
  const rows = (list.data ?? []).filter((a) => !needle || `${a.label} ${a.employee_name} ${a.reason ?? ""}`.toLowerCase().includes(needle));
  const every = all.data ?? [];
  const pending = every.filter((a) => a.status === "pending");
  const outstanding = every.filter((a) => a.status === "paid" && a.outstanding_minor > 0);
  const month = new Date().toISOString().slice(0, 7);
  // An advance carries no repaid date; the month's repaid ones are those that reached Repaid and were paid out this month or earlier and recovered on a payslip since.
  const repaidThisMonth = every.filter((a) => a.status === "repaid" && (a.paid_at ?? "").slice(0, 7) <= month);
  const given = every.filter((a) => a.status === "paid" || a.status === "repaid");
  const canSubmit = form && form.employee_id && form.amount_minor > 0 && (form.installment_minor === 0 || form.installment_minor <= form.amount_minor);
  const denied = noAccessFor(all.error);
  if (denied) return denied;
  const counts = Object.fromEntries(TABS.map((t) => [t.value, t.value ? every.filter((a) => a.status === t.value).length : every.length]));
  return (
    <>
      <PageHeader icon={CircleDollarSign} title="Salary Advances" description="Advance requests and approvals: requested, approved, paid out, then recovered from payslips in instalments until repaid." actions={<>
        <Button variant="secondary" disabled title="Resetting every advance is not available: advances are recovered through payroll and kept for the ledger"><RotateCcw className="h-4 w-4" /> Reset All</Button>
        <Button onClick={() => setForm({ employee_id: "", amount_minor: 0, installment_minor: 0, reason: "" })}><Plus className="h-4 w-4" /> New Advance</Button>
      </>} />
      <Cards>
        <SummaryCard label="Total Pending" value={pending.length} sub={`${formatMoney(pending.reduce((s, a) => s + a.amount_minor, 0))} waiting for a decision`} tone={pending.length ? "warning" : "neutral"} />
        <SummaryCard label="Outstanding" value={formatMoney(outstanding.reduce((s, a) => s + a.outstanding_minor, 0))} sub={`${outstanding.length} advances still being recovered`} tone={outstanding.length ? "danger" : "neutral"} />
        <SummaryCard label="Repaid This Month" value={repaidThisMonth.length} sub={`${formatMoney(repaidThisMonth.reduce((s, a) => s + a.amount_minor, 0))} fully recovered`} tone="success" />
        <SummaryCard label="Total Given (All Time)" value={formatMoney(given.reduce((s, a) => s + a.amount_minor, 0))} sub={`${given.length} advances paid out`} tone="primary" />
      </Cards>
      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search employee, reason or number" />
        <Tabs value={status} onChange={setStatus} items={TABS.map((t) => ({ value: t.value, label: t.label, count: counts[t.value] }))} />
        <EmployeeSelect value={employee} onChange={setEmployee} allLabel="All employees" />
      </FilterBar>
      {list.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>Employee</TH><TH right>Amount</TH><TH>Reason</TH><TH>Status</TH><TH right>Repayment</TH><TH right>Outstanding</TH><TH>Requested</TH><TH right>Actions</TH><TH>Advance</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map((a) => (
              <TR key={a.id}>
                <TD className="font-medium">{a.employee_name}</TD>
                <TD right>{formatMoney(a.amount_minor)}</TD>
                <TD className="max-w-xs truncate text-fg-secondary" title={a.reason ?? ""}>{a.reason ?? "-"}</TD>
                <TD className="whitespace-nowrap"><AdvanceBadge status={a.status} />{a.paid_at ? <div className="text-xs text-fg-muted">paid {formatDate(a.paid_at)}</div> : null}</TD>
                <TD right>{a.installment_minor ? <>{formatMoney(a.installment_minor)}<div className="text-xs font-normal text-fg-muted">a month</div></> : <span className="text-fg-muted" title="Recovered in one go from the next payslip">Full</span>}</TD>
                <TD right className={a.outstanding_minor > 0 && a.status === "paid" ? "font-medium text-danger" : ""}>{a.status === "paid" || a.status === "repaid" ? formatMoney(a.outstanding_minor) : "-"}</TD>
                <TD className="whitespace-nowrap text-fg-secondary">{formatDate(a.requested_on)}</TD>
                <TD right className="whitespace-nowrap">
                  <Button variant="ghost" size="sm" onClick={() => setView(a)}><Eye className="h-4 w-4" /> View</Button>
                  <Button variant="ghost" size="sm" disabled title="Repayments are recovered from payslips by Run Payroll; recording one by hand is not available yet"><HandCoins className="h-4 w-4" /> Record Repayment</Button>
                  <Button variant="ghost" size="sm" disabled title="An advance cannot be deleted: reject it while pending, or let payroll recover it"><Trash2 className="h-4 w-4" /> Delete</Button>
                  {a.status === "pending" ? <>
                    <Button variant="ghost" size="sm" onClick={() => decide.mutate({ id: a.id, approve: true })} disabled={decide.isPending}><Check className="h-4 w-4 text-success" /> Approve</Button>
                    <Button variant="ghost" size="sm" onClick={() => decide.mutate({ id: a.id, approve: false })} disabled={decide.isPending}><X className="h-4 w-4 text-danger" /> Reject</Button>
                  </> : null}
                  {a.status === "approved" ? <Button variant="soft" size="sm" onClick={() => setPayFor(a)}><Banknote className="h-4 w-4" /> Pay</Button> : null}
                </TD>
                <TD className="font-mono text-xs text-fg-secondary">{a.label}</TD>
              </TR>
            )) : <EmptyRow colSpan={9}>No advances{status ? ` with status ${status}` : ""}{needle ? " match the search" : ""}.</EmptyRow>}
          </TBody>
        </Table>
      )}
      <Dialog open={!!form} onClose={() => setForm(null)} title="New Advance" description="Approve it next, then pay it out. Payroll recovers the instalment from each payslip until the amount is repaid."
        footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={create.isPending} disabled={!canSubmit} onClick={() => form && create.mutate({ employee_id: form.employee_id, amount_minor: form.amount_minor, reason: form.reason, installment_minor: form.installment_minor || null })}>Request</Button></>}>
        {form ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Employee" className="sm:col-span-2"><EmployeeSelect value={form.employee_id} onChange={(id) => setForm({ ...form, employee_id: id })} className="w-full" /></Field>
            <Field label="Amount"><MoneyInput value={form.amount_minor} onChange={(m) => setForm({ ...form, amount_minor: m })} autoFocus /></Field>
            <Field label="Monthly instalment" hint="Blank recovers the whole amount from the next payslip" error={form.installment_minor > form.amount_minor && form.amount_minor > 0 ? "Cannot exceed the amount" : undefined}><MoneyInput value={form.installment_minor} onChange={(m) => setForm({ ...form, installment_minor: m })} /></Field>
            <Field label="Reason" className="sm:col-span-2"><Input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Medical, school fees, Eid" /></Field>
          </div>
        ) : null}
      </Dialog>
      <Dialog open={!!payFor} onClose={() => setPayFor(null)} title={payFor ? `Pay ${payFor.label}` : ""} description={payFor ? `${formatMoney(payFor.amount_minor)} to ${payFor.employee_name}. Recorded as a Salaries / Advance expense on the chosen account.` : undefined} size="sm"
        footer={<><Button variant="secondary" onClick={() => setPayFor(null)}>Cancel</Button><Button loading={pay.isPending} onClick={() => payFor && pay.mutate({ id: payFor.id, method_code: method }, { onSuccess: () => setPayFor(null) })}>Pay</Button></>}>
        <Field label="Paid from"><MethodSelect value={method} onChange={setMethod} /></Field>
        {payFor ? <PayFromWarning methodCode={method} amountMinor={payFor.amount_minor} /> : null}
      </Dialog>
      <Dialog open={!!view} onClose={() => setView(null)} title={view ? `${view.label}: ${view.employee_name}` : ""} size="sm" footer={<Button variant="secondary" onClick={() => setView(null)}>Close</Button>}>
        {view ? <KeyValue items={[
          { label: "Status", value: <AdvanceBadge status={view.status} /> }, { label: "Amount", value: formatMoney(view.amount_minor) }, { label: "Repayment", value: view.installment_minor ? `${formatMoney(view.installment_minor)} a month` : "Full amount from the next payslip" },
          { label: "Outstanding", value: view.status === "paid" || view.status === "repaid" ? formatMoney(view.outstanding_minor) : "-" }, { label: "Reason", value: view.reason ?? "-" }, { label: "Requested", value: formatDate(view.requested_on) },
          { label: "Paid", value: view.paid_at ? formatDateTime(view.paid_at) : "Not yet" },
        ]} /> : null}
      </Dialog>
    </>
  );
}
