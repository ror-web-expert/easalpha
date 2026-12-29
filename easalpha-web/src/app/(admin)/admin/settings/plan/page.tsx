"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BadgeDollarSign, CreditCard, MessageCircle, Phone, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import type { Billing, BillingInvoice, BillingPlan, BillingSubscription } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { Cards, PageHeader } from "@/components/admin/page";
import { useAction } from "@/components/admin/crud";
import { noAccessFor, RequirePermission } from "@/components/admin/no-access";
import { usePlatform } from "@/components/admin/help-support";
import { whatsappHref } from "@/components/admin/help-helpers";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Dialog, EmptyRow, Field, Input, Loading, Select, SummaryCard, Table, TBody, TD, TH, THead, TR, type BadgeVariant } from "@/components/ui";
import { EXTRA_TILL_MINOR, YEARLY_TERMS, billingCurrency, includedTills, invoicesTotalLabel, planEstimate, planLimitLabel, planListMonthlyMinor, planMonthlyMinor, discountPercent } from "@/lib/plan-price";

// SPEC Plan: the subscription tier (Business in the reviewed account), trial or subscription state, invoices, and
// how to pay. Choosing a plan issues an invoice; the owner reports the payment and EasAlpha confirms it.
// ARFAPOS Plan & Billing (24 Dec 2026): cards Current plan | Cashier limit | Monthly price | Expiry, buttons Refresh |
// Call Support | Message Support, the add-ons list, Compare Plans and Extra Branch Pricing. Billing is manual (an
// invoice EasAlpha confirms), so an add-on is requested through support rather than switched on here.

const ADDONS: { name: string; text: string; feature?: string }[] = [
  { name: "WhatsApp Bot", text: "Receipts, statements and reminders sent to customers over WhatsApp.", feature: "whatsapp" },
  { name: "Daily WhatsApp Reports", text: "The day's summary on the owner's WhatsApp at close." },
  { name: "Priority Support", text: "Answers within the hour on working days." },
  { name: "FBR ePOS Integration", text: "Every invoice reported to FBR with its fiscal number on the receipt." },
  { name: "Owner Mobile App", text: "Sales, stock and cash on the owner's phone." },
];
/** The plan's branch allowance and what one more costs: the extra-till price stands in until branch pricing is published. */
function branchesLabel(limits: Record<string, number | null> | undefined): string {
  if (!limits || !("branches" in limits)) return "1 branch";
  const n = limits.branches;
  return n === null ? "Unlimited branches" : `${n} branch${n === 1 ? "" : "es"}`;
}

function invoiceVariant(status: string): BadgeVariant {
  switch (status) {
    case "paid": case "confirmed": return "success";
    case "reported": return "info";
    case "overdue": return "danger";
    case "void": case "cancelled": return "neutral";
    default: return "warning";
  }
}
function subscriptionVariant(status: string | undefined): BadgeVariant {
  switch (status) {
    case "active": return "success";
    case "trialing": return "info";
    case "past_due": case "grace": return "warning";
    case "cancelled": case "suspended": case "expired": return "danger";
    default: return "neutral";
  }
}

// GET /billing answers billing.manage or settings.manage (review R5: without them the page waited on it for ever).
export default function PlanPage() {
  return <RequirePermission perms={["billing.manage", "settings.manage"]}><PlanBody /></RequirePermission>;
}

function PlanBody() {
  const q = useQuery({ queryKey: ["billing"], queryFn: () => api<Billing>("/billing") });
  const platform = usePlatform();
  const [choose, setChoose] = useState<{ plan_code: string; cycle: "monthly" | "yearly"; tills: string } | null>(null);
  const [report, setReport] = useState<{ invoice: BillingInvoice; method: string; reference: string } | null>(null);
  const chooseM = useAction<{ plan_code: string; cycle: string; tills: number }>(["billing", "business"], (body) => api("/billing/choose_plan", { method: "POST", body: { ...body, period: body.cycle } }), "Plan chosen and invoice issued");
  const reportM = useAction<{ id: string; method: string; reference: string }>(["billing"], ({ id, ...body }) => api(`/billing/invoices/${id}/report_payment`, { method: "POST", body }), "Payment reported; EasAlpha will confirm it");
  const denied = noAccessFor(q.error);
  if (denied) return denied;
  if (q.isLoading || !q.data) return <Loading />;
  const b = q.data;
  const sub = b.subscription;
  const biz = b.business;
  // A cancelled or expired subscription row must not outrank the plan the business is actually on.
  const liveSub = sub && ["active", "trialing", "past_due"].includes(String(sub.status)) ? sub : null;
  const current = b.plans.find((p) => p.code === (liveSub?.plan_code ?? biz.plan?.code));
  // An invoice is open, reported, paid or void (Invoice::STATUSES in the API). 29 Dec 2026 review: this page tested
  // unpaid, pending, overdue and issued, which the API never sends, so the card always read "0, Nothing due" and no
  // invoice ever offered Report payment, the one way an owner can tell EasAlpha about a payment.
  const due = b.invoices.filter((i) => i.status === "open");
  const reported = b.invoices.filter((i) => i.status === "reported");
  const pi = b.payment_instructions;
  const cur = billingCurrency(biz.country);
  // Tills in use against the plan's allowance; the usage row carries no limit when extra tills are paid per till, so the
  // plan's own included count (or the tills paid for) stands in.
  const tillsAllowed = current ? (includedTills(current) === null ? null : Math.max(includedTills(current) ?? 1, sub?.tills ?? 0)) : null;
  const cashierLimit = b.usage?.tills ? { used: b.usage.tills.used, limit: b.usage.tills.limit ?? tillsAllowed } : current ? { used: 0, limit: tillsAllowed } : null;
  const monthly = current ? planMonthlyMinor(current, cur) : null;
  const expiry = sub?.current_period_end ?? (biz.status === "trial" ? biz.trial_ends_on : null);
  const expiryDays = expiry ? Math.ceil((new Date(expiry).getTime() - Date.now()) / 86_400_000) : null;
  const plat = platform.data;
  const waHref = whatsappHref(plat?.support_whatsapp, `Hello ${plat?.product_name ?? "EasAlpha"} support, this is ${biz.name}. About our plan: `);
  const addonHref = (name: string) => whatsappHref(plat?.support_whatsapp, `Hello ${plat?.product_name ?? "EasAlpha"} support, this is ${biz.name}. Please add "${name}" to our plan.`);
  const includedFeature = (feature?: string) => !!feature && (feature in (current?.features ?? {}) ? !!current?.features[feature] : false);
  return (
    <>
      <PageHeader icon={BadgeDollarSign} title="Plan & Billing" description="Subscription, add-ons and plan comparison: your tier, what it allows, and the invoices behind it." actions={<>
        <Button variant="secondary" onClick={() => q.refetch()} loading={q.isFetching}><RefreshCw className="h-4 w-4" /> Refresh</Button>
        {plat?.support_phone ? <a href={`tel:${plat.support_phone.replace(/[^+\d]/g, "")}`}><Button variant="secondary"><Phone className="h-4 w-4" /> Call Support</Button></a> : <Button variant="secondary" disabled title="No support phone is published"><Phone className="h-4 w-4" /> Call Support</Button>}
        {waHref ? <a href={waHref} target="_blank" rel="noreferrer"><Button variant="secondary"><MessageCircle className="h-4 w-4" /> Message Support</Button></a> : <Button variant="secondary" disabled title="No support WhatsApp is published"><MessageCircle className="h-4 w-4" /> Message Support</Button>}
        <Button onClick={() => setChoose({ plan_code: current?.code ?? b.plans[0]?.code ?? "", cycle: (sub?.billing_cycle as "monthly" | "yearly") ?? "monthly", tills: String(sub?.tills ?? 1) })}><CreditCard className="h-4 w-4" /> Choose plan</Button>
      </>} />
      <Cards>
        <SummaryCard label="Current plan" value={current?.name ?? biz.plan?.name ?? "None"} sub={sub ? `${titleCase(sub.billing_cycle)} · ${tillsLabel(current ? includedTills(current) : 1, sub.tills)}` : biz.status === "trial" ? "On trial" : ""} />
        <SummaryCard label="Cashier limit" value={cashierLimit ? (cashierLimit.limit == null ? "Unlimited" : `${cashierLimit.used} / ${cashierLimit.limit}`) : "-"} sub={cashierLimit?.limit == null ? "Tills on this plan" : "Tills in use of the plan's allowance"} tone={cashierLimit?.limit != null && cashierLimit.used >= cashierLimit.limit ? "warning" : "neutral"} />
        <SummaryCard label="Monthly price" value={monthly === null ? "-" : formatMoney(monthly, cur)} sub={sub?.billing_cycle === "yearly" ? "Billed yearly: twelve months for the price of ten" : "Per month, before extra tills"} tone="info" />
        <SummaryCard label="Expiry" value={expiry ? formatDate(expiry) : "-"} sub={expiry ? (expiryDays !== null && expiryDays >= 0 ? `${expiryDays} day${expiryDays === 1 ? "" : "s"} left` : "Expired") : "No end date"} tone={expiryDays !== null && expiryDays <= 7 ? "warning" : "neutral"} />
      </Cards>
      <Cards>
        <SummaryCard label="State" value={<Badge variant={subscriptionVariant(sub?.status ?? biz.status)} className="text-sm">{titleCase(sub?.status ?? biz.status)}</Badge>}
          sub={biz.trial_ends_on && (sub?.status === "trialing" || biz.status === "trial") ? `Trial ends ${formatDate(biz.trial_ends_on)} (${biz.trial_days_left} days left)` : sub?.current_period_end ? `Period ends ${formatDate(sub.current_period_end)}` : ""} tone="info" />
        <SummaryCard label="Open invoices" value={due.length + reported.length} sub={openInvoicesNote(due, reported)} tone={due.length ? "warning" : reported.length ? "info" : "success"} />
        <SummaryCard label="Grace period" value={sub?.grace_ends_on ? formatDate(sub.grace_ends_on) : "-"} sub={sub?.grace_ends_on ? "Pay before this date to keep selling" : "Not in grace"} tone={sub?.grace_ends_on ? "danger" : "neutral"} />
      </Cards>
      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Compare Plans</CardTitle></CardHeader>
          <CardBody className="grid gap-3 sm:grid-cols-3">
            {b.plans.map((p) => (
              <div key={p.code} className={`rounded-md border p-3 ${p.code === current?.code ? "border-primary bg-primary-soft/40" : ""}`}>
                <div className="flex items-center justify-between"><span className="font-medium">{p.name}</span>{p.code === current?.code ? <Badge variant="primary">current</Badge> : null}</div>
                {planListMonthlyMinor(p, cur) ? <div className="mt-1 flex items-center gap-2 text-xs"><s className="tabular text-fg-muted">{formatMoney(planListMonthlyMinor(p, cur)!, cur)}</s><Badge variant="success">{discountPercent(planListMonthlyMinor(p, cur)!, planMonthlyMinor(p, cur))}% off</Badge></div> : null}
                <div className="mt-1 text-2xl tabular">{formatMoney(planMonthlyMinor(p, cur), cur)}<span className="text-xs text-fg-muted"> / month</span></div>
                <ul className="mt-2 space-y-0.5 text-xs text-fg-secondary">
                  {Object.entries(p.limits ?? {}).map(([k, v]) => <li key={k}>{planLimitLabel(k)}: {v ?? "unlimited"}</li>)}
                </ul>
              </div>
            ))}
            {!b.plans.length ? <p className="text-sm text-fg-muted sm:col-span-3">No plans are published yet.</p> : null}
          </CardBody>
        </Card>
        <Card>
          <CardHeader><CardTitle>Usage</CardTitle></CardHeader>
          <CardBody className="space-y-2 text-sm">
            {Object.entries(b.usage ?? {}).map(([k, u]) => (
              <div key={k} className="flex items-center justify-between"><span className="text-fg-secondary">{planLimitLabel(k)}</span><span className={`font-medium tabular ${u.limit != null && u.used >= u.limit ? "text-danger" : ""}`}>{u.used}{u.limit != null ? ` / ${u.limit}` : ""}</span></div>
            ))}
            {pi.provider === "paddle" ? <p className="pt-2 text-xs text-fg-muted">Card payments are handled by Paddle.</p> : (
              <div className="pt-2 text-xs text-fg-muted">
                <p className="font-medium text-fg">How to pay</p>
                {pi.jazzcash ? <p>JazzCash: <span className="font-mono">{pi.jazzcash}</span></p> : null}
                {pi.easypaisa ? <p>Easypaisa: <span className="font-mono">{pi.easypaisa}</span></p> : null}
                {pi.bank ? <p>Bank: <span className="font-mono">{pi.bank}</span></p> : null}
                {!pi.jazzcash && !pi.easypaisa && !pi.bank ? <p>Payment details are shared on the invoice.</p> : null}
                <p className="mt-1">After paying, report the payment on the invoice and EasAlpha confirms it.</p>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><div><CardTitle>Add-ons</CardTitle><p className="mt-0.5 text-sm text-fg-secondary">Extras on top of the plan. Ask support to add one and it goes on the next invoice.</p></div></CardHeader>
          <CardBody className="divide-y">
            {ADDONS.map((a) => {
              const included = includedFeature(a.feature);
              const href = addonHref(a.name);
              return (
                <div key={a.name} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0"><div className="flex items-center gap-2 text-sm font-medium">{a.name}{included ? <Badge variant="success">Included</Badge> : <Badge variant="neutral">Add-on</Badge>}</div><p className="text-xs text-fg-secondary">{a.text}</p></div>
                  {included ? null : href ? <a href={href} target="_blank" rel="noreferrer"><Button size="sm" variant="soft"><MessageCircle className="h-4 w-4" /> Ask support</Button></a> : <Button size="sm" variant="soft" disabled>Ask support</Button>}
                </div>
              );
            })}
          </CardBody>
        </Card>
        <Card>
          <CardHeader><CardTitle>Extra Branch Pricing</CardTitle></CardHeader>
          <CardBody className="space-y-2 text-sm">
            <p className="text-fg-secondary">{current ? `${current.name} includes ${branchesLabel(current.limits).toLowerCase()}.` : "Pick a plan to see its branch allowance."}</p>
            <div className="flex items-center justify-between"><span className="text-fg-secondary">Each extra till</span><span className="font-medium tabular">{formatMoney(EXTRA_TILL_MINOR[cur], cur)} / month</span></div>
            <div className="flex items-center justify-between"><span className="text-fg-secondary">Each extra branch</span><span className="font-medium">On request</span></div>
            <p className="pt-1 text-xs text-fg-muted">A branch brings its own tills, devices and business day. Message support for a quote; it is added to the next invoice.</p>
          </CardBody>
        </Card>
      </div>
      <Table>
        <THead><tr><TH>Invoice</TH><TH>Period</TH><TH>Issued</TH><TH>Due</TH><TH right>Amount</TH><TH>Status</TH><TH>Payment</TH><TH right></TH></tr></THead>
        <TBody>
          {b.invoices.length ? b.invoices.map((i) => (
            <TR key={i.id}>
              <TD className="font-mono text-sm">{i.number}</TD>
              <TD className="text-fg-secondary">{i.period_label ?? "-"}</TD>
              <TD className="text-fg-secondary">{formatDate(i.created_at)}</TD>
              <TD className="text-fg-secondary">{i.due_on ? formatDate(i.due_on) : "-"}</TD>
              <TD right className="font-medium">{formatMoney(i.amount_minor, i.currency)}</TD>
              <TD><Badge variant={invoiceVariant(i.status)}>{titleCase(i.status)}</Badge></TD>
              <TD className="text-xs text-fg-secondary">{i.payment_method ? `${titleCase(i.payment_method)} ${i.payment_reference ?? ""}` : "-"}{i.reported_at ? <span className="block">Reported {formatDateTime(i.reported_at)}</span> : null}{i.confirmed_at ? <span className="block text-success">Confirmed {formatDateTime(i.confirmed_at)}</span> : null}</TD>
              <TD right>
                {i.status === "open" ? <Button size="sm" variant="soft" onClick={() => setReport({ invoice: i, method: "jazzcash", reference: "" })}>Report payment</Button>
                  : i.status === "reported" ? <Button size="sm" variant="ghost" onClick={() => setReport({ invoice: i, method: i.payment_method ?? "jazzcash", reference: i.payment_reference ?? "" })}>Change reference</Button> : null}
              </TD>
            </TR>
          )) : <EmptyRow colSpan={8}>No invoices yet.</EmptyRow>}
        </TBody>
      </Table>
      <Dialog open={!!choose} onClose={() => setChoose(null)} title="Choose a plan" description="An invoice is issued for the first period; it replaces an earlier invoice that is still open. The plan changes once it is paid, or straight away during the trial." size="sm"
        footer={<><Button variant="secondary" onClick={() => setChoose(null)}>Cancel</Button><Button loading={chooseM.isPending} disabled={!choose?.plan_code} onClick={() => choose && chooseM.mutate({ plan_code: choose.plan_code, cycle: choose.cycle, tills: Math.max(1, Number(choose.tills) || 1) }, { onSuccess: () => setChoose(null) })}>Issue invoice</Button></>}>
        {choose ? (
          <div className="space-y-3">
            <Field label="Plan"><Select value={choose.plan_code} onChange={(e) => setChoose({ ...choose, plan_code: e.target.value })}>{b.plans.map((p) => <option key={p.code} value={p.code}>{p.name} - {formatMoney(planMonthlyMinor(p, cur), cur)}/month</option>)}</Select></Field>
            <Field label="Billing cycle" hint={YEARLY_TERMS}><Select value={choose.cycle} onChange={(e) => setChoose({ ...choose, cycle: e.target.value as "monthly" | "yearly" })}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></Select></Field>
            <Field label="Tills"><Input type="number" min={1} className="tabular" value={choose.tills} onChange={(e) => setChoose({ ...choose, tills: e.target.value })} /></Field>
            {(() => { const p = b.plans.find((x) => x.code === choose.plan_code); if (!p) return null; const inc = includedTills(p); return <p className="rounded-md bg-muted px-3 py-2 text-sm">Invoice for about <span className="font-medium">{formatMoney(planEstimate(p, choose.cycle, Math.max(1, Number(choose.tills) || 1), cur), cur)}</span> per {choose.cycle === "yearly" ? "year" : "month"}. {inc === null ? `${p.name} includes unlimited tills.` : `${p.name} includes ${inc} till${inc === 1 ? "" : "s"}; each extra till is ${formatMoney(EXTRA_TILL_MINOR[cur], cur)} a month.`} The exact amount is on the invoice.{paidPeriodNote(p, choose.cycle, sub)}</p>; })()}
          </div>
        ) : null}
      </Dialog>
      <Dialog open={!!report} onClose={() => setReport(null)} title="Report a payment" description={report ? `Invoice ${report.invoice.number} for ${formatMoney(report.invoice.amount_minor, report.invoice.currency)}` : undefined} size="sm"
        footer={<><Button variant="secondary" onClick={() => setReport(null)}>Cancel</Button><Button loading={reportM.isPending} disabled={!report?.reference} onClick={() => report && reportM.mutate({ id: report.invoice.id, method: report.method, reference: report.reference }, { onSuccess: () => setReport(null) })}>Report</Button></>}>
        {report ? (
          <div className="space-y-3">
            <Field label="Paid by"><Select value={report.method} onChange={(e) => setReport({ ...report, method: e.target.value })}><option value="jazzcash">JazzCash</option><option value="easypaisa">Easypaisa</option><option value="bank">Bank transfer</option><option value="cash">Cash</option></Select></Field>
            <Field label="Transaction reference" hint="The id on your payment receipt"><Input value={report.reference} onChange={(e) => setReport({ ...report, reference: e.target.value })} autoFocus /></Field>
          </div>
        ) : null}
      </Dialog>
    </>
  );
}

/** Under the Open invoices count: what is still to pay, and what the owner reported and EasAlpha has yet to confirm. */
function openInvoicesNote(due: BillingInvoice[], reported: BillingInvoice[]): string {
  if (due.length) return `${invoicesTotalLabel(due)} due${reported.length ? `; ${invoicesTotalLabel(reported)} reported` : ""}`;
  return reported.length ? `${invoicesTotalLabel(reported)} reported; EasAlpha confirms it` : "Nothing due";
}

/** What paying does to a period that is already paid and still running (Billing::Lifecycle.activate! in the API): the
 *  plan the business is on is added to the end of it; another plan starts its own full period on the day the payment is
 *  confirmed. Empty during the trial and once the period has ended. */
function paidPeriodNote(chosen: BillingPlan, cycle: "monthly" | "yearly", sub: BillingSubscription | null): string {
  if (!sub || sub.status !== "active" || !sub.current_period_end || new Date(sub.current_period_end).getTime() <= Date.now()) return "";
  const until = formatDate(sub.current_period_end);
  if (chosen.code === sub.plan_code) return ` You are on ${chosen.name} until ${until}: the ${cycle === "yearly" ? "year" : "month"} you pay for now is added after that day.`;
  return ` ${chosen.name} starts on the day EasAlpha confirms the payment, for a full ${cycle === "yearly" ? "year" : "month"}. The days left on ${sub.plan_name} (until ${until}) are not carried over.`;
}

/** Tills on the current plan: what it includes, or the tills paid for when that is more; Business includes every till. */
function tillsLabel(included: number | null, paid: number): string {
  if (included === null) return "unlimited tills";
  const n = Math.max(included, paid);
  return `${n} till${n === 1 ? "" : "s"}`;
}
