"use client";
import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, LogIn } from "lucide-react";
import { useSuperApi, superKey } from "@/components/super/api";
import { useOpenStore } from "@/components/super/open-store";
import { ErrorNote } from "@/components/super/shell";
import {
  BUSINESS_STATUSES, BUSINESS_STATUS_HINTS, businessStatusVariant, supportRequestCategoryVariant,
  supportSessionStatusVariant, type BusinessStatus,
} from "@/components/super/super-helpers";
import { useAction } from "@/components/admin/crud";
import type { Page, SuperBusinessDetail, SuperSupportRequest } from "@/lib/types";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Dialog, Field, Input, KeyValue, Loading, Select } from "@/components/ui";
import { formatDate, formatDateTime } from "@/lib/dates";
import { titleCase } from "@/lib/utils";

export default function SuperBusinessPage() {
  const { id } = useParams<{ id: string }>();
  const sapi = useSuperApi();
  const key = superKey("business", id);
  const detail = useQuery({ queryKey: key, queryFn: () => sapi<SuperBusinessDetail>(`/super/businesses/${id}`) });
  const openRequests = useQuery({ queryKey: superKey("support_requests", { business_id: id, status: "open" }), queryFn: () => sapi<Page<SuperSupportRequest>>("/super/support_requests", { query: { business_id: id, status: "open" } }) });
  const b = detail.data;

  const [statusOpen, setStatusOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState<BusinessStatus>("trial");
  const [typedSlug, setTypedSlug] = useState("");
  const [trialEnd, setTrialEnd] = useState<string | null>(null);
  const { openStore, opening } = useOpenStore();

  const patch = useAction<Record<string, unknown>>(["super"], (body) => sapi(`/super/businesses/${id}`, { method: "PATCH", body }), "Business updated");

  const changeStatus = () => {
    patch.mutate({ status: nextStatus }, { onSuccess: () => { setStatusOpen(false); setTypedSlug(""); } });
  };
  const plans = useQuery({ queryKey: superKey("plans"), queryFn: () => sapi<{ data: { id: string; code: string; name: string; active: boolean }[] }>("/super/plans") });
  const [planId, setPlanId] = useState<string | null>(null);
  const currentPlanId = (plans.data?.data ?? []).find((pl) => pl.code === detail.data?.plan?.code)?.id ?? null;
  const saveTrial = () => { if (trialEnd !== null) patch.mutate({ trial_ends_on: trialEnd || null }, { onSuccess: () => setTrialEnd(null) }); };

  if (detail.isLoading) return <Loading />;
  if (detail.error || !b) return <ErrorNote error={detail.error ?? new Error("Business not found")} />;

  const deletedGuard = nextStatus === "deleted" && typedSlug.trim() !== b.slug;

  return (
    <>
      <Link href="/super/businesses" className="mb-3 inline-block text-sm text-fg-secondary hover:text-primary hover:underline">← All businesses</Link>
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <Logo src={b.logo_key} name={b.name} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold leading-8 tracking-[-0.01em] text-heading">{b.name}</h1>
            <Badge variant={businessStatusVariant(b.status)}>{titleCase(b.status)}</Badge>
            {b.read_only ? <Badge variant="danger">Read only</Badge> : null}
          </div>
          <p className="mt-0.5 text-sm text-fg-muted"><span className="font-mono">{b.slug}</span> · {b.country} · {b.currency} · {b.time_zone}{b.email ? ` · ${b.email}` : ""}{b.phone ? ` · ${b.phone}` : ""}</p>
        </div>
        {b.status === "deleted" ? null : <Button loading={opening === b.id} onClick={() => void openStore(b)}><LogIn className="h-4 w-4" /> Sign in as super admin</Button>}
        <a href={`/store/${b.slug}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border-strong px-4 text-sm font-medium text-primary hover:bg-primary/8">Storefront <ExternalLink className="h-4 w-4" /></a>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Account</CardTitle></CardHeader>
          <CardBody>
            <KeyValue items={[
              { label: "Plan", value: b.plan ? `${b.plan.name} (${b.plan.code})` : "None" },
              { label: "Status", value: <Badge variant={businessStatusVariant(b.status)}>{titleCase(b.status)}</Badge> },
              { label: "Trial ends", value: b.trial_ends_on ? `${formatDate(b.trial_ends_on)} (${b.trial_days_left}d)` : "-" },
              { label: "Staff", value: b.staff },
              { label: "Devices", value: b.devices },
              { label: "Orders, 30 days", value: b.orders_30_days },
              { label: "Last order", value: b.last_order_at ? formatDateTime(b.last_order_at) : "Never" },
              { label: "Created", value: formatDateTime(b.created_at) },
            ]} />
            <h4 className="mb-1.5 mt-5 text-[12px] font-semibold uppercase tracking-[0.04em] text-fg-muted">Branches</h4>
            {b.branches.length === 0 ? <p className="text-sm text-fg-muted">No branches</p> : (
              <ul className="space-y-1 text-sm">
                {b.branches.map((br) => <li key={br.id} className="flex items-center justify-between gap-2"><span>{br.name} <span className="font-mono text-xs text-fg-muted">{br.code}</span>{br.city ? <span className="text-fg-secondary"> · {br.city}</span> : null}</span>{br.is_main ? <Badge variant="primary">Main</Badge> : br.archived_at ? <Badge variant="outline">Archived</Badge> : null}</li>)}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader><CardTitle>Lifecycle</CardTitle></CardHeader>
          <CardBody className="space-y-5">
            <div>
              <h4 className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.04em] text-fg-muted">Change status</h4>
              <p className="mb-2 text-sm text-fg-secondary">{BUSINESS_STATUS_HINTS[b.status as BusinessStatus] ?? ""}</p>
              <div className="flex gap-2">
                <Select value={nextStatus} onChange={(e) => setNextStatus(e.target.value as BusinessStatus)} aria-label="New status">
                  {BUSINESS_STATUSES.map((s) => <option key={s} value={s} disabled={s === b.status}>{titleCase(s)}{s === b.status ? " (current)" : ""}</option>)}
                </Select>
                <Button variant={nextStatus === "deleted" ? "destructive" : "secondary"} disabled={nextStatus === b.status} onClick={() => setStatusOpen(true)}>Change</Button>
              </div>
            </div>
            <div>
              <h4 className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.04em] text-fg-muted">Trial end</h4>
              <div className="flex gap-2">
                <Input type="date" value={trialEnd ?? b.trial_ends_on ?? ""} onChange={(e) => setTrialEnd(e.target.value)} aria-label="Trial ends on" />
                <Button variant="secondary" disabled={trialEnd === null || trialEnd === (b.trial_ends_on ?? "")} loading={patch.isPending} onClick={saveTrial}>Save</Button>
              </div>
              <p className="mt-1 text-xs text-fg-muted">Extending a trial keeps the business on the free trial until this date. Clear to remove the date.</p>
            </div>
            <div>
              <h4 className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.04em] text-fg-muted">Plan</h4>
              <div className="flex gap-2">
                <Select value={planId ?? currentPlanId ?? ""} onChange={(e) => setPlanId(e.target.value)} aria-label="Plan">
                  {!currentPlanId ? <option value="">No plan</option> : null}
                  {(plans.data?.data ?? []).map((pl) => <option key={pl.id} value={pl.id}>{pl.name} ({pl.code}){pl.active ? "" : " · inactive"}</option>)}
                </Select>
                <Button variant="secondary" disabled={!planId || planId === currentPlanId} loading={patch.isPending} onClick={() => patch.mutate({ plan_id: planId }, { onSuccess: () => setPlanId(null) })}>Save</Button>
              </div>
              <p className="mt-1 text-xs text-fg-muted">{b.plan ? `Now on ${b.plan.name}: ${Object.entries(b.plan.limits).map(([k, v]) => `${titleCase(k)} ${v ?? "unlimited"}`).join(", ")}.` : "No plan yet."} The business can also pick a plan from its own Billing page.</p>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Store access</CardTitle>
            <Link href={`/super/activity?business_id=${b.id}`} className="text-sm font-medium text-primary hover:underline">Activity</Link>
          </CardHeader>
          <CardBody className="space-y-4">
            <p className="text-sm text-fg-secondary">Sign in as super admin opens this store&apos;s admin for four hours, without asking its owner. What you do there shows on the Activity page under Super admin, not in the store&apos;s own Audit Logs. Staff, devices, billing and sign-in details stay closed.</p>
            {b.support_sessions.length === 0 ? <p className="text-sm text-fg-muted">Nobody has opened this store yet.</p> : (
              <ul className="divide-y rounded-xl border">
                {b.support_sessions.map((s) => (
                  <li key={s.id} className="space-y-1.5 px-4 py-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={supportSessionStatusVariant(s.status, s.active)}>{s.status === "approved" && !s.active ? "Expired" : titleCase(s.status)}</Badge>
                      <span className="text-xs text-fg-muted" title={formatDateTime(s.created_at)}>{formatDateTime(s.created_at)}</span>
                      {s.expires_at ? <span className="text-xs text-fg-muted">· {s.active ? "ends" : "ended"} {formatDateTime(s.expires_at)}</span> : null}
                    </div>
                    <p className="text-fg-secondary">{s.reason}</p>
                  </li>
                ))}
              </ul>
            )}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <h4 className="text-[12px] font-semibold uppercase tracking-[0.04em] text-fg-muted">Open support requests</h4>
                <Link href={`/super/support?business_id=${b.id}`} className="text-xs font-medium text-primary hover:underline">All requests</Link>
              </div>
              {openRequests.isLoading ? <Loading /> : (openRequests.data?.data.length ?? 0) === 0 ? <p className="text-sm text-fg-muted">Nothing open from this business.</p> : (
                <ul className="divide-y rounded-xl border">
                  {openRequests.data!.data.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
                      <Badge variant={supportRequestCategoryVariant(r.category)}>{titleCase(r.category)}</Badge>
                      <span className="min-w-0 flex-1 truncate font-medium">{r.subject}</span>
                      <span className="text-xs text-fg-muted">{formatDate(r.created_at)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardBody>
        </Card>
      </div>

      <Dialog open={statusOpen} onClose={() => setStatusOpen(false)} size="sm" title={`Set ${b.name} to ${titleCase(nextStatus)}?`} description={BUSINESS_STATUS_HINTS[nextStatus]}
        footer={<>
          <Button variant="secondary" onClick={() => setStatusOpen(false)}>Cancel</Button>
          <Button variant={nextStatus === "deleted" ? "destructive" : "primary"} disabled={deletedGuard} loading={patch.isPending} onClick={changeStatus}>{nextStatus === "deleted" ? "Delete business" : `Set ${titleCase(nextStatus)}`}</Button>
        </>}>
        {nextStatus === "deleted" ? (
          <Field label={`Type the slug to confirm: ${b.slug}`} hint="Staff and tills lose access at once.">
            <Input value={typedSlug} onChange={(e) => setTypedSlug(e.target.value)} autoFocus className="font-mono" />
          </Field>
        ) : null}
      </Dialog>
    </>
  );
}

function Logo({ src, name }: { src: string | null; name: string }) {
  const [broken, setBroken] = useState(false);
  const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
  // eslint-disable-next-line @next/next/no-img-element
  if (src && !broken) return <img src={src} alt="" onError={() => setBroken(true)} className="h-14 w-14 shrink-0 rounded-xl border bg-card object-contain p-1" />;
  return <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-primary-soft text-lg font-bold text-primary-ink" aria-hidden="true">{initials || "?"}</span>;
}
