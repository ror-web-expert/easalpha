"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Wallet, Coins, BookOpen, Save, Eye } from "lucide-react";
import { api } from "@/lib/api";
import type { Customer, Ledger, WhatsappTemplate } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { useCan } from "@/store/auth";
import { Cards, PageHeader } from "@/components/admin/page";
import { useAction, useList } from "@/components/admin/crud";
import { useSettings } from "@/components/admin/settings-screen";
import { CustomerPicker } from "@/components/admin/customers-picker";
import { balanceLabel, renderTemplate, SAMPLE_VARIABLES } from "@/components/admin/marketing-helpers";
import { BulkSendTab, SendLogsTab, TemplatesTab } from "@/components/admin/marketing-whatsapp";
import { BillActions, khataLimitText, SEND_BILL_PERMS } from "@/components/admin/customer-accounts";
import { entryDay, entryDetails, entryKindLabel, entryKindVariant, entryRef, signedMoney } from "@/components/admin/customer-accounts-helpers";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Dialog, EmptyRow, EmptyState, Loading, SummaryCard, Switch, Table, TBody, TD, TH, THead, TR, Tabs } from "@/components/ui";
import { oldNameText } from "@/lib/pos-customers";

// ARFAPOS Customer Account Notifications (24 Dec 2026): tabs Templates, Manual Send, Bulk Send, Send Logs; Save Settings and
// Preview; the four switches (Use Customer Account Notifications, Auto-send on Account Payment, Include Receipt Image, Include
// Logo on Images) are the whatsapp.account.* settings keys; the template variables are listed. Manual Send is EasAlpha's own
// account view: pick a customer, see the balance and entries, and view, download or send the bill on WhatsApp
// (POST /customers/:id/send_bill, which needs SEND_ACCOUNT_BILL or CUSTOMER_ACCOUNT). Templates, Bulk Send and Send Logs are
// the WhatsApp screens the settings page already has; their API needs Settings, Manage.

type Tab = "templates" | "manual" | "bulk" | "logs";
const SWITCHES: { key: string; label: string; hint: string }[] = [
  { key: "whatsapp.account.master_enabled", label: "Use Customer Account Notifications", hint: "Off disables every WhatsApp send button everywhere." },
  { key: "whatsapp.account.auto_send_on_payment", label: "Auto-send on Account Payment", hint: "Send the account statement when a customer pays on account." },
  { key: "whatsapp.account.receipt_image", label: "Include Receipt Image", hint: "Attach the receipt as an image." },
  { key: "whatsapp.account.store_logo", label: "Include Logo on Images", hint: "Print the store logo on images." },
];
/** The spec's template variables. phone, subtotal and order_date are listed as the spec writes them; the API fills the others. */
const VARIABLES = ["customer_name", "phone", "order_number", "order_total", "subtotal", "order_items", "discount", "service_charge", "loyalty_points", "previous_balance", "new_balance", "order_date", "business_name"];
const API_VARIABLES = new Set(["customer_name", "order_number", "order_total", "order_items", "discount", "service_charge", "loyalty_points", "previous_balance", "new_balance", "business_name"]);
const DEFAULT_STATEMENT = "{business_name}: {customer_name} (Khata {khata_no}), your account balance is Rs {new_balance}. Thank you.";

export default function CustomerAccountPage() {
  const can = useCan();
  const canSettings = can("settings.manage");
  const settings = useSettings();
  const keys = settings.data?.groups.store?.screens["WhatsApp"] ?? [];
  const saved = Object.fromEntries(SWITCHES.map((s) => [s.key, keys.find((k) => k.key === s.key)?.value === true]));
  const [edited, setEdited] = useState<Record<string, boolean> | null>(null);
  const values = edited ?? saved;
  useEffect(() => { setEdited(null); }, [settings.data?.version]);
  const save = useAction<Record<string, boolean>, { version: number }>(["settings", "whatsapp_variables"], (v) => api("/settings", { method: "PATCH", body: { values: v } }), "Settings saved");
  const dirty = !!edited && SWITCHES.some((s) => edited[s.key] !== saved[s.key]);
  const master = values["whatsapp.account.master_enabled"];
  const [tab, setTab] = useState<Tab>("templates");
  const [preview, setPreview] = useState(false);
  const templates = useList<WhatsappTemplate>("whatsapp_templates", "/whatsapp/templates", {}, canSettings && preview);
  const statement = templates.data?.find((t) => t.name === "account_statement" && !t.shared) ?? templates.data?.find((t) => t.name === "account_statement");
  return (
    <>
      <PageHeader icon={Wallet} title="Customer Account Notifications" description="WhatsApp templates and sending for khata bills: what goes out when an order lands on an account or a payment comes in, one customer's bill by hand, everyone who owes at once, and what was sent." actions={<>
        <Button onClick={() => edited && save.mutate(Object.fromEntries(SWITCHES.filter((s) => edited[s.key] !== saved[s.key]).map((s) => [s.key, edited[s.key]])), { onSuccess: () => setEdited(null) })} disabled={!canSettings || !dirty} loading={save.isPending} title={canSettings ? undefined : "Needs Settings, Manage"}><Save className="h-4 w-4" /> Save Settings</Button>
        <Button variant="secondary" onClick={() => setPreview(true)}><Eye className="h-4 w-4" /> Preview</Button>
      </>} />
      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Sending</CardTitle>{settings.isLoading ? <span className="text-xs text-fg-muted">Loading</span> : <Badge variant={master ? "success" : "warning"}>{master ? "On" : "Off"}</Badge>}</CardHeader>
          <CardBody className="grid gap-3 sm:grid-cols-2">
            {SWITCHES.map((s) => (
              <div key={s.key} className="rounded-lg border px-3 py-2">
                <Switch checked={!!values[s.key]} disabled={!canSettings || settings.isLoading} onChange={(v) => setEdited({ ...values, [s.key]: v })} label={s.label} />
                <p className="mt-1 text-xs text-fg-muted">{s.hint}</p>
              </div>
            ))}
            {!canSettings ? <p className="text-xs text-fg-muted sm:col-span-2">Changing these needs Settings, Manage.</p> : null}
          </CardBody>
        </Card>
        <Card>
          <CardHeader><CardTitle>Template variables</CardTitle></CardHeader>
          <CardBody>
            <div className="flex flex-wrap gap-1.5">{VARIABLES.map((v) => <span key={v} className={cn("rounded-full border px-2.5 py-0.5 font-mono text-xs", API_VARIABLES.has(v) ? "border-border-strong text-primary" : "text-fg-muted")} title={API_VARIABLES.has(v) ? undefined : "Listed by the spec; not filled by EasAlpha yet"}>{`{${v}}`}</span>)}</div>
            <p className="mt-2 text-xs text-fg-muted">Write them in curly braces in a template. Grey ones are not filled yet.</p>
          </CardBody>
        </Card>
      </div>
      <Tabs value={tab} onChange={setTab} className="mb-4" size="lg" items={[{ value: "templates", label: "Templates" }, { value: "manual", label: "Manual Send" }, { value: "bulk", label: "Bulk Send" }, { value: "logs", label: "Send Logs" }]} />
      {tab === "manual" ? <ManualSend /> : !canSettings ? (
        <EmptyState icon={Wallet} title="Needs Settings, Manage" hint="Templates, bulk sending and the send log are managed by an owner or a manager with the Settings permission." />
      ) : tab === "templates" ? <TemplatesTab /> : tab === "bulk" ? <BulkSendTab disabled={!master} /> : <SendLogsTab />}
      <Dialog open={preview} onClose={() => setPreview(false)} title="Preview" description="The account statement as a customer reads it, with sample values." size="sm" footer={<Button onClick={() => setPreview(false)}>Close</Button>}>
        {canSettings && templates.isLoading ? <Loading /> : <p className="whitespace-pre-wrap rounded-md bg-muted px-3 py-2 text-sm">{renderTemplate(statement?.body ?? DEFAULT_STATEMENT, SAMPLE_VARIABLES)}</p>}
        {!master ? <p className="mt-2 text-xs text-warning-ink">Sending is off: this message would not go out until Use Customer Account Notifications is on.</p> : null}
      </Dialog>
    </>
  );
}

/** Manual Send: one account at a glance with its bill, which can be viewed, downloaded or sent on WhatsApp. */
function ManualSend() {
  const can = useCan();
  const canSend = can(...SEND_BILL_PERMS);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const q = useQuery({ queryKey: ["ledger", customer?.id], queryFn: () => api<Ledger>(`/customers/${customer!.id}/ledger`), enabled: !!customer });
  const c = q.data?.customer ?? customer;
  const recent = [...(q.data?.entries ?? [])].reverse().slice(0, 10);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="w-full max-w-xl"><CustomerPicker value={customer} onChange={(v) => { setCustomer(v); setNotice(null); }} autoFocus /></div>
        {c ? <>
          <Link href={`/admin/customers/payments?customer_id=${c.id}`}><Button variant="secondary"><Coins className="h-4 w-4" /> Payments</Button></Link>
          <Link href={`/admin/customers/ledger?customer_id=${c.id}`}><Button variant="secondary"><BookOpen className="h-4 w-4" /> Full ledger</Button></Link>
        </> : null}
      </div>
      {!customer ? <EmptyState icon={Wallet} title="Pick a customer" hint="Search by name, phone, khata no, roll or room, then send their bill." /> : q.isLoading ? <Loading /> : c ? (
        <>
          {!canSend ? <p className="mb-4 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning-ink">Your role cannot send account bills. Ask an owner for the Send Account Bill or Customer Account permission.</p> : null}
          <Cards>
            <SummaryCard label={balanceLabel(c.balance_minor)} value={formatMoney(Math.abs(c.balance_minor))} sub={khataLimitText(c.credit_limit_minor)} tone={c.balance_minor > 0 ? "danger" : "success"} />
            <SummaryCard label="Khata No." value={c.khata_no ?? "-"} sub={[oldNameText(c), c.phone ?? "No phone", c.member_no ? `Roll ${c.member_no}` : null, c.room ? `Room ${c.room}` : null].filter(Boolean).join(" · ")} tone="neutral" />
            <SummaryCard label="Orders" value={c.orders_count} sub={c.last_order_at ? `Last ${formatDateTime(c.last_order_at)}` : "No orders yet"} />
            <SummaryCard label="Overdue (31+ days)" value={formatMoney(q.data ? q.data.aging["31_60"] + q.data.aging["61_90"] + q.data.aging.over_90 : 0)} sub={q.data ? `Current ${formatMoney(q.data.aging.current)}` : ""} tone="warning" />
          </Cards>
          {!c.is_walk_in ? (
            <Card className="mb-4">
              <CardHeader><CardTitle>Bill</CardTitle><span className="text-xs text-fg-muted">Last month unless you choose other dates</span></CardHeader>
              <CardBody className="space-y-3">
                <BillActions customer={c} picker onResult={(text, ok) => setNotice({ text, ok })} />
                {notice ? <p className={cn("rounded-md px-3 py-2 text-sm", notice.ok ? "bg-success-soft text-success-ink" : "bg-muted")}>{notice.text}</p> : null}
              </CardBody>
            </Card>
          ) : null}
          <Card>
            <CardHeader><CardTitle>Recent entries</CardTitle><span className="text-xs text-fg-muted">Latest 10 of {q.data?.entries.length ?? 0}</span></CardHeader>
            <CardBody className="p-0">
              <Table>
                <THead><tr><TH>Date</TH><TH>Entry</TH><TH>Order / ref</TH><TH>Details</TH><TH right>Amount</TH><TH right>Balance</TH></tr></THead>
                <TBody>
                  {recent.length ? recent.map((e) => (
                    <TR key={`${e.kind}-${e.ref}`} className={e.reversed ? "text-fg-muted" : undefined}>
                      <TD className="whitespace-nowrap text-fg-secondary" title={formatDateTime(e.at)}>{formatDate(entryDay(e))}</TD>
                      <TD className="whitespace-nowrap"><Badge variant={entryKindVariant(e.kind)}>{entryKindLabel(e.kind, e.amount_minor)}</Badge>{e.reversed ? <Badge variant="outline" className="ml-1.5">Reversed</Badge> : null}</TD>
                      <TD className="font-mono text-xs">{entryRef(e) || "-"}</TD>
                      <TD className="max-w-80 truncate text-fg-secondary" title={entryDetails(e)}>{entryDetails(e) || "-"}</TD>
                      <TD right className={cn(e.reversed && "line-through", !e.reversed && (e.amount_minor < 0 ? "text-success" : "text-danger"))}>{signedMoney(e.amount_minor)}</TD>
                      <TD right className="font-medium">{formatMoney(e.balance_minor)}</TD>
                    </TR>
                  )) : <EmptyRow colSpan={6}>No account activity yet.</EmptyRow>}
                </TBody>
              </Table>
            </CardBody>
          </Card>
        </>
      ) : null}
    </>
  );
}
