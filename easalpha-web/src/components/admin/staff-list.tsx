"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { Plus, KeyRound, UserCheck, ShieldCheck, Download, Eye, Pencil, Trash2, LogOut } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { StaffDetailsDialog } from "@/components/admin/detail-views";
import { OrderTakerDailyReport } from "@/components/admin/order-taker-daily";
import { api } from "@/lib/api";
import type { Branch, CashierRole, Membership, Role, StaffInvitation, StaffType } from "@/lib/types";
import type { CashierSessionsResponse } from "@/lib/types-people";
import { daysAgo, formatDate, formatDateTime } from "@/lib/dates";
import { downloadCsv } from "@/lib/csv";
import { Cards, FilterBar, PageHeader, SearchInput, useBusinessToday } from "@/components/admin/page";
import { useAction, useList } from "@/components/admin/crud";
import { toast } from "@/store/toast";
import { useAuthStore, useCan } from "@/store/auth";
import { addOutcome, type AddResult } from "./staff-helpers";
import { WaitingInvitations } from "./staff-invitations";
import { Badge, Button, Checkbox, ConfirmDialog, Dialog, EmptyRow, Field, Input, Loading, Select, SummaryCard, Table, TBody, TD, TH, THead, TR, Tabs } from "@/components/ui";

// ARFAPOS Staff (24 Dec 2026): Cashiers Management (cards Total Cashiers | Active | Sessions; Cashier Info | Contact Details |
// Role | Sessions | Created | Access | Actions), Order Takers (cards Total | Active | Inactive; tabs Management, Daily Report;
// Name | Phone | Email | Status | Last Login | Access | Actions) and Admin Staff (cards Total Staff | Active | Inactive; tabs
// Staff Members, Manage Access; Name | Email | PHONE | Status | Last Login | ACCESS | ACTIONS). Buttons as the spec lists them:
// Export CSV, Add, Manage Access, then View | Edit | Delete per row (Sign out of all devices for admin staff), with EasAlpha's
// role selects, cashier role, PIN and reactivate kept inside Actions. "Delete" deactivates: a member on past orders is kept.
// SPEC "Staff populations": Admin Staff, Cashiers and Order Takers are separate screens over the same membership
// record, split by staff_type. Cashiers also carry a cashier role (Cashier, Supervisor, Kitchen Display).
export const CASHIER_ROLES: { value: CashierRole; label: string }[] = [
  { value: "cashier", label: "Cashier" },
  { value: "supervisor", label: "Supervisor" },
  { value: "kitchen_display", label: "Kitchen Display" },
];
export const cashierRoleLabel = (v: CashierRole | null | undefined) => CASHIER_ROLES.find((r) => r.value === v)?.label ?? "-";

/** The system role a new member of each population starts with. */
export const DEFAULT_ROLE_KEY: Record<StaffType, string> = { admin: "manager", cashier: "cashier", order_taker: "waiter", rider: "rider" };

const SINGULAR: Record<StaffType, string> = { admin: "admin staff member", cashier: "cashier", order_taker: "order taker", rider: "rider" };
const ADD_LABEL: Record<StaffType, string> = { admin: "Add Staff", cashier: "Add Cashier", order_taker: "Add Order Taker", rider: "Add Rider" };
const TOTAL_LABEL: Record<StaffType, string> = { admin: "Total Staff", cashier: "Total Cashiers", order_taker: "Total", rider: "Total" };

/** Whether a role opens the admin panel. Admin staff on a role without it were "added" and could never sign in (S16). */
export function roleOpensAdmin(role: Pick<Role, "system_key" | "permissions"> | null | undefined): boolean {
  return !!role && (role.system_key === "owner" || role.permissions.some((p) => p.code === "app.admin"));
}

/** Name, phone or email contains the search, case ignored. */
export function matchesStaffSearch(m: Membership, q: string): boolean {
  const n = q.trim().toLowerCase();
  return !n || [m.user?.name, m.user?.phone, m.user?.email].some((v) => v != null && v.toLowerCase().includes(n));
}

interface Form { name: string; phone: string; email: string; password: string; role_id: string; pin: string; all_branches: boolean; branch_ids: string[]; cashier_role: CashierRole }
const blank: Form = { name: "", phone: "+92", email: "", password: "", role_id: "", pin: "", all_branches: true, branch_ids: [], cashier_role: "cashier" };
type CreateBody = Omit<Form, "phone" | "email" | "password" | "pin" | "cashier_role"> & { phone: string | null; email: string | null; password: string | null; pin: string | null; staff_type: StaffType; cashier_role?: CashierRole };
interface EditForm { id: string; name: string; role_id: string; cashier_role: CashierRole; all_branches: boolean; branch_ids: string[]; ownLogin: boolean }

export function StaffList({ staffType, title, description, icon }: { staffType: StaffType; title: string; description: string; icon: LucideIcon }) {
  const isCashier = staffType === "cashier"; const isTaker = staffType === "order_taker"; const isAdmin = staffType === "admin";
  // Without staff.manage the list is for looking only: GET /staff answers names and roles, and every change is refused
  // (QA of 6 Nov 2026, P6: accountants got role dropdowns, PIN and Deactivate that failed on save).
  const canManage = useCan()("staff.manage");
  const today = useBusinessToday();
  const [status, setStatus] = useState("");
  const [cashierRole, setCashierRole] = useState("");
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"members" | "daily" | "access">("members");
  const list = useList<Membership>("staff", "/staff", { staff_type: staffType, status, cashier_role: isCashier ? cashierRole : undefined });
  const all = useList<Membership>("staff", "/staff", { staff_type: staffType }); // the cards count the whole population, whatever the filters
  // Sessions (cashiers): till shifts of the last 30 days, per cashier and in all.
  const sessions = useQuery({ queryKey: ["cashier_sessions", "staff-list", today], queryFn: () => api<CashierSessionsResponse>("/staff/cashier_sessions", { query: { from: daysAgo(29), to: today, limit: 200 } }), enabled: isCashier && canManage });
  const sessionsBy = useMemo(() => { const out: Record<string, number> = {}; for (const s of (Array.isArray(sessions.data?.data) ? sessions.data.data : [])) out[s.cashier_membership_id] = (out[s.cashier_membership_id] ?? 0) + 1; return out; }, [sessions.data]);
  const roles = useList<Role>("roles", "/roles", {}, canManage);
  const branches = useList<Branch & { allowed?: boolean }>("branches", "/branches", {}, canManage);
  // A member limited to some branches gives only those: the API refuses All branches and any branch that is not theirs
  // (403 staff.branch_not_yours, 29 Dec 2026 check). The dialogs offer what will be accepted; an owner places anyone.
  const isOwner = useAuthStore((s) => s.session?.membership?.role?.system_key === "owner");
  const limited = !isOwner && (branches.data ?? []).some((b) => b.allowed === false);
  const invitations = useList<StaffInvitation>("staff_invitations", "/staff/invitations", {}, canManage);
  const waiting = (invitations.data ?? []).filter((i) => i.staff_type === staffType);
  const [form, setForm] = useState<Form | null>(null);
  const [edit, setEdit] = useState<EditForm | null>(null);
  const [pinFor, setPinFor] = useState<Membership | null>(null);
  const [pin, setPin] = useState("");
  const [deact, setDeact] = useState<Membership | null>(null);
  const [signOut, setSignOut] = useState<Membership | null>(null);
  const [view, setView] = useState<Membership | null>(null);
  const create = useAction<CreateBody, AddResult>(["staff", "staff_invitations", "riders"], (body) => api<AddResult>("/staff", { method: "POST", body }));
  const update = useAction<Omit<EditForm, "ownLogin">>(["staff", "riders"], ({ id, ...body }) => api(`/staff/${id}`, { method: "PATCH", body: { ...body, name: body.name || undefined, cashier_role: isCashier ? body.cashier_role : undefined } }), "Saved");
  const setPinM = useAction<{ id: string; pin: string }>(["staff"], ({ id, pin }) => api(`/staff/${id}/set_pin`, { method: "POST", body: { pin } }), "PIN updated");
  const deactM = useAction<string>(["staff"], (id) => api(`/staff/${id}/deactivate`, { method: "POST" }), "Deactivated");
  const reactM = useAction<string>(["staff"], (id) => api(`/staff/${id}/reactivate`, { method: "POST" }), "Reactivated");
  const revokeAll = useAction<string, { revoked: number }>(["staff_sessions"], (id) => api(`/staff/${id}/revoke_sessions`, { method: "POST" }));
  const roleM = useAction<{ id: string; role_id: string }>(["staff", "riders"], ({ id, role_id }) => api(`/staff/${id}`, { method: "PATCH", body: { role_id } }), "Role changed"); // the Rider role brings a rider profile
  const cashierRoleM = useAction<{ id: string; cashier_role: CashierRole }>(["staff"], ({ id, cashier_role }) => api(`/staff/${id}`, { method: "PATCH", body: { cashier_role } }), "Cashier role changed");
  const openAdd = () => {
    const def = roles.data?.find((r) => r.system_key === DEFAULT_ROLE_KEY[staffType]) ?? roles.data?.find((r) => r.system_key !== "owner");
    setForm({ ...blank, role_id: def?.id ?? "" });
  };
  const addAll = !!form?.all_branches && !limited;
  // What the member being edited has now: a limited manager may leave it or take from it, not add to it.
  const editing = edit ? (list.data ?? all.data ?? []).find((m) => m.id === edit.id) : undefined;
  const submit = () => {
    if (!form) return;
    const body: CreateBody = {
      name: form.name, role_id: form.role_id, all_branches: addAll, branch_ids: form.branch_ids, staff_type: staffType,
      phone: form.phone.length > 4 ? form.phone : null, email: form.email || null, password: form.password || null, pin: form.pin || null,
    };
    if (isCashier) body.cashier_role = form.cashier_role;
    create.mutate(body, {
      onSuccess: (r) => {
        setForm(null);
        const o = addOutcome(r, SINGULAR[staffType]);
        if (o.tone === "info") toast.info(o.title, o.body); else toast.success(o.title, o.body);
      },
    });
  };
  const rows = (list.data ?? []).filter((m) => matchesStaffSearch(m, q));
  const population = all.data ?? [];
  const active = population.filter((m) => m.status === "active").length;
  const noAdmin = staffType === "admin" && !!form?.role_id && !!roles.data && !roleOpensAdmin(roles.data.find((r) => r.id === form.role_id));
  const accessBadge = (m: Membership) => (m.role.system_key === "owner" ? <Badge variant="primary">Owner</Badge> : <Badge variant={m.permissions_mode === "custom" ? "info" : "neutral"}>{m.permissions_mode === "custom" ? "Custom" : "Role"}</Badge>);
  const statusBadge = (m: Membership) => <><Badge variant={m.status === "active" ? "success" : "neutral"}>{m.status === "active" ? "Active" : "Inactive"}</Badge>{m.all_branches ? null : <span className="ml-1 text-xs text-fg-muted">{m.branch_ids.length} branch</span>}</>;
  const csv = () => downloadCsv(`${staffType}-staff`, [{ header: "Name", key: "n" }, { header: "Phone", key: "p" }, { header: "Email", key: "e" }, { header: "Role", key: "r" }, ...(isCashier ? [{ header: "Cashier role", key: "c" }, { header: "Sessions (30 days)", key: "s" }] : []), { header: "Status", key: "st" }, { header: "Access", key: "a" }, { header: "Created", key: "cr" }, { header: "Last login", key: "l" }],
    rows.map((m) => ({ n: m.user?.name ?? "", p: m.user?.phone ?? "", e: m.user?.email ?? "", r: m.role.name, c: cashierRoleLabel(m.cashier_role), s: sessionsBy[m.id] ?? 0, st: m.status, a: m.role.system_key === "owner" ? "Owner" : m.permissions_mode === "custom" ? "Custom" : "Role", cr: m.created_at ? formatDate(m.created_at) : "", l: m.user?.last_login_at ? formatDateTime(m.user.last_login_at) : "" })));
  const roleSelect = (m: Membership) => (
    <Select className="h-8 w-auto text-xs" value={m.role.id} disabled={m.role.system_key === "owner" || m.status !== "active"} onChange={(e) => roleM.mutate({ id: m.id, role_id: e.target.value })} aria-label={`Role for ${m.user?.name ?? "member"}`}>
      {roles.data?.filter((r) => r.system_key !== "owner" || r.id === m.role.id).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
    </Select>
  );
  const actions = (m: Membership) => (
    <TD right className="whitespace-nowrap">
      <Button variant="ghost" size="sm" onClick={() => setView(m)}><Eye className="h-4 w-4" /> View</Button>
      <Button variant="ghost" size="sm" onClick={() => setEdit({ id: m.id, name: m.user?.name ?? "", role_id: m.role.id, cashier_role: m.cashier_role ?? "cashier", all_branches: m.all_branches, branch_ids: m.branch_ids, ownLogin: !(m.user?.phone_verified || m.user?.email_verified) })}><Pencil className="h-4 w-4" /> Edit</Button>
      {isAdmin ? <Button variant="ghost" size="sm" title="Sign out of all devices" onClick={() => setSignOut(m)}><LogOut className="h-4 w-4" /> Sign out of all devices</Button> : null}
      {m.status === "active" ? <Button variant="ghost" size="sm" title="Delete (deactivates; past orders stay)" onClick={() => setDeact(m)} disabled={m.role.system_key === "owner"}><Trash2 className="h-4 w-4 text-danger" /> Delete</Button> : <Button variant="ghost" size="sm" title="Reactivate" onClick={() => reactM.mutate(m.id)}><UserCheck className="h-4 w-4 text-success" /> Reactivate</Button>}
      <Link href={`/admin/staff/${m.id}/access`} className="inline-flex"><Button variant="ghost" size="icon-sm" title="Manage access" aria-label="Manage access"><ShieldCheck className="h-4 w-4" /></Button></Link>
      <Button variant="ghost" size="icon-sm" title="Set PIN" onClick={() => { setPinFor(m); setPin(""); }} aria-label="Set PIN"><KeyRound className="h-4 w-4" /></Button>
    </TD>
  );
  const nameCell = (m: Membership) => <button type="button" className="font-medium text-primary hover:underline" onClick={() => setView(m)}>{m.user?.name}</button>;
  const pinBadge = (m: Membership) => (m.has_pin ? <Badge variant={m.pin_locked ? "danger" : "success"}>{m.pin_locked ? "PIN locked" : "PIN set"}</Badge> : <Badge variant="warning">no PIN</Badge>);
  const empty = <EmptyRow colSpan={8}>{q ? "Nobody matches the search." : `No ${title.toLowerCase()} yet.`}</EmptyRow>;
  return (
    <>
      <PageHeader icon={icon} title={title} description={canManage ? description : `${description} You can see the team here; adding people or changing their access needs Staff, Manage.`}
        actions={canManage ? <>
          {!isAdmin ? <Button variant="secondary" onClick={csv} disabled={!rows.length}><Download className="h-4 w-4" /> Export CSV</Button> : null}
          <Button onClick={openAdd}><Plus className="h-4 w-4" /> {ADD_LABEL[staffType]}</Button>
          <Link href="/admin/staff/roles"><Button variant="secondary"><ShieldCheck className="h-4 w-4" /> Manage Access</Button></Link>
          {isAdmin ? <Button variant="secondary" onClick={csv} disabled={!rows.length}><Download className="h-4 w-4" /> Export CSV</Button> : null}
        </> : null} />
      <Cards>
        <SummaryCard label={TOTAL_LABEL[staffType]} value={population.length} />
        <SummaryCard label="Active" value={active} tone="success" />
        {isCashier
          ? <SummaryCard label="Sessions" value={sessions.data?.cards?.total ?? 0} sub={`Last 30 days · ${sessions.data?.cards?.active ?? 0} open now`} tone="info" />
          : <SummaryCard label="Inactive" value={population.length - active} tone="neutral" />}
      </Cards>
      {isTaker || isAdmin ? <Tabs value={tab} onChange={setTab} className="mb-4" size="lg" items={isTaker ? [{ value: "members", label: "Management" }, { value: "daily", label: "Daily Report" }] : [{ value: "members", label: "Staff Members" }, { value: "access", label: "Manage Access" }]} /> : null}
      {tab === "daily" ? <OrderTakerDailyReport /> : tab === "access" ? (
        <Table>
          <THead><tr><TH>NAME</TH><TH>ROLE</TH><TH>ACCESS</TH><TH>STATUS</TH><TH right>ACTIONS</TH></tr></THead>
          <TBody>{population.length ? population.map((m) => (
            <TR key={m.id}><TD className="font-medium">{m.user?.name}</TD><TD>{m.role.name}</TD><TD>{accessBadge(m)}</TD><TD>{statusBadge(m)}</TD><TD right><Link href={`/admin/staff/${m.id}/access`} className="inline-flex"><Button size="sm" variant="soft"><ShieldCheck className="h-4 w-4" /> Manage access</Button></Link></TD></TR>
          )) : <EmptyRow colSpan={5}>No admin staff.</EmptyRow>}</TBody>
        </Table>
      ) : (
        <>
          <FilterBar>
            <SearchInput value={q} onChange={setQ} placeholder="Search by name, phone or email" />
            <Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All</option><option value="active">Active</option><option value="deactivated">Inactive</option></Select>
            {isCashier ? <Select className="w-auto" value={cashierRole} onChange={(e) => setCashierRole(e.target.value)} aria-label="Cashier role"><option value="">All cashier roles</option>{CASHIER_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</Select> : null}
          </FilterBar>
          {list.isLoading ? <Loading /> : !canManage ? (
            <Table>
              <THead><tr><TH>Name</TH><TH>Role</TH>{isCashier ? <TH>Cashier role</TH> : null}<TH>Status</TH></tr></THead>
              <TBody>
                {rows.length ? rows.map((m) => (
                  <TR key={m.id}>
                    <TD>{nameCell(m)}</TD>
                    <TD>{m.role.name}</TD>
                    {isCashier ? <TD>{cashierRoleLabel(m.cashier_role)}</TD> : null}
                    <TD>{statusBadge(m)}</TD>
                  </TR>
                )) : empty}
              </TBody>
            </Table>
          ) : isCashier ? (
            <Table stickyLast>
              <THead><tr><TH>Cashier Info</TH><TH>Contact Details</TH><TH>Role</TH><TH right>Sessions</TH><TH>Created</TH><TH>Access</TH><TH>Status</TH><TH right>Actions</TH></tr></THead>
              <TBody>
                {rows.length ? rows.map((m) => (
                  <TR key={m.id}>
                    <TD className="whitespace-nowrap">{nameCell(m)}<div className="mt-0.5 flex items-center gap-1.5 text-xs text-fg-muted">{cashierRoleLabel(m.cashier_role)} {pinBadge(m)}</div></TD>
                    <TD className="whitespace-nowrap text-fg-secondary">{m.user?.phone ?? "-"}{m.user?.email ? <span className="block text-xs">{m.user.email}</span> : null}</TD>
                    <TD>
                      <div className="flex gap-1">
                        {roleSelect(m)}
                        <Select className="h-8 w-auto text-xs" value={m.cashier_role ?? "cashier"} disabled={m.status !== "active"} onChange={(e) => cashierRoleM.mutate({ id: m.id, cashier_role: e.target.value as CashierRole })} aria-label={`Cashier role for ${m.user?.name ?? "member"}`}>
                          {CASHIER_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                        </Select>
                      </div>
                    </TD>
                    <TD right title="Till sessions in the last 30 days">{sessions.isLoading ? "…" : sessionsBy[m.id] ?? 0}</TD>
                    <TD className="whitespace-nowrap text-fg-secondary">{m.created_at ? formatDate(m.created_at) : "-"}</TD>
                    <TD>{accessBadge(m)}</TD>
                    <TD className="whitespace-nowrap">{statusBadge(m)}<span className="block text-xs text-fg-muted">{m.user?.last_login_at ? `Login ${formatDateTime(m.user.last_login_at)}` : "Never signed in"}</span></TD>
                    {actions(m)}
                  </TR>
                )) : empty}
              </TBody>
            </Table>
          ) : isTaker ? (
            <Table stickyLast>
              <THead><tr><TH>Name</TH><TH>Phone</TH><TH>Email</TH><TH>Status</TH><TH>Last Login</TH><TH>Access</TH><TH>Role</TH><TH>PIN</TH><TH right>Actions</TH></tr></THead>
              <TBody>
                {rows.length ? rows.map((m) => (
                  <TR key={m.id}>
                    <TD>{nameCell(m)}</TD>
                    <TD className="text-fg-secondary">{m.user?.phone ?? "-"}</TD>
                    <TD className="text-fg-secondary">{m.user?.email ?? "-"}</TD>
                    <TD>{statusBadge(m)}</TD>
                    <TD className="text-fg-secondary">{m.user?.last_login_at ? formatDateTime(m.user.last_login_at) : "-"}</TD>
                    <TD>{accessBadge(m)}</TD>
                    <TD>{roleSelect(m)}</TD>
                    <TD>{pinBadge(m)}</TD>
                    {actions(m)}
                  </TR>
                )) : empty}
              </TBody>
            </Table>
          ) : (
            <Table stickyLast>
              <THead><tr><TH>Name</TH><TH>Email</TH><TH>PHONE</TH><TH>Status</TH><TH>Last Login</TH><TH>ACCESS</TH><TH>Role</TH><TH>PIN</TH><TH right>ACTIONS</TH></tr></THead>
              <TBody>
                {rows.length ? rows.map((m) => (
                  <TR key={m.id}>
                    <TD>{nameCell(m)}</TD>
                    <TD className="text-fg-secondary">{m.user?.email ?? "-"}</TD>
                    <TD className="text-fg-secondary">{m.user?.phone ?? "-"}</TD>
                    <TD>{statusBadge(m)}</TD>
                    <TD className="text-fg-secondary">{m.user?.last_login_at ? formatDateTime(m.user.last_login_at) : "-"}</TD>
                    <TD>{accessBadge(m)}</TD>
                    <TD>{roleSelect(m)}</TD>
                    <TD>{pinBadge(m)}</TD>
                    {actions(m)}
                  </TR>
                )) : empty}
              </TBody>
            </Table>
          )}
        </>
      )}
      {canManage && tab === "members" ? <WaitingInvitations invitations={waiting} description="Added by a phone or email that is on an EasAlpha login which never confirmed it. They join when they confirm it with the code we send; until then they have no access." /> : null}
      <Dialog open={!!form} onClose={() => setForm(null)} title={ADD_LABEL[staffType]} description="A phone sends a WhatsApp invite; email plus password lets them open the admin."
        footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={create.isPending} disabled={!form?.name || !form?.role_id || (!form?.phone && !form?.email) || (!addAll && !form?.branch_ids.length)} onClick={submit}>Add</Button></>}>
        {form ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
            <Field label="Role" error={noAdmin ? "This role cannot open the admin panel, so they could not sign in here. Pick a role with admin access, or add them as a cashier." : undefined}>
              <Select value={form.role_id} onChange={(e) => setForm({ ...form, role_id: e.target.value })}>{roles.data?.filter((r) => r.system_key !== "owner").map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select>
            </Field>
            {isCashier ? <Field label="Cashier role" hint="Kitchen Display signs in to the kitchen screen only."><Select value={form.cashier_role} onChange={(e) => setForm({ ...form, cashier_role: e.target.value as CashierRole })}>{CASHIER_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</Select></Field> : null}
            <Field label="Phone"><Input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="Email"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Password" hint="Only for admin access"><Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
            <Field label="Till PIN (4 digits)"><Input inputMode="numeric" maxLength={4} value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, "") })} /></Field>
            <div className="sm:col-span-2 space-y-2">
              <Checkbox label="All branches" checked={addAll} disabled={limited} onChange={(e) => setForm({ ...form, all_branches: e.target.checked })} />
              {!addAll ? <div className="flex flex-wrap gap-3">{branches.data?.map((b) => <Checkbox key={b.id} label={b.name} checked={form.branch_ids.includes(b.id)} disabled={limited && b.allowed === false} onChange={(e) => setForm({ ...form, branch_ids: e.target.checked ? [...form.branch_ids, b.id] : form.branch_ids.filter((x) => x !== b.id) })} />)}</div> : null}
              {/* With no branch a member can work nowhere: every page answers "You cannot work at this branch" (29 Dec 2026 review). */}
              {!addAll && !form.branch_ids.length ? <p className="text-xs text-fg-muted">{limited ? "Tick at least one of your branches." : "Tick at least one branch, or All branches."}</p> : null}
              {limited ? <p className="text-xs text-fg-muted">You work at some branches only, so you can place staff at those. An owner can give the others.</p> : null}
            </div>
          </div>
        ) : null}
      </Dialog>
      <Dialog open={!!edit} onClose={() => setEdit(null)} title={`Edit ${SINGULAR[staffType]}`} description="Phone and email belong to the person's own EasAlpha login: they change them in their profile. Set the till PIN from the key button on the row."
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button loading={update.isPending} disabled={!edit?.role_id || (!edit?.all_branches && !edit?.branch_ids.length)} onClick={() => edit && update.mutate({ id: edit.id, name: edit.name.trim(), role_id: edit.role_id, cashier_role: edit.cashier_role, all_branches: edit.all_branches, branch_ids: edit.branch_ids }, { onSuccess: () => setEdit(null) })}>Save</Button></>}>
        {edit ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" hint={edit.ownLogin ? undefined : "They sign in with their own EasAlpha account; only they can change its name."}><Input value={edit.name} disabled={!edit.ownLogin} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus /></Field>
            <Field label="Role"><Select value={edit.role_id} onChange={(e) => setEdit({ ...edit, role_id: e.target.value })}>{roles.data?.filter((r) => r.system_key !== "owner" || r.id === edit.role_id).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select></Field>
            {isCashier ? <Field label="Cashier role"><Select value={edit.cashier_role} onChange={(e) => setEdit({ ...edit, cashier_role: e.target.value as CashierRole })}>{CASHIER_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</Select></Field> : null}
            <div className="sm:col-span-2 space-y-2">
              <Checkbox label="All branches" checked={edit.all_branches} disabled={limited && !editing?.all_branches} onChange={(e) => setEdit({ ...edit, all_branches: e.target.checked })} />
              {!edit.all_branches ? <div className="flex flex-wrap gap-3">{branches.data?.map((b) => <Checkbox key={b.id} label={b.name} checked={edit.branch_ids.includes(b.id)} disabled={limited && b.allowed === false && !editing?.all_branches && !editing?.branch_ids.includes(b.id)} onChange={(e) => setEdit({ ...edit, branch_ids: e.target.checked ? [...edit.branch_ids, b.id] : edit.branch_ids.filter((x) => x !== b.id) })} />)}</div> : null}
              {limited ? <p className="text-xs text-fg-muted">You work at some branches only, so you can add those. An owner can give the others.</p> : null}
            </div>
          </div>
        ) : null}
      </Dialog>
      <Dialog open={!!pinFor} onClose={() => setPinFor(null)} title={`Set PIN for ${pinFor?.user?.name}`} size="sm" footer={<><Button variant="secondary" onClick={() => setPinFor(null)}>Cancel</Button><Button disabled={pin.length !== 4} loading={setPinM.isPending} onClick={() => pinFor && setPinM.mutate({ id: pinFor.id, pin }, { onSuccess: () => setPinFor(null) })}>Save PIN</Button></>}>
        <Field label="New 4-digit PIN"><Input inputMode="numeric" maxLength={4} className="text-center text-2xl tracking-[0.5em]" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} autoFocus /></Field>
      </Dialog>
      <ConfirmDialog open={!!deact} onClose={() => setDeact(null)} onConfirm={() => deact && deactM.mutate(deact.id, { onSuccess: () => setDeact(null) })} title={`Delete ${deact?.user?.name}?`} description="They are deactivated and blocked on every till at the next sync. Their past orders and sessions stay in the books; they can be reactivated later." confirmLabel="Delete" destructive loading={deactM.isPending} />
      <ConfirmDialog open={!!signOut} onClose={() => setSignOut(null)} onConfirm={() => signOut && revokeAll.mutate(signOut.id, { onSuccess: (r) => { setSignOut(null); toast.success(r.revoked ? `Signed out of ${r.revoked} device${r.revoked === 1 ? "" : "s"}` : "No live sessions", `${signOut.user?.name ?? "They"} must sign in again on each device.`); } })} title={`Sign ${signOut?.user?.name} out of all devices?`} description="Every live session stops at once, on every phone, till and browser. They can sign in again with their password or PIN." confirmLabel="Sign out everywhere" destructive loading={revokeAll.isPending} />
      <StaffDetailsDialog member={view} staffType={staffType} onClose={() => setView(null)} />
    </>
  );
}
