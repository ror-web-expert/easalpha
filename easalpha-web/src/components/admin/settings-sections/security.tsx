"use client";
import { useState } from "react";
import Link from "next/link";
import { KeyRound, LogOut, MonitorSmartphone } from "lucide-react";
import { api } from "@/lib/api";
import type { UserSession } from "@/lib/types";
import { formatAgo, formatDateTime } from "@/lib/dates";
import { usePagedList } from "@/lib/hooks";
import { LoadMore } from "@/components/admin/page";
import { useAction } from "@/components/admin/crud";
import { SectionHeader } from "@/components/admin/settings-shell";
import { useAuthStore, useCan } from "@/store/auth";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, ConfirmDialog, EmptyRow, Field, Input, Loading, Table, Tabs, TBody, TD, TH, THead, TR } from "@/components/ui";

// ARFAPOS Security & cash (24 Dec 2026): Change Password (current, new, confirm over PATCH /me) and Signed-In Devices
// (My other devices | Everyone on this store | Admin Staff over GET /staff/sessions, Revoke on each row).

export function ChangePasswordSection() {
  const [f, setF] = useState({ current_password: "", password: "", confirm: "" });
  const change = useAction<{ current_password: string; password: string }>(["me"], (body) => api("/me", { method: "PATCH", body }), "Password changed");
  const mismatch = f.confirm !== "" && f.confirm !== f.password;
  const tooShort = f.password !== "" && f.password.length < 8;
  const ready = f.current_password !== "" && f.password.length >= 8 && f.confirm === f.password;
  const submit = () => change.mutate({ current_password: f.current_password, password: f.password }, { onSuccess: () => setF({ current_password: "", password: "", confirm: "" }) });
  return (
    <>
      <SectionHeader icon={KeyRound} title="Change Password" description="Changes the password for your own login only. Every other session of yours is signed out once it changes." actions={<Button disabled={!ready} loading={change.isPending} onClick={submit}>Save</Button>} />
      <Card>
        <CardHeader><CardTitle>Change Password</CardTitle></CardHeader>
        <CardBody className="grid gap-3 sm:grid-cols-2">
          <Field label="Current password" className="sm:col-span-2"><Input type="password" autoComplete="current-password" value={f.current_password} onChange={(e) => setF({ ...f, current_password: e.target.value })} /></Field>
          <Field label="New password" error={tooShort ? "At least 8 characters" : undefined}><Input type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
          <Field label="Confirm new password" error={mismatch ? "Does not match" : undefined}><Input type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field>
          <p className="text-xs text-fg-muted sm:col-span-2">If the current password is wrong the change is refused and the old password stays.</p>
        </CardBody>
      </Card>
    </>
  );
}

type DeviceTab = "mine" | "everyone" | "admin";
const APP_LABEL: Record<string, string> = { admin: "Admin", pos: "POS", kds: "Kitchen", rider: "Rider app", order_taker: "Order taker" };

export function SignedInDevicesSection() {
  const [tab, setTab] = useState<DeviceTab>("mine");
  const membershipId = useAuthStore((s) => s.session?.membership?.id) ?? "";
  const canManage = useCan()("staff.manage");
  const list = usePagedList<UserSession>(["staff_sessions", "settings", tab], "/staff/sessions", { active: true, membership_id: tab === "mine" ? membershipId : undefined, limit: 50 }, { enabled: tab === "mine" ? !!membershipId : canManage });
  const rows = tab === "admin" ? list.rows.filter((s) => s.staff_type === "admin" || s.app === "admin") : list.rows;
  const [revoke, setRevoke] = useState<UserSession | null>(null);
  const revokeM = useAction<string>(["staff_sessions"], (id) => api(`/staff/sessions/${id}/revoke`, { method: "POST" }), "Signed out on that device");
  return (
    <>
      <SectionHeader icon={MonitorSmartphone} title="Signed-In Devices" description="Who is signed in right now, on which app and device. Sign one out here and it stops working at once; they can sign in again."
        actions={<Link href="/admin/settings/devices"><Button variant="secondary"><MonitorSmartphone className="h-4 w-4" /> Paired tills and screens</Button></Link>} />
      <Tabs value={tab} onChange={setTab} className="mb-4" items={[{ value: "mine", label: "My other devices" }, { value: "everyone", label: "Everyone on this store" }, { value: "admin", label: "Admin Staff" }]} />
      {tab !== "mine" && !canManage ? <p className="mb-4 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning-ink">Seeing other people&apos;s sessions needs the staff.manage permission.</p> : null}
      {list.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>Who</TH><TH>App</TH><TH>Device</TH><TH>IP</TH><TH>Signed in</TH><TH>Expires</TH><TH right>Actions</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map((s) => (
              <TR key={s.id}>
                <TD className="font-medium">{s.name ?? "-"}{s.staff_type ? <span className="ml-1 text-xs text-fg-muted">{s.staff_type.replace("_", " ")}</span> : null}</TD>
                <TD>{APP_LABEL[s.app ?? ""] ?? s.app ?? "-"}</TD>
                <TD className="text-fg-secondary">{s.device ? <span className="font-mono text-xs">{s.device}</span> : s.user_agent ? <span className="text-xs" title={s.user_agent}>{s.user_agent.slice(0, 40)}</span> : "-"}</TD>
                <TD className="text-xs text-fg-muted">{s.ip ?? "-"}</TD>
                <TD className="text-fg-secondary" title={formatDateTime(s.signed_in_at)}>{formatAgo(s.signed_in_at)}</TD>
                <TD className="text-fg-secondary">{s.expires_at ? formatDateTime(s.expires_at) : "-"}</TD>
                <TD right>{s.active ? <Button variant="ghost" size="sm" onClick={() => setRevoke(s)}><LogOut className="h-4 w-4" /> Sign out</Button> : <Badge>ended</Badge>}</TD>
              </TR>
            )) : <EmptyRow colSpan={7}>No active sessions here.</EmptyRow>}
          </TBody>
        </Table>
      )}
      <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
      <ConfirmDialog open={!!revoke} onClose={() => setRevoke(null)} onConfirm={() => revoke && revokeM.mutate(revoke.id, { onSuccess: () => setRevoke(null) })} title={`Sign out ${revoke?.name ?? "this session"}?`} description="The session stops working on that device right away. They can sign in again." confirmLabel="Sign out" destructive loading={revokeM.isPending} />
    </>
  );
}
