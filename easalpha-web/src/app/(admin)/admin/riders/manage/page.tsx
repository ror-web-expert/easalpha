"use client";
import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bike, Plus, Pencil, Trash2, Timer, Wallet, Eye, History, MapPin, Download, Route } from "lucide-react";
import { RiderDetailsDialog } from "@/components/admin/detail-views";
import { api, errorMessage } from "@/lib/api";
import type { Rider, RiderLifetimeKind, StaffInvitation } from "@/lib/types";
import type { RiderSummary } from "@/lib/types-people";
import { downloadCsv } from "@/lib/csv";
import { formatMoney } from "@/lib/money";
import { formatAgo, formatDate } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { useCan } from "@/store/auth";
import { toast } from "@/store/toast";
import { Cards, DateRangePicker, FilterBar, PageHeader, SearchInput, useBusinessToday, type DateRange } from "@/components/admin/page";
import { useList, useRemove, useSave } from "@/components/admin/crud";
import { riderStatusVariant, useRiders } from "@/components/admin/delivery";
import { WaitingInvitations } from "@/components/admin/staff-invitations";
import { LIFETIME_KINDS, RIDER_PERMS, TEMPORARY_RIDER_PERMISSIONS, TEMPORARY_RIDER_SENTENCE, assignedVsCompleted, isRiderInvitation, lifetimeLabel, lifetimeNeedsValue, lifetimeRemaining, riderActionPerms, riderAddOutcome, riderExpired, type RiderAddResult } from "@/components/admin/riders-helpers";
import { Badge, Button, Checkbox, ConfirmDialog, Dialog, EmptyRow, Field, Input, Loading, MoneyInput, Select, SummaryCard, Switch, Table, TBody, TD, TH, THead, TR, Tabs } from "@/components/ui";

// ARFAPOS Delivery Boy Management (24 Dec 2026): cards Total | Active | Deliveries (then EasAlpha's Available, Out on deliveries
// and Float held); Search (name, phone, email, vehicle) | Status | Date; Export CSV | Add Rider, and View | History | Assign | Edit |
// Delete on each row; Delivery Boy Info | Contact Details | Address | Vehicle Info | Deliveries | Total Charges | Status | Actions,
// with EasAlpha's charge per delivery, float and login columns kept before Actions. Deliveries and charges come from
// GET /riders/summary for the chosen dates; Delete deactivates a rider who carried orders.
type Tab = "permanent" | "temporary";
interface Form { id?: string; name: string; phone: string; vehicle: string; vehicle_no: string; address: string; charge_per_delivery_minor: number; create_login: boolean; pin: string; status?: string }
const blank: Form = { name: "", phone: "+92", vehicle: "bike", vehicle_no: "", address: "", charge_per_delivery_minor: 0, create_login: true, pin: "" };
interface TempForm { id?: string; name: string; phone: string; lifetime_kind: RiderLifetimeKind; lifetime_value: number; permissions: string[]; status?: string }
const blankTemp: TempForm = { name: "", phone: "", lifetime_kind: "one_order", lifetime_value: 2, permissions: ["collect_cash"] };
const WAITING = "Added with a phone that is on an EasAlpha login which never confirmed it. They get the rider app when they confirm it with the code we send; until then the rider has no login.";

export default function RidersPage() {
  const can = useCan();
  const [tab, setTab] = useState<Tab>("permanent");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  // include_inactive: a rider switched off stays on this page, shown as Inactive, so the Active switch can be turned
  // back on (29 Dec 2026 review: the plain list is the pick lists', and a rider switched off left the page for good).
  const riders = useRiders({ status: status || undefined, temporary: tab === "temporary" ? "true" : "false", include_inactive: "true" });
  const summary = useQuery({ queryKey: ["rider_summary", range], queryFn: () => api<RiderSummary>("/riders/summary", { query: { from: range.from, to: range.to } }) });
  const cards = summary.data?.cards;
  const stats = (id: string) => summary.data?.riders?.find((r) => r.rider_id === id);
  const save = useSave<Record<string, unknown>>(["riders"], (f) => (f.id ? `/riders/${f.id}` : "/riders"), { onSuccess: () => { setForm(null); setTemp(null); }, success: "Rider saved" });
  const remove = useRemove(["riders"], (id) => `/riders/${id}`, "Rider removed");
  // Invitations are staff.manage's list, as on the staff screens: a rider whose phone is on a login that never
  // confirmed it waits there, and their row says "invited" instead of a bare "none" (L2, 7 Nov 2026).
  // The rider invitations are the staff list's, and a role that adds riders sees them too (GET /staff/invitations answers it
  // the rider ones only).
  const seesInvites = can("staff.manage", ...RIDER_PERMS.permanent.create);
  const invitations = useList<StaffInvitation>("staff_invitations", "/staff/invitations", {}, seesInvites);
  const waiting = (invitations.data ?? []).filter(isRiderInvitation);
  const invitedRider = (r: Rider) => waiting.find((i) => i.rider_id === r.id);
  const qc = useQueryClient();
  // A new permanent rider: the answer says whether the login was made, linked or waits as an invitation.
  const add = useMutation({
    mutationFn: (body: Record<string, unknown>) => api<RiderAddResult>("/riders", { method: "POST", body }),
    onSuccess: (r) => {
      ["riders", "staff_invitations"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      setForm(null);
      const o = riderAddOutcome(r, seesInvites);
      if (o.tone === "info") toast.info(o.title, o.body); else toast.success(o.title, o.body);
    },
    onError: (e) => toast.error("Could not save", errorMessage(e)),
  });
  const [form, setForm] = useState<Form | null>(null);
  const [temp, setTemp] = useState<TempForm | null>(null);
  const [del, setDel] = useState<Rider | null>(null);
  const [view, setView] = useState<{ rider: Rider; tab: "details" | "history" } | null>(null);
  const toggleActive = useSave<{ id: string; active: boolean }>(["riders"], (f) => `/riders/${f.id}`, { success: "Rider updated" });
  const needle = q.trim().toLowerCase();
  const rows = (riders.data ?? []).filter((r) => !needle || [r.name, r.phone, r.vehicle, r.vehicle_no, r.address].some((v) => v != null && v.toLowerCase().includes(needle)));
  const csv = () => downloadCsv(`riders-${range.from}-${range.to}`, [{ header: "Rider", key: "n" }, { header: "Phone", key: "p" }, { header: "Address", key: "a" }, { header: "Vehicle", key: "v" }, { header: "Deliveries", key: "d" }, { header: "Total charges", key: "c" }, { header: "Status", key: "s" }, { header: "Charge per delivery", key: "cp" }, { header: "Float", key: "f" }],
    rows.map((r) => ({ n: r.name, p: r.phone ?? "", a: r.address ?? "", v: [r.vehicle ? titleCase(r.vehicle) : null, r.vehicle_no].filter(Boolean).join(" "), d: stats(r.id)?.deliveries ?? 0, c: formatMoney(stats(r.id)?.charges_minor ?? 0), s: r.active === false || r.status === "inactive" ? "Inactive" : titleCase(r.status), cp: formatMoney(r.charge_per_delivery_minor), f: formatMoney(r.float_minor) })));
  const submit = () => {
    if (!form) return;
    const body: Record<string, unknown> = { id: form.id, name: form.name, phone: form.phone || null, vehicle: form.vehicle || null, vehicle_no: form.vehicle_no || null, address: form.address || null, charge_per_delivery_minor: form.charge_per_delivery_minor };
    if (form.id) { body.status = form.status; save.mutate(body); return; }
    if (form.create_login) { body.create_login = true; body.pin = form.pin; }
    add.mutate(body);
  };
  const submitTemp = () => {
    if (!temp) return;
    if (temp.id) { save.mutate({ id: temp.id, name: temp.name, phone: temp.phone || null, permissions: temp.permissions, status: temp.status }); return; }
    save.mutate({ name: temp.name, phone: temp.phone || null, temporary: true, lifetime_kind: temp.lifetime_kind, lifetime_value: lifetimeNeedsValue(temp.lifetime_kind) ? temp.lifetime_value : undefined, permissions: temp.permissions });
  };
  const pinOk = !form || form.id || !form.create_login || /^\d{4}$/.test(form.pin);
  const canCreate = tab === "permanent" ? can(...RIDER_PERMS.permanent.create) : can(...RIDER_PERMS.temporary.create);
  const addButton = canCreate ? (tab === "permanent"
    ? <Button onClick={() => setForm(blank)}><Plus className="h-4 w-4" /> Add Rider</Button>
    : <Button onClick={() => setTemp(blankTemp)}><Plus className="h-4 w-4" /> Add temporary rider</Button>) : null;
  return (
    <>
      <PageHeader icon={Bike} title="Delivery Boy Management" description="Permanent riders carry contact details, vehicle information, a per-delivery charge and assigned-versus-completed counts. A rider with a login uses the rider app with a 4-digit PIN."
        actions={<><Button variant="secondary" onClick={csv} disabled={!rows.length}><Download className="h-4 w-4" /> Export CSV</Button>{addButton}<Link href="/admin/riders/vault"><Button variant="secondary"><Wallet className="h-4 w-4" /> Rider Vault</Button></Link></>} />
      <Cards>
        <SummaryCard label="Total" value={rows.length} sub={tab === "permanent" ? "Riders" : "Temporary riders"} tone="neutral" />
        <SummaryCard label="Active" value={rows.filter((r) => r.active !== false && r.status !== "inactive" && !riderExpired(r)).length} tone="success" />
        <SummaryCard label="Deliveries" value={cards?.deliveries ?? 0} sub={`${cards?.completed ?? 0} delivered · charges ${formatMoney(cards?.charges_minor)}`} tone="info" />
        <SummaryCard label="Available" value={rows.filter((r) => r.active !== false && r.status === "available" && !riderExpired(r)).length} tone="success" />
        <SummaryCard label="Out on deliveries" value={rows.reduce((a, r) => a + (r.open_deliveries ?? 0), 0)} sub="Open deliveries right now" tone="info" />
        {tab === "permanent"
          ? <SummaryCard label="Float held" value={formatMoney(rows.reduce((a, r) => a + r.float_minor, 0))} sub="Company cash with riders" tone="warning" />
          : <SummaryCard label="Expired" value={rows.filter((r) => riderExpired(r)).length} sub="Lifetime used up" tone="danger" />}
      </Cards>
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder="Search name, phone, email, vehicle" />
        <Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">Any status</option><option value="available">Available</option><option value="busy">Busy</option><option value="offline">Offline</option></Select>
        <DateRangePicker value={range} onChange={setRange} />
        <Tabs value={tab} onChange={setTab} items={[{ value: "permanent", label: "Permanent" }, { value: "temporary", label: "Temporary" }]} />
      </FilterBar>
      {tab === "temporary" ? <p className="mb-3 text-sm text-fg-secondary">{TEMPORARY_RIDER_SENTENCE}</p> : null}
      {riders.isLoading ? <Loading /> : tab === "permanent" ? (
        <Table stickyLast>
          <THead><tr><TH>Delivery Boy Info</TH><TH>Contact Details</TH><TH>Address</TH><TH>Vehicle Info</TH><TH right>Deliveries</TH><TH right>Total Charges</TH><TH>Status</TH><TH right>Charge per delivery</TH><TH right>Float</TH><TH>Login</TH><TH right>Actions</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map((r) => {
              const perms = riderActionPerms(r);
              const st = stats(r.id);
              return (
                <TR key={r.id}>
                  <TD><button type="button" className="font-medium text-primary hover:underline" onClick={() => setView({ rider: r, tab: "details" })}>{r.name}</button>{r.last_seen_at ? <div className="text-xs text-fg-muted">Seen {formatAgo(r.last_seen_at)}</div> : null}<div className="text-xs text-fg-muted" title="Assigned / completed, all time">{assignedVsCompleted(r)} all time</div></TD>
                  <TD className="text-fg-secondary">{r.phone ?? "-"}</TD>
                  <TD className="max-w-56 truncate text-fg-secondary" title={r.address ?? undefined}>{r.address ?? "-"}</TD>
                  <TD className="text-fg-secondary">{[r.vehicle ? titleCase(r.vehicle) : null, r.vehicle_no].filter(Boolean).join(" · ") || "-"}</TD>
                  <TD right className="tabular" title="In the chosen dates">{summary.isLoading ? "…" : <>{st?.deliveries ?? 0}{st?.completed ? <span className="ml-1 text-xs text-fg-muted">({st.completed} delivered)</span> : null}</>}</TD>
                  <TD right className={st?.charges_minor ? "font-medium" : "text-fg-muted"}>{formatMoney(st?.charges_minor ?? 0)}</TD>
                  <TD><Badge variant={r.active === false || r.status === "inactive" ? "neutral" : riderStatusVariant(r.status)}>{r.active === false || r.status === "inactive" ? "Inactive" : titleCase(r.status)}</Badge>{r.open_deliveries ? <span className="ml-2 text-xs text-fg-muted">{r.open_deliveries} open</span> : null}</TD>
                  <TD right>{formatMoney(r.charge_per_delivery_minor)}</TD>
                  <TD right className={r.float_minor ? "font-medium" : "text-fg-muted"}>{formatMoney(r.float_minor)}</TD>
                  <TD>{r.membership_id ? <Badge variant="success">App</Badge> : invitedRider(r) ? <Badge variant="info" title={`Waiting for ${r.name} to confirm the phone, until ${formatDate(invitedRider(r)!.expires_at)}`}>Invited</Badge> : <Badge>None</Badge>}</TD>
                  <TD right className="whitespace-nowrap">
                    <Button variant="ghost" size="sm" onClick={() => setView({ rider: r, tab: "details" })}><Eye className="h-4 w-4" /> View</Button>
                    <Button variant="ghost" size="sm" onClick={() => setView({ rider: r, tab: "history" })}><History className="h-4 w-4" /> History</Button>
                    <Link href="/admin/riders/delivery-board" className="inline-flex"><Button variant="ghost" size="sm" title="Assign deliveries on the delivery board"><Route className="h-4 w-4" /> Assign</Button></Link>
                    {can(...perms.edit) ? <Button variant="ghost" size="sm" onClick={() => setForm({ id: r.id, name: r.name, phone: r.phone ?? "", vehicle: r.vehicle ?? "", vehicle_no: r.vehicle_no ?? "", address: r.address ?? "", charge_per_delivery_minor: r.charge_per_delivery_minor, create_login: false, pin: "", status: r.status })}><Pencil className="h-4 w-4" /> Edit</Button> : null}
                    {can(...perms.delete) ? <Button variant="ghost" size="sm" title="Delete (a rider on past orders is deactivated and kept)" onClick={() => setDel(r)}><Trash2 className="h-4 w-4 text-danger" /> Delete</Button> : null}
                    <Link href="/admin/riders/delivery-board" className="inline-flex"><Button variant="ghost" size="icon-sm" title="Live location" aria-label="Live location"><MapPin className="h-4 w-4" /></Button></Link>
                    {can(...perms.edit) ? <Switch checked={r.active !== false && r.status !== "inactive"} onChange={(v) => toggleActive.mutate({ id: r.id, active: v })} aria-label={`Active: ${r.name}`} /> : null}
                  </TD>
                </TR>
              );
            }) : <EmptyRow colSpan={11}>{needle ? "No rider matches the search." : "No riders yet."}</EmptyRow>}
          </TBody>
        </Table>
      ) : (
        <Table stickyLast>
          <THead><tr><TH>Rider</TH><TH>Phone</TH><TH>Lifetime</TH><TH>Remaining</TH><TH>Status</TH><TH>Permissions</TH><TH right>Assigned / completed</TH><TH right>Actions</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map((r) => {
              const perms = riderActionPerms(r);
              const expired = riderExpired(r);
              return (
                <TR key={r.id} className={expired ? "opacity-70" : ""}>
                  <TD><Link href={`/admin/riders/manage/${r.id}`} className="font-medium text-primary hover:underline">{r.name}</Link></TD>
                  <TD className="text-fg-secondary">{r.phone ?? "-"}</TD>
                  <TD><span className="inline-flex items-center gap-1"><Timer className="h-3.5 w-3.5 text-fg-muted" />{r.lifetime_label ?? lifetimeLabel(r.lifetime_kind, r.lifetime_value)}</span></TD>
                  <TD className="text-fg-secondary">{expired ? <Badge variant="danger">Expired</Badge> : lifetimeRemaining(r)}</TD>
                  <TD><Badge variant={riderStatusVariant(r.status)}>{titleCase(r.status)}</Badge></TD>
                  <TD><div className="flex flex-wrap gap-1">{r.permissions?.length ? r.permissions.map((p) => <Badge key={p} variant="outline">{TEMPORARY_RIDER_PERMISSIONS.find((x) => x.code === p)?.label ?? p}</Badge>) : <span className="text-xs text-fg-muted">none</span>}</div></TD>
                  <TD right className="tabular">{assignedVsCompleted(r)}</TD>
                  <TD right>
                    {can(...perms.edit) ? <Button variant="ghost" size="icon-sm" onClick={() => setTemp({ id: r.id, name: r.name, phone: r.phone ?? "", lifetime_kind: (r.lifetime_kind ?? "one_order") as RiderLifetimeKind, lifetime_value: r.lifetime_value ?? 2, permissions: r.permissions ?? [], status: r.status })} aria-label="Edit"><Pencil className="h-4 w-4" /></Button> : null}
                    {can(...perms.delete) ? <Button variant="ghost" size="icon-sm" onClick={() => setDel(r)} aria-label="Remove"><Trash2 className="h-4 w-4 text-danger" /></Button> : null}
                  </TD>
                </TR>
              );
            }) : <EmptyRow colSpan={8}>No temporary riders. Add one for a stand-in who works one order, a few orders, the rest of today or a few hours.</EmptyRow>}
          </TBody>
        </Table>
      )}
      {tab === "permanent" && seesInvites ? <WaitingInvitations invitations={waiting} description={WAITING} /> : null}

      <Dialog open={!!form} onClose={() => setForm(null)} title={form?.id ? "Edit rider" : "Add rider"}
        footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={save.isPending || add.isPending} disabled={!form?.name.trim() || !pinOk} onClick={submit}>Save</Button></>}>
        {form ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus /></Field>
            <Field label="Phone" hint={!form.id && form.create_login ? "Also the login phone" : undefined}><Input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="Vehicle"><Select value={form.vehicle} onChange={(e) => setForm({ ...form, vehicle: e.target.value })}><option value="bike">Bike</option><option value="scooter">Scooter</option><option value="car">Car</option><option value="bicycle">Bicycle</option><option value="foot">On foot</option></Select></Field>
            <Field label="Vehicle no"><Input className="font-mono" value={form.vehicle_no} onChange={(e) => setForm({ ...form, vehicle_no: e.target.value.toUpperCase() })} placeholder="LEA-1234" /></Field>
            <Field label="Charge per delivery" hint="Paid to the rider per completed delivery"><MoneyInput value={form.charge_per_delivery_minor} onChange={(v) => setForm({ ...form, charge_per_delivery_minor: v })} /></Field>
            {form.id ? <Field label="Status"><Select value={form.status ?? "available"} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="available">Available</option><option value="busy">Busy</option><option value="offline">Offline</option></Select></Field> : null}
            <Field label="Address" className="sm:col-span-2"><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
            {!form.id ? (
              <div className="space-y-3 rounded-md border bg-muted/40 p-3 sm:col-span-2">
                <Switch checked={form.create_login} onChange={(v) => setForm({ ...form, create_login: v })} label="Create a rider app login (optional)" />
                {form.create_login ? <Field label="4-digit PIN" hint="The rider signs in to the rider app on a paired phone with this PIN" error={form.pin && !/^\d{4}$/.test(form.pin) ? "Exactly 4 digits" : undefined}><Input inputMode="numeric" maxLength={4} className="w-32 font-mono tracking-widest" value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, "").slice(0, 4) })} /></Field> : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </Dialog>

      <Dialog open={!!temp} onClose={() => setTemp(null)} title={temp?.id ? "Edit temporary rider" : "Add temporary rider"} description={TEMPORARY_RIDER_SENTENCE}
        footer={<><Button variant="secondary" onClick={() => setTemp(null)}>Cancel</Button><Button loading={save.isPending} disabled={!temp?.name.trim() || (!!temp && !temp.id && lifetimeNeedsValue(temp.lifetime_kind) && temp.lifetime_value < 1)} onClick={submitTemp}>Save</Button></>}>
        {temp ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name"><Input value={temp.name} onChange={(e) => setTemp({ ...temp, name: e.target.value })} autoFocus /></Field>
            <Field label="Phone (optional)"><Input type="tel" value={temp.phone} onChange={(e) => setTemp({ ...temp, phone: e.target.value })} /></Field>
            {temp.id ? (
              <Field label="Status"><Select value={temp.status ?? "available"} onChange={(e) => setTemp({ ...temp, status: e.target.value })}><option value="available">Available</option><option value="busy">Busy</option><option value="offline">Offline</option></Select></Field>
            ) : (
              <>
                <Field label="Lifetime"><Select value={temp.lifetime_kind} onChange={(e) => setTemp({ ...temp, lifetime_kind: e.target.value as RiderLifetimeKind })}>{LIFETIME_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</Select></Field>
                {lifetimeNeedsValue(temp.lifetime_kind) ? <Field label={temp.lifetime_kind === "n_orders" ? "How many orders" : "How many hours"}><Input type="number" inputMode="numeric" min={1} value={temp.lifetime_value} onChange={(e) => setTemp({ ...temp, lifetime_value: Math.max(1, Number(e.target.value) || 1) })} /></Field> : <div className="hidden sm:block" />}
                <p className="text-xs text-fg-muted sm:col-span-2">The rider is removed from the pick list when the lifetime ends: {lifetimeLabel(temp.lifetime_kind, temp.lifetime_value).toLowerCase()}.</p>
              </>
            )}
            <Field label="Permissions" className="sm:col-span-2">
              <div className="space-y-2 rounded-md border bg-muted/40 p-3">
                {TEMPORARY_RIDER_PERMISSIONS.map((p) => (
                  <div key={p.code}>
                    <Checkbox label={p.label} checked={temp.permissions.includes(p.code)} onChange={(e) => setTemp({ ...temp, permissions: e.target.checked ? [...temp.permissions, p.code] : temp.permissions.filter((x) => x !== p.code) })} />
                    <div className="ml-6 text-xs text-fg-muted">{p.hint}</div>
                  </div>
                ))}
              </div>
            </Field>
          </div>
        ) : null}
      </Dialog>

      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del.id, { onSuccess: () => setDel(null) })} title={del?.temporary ? `Remove ${del?.name}?` : `Delete ${del?.name}?`}
        description={del?.temporary ? "A temporary rider with no orders is deleted; one that carried orders is deactivated and kept for the records." : "A rider on past orders is deactivated rather than deleted. A rider holding float or with unsettled deliveries must be settled first."}
        confirmLabel={del?.temporary ? "Remove" : "Delete"} destructive loading={remove.isPending} />
      <RiderDetailsDialog rider={view?.rider ?? null} initialTab={view?.tab} onClose={() => setView(null)} />
    </>
  );
}
