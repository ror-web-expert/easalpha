"use client";
import { useState } from "react";
import Link from "next/link";
import { Smartphone, Plus, RefreshCw, Trash2, KeyRound, QrCode, LogIn, Activity } from "lucide-react";
import { api } from "@/lib/api";
import type { Branch, Device } from "@/lib/types";
import { formatAgo, formatDateTime } from "@/lib/dates";
import { useCan } from "@/store/auth";
import { Cards, PageHeader } from "@/components/admin/page";
import { useAction, useList, useRemove, useSave } from "@/components/admin/crud";
import { useRiders } from "@/components/admin/delivery";
import { useSettings } from "@/components/admin/settings-screen";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, ConfirmDialog, Dialog, EmptyRow, Field, Input, Loading, Select, SummaryCard, Switch, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

// ARFAPOS Rider App (24 Dec 2026): the switch "Show rider status on delivery orders" (the delivery.rider_status_on_orders setting,
// saved on the spot; needs Settings, Manage) and the five statuses a rider reports. The pairing steps and phones table stay.
const STATUS_KEY = "delivery.rider_status_on_orders";
const RIDER_STATUSES: { label: string; tone: "info" | "primary" | "warning" | "success" | "danger" }[] = [{ label: "Picked up", tone: "info" }, { label: "On the way", tone: "primary" }, { label: "Arrived", tone: "warning" }, { label: "Delivered", tone: "success" }, { label: "Failed", tone: "danger" }];
import { QrCode as QrImage } from "@/components/qr-code";

interface Form { name: string; kind: "rider"; branch_id: string }

export default function RiderAppPage() {
  const can = useCan();
  const canManage = can("devices.manage");
  const canSettings = can("settings.manage");
  const settings = useSettings();
  const statusKey = settings.data?.groups.store?.screens["Rider App"]?.find((k) => k.key === STATUS_KEY);
  const showStatus = statusKey ? statusKey.value !== false : true;
  const saveStatus = useAction<boolean>(["settings"], (v) => api("/settings", { method: "PATCH", body: { values: { [STATUS_KEY]: v } } }), "Saved");
  const list = useList<Device>("devices", "/devices");
  const branches = useList<Branch>("branches", "/branches");
  const riders = useRiders({ temporary: "false" });
  const [form, setForm] = useState<Form | null>(null);
  const [code, setCode] = useState<Device | null>(null);
  const [del, setDel] = useState<Device | null>(null);
  const create = useSave<Form, Device>(["devices"], () => "/devices", { onSuccess: (d) => { setForm(null); setCode(d); }, success: "Rider phone added" });
  const regen = useAction<string, Device>(["devices"], (id) => api<Device>(`/devices/${id}/regenerate_code`, { method: "POST" }));
  const remove = useRemove(["devices"], (id) => `/devices/${id}`, "Rider phone revoked");
  const devices = (list.data ?? []).filter((d) => d.kind === "rider");
  const withLogin = (riders.data ?? []).filter((r) => r.membership_id).length;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return (
    <>
      <PageHeader icon={Smartphone} title="Rider App" description="Riders see their assigned deliveries and mark each step: picked up, on the way, arrived, delivered or failed, even with weak signal. Cash collected on delivery is recorded for the Rider Vault. The app installs from /rider on the rider's phone, no app store needed."
        actions={canManage ? <Button onClick={() => setForm({ name: "", kind: "rider", branch_id: branches.data?.[0]?.id ?? "" })}><Plus className="h-4 w-4" /> Add rider phone</Button> : null} />
      <Cards>
        <SummaryCard label="Rider phones" value={devices.filter((d) => !d.revoked_at).length} sub={`${devices.filter((d) => d.paired && !d.revoked_at).length} paired`} tone="info" />
        <SummaryCard label="Riders with a login" value={withLogin} sub={<Link href="/admin/riders/manage" className="text-primary hover:underline">Add logins in Manage Riders</Link>} tone="neutral" />
        <SummaryCard label="Install address" value={<span className="font-mono text-base">{origin ? `${origin}/rider` : "/rider"}</span>} sub="Open on the phone and add to the home screen" tone="primary" />
      </Cards>
      <Card className="mb-6">
        <CardHeader><CardTitle className="flex items-center gap-2"><Activity className="h-4 w-4 text-primary" /> Rider status on orders</CardTitle>{settings.isLoading ? <span className="text-xs text-fg-muted">Loading</span> : <Badge variant={showStatus ? "success" : "neutral"}>{showStatus ? "Shown" : "Hidden"}</Badge>}</CardHeader>
        <CardBody className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Switch checked={showStatus} disabled={!canSettings || settings.isLoading || saveStatus.isPending} onChange={(v) => saveStatus.mutate(v)} label="Show rider status on delivery orders" />
            <p className="mt-1 text-xs text-fg-muted">Tills and the admin see what the rider last reported on each delivery order.{canSettings ? "" : " Changing it needs Settings, Manage."}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">{RIDER_STATUSES.map((s, i) => <span key={s.label} className="flex items-center gap-1.5">{i ? <span className="text-fg-muted">→</span> : null}<Badge variant={s.tone}>{s.label}</Badge></span>)}</div>
        </CardBody>
      </Card>
      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        {[
          { icon: QrCode, title: "1. Scan the pairing QR", text: "Add a rider phone here. The rider scans the QR with the phone camera: the rider app opens and pairs by itself. Typing the 6-digit code at /rider works too." },
          { icon: KeyRound, title: "2. Install the app", text: "On Android tap Install when the app offers it; on iPhone use Share, Add to Home Screen in Safari. It opens full screen, like a store app." },
          { icon: LogIn, title: "3. Sign in with the rider's PIN", text: "The rider enters the 4-digit PIN set in Manage Riders once per shift. The app keeps them signed in and saves every tap when there is no signal." },
        ].map((s) => (
          <Card key={s.title}>
            <CardHeader><CardTitle className="flex items-center gap-2"><s.icon className="h-4 w-4 text-primary" /> {s.title}</CardTitle></CardHeader>
            <CardBody className="text-sm text-fg-secondary">{s.text}</CardBody>
          </Card>
        ))}
      </div>
      {list.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>Phone</TH><TH>Branch</TH><TH>Status</TH><TH>Pairing code</TH><TH>Last seen</TH><TH>App version</TH><TH right>Actions</TH></tr></THead>
          <TBody>
            {devices.length ? devices.map((d) => (
              <TR key={d.id} className={d.revoked_at ? "opacity-50" : ""}>
                <TD className="font-medium">{d.name} <span className="font-mono text-xs text-fg-muted">{d.code}</span></TD>
                <TD className="text-fg-secondary">{branches.data?.find((b) => b.id === d.branch_id)?.name ?? "-"}</TD>
                <TD>{d.revoked_at ? <Badge variant="danger">revoked</Badge> : d.paired ? <Badge variant="success">paired</Badge> : <Badge variant="warning">waiting for code</Badge>}</TD>
                <TD>{d.pairing_code && !d.paired ? <button className="font-mono text-base font-semibold tracking-widest text-primary" onClick={() => setCode(d)}>{d.pairing_code}</button> : <span className="text-fg-muted">-</span>}</TD>
                <TD className="text-fg-secondary" title={formatDateTime(d.last_seen_at)}>{d.last_seen_at ? formatAgo(d.last_seen_at) : "never"}</TD>
                <TD className="text-fg-secondary">{d.app_version ?? "-"}</TD>
                <TD right>
                  {canManage && !d.revoked_at ? <Button variant="ghost" size="icon-sm" title="New pairing code" onClick={() => regen.mutate(d.id, { onSuccess: (dev) => setCode(dev) })} aria-label="New pairing code"><RefreshCw className="h-4 w-4" /></Button> : null}
                  {canManage && !d.revoked_at ? <Button variant="ghost" size="icon-sm" title="Revoke" onClick={() => setDel(d)} aria-label="Revoke"><Trash2 className="h-4 w-4 text-danger" /></Button> : null}
                </TD>
              </TR>
            )) : <EmptyRow colSpan={7}>No rider phones yet. Add one to get a pairing code.</EmptyRow>}
          </TBody>
        </Table>
      )}
      <Dialog open={!!form} onClose={() => setForm(null)} title="Add rider phone" description="One record per phone. The pairing code appears once after you save." size="sm"
        footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={create.isPending} disabled={!form?.name.trim()} onClick={() => form && create.mutate(form)}>Add</Button></>}>
        {form ? (
          <div className="space-y-3">
            <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ali's phone" autoFocus /></Field>
            <Field label="Branch"><Select value={form.branch_id} onChange={(e) => setForm({ ...form, branch_id: e.target.value })}>{branches.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
          </div>
        ) : null}
      </Dialog>
      <Dialog open={!!code} onClose={() => setCode(null)} title="Pair a rider phone" description={`Scan the QR with the rider's phone camera, or open ${origin || ""}/rider and type the code. Then the rider signs in with their PIN. Expires ${formatDateTime(code?.pairing_expires_at)}.`} size="sm" footer={<Button onClick={() => setCode(null)}>Done</Button>}>
        {code?.pairing_code && origin ? <div className="flex justify-center pt-2"><QrImage value={`${origin}/rider/pair?code=${code.pairing_code}`} size={200} label="Pairing QR code: scan with the rider's phone" /></div> : null}
        <div className="py-4 text-center font-mono text-4xl font-bold tracking-[0.3em] text-primary">{code?.pairing_code}</div>
        <p className="text-center text-sm text-fg-secondary">{code?.name}</p>
      </Dialog>
      <ConfirmDialog open={!!del} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del.id, { onSuccess: () => setDel(null) })} title={`Revoke ${del?.name}?`} description="The phone is signed out at once and must be paired again with a new code." confirmLabel="Revoke" destructive loading={remove.isPending} />
    </>
  );
}
