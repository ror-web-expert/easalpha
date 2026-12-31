"use client";
import { useState } from "react";
import Link from "next/link";
import { CustomerDetailsDialog } from "@/components/admin/detail-views";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Users, Plus, Upload, Check, UserX, UserCheck, Trash2, Eye } from "lucide-react";
import { useCan } from "@/store/auth";
import { api } from "@/lib/api";
import type { Customer, CustomerGroup, CustomerInsights } from "@/lib/types";
import type { DuplicateGroup, ListCustomer } from "@/lib/types-people";
import { CustomerGroupsPanel } from "@/components/admin/customer-groups";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { usePagedList, useDebounced } from "@/lib/hooks";
import { useModules } from "@/lib/modules";
import { Cards, FilterBar, LoadMore, PageHeader, SearchInput, useBusinessToday } from "@/components/admin/page";
import { useAction, useList } from "@/components/admin/crud";
import { CUSTOMER_SOURCES, balanceLabel, balanceVariant, customerSourceLabel, customerStatusLabel, customerStatusVariant } from "@/components/admin/marketing-helpers";
import { DuplicateWarning, usePinRetry, KhataLimitField } from "@/components/admin/customer-accounts";
import { cleanPhone, effectiveDay, isFutureDay, khataLimitError, openingAmount } from "@/components/admin/customer-accounts-helpers";
import { Badge, Button, Checkbox, Dialog, EmptyRow, Field, Input, Loading, MoneyInput, Select, SummaryCard, Switch, Table, TBody, TD, TH, THead, TR, Tabs, Textarea } from "@/components/ui";
import { oldNameText } from "@/lib/pos-customers";

// ARFAPOS Customers (24 Dec 2026): card Total customers; tabs Customers, Groups, Duplicates; search over khata no, name, phone,
// email and company; All / Active / Pending approval / Deactivated and a Source filter; Delete All (not offered, see the
// button's title), Import CSV and Add Customer; the spec's nine columns with EasAlpha's Group, Orders, Spent and Last order kept.
// SPEC "Customers are ledger accounts": Khata No., balance reading Settled or To Receive, source, and the lifecycle
// Active / Pending approval / Deactivated so online sign-ups can be held for approval.
// Hostels, canteens and offices: room, roll or ID number and a guardian who can get the account messages too. With
// customer accounts on, a new customer can start with the balance carried over from the paper register (needs
// khata.adjust or a manager PIN). Possible duplicates show while the name, phone, roll or guardian phone is typed.

interface Form {
  name: string; phone: string; email: string; company: string; group_id: string; credit_limit_minor: number | null; whatsapp_opt_in: boolean; notes: string;
  room: string; member_no: string; guardian_name: string; guardian_phone: string; notify_guardian: boolean;
  opening_minor: number; opening_advance: boolean; opening_reason: string; opening_on: string;
}
const blank = (): Form => ({
  // A new customer may buy on account with no limit, the same as one added at the till; the owner can set a limit or turn it off.
  name: "", phone: "+92", email: "", company: "", group_id: "", credit_limit_minor: null, whatsapp_opt_in: true, notes: "",
  room: "", member_no: "", guardian_name: "", guardian_phone: "", notify_guardian: false,
  // opening_on blank means today: the date field shows the branch's business day, and only a past day is sent.
  opening_minor: 0, opening_advance: false, opening_reason: "Old balance from register", opening_on: "",
});
type StatusTab = "" | "active" | "pending_approval" | "deactivated";

export default function CustomersPage() {
  const khata = useModules().customer_accounts;
  const today = useBusinessToday();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const dq = useDebounced(q);
  const [group, setGroup] = useState("");
  const [status, setStatus] = useState<StatusTab>("");
  const [source, setSource] = useState("");
  const [tab, setTab] = useState<"customers" | "groups" | "duplicates">("customers");
  const [withBalance, setWithBalance] = useState(false);
  const groups = useList<CustomerGroup>("customer_groups", "/customer_groups");
  const list = usePagedList<ListCustomer>(["customers"], "/customers", { q: dq, group_id: group, status, source, with_balance: khata && withBalance ? "true" : "" }, { enabled: tab === "customers" });
  // ARFAPOS Duplicates tab: customers whose names match once spaces, case and dots are ignored, or who share a guardian phone.
  const duplicates = useList<DuplicateGroup>("customer_duplicate_groups", "/customers/duplicate_groups", {}, tab === "duplicates");
  const summary = useQuery({ queryKey: ["ledger_summary"], queryFn: () => api<{ total_advances_minor: number; net_receivable_minor: number; customers_in_advance: number; total_outstanding_minor: number; customers_with_due: number; credit_customers: number; total_customers: number; collected_this_month_minor: number }>("/customers/ledger_summary"), enabled: khata });
  // Status counts for the tabs come from the insights totals (one cheap call; rows are capped at 1).
  // GET /customers/insights needs customers.manage; someone who may only look (an accountant) gets the list without the
  // counts, not a failed call (QA of 6 Nov 2026, P5).
  const canCount = useCan()("customers.manage");
  const counts = useQuery({ queryKey: ["customer_status_counts"], queryFn: () => api<CustomerInsights>("/customers/insights", { query: { limit: 1 } }), select: (r) => r.totals.by_status, enabled: canCount });
  const [form, setForm] = useState<Form | null>(null);
  const { submit, busy, dialog } = usePinRetry();
  const approve = useAction<string>(["customers", "customer_status_counts"], (id) => api(`/customers/${id}/approve`, { method: "POST" }), "Customer approved");
  const setCustomerStatus = useAction<{ id: string; status: string }>(["customers", "customer_status_counts"], ({ id, status: s }) => api(`/customers/${id}`, { method: "PATCH", body: { status: s } }), "Customer updated");
  const [busyRow, setBusyRow] = useState<string | null>(null);
  const s = summary.data;
  const by = counts.data ?? {};
  const total = Object.values(by).reduce((a, b) => a + b, 0);
  const opening = form && khata ? openingAmount(form.opening_minor, form.opening_advance) : 0;
  const openingFuture = !!form && khata && form.opening_minor > 0 && isFutureDay(form.opening_on, today);
  const limitError = !!form && khata && !!khataLimitError(form.credit_limit_minor);
  const save = async () => {
    if (!form) return;
    const body = {
      name: form.name.trim(), phone: cleanPhone(form.phone), email: form.email.trim() || null, company: form.company, group_id: form.group_id || null,
      credit_limit_minor: form.credit_limit_minor, whatsapp_opt_in: form.whatsapp_opt_in, notes: form.notes,
      room: form.room.trim() || null, member_no: form.member_no.trim() || null, guardian_name: form.guardian_name.trim() || null, guardian_phone: cleanPhone(form.guardian_phone), notify_guardian: form.notify_guardian,
      ...(opening ? { opening_balance_minor: opening, opening_reason: form.opening_reason.trim() || "Old balance from register", opening_on: effectiveDay(form.opening_on, today) } : {}),
    };
    const out = await submit((pin) => api<Customer>("/customers", { method: "POST", body: { ...body, approver_pin: pin } }),
      { label: opening ? `Old balance ${formatMoney(Math.abs(opening))}${opening < 0 ? " in advance" : ""} for ${body.name}` : `Add customer ${body.name}`, success: "Customer added", failure: "Could not save the customer" });
    if (!out) return;
    ["customers", "ledger_summary", "customer_status_counts", "customer_search", "customer_bills"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    setForm(null);
  };
  const cols = 13;
  const groupName = (id: string | null) => groups.data?.find((g) => g.id === id)?.name ?? "-";
  return (
    <>
      <PageHeader icon={Users} title="Customers" description={khata ? "Ledger accounts with a Khata No. and a balance that reads Settled or To Receive. Online sign-ups wait as Pending approval." : "Everyone who orders: contact details, groups, room or roll number and order history. Online sign-ups wait as Pending approval."} actions={<>
        <span title="Deleting every customer at once is not offered: customers carry orders and ledger entries, so each one is deactivated on its own row." className="inline-flex"><Button variant="secondary" disabled aria-disabled="true"><Trash2 className="h-4 w-4" /> Delete All</Button></span>
        <Link href="/admin/customers/import"><Button variant="secondary"><Upload className="h-4 w-4" /> Import CSV</Button></Link>
        <Button onClick={() => setForm(blank())}><Plus className="h-4 w-4" /> Add Customer</Button>
      </>} />
      {khata ? (
        <Cards>
          <SummaryCard label="Total customers" value={s?.total_customers ?? 0} sub={`${s?.credit_customers ?? 0} on credit`} />
          <SummaryCard label="To receive" value={formatMoney(s?.total_outstanding_minor)} sub={`${s?.customers_with_due ?? 0} customers owe`} tone="warning" />
          <SummaryCard label="Held in advance" value={formatMoney(s?.total_advances_minor)} sub={`${s?.customers_in_advance ?? 0} customers paid ahead`} />
          <SummaryCard label="Net receivable" value={formatMoney(s?.net_receivable_minor)} sub="To receive, less advances" />
          <SummaryCard label="Collected this month" value={formatMoney(s?.collected_this_month_minor)} tone="success" />
          <Link href="/admin/customers/ar-aging"><SummaryCard label="Customer AR Aging" value="Open" sub="Who owes for how long" tone="neutral" className="h-full hover:border-primary" /></Link>
        </Cards>
      ) : (
        <Cards>
          <SummaryCard label="Total customers" value={counts.data ? total : 0} sub={`${by.active ?? 0} active`} />
          <SummaryCard label="Pending approval" value={by.pending_approval ?? 0} sub="Online sign-ups to check" tone="warning" />
        </Cards>
      )}
      <Tabs value={tab} onChange={setTab} className="mb-4" size="lg" items={[{ value: "customers", label: "Customers" }, { value: "groups", label: "Groups", count: groups.data?.length }, { value: "duplicates", label: "Duplicates", count: tab === "duplicates" ? duplicates.data?.length : undefined }]} />
      {tab === "groups" ? <CustomerGroupsPanel embedded /> : tab === "duplicates" ? (
        duplicates.isLoading ? <Loading /> : (
          <Table>
            <THead><tr><TH>Reason</TH><TH>Khata No.</TH><TH>Customer</TH><TH>Phone / Email</TH><TH>Guardian phone</TH><TH right>Balance</TH><TH>Status</TH><TH>Added</TH><TH right>Actions</TH></tr></THead>
            <TBody>
              {duplicates.data?.length ? duplicates.data.flatMap((g) => g.customers.map((c, i) => (
                <TR key={`${g.reason}-${g.value}-${c.id}`} className={i === 0 ? "border-t-2 border-border-strong" : undefined}>
                  <TD>{i === 0 ? <><Badge variant="warning">{g.reason}</Badge><span className="ml-2 text-xs text-fg-muted">{g.value} · {g.customers.length} accounts</span></> : null}</TD>
                  <TD className="font-mono text-xs text-fg-secondary">{c.khata_no ?? "-"}</TD>
                  <TD><button type="button" className="font-medium text-primary hover:underline" onClick={() => setOpenId(c.id)}>{c.name}</button></TD>
                  <TD className="text-fg-secondary">{c.phone ?? "-"}{c.email ? <span className="block text-xs">{c.email}</span> : null}</TD>
                  <TD className="text-fg-secondary">{c.guardian_phone ?? "-"}</TD>
                  <TD right>{formatMoney(c.balance_minor)}</TD>
                  <TD><Badge variant={customerStatusVariant(c.status)}>{customerStatusLabel(c.status)}</Badge></TD>
                  <TD className="text-fg-secondary">{formatDate(c.created_at)}</TD>
                  <TD right>{c.status !== "deactivated" ? <Button size="sm" variant="ghost" loading={setCustomerStatus.isPending && busyRow === c.id} onClick={() => { setBusyRow(c.id); setCustomerStatus.mutate({ id: c.id, status: "deactivated" }, { onSettled: () => { setBusyRow(null); duplicates.refetch(); } }); }}><UserX className="h-4 w-4" /> Deactivate</Button> : null}</TD>
                </TR>
              ))) : <EmptyRow colSpan={9}>No possible duplicates: no two active customers share a name or a guardian phone.</EmptyRow>}
            </TBody>
          </Table>
        )
      ) : (
        <>
          <FilterBar>
            <SearchInput value={q} onChange={setQ} placeholder="khata no, name, phone, email, company" />
            <Tabs value={status} onChange={setStatus} items={[
              { value: "", label: "All", count: counts.data ? total : undefined },
              { value: "active", label: "Active", count: by.active ?? 0 },
              { value: "pending_approval", label: "Pending approval", count: by.pending_approval ?? 0 },
              { value: "deactivated", label: "Deactivated", count: by.deactivated ?? 0 },
            ]} />
            <Select className="w-auto" value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source"><option value="">All sources</option>{CUSTOMER_SOURCES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
            <Select className="w-auto" value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Group"><option value="">All groups</option>{groups.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select>
            {khata ? <Checkbox label="With balance" checked={withBalance} onChange={(e) => setWithBalance(e.target.checked)} /> : null}
          </FilterBar>
          {list.isLoading ? <Loading /> : (
            <Table stickyLast>
              <THead><tr><TH>Khata No.</TH><TH>Customer</TH><TH>Phone / Email</TH><TH>Address</TH><TH>Source</TH><TH right>Balance</TH><TH right>Credit Limit</TH><TH>Status</TH><TH>Group</TH><TH right>Orders</TH><TH right>Spent</TH><TH>Last order</TH><TH right>Actions</TH></tr></THead>
              <TBody>
                {list.rows.length ? list.rows.map((c) => (
                  <TR key={c.id}>
                    <TD className="font-mono text-xs text-fg-secondary">{c.khata_no ?? "-"}</TD>
                    <TD className="whitespace-nowrap">
                      <button type="button" className="font-medium text-primary hover:underline" onClick={() => setOpenId(c.id)}>{c.name}</button>{c.is_walk_in ? <Badge className="ml-2">walk-in</Badge> : null}
                      {oldNameText(c) ? <span className="block text-xs text-fg-muted">{oldNameText(c)}</span> : null}
                      {c.member_no ? <span className="ml-2 text-xs text-fg-muted">Roll {c.member_no}</span> : null}
                      {c.room ? <span className="ml-2 text-xs text-fg-muted">Room {c.room}</span> : null}
                      {c.company ? <span className="block text-xs text-fg-muted">{c.company}</span> : null}
                    </TD>
                    <TD className="text-fg-secondary">{c.phone ?? "-"}{c.email ? <span className="block text-xs">{c.email}</span> : null}</TD>
                    <TD className="max-w-56 truncate text-fg-secondary" title={c.address ?? undefined}>{c.address ?? "-"}</TD>
                    <TD className="text-fg-secondary">{customerSourceLabel(c.source)}</TD>
                    <TD right>{khata || c.balance_minor ? <><span className={c.balance_minor > 0 ? "font-medium text-danger" : "text-fg-secondary"}>{c.balance_minor ? formatMoney(Math.abs(c.balance_minor)) : ""}</span> <Badge variant={balanceVariant(c.balance_minor)}>{balanceLabel(c.balance_minor)}</Badge></> : <span className="text-fg-muted">-</span>}</TD>
                    <TD right className="text-fg-secondary">{c.is_walk_in ? "-" : c.credit_limit_minor == null ? "No limit" : c.credit_limit_minor === 0 ? "Not allowed" : formatMoney(c.credit_limit_minor)}</TD>
                    <TD><Badge variant={customerStatusVariant(c.status)}>{customerStatusLabel(c.status)}</Badge></TD>
                    <TD className="text-fg-secondary">{groupName(c.group_id)}</TD>
                    <TD right>{c.orders_count}</TD>
                    <TD right>{formatMoney(c.net_spent_minor)}</TD>
                    <TD className="whitespace-nowrap text-fg-secondary" title={c.last_order_at ? formatDateTime(c.last_order_at) : undefined}>{c.last_order_at ? formatDate(c.last_order_at) : "-"}</TD>
                    <TD right className="whitespace-nowrap">
                      <Button size="sm" variant="ghost" onClick={() => setOpenId(c.id)}><Eye className="h-4 w-4" /> View</Button>
                      {c.is_walk_in ? null : c.status === "pending_approval" ? (
                        <Button size="sm" variant="soft" loading={approve.isPending && busyRow === c.id} onClick={() => { setBusyRow(c.id); approve.mutate(c.id, { onSettled: () => setBusyRow(null) }); }}><Check className="h-4 w-4" /> Approve</Button>
                      ) : c.status === "deactivated" ? (
                        <Button size="sm" variant="secondary" loading={setCustomerStatus.isPending && busyRow === c.id} onClick={() => { setBusyRow(c.id); setCustomerStatus.mutate({ id: c.id, status: "active" }, { onSettled: () => setBusyRow(null) }); }}><UserCheck className="h-4 w-4" /> Reactivate</Button>
                      ) : (
                        <Button size="sm" variant="ghost" loading={setCustomerStatus.isPending && busyRow === c.id} onClick={() => { setBusyRow(c.id); setCustomerStatus.mutate({ id: c.id, status: "deactivated" }, { onSettled: () => setBusyRow(null) }); }}><UserX className="h-4 w-4" /> Deactivate</Button>
                      )}
                    </TD>
                  </TR>
                )) : <EmptyRow colSpan={cols}>{status === "pending_approval" ? "No sign-ups waiting for approval." : "No customers yet. Add one or import a CSV."}</EmptyRow>}
              </TBody>
            </Table>
          )}
          <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
        </>
      )}
      <Dialog open={!!form} onClose={() => setForm(null)} title="New customer" size="lg"
        footer={<>
          {form ? <DuplicateWarning fields={form} showBalance={khata} /> : null}
          <Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button>
          <Button loading={busy} disabled={!form?.name.trim() || openingFuture || limitError} onClick={save}>Save</Button>
        </>}>
        {form ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
            <Field label="Phone"><Input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="Room / unit"><Input value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} placeholder="B-12" /></Field>
            <Field label="Roll / Employee no."><Input value={form.member_no} onChange={(e) => setForm({ ...form, member_no: e.target.value })} placeholder="2024-CS-17" /></Field>
            <Field label="Guardian name"><Input value={form.guardian_name} onChange={(e) => setForm({ ...form, guardian_name: e.target.value })} /></Field>
            <Field label="Guardian phone"><Input type="tel" value={form.guardian_phone} onChange={(e) => setForm({ ...form, guardian_phone: e.target.value })} placeholder="03001234567" /></Field>
            <div className="sm:col-span-2"><Switch checked={form.notify_guardian} onChange={(v) => setForm({ ...form, notify_guardian: v })} label="Send account messages to the guardian too" /></div>
            <Field label="Email"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Company"><Input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} /></Field>
            <Field label="Group"><Select value={form.group_id} onChange={(e) => setForm({ ...form, group_id: e.target.value })}><option value="">None</option>{groups.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select></Field>
            {khata ? <KhataLimitField className="sm:col-span-2" value={form.credit_limit_minor} onChange={(v) => setForm({ ...form, credit_limit_minor: v })} /> : null}
            {khata ? (
              <div className="rounded-xl border px-4 py-3 sm:col-span-2">
                <div className="mb-2 text-sm font-semibold text-heading">Old balance (from register)</div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Amount" hint="What they already owed before EasAlpha, from the paper register. Leave blank if none."><MoneyInput value={form.opening_minor} min={0} onChange={(v) => setForm({ ...form, opening_minor: Math.abs(v) })} /></Field>
                  <Field label="This amount is">
                    <Select value={form.opening_advance ? "advance" : "owes"} onChange={(e) => setForm({ ...form, opening_advance: e.target.value === "advance" })}>
                      <option value="owes">They owe you this</option>
                      <option value="advance">They paid you this in advance</option>
                    </Select>
                  </Field>
                  {form.opening_minor > 0 ? (
                    <>
                      <Field label="Reason"><Input value={form.opening_reason} onChange={(e) => setForm({ ...form, opening_reason: e.target.value })} /></Field>
                      <Field label="Date" error={openingFuture ? "The date cannot be in the future" : undefined}><Input type="date" value={form.opening_on || today} max={today} onChange={(e) => setForm({ ...form, opening_on: e.target.value })} /></Field>
                    </>
                  ) : null}
                </div>
                {form.opening_minor > 0 ? <p className="mt-2 text-xs text-fg-muted">Needs the Adjust balances permission or a manager PIN.</p> : null}
              </div>
            ) : null}
            <Field label="Notes" className="sm:col-span-2"><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
            <Checkbox label="WhatsApp opt-in" checked={form.whatsapp_opt_in} onChange={(e) => setForm({ ...form, whatsapp_opt_in: e.target.checked })} />
          </div>
        ) : null}
      </Dialog>
      {dialog}
      <CustomerDetailsDialog customerId={openId} onClose={() => setOpenId(null)} />
    </>
  );
}
