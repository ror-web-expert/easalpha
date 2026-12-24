"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Clock, LogOut, Download, RotateCcw, Eye } from "lucide-react";
import { api } from "@/lib/api";
import type { Membership, Shift, UserSession } from "@/lib/types";
import type { CashierSessionsResponse } from "@/lib/types-people";
import { formatDateTime, formatElapsed } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { usePagedList, useDebounced } from "@/lib/hooks";
import { downloadCsv } from "@/lib/csv";
import { Cards, DateRangePicker, FilterBar, LoadMore, PageHeader, SearchInput, useBusinessToday, type DateRange } from "@/components/admin/page";
import { useAction, useList } from "@/components/admin/crud";
import { useCan } from "@/store/auth";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, ConfirmDialog, Dialog, EmptyRow, Field, Input, KeyValue, Loading, MoneyInput, Select, SummaryCard, Switch, Table, TBody, TD, TH, THead, TR } from "@/components/ui";
import type { CashierSessionRow } from "@/lib/types-people";
import { titleCase } from "@/lib/utils";

// ARFAPOS Cashier Sessions (24 Dec 2026): a cashier's session is a till shift, Login (opened) to Logout (closed), with its
// settlement state. Cards Total Sessions | Active | Ended | Cashiers; Search | Status | Settlement | Cashier | Date | Sort by
// Login, Logout or Duration; Reset | Export CSV, View | End session per row; Cashier | Login Time | Logout Time | Duration |
// Status | Settlement | Actions. EasAlpha's login sessions (who is signed in, on which app and device, with Revoke) stay below.

const TYPE_LABEL: Record<string, string> = { admin: "Admin", cashier: "Cashier", order_taker: "Order taker", rider: "Rider" };
const APP_LABEL: Record<string, string> = { admin: "Admin", pos: "POS", kds: "Kitchen", rider: "Rider app", order_taker: "Order taker" };
type Sort = "login" | "logout" | "duration";

export default function SessionsPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [status, setStatus] = useState("");
  const [settlement, setSettlement] = useState("");
  const [cashier, setCashier] = useState("");
  const [sort, setSort] = useState<Sort>("login");
  const [view, setView] = useState<CashierSessionRow | null>(null);
  const [ending, setEnding] = useState<CashierSessionRow | null>(null);
  const canClose = useCan()("shifts.any");
  const staff = useList<Membership>("staff", "/staff");
  const cashiers = (staff.data ?? []).filter((m) => m.staff_type === "cashier" || m.role.system_key === "owner");
  const shifts = useQuery({ queryKey: ["cashier_sessions", range, dq, status, settlement, cashier, sort], queryFn: () => api<CashierSessionsResponse>("/staff/cashier_sessions", { query: { from: range.from, to: range.to, q: dq, status, settlement, cashier_membership_id: cashier, sort, limit: 200 } }) });
  const cards = shifts.data?.cards;
  const rows = shifts.data?.data ?? [];
  const reset = () => { setRange({ from: today, to: today }); setQ(""); setStatus(""); setSettlement(""); setCashier(""); setSort("login"); };
  const csv = () => downloadCsv(`cashier-sessions-${range.from}-${range.to}`, [{ header: "Cashier", key: "c" }, { header: "Login time", key: "i" }, { header: "Logout time", key: "o" }, { header: "Duration", key: "d" }, { header: "Status", key: "s" }, { header: "Settlement", key: "t" }, { header: "Business day", key: "b" }, { header: "Opening cash", key: "oc" }, { header: "Counted cash", key: "cc" }, { header: "Over / short", key: "os" }],
    rows.map((s) => ({ c: s.cashier_name ?? "", i: formatDateTime(s.opened_at), o: s.closed_at ? formatDateTime(s.closed_at) : "", d: formatElapsed(s.duration_seconds), s: s.status === "open" ? "Active" : "Ended", t: s.settlement_status, b: s.business_day, oc: formatMoney(s.opening_cash_minor), cc: s.counted_cash_minor != null ? formatMoney(s.counted_cash_minor) : "", os: s.over_short_minor != null ? formatMoney(s.over_short_minor) : "" })));
  return (
    <>
      <PageHeader icon={Clock} title="Cashier Sessions" description="Every till session: who opened the till, when they logged in and out, how long it ran and whether the cash was settled. Login sessions on phones, tills and browsers are listed further down." actions={<>
        <Button variant="secondary" onClick={reset}><RotateCcw className="h-4 w-4" /> Reset</Button>
        <Button variant="secondary" onClick={csv} disabled={!rows.length}><Download className="h-4 w-4" /> Export CSV</Button>
      </>} />
      <Cards>
        <SummaryCard label="Total Sessions" value={cards?.total ?? 0} />
        <SummaryCard label="Active" value={cards?.active ?? 0} tone="success" />
        <SummaryCard label="Ended" value={cards?.ended ?? 0} tone="neutral" />
        <SummaryCard label="Cashiers" value={cards?.cashiers ?? 0} tone="info" />
      </Cards>
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder="Search cashier" />
        <Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">Any status</option><option value="open">Active</option><option value="closed">Ended</option></Select>
        <Select className="w-auto" value={settlement} onChange={(e) => setSettlement(e.target.value)} aria-label="Settlement"><option value="">Any settlement</option><option value="pending">Pending</option><option value="settled">Settled</option></Select>
        <Select className="w-auto" value={cashier} onChange={(e) => setCashier(e.target.value)} aria-label="Cashier"><option value="">All cashiers</option>{cashiers.map((m) => <option key={m.id} value={m.id}>{m.user?.name ?? m.id}</option>)}</Select>
        <DateRangePicker value={range} onChange={setRange} />
        <Select className="w-auto" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by"><option value="login">Sort by Login</option><option value="logout">Sort by Logout</option><option value="duration">Sort by Duration</option></Select>
      </FilterBar>
      {shifts.isLoading ? <Loading /> : (
        <Table stickyLast>
          <THead><tr><TH>Cashier</TH><TH>Login Time</TH><TH>Logout Time</TH><TH>Duration</TH><TH>Status</TH><TH>Settlement</TH><TH right>Opening cash</TH><TH right>Over / short</TH><TH right>Actions</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map((s) => (
              <TR key={s.id}>
                <TD className="font-medium">{s.cashier_name ?? "-"}<span className="block text-xs font-normal text-fg-muted">Day {s.business_day}</span></TD>
                <TD className="text-fg-secondary">{formatDateTime(s.opened_at)}</TD>
                <TD className="text-fg-secondary">{s.closed_at ? formatDateTime(s.closed_at) : <span className="text-fg-muted">Still open</span>}</TD>
                <TD className="tabular">{formatElapsed(s.duration_seconds)}</TD>
                <TD><Badge variant={s.status === "open" ? "success" : "neutral"}>{s.status === "open" ? "Active" : s.status === "force_closed" ? "Ended (forced)" : "Ended"}</Badge></TD>
                <TD><Badge variant={s.settlement_status === "settled" ? "success" : "warning"}>{s.settlement_status === "settled" ? "Settled" : "Pending"}</Badge></TD>
                <TD right>{formatMoney(s.opening_cash_minor)}</TD>
                <TD right className={s.over_short_minor ? (s.over_short_minor < 0 ? "text-danger" : "text-success") : "text-fg-muted"}>{s.over_short_minor != null ? formatMoney(s.over_short_minor) : "-"}</TD>
                <TD right className="whitespace-nowrap">
                  <Button variant="ghost" size="sm" onClick={() => setView(s)}><Eye className="h-4 w-4" /> View</Button>
                  {s.status === "open" && canClose ? <Button variant="ghost" size="sm" title="Close this till session with a cash count" onClick={() => setEnding(s)}><LogOut className="h-4 w-4" /> End session</Button> : null}
                </TD>
              </TR>
            )) : <EmptyRow colSpan={9}>No till sessions in this range. Pick a wider date range above.</EmptyRow>}
            {shifts.data?.truncated ? <TR><TD colSpan={9} className="text-center text-xs text-fg-muted">Showing the first 200 sessions; narrow the date range to see the rest.</TD></TR> : null}
          </TBody>
        </Table>
      )}
      <LoginSessions staff={staff.data ?? []} />
      <ShiftViewDialog shift={view} onClose={() => setView(null)} />
      <EndSessionDialog shift={ending} onClose={() => setEnding(null)} onClosed={() => { setEnding(null); shifts.refetch(); }} />
    </>
  );
}

/** View: the session's figures and cash movements (GET /shifts/:id). */
function ShiftViewDialog({ shift, onClose }: { shift: CashierSessionRow | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ["shift", shift?.id], queryFn: () => api<Shift>(`/shifts/${shift!.id}`), enabled: !!shift });
  const s = q.data;
  return (
    <Dialog open={!!shift} onClose={onClose} title={shift ? `${shift.cashier_name ?? "Cashier"}: session of ${shift.business_day}` : ""} size="lg" footer={<><Link href="/admin/finance/shifts" className="inline-flex"><Button variant="secondary">All shifts</Button></Link><Button onClick={onClose}>Close</Button></>}>
      {!s ? <Loading /> : (
        <div className="space-y-4">
          <KeyValue items={[
            { label: "Login", value: formatDateTime(s.opened_at) }, { label: "Logout", value: s.closed_at ? formatDateTime(s.closed_at) : "Still open" },
            { label: "Status", value: s.status === "open" ? "Active" : "Ended" }, { label: "Settlement", value: s.settlement_status === "settled" ? "Settled" : "Pending" },
            { label: "Opening cash", value: formatMoney(s.opening_cash_minor) }, { label: "Expected cash", value: s.expected_cash_minor != null ? formatMoney(s.expected_cash_minor) : "-" },
            { label: "Counted cash", value: s.counted_cash_minor != null ? formatMoney(s.counted_cash_minor) : "-" }, { label: "Over / short", value: s.over_short_minor != null ? formatMoney(s.over_short_minor) : "-" },
            ...(s.close_note ? [{ label: "Note", value: s.close_note }] : []),
          ]} />
          <Table>
            <THead><tr><TH>When</TH><TH>Movement</TH><TH>Reason</TH><TH right>Amount</TH></tr></THead>
            <TBody>{s.movements.length ? s.movements.map((m) => <TR key={m.id}><TD className="text-fg-secondary">{formatDateTime(m.occurred_at)}</TD><TD>{titleCase(m.kind)}</TD><TD className="text-fg-secondary">{m.reason ?? "-"}</TD><TD right>{formatMoney(m.amount_minor)}</TD></TR>) : <EmptyRow colSpan={4}>No cash movements in this session.</EmptyRow>}</TBody>
          </Table>
        </div>
      )}
    </Dialog>
  );
}

/** End session: a manager closes the till with a cash count (POST /shifts/:id/close, needs shifts.any). */
function EndSessionDialog({ shift, onClose, onClosed }: { shift: CashierSessionRow | null; onClose: () => void; onClosed: () => void }) {
  const [counted, setCounted] = useState(0);
  const [note, setNote] = useState("");
  const close = useAction<{ id: string; counted_cash_minor: number; note: string }>(["shifts", "cashier_sessions", "staff_sessions"], ({ id, ...body }) => api(`/shifts/${id}/close`, { method: "POST", body: { ...body, note: body.note || undefined, force: true } }), "Session ended");
  return (
    <Dialog key={shift?.id} open={!!shift} onClose={onClose} title={shift ? `End ${shift.cashier_name ?? "this cashier"}'s session?` : ""} description="Count the cash in the drawer. The till is closed from here as a manager; the cashier is signed out of it at the next sync." size="sm"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant="destructive" loading={close.isPending} onClick={() => shift && close.mutate({ id: shift.id, counted_cash_minor: counted, note }, { onSuccess: onClosed })}><LogOut className="h-4 w-4" /> End session</Button></>}>
      <div className="space-y-3">
        <Field label="Counted cash"><MoneyInput value={counted} onChange={setCounted} autoFocus /></Field>
        <Field label="Note"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Closed by the manager at day end" /></Field>
      </div>
    </Dialog>
  );
}

/** EasAlpha's login sessions: who is signed in, on which app and device. Revoking signs that session out everywhere it is used. */
function LoginSessions({ staff }: { staff: Membership[] }) {
  const canManage = useCan()("staff.manage");
  const [activeOnly, setActiveOnly] = useState(true);
  const [memberId, setMemberId] = useState("");
  const [revoke, setRevoke] = useState<UserSession | null>(null);
  const list = usePagedList<UserSession>(["staff_sessions"], "/staff/sessions", { active: activeOnly ? true : undefined, membership_id: memberId || undefined, limit: 50 }, { enabled: canManage });
  const revokeM = useAction<string>(["staff_sessions"], (id) => api(`/staff/sessions/${id}/revoke`, { method: "POST" }), "Session revoked");
  if (!canManage) return null;
  return (
    <Card className="mt-6">
      <CardHeader><CardTitle>Login sessions</CardTitle><span className="text-xs text-fg-muted">Who is signed in, on which app and device</span></CardHeader>
      <CardBody>
        <FilterBar>
          <Switch checked={activeOnly} onChange={setActiveOnly} label="Active only" />
          <Select className="w-auto" value={memberId} onChange={(e) => setMemberId(e.target.value)} aria-label="Staff member">
            <option value="">All staff</option>
            {staff.map((m) => <option key={m.id} value={m.id}>{m.user?.name ?? m.id}</option>)}
          </Select>
        </FilterBar>
        {list.isLoading ? <Loading /> : (
          <Table>
            <THead><tr><TH>User</TH><TH>Type</TH><TH>App</TH><TH>Device</TH><TH>IP</TH><TH>Signed in</TH><TH>Signed out</TH><TH>Status</TH><TH right>Actions</TH></tr></THead>
            <TBody>
              {list.rows.length ? list.rows.map((s) => (
                <TR key={s.id}>
                  <TD className="font-medium">{s.name ?? "-"}</TD>
                  <TD className="text-fg-secondary">{s.staff_type ? TYPE_LABEL[s.staff_type] ?? s.staff_type : "-"}</TD>
                  <TD>{s.app ? APP_LABEL[s.app] ?? s.app : "-"}</TD>
                  <TD className="text-fg-secondary"><span title={s.user_agent ?? undefined}>{s.device ?? (s.user_agent ? s.user_agent.slice(0, 40) : "-")}</span></TD>
                  <TD className="font-mono text-xs text-fg-secondary">{s.ip ?? "-"}</TD>
                  <TD className="text-fg-secondary">{formatDateTime(s.signed_in_at) || "-"}</TD>
                  <TD className="text-fg-secondary">{s.signed_out_at ? formatDateTime(s.signed_out_at) : "-"}</TD>
                  <TD><Badge variant={s.active ? "success" : "neutral"}>{s.active ? "Active" : s.signed_out_at ? "Signed out" : "Expired"}</Badge></TD>
                  <TD right>{s.active ? <Button variant="ghost" size="sm" onClick={() => setRevoke(s)}><LogOut className="h-4 w-4" /> Revoke</Button> : null}</TD>
                </TR>
              )) : <EmptyRow colSpan={9}>{activeOnly ? "No active sessions." : "No sessions yet."}</EmptyRow>}
            </TBody>
          </Table>
        )}
        <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
      </CardBody>
      <ConfirmDialog open={!!revoke} onClose={() => setRevoke(null)} onConfirm={() => revoke && revokeM.mutate(revoke.id, { onSuccess: () => setRevoke(null) })} title={`Sign out ${revoke?.name ?? "this session"}?`} description="The session stops working on that device right away. They can sign in again." confirmLabel="Revoke" destructive loading={revokeM.isPending} />
    </Card>
  );
}
