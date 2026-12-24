"use client";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MessageCircle, QrCode, RotateCcw, Save, Smartphone } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { SettingKey, WhatsappConnection, WhatsappProvider, WhatsappUsage } from "@/lib/types";
import { formatDateTime } from "@/lib/dates";
import { toast } from "@/store/toast";
import { PageHeader } from "@/components/admin/page";
import { useAction } from "@/components/admin/crud";
import { SettingsScreenCard, SettingsVersion, useSettings } from "@/components/admin/settings-screen";
import { noAccessFor, RequirePermission } from "@/components/admin/no-access";
import { BulkSendTab, ManualSendTab, SendLogsTab, TemplatesTab } from "@/components/admin/marketing-whatsapp";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Loading, SummaryCard, Tabs } from "@/components/ui";

// SPEC "Account notifications over WhatsApp": a master toggle that disables every send button everywhere, auto-send on
// account payment, optional receipt image, optional store logo on images, plus Templates, Manual Send, Bulk Send and
// Send Logs. The four toggles are settings keys (group store, screen WhatsApp) rendered by the settings registry card.
// Above them, "Connect a phone": messages go out either through the Meta Cloud API (credentials in the card below) or
// through a phone linked by QR, the way WhatsApp Web links a browser.

type Tab = "connection" | "auto_send" | "templates" | "advanced" | "api" | "manual" | "bulk" | "logs";
const PROVIDER_KEY = "whatsapp.provider";
const PAIRING = new Set<WhatsappConnection["status"]>(["qr", "connecting"]);

const STATUS: Record<WhatsappConnection["status"], { label: string; tone: "neutral" | "success" | "warning" | "danger" | "info" }> = {
  disconnected: { label: "Not connected", tone: "neutral" },
  qr: { label: "Waiting for scan", tone: "info" },
  connecting: { label: "Connecting", tone: "info" },
  connected: { label: "Connected", tone: "success" },
  unavailable: { label: "Unavailable", tone: "danger" },
};

// Every WhatsApp call (connection, templates, usage, sends) needs settings.manage (review R5: a manager opening this by
// URL got the settings card around four refused calls).
export default function WhatsappSettingsPage() {
  return <RequirePermission perms={["settings.manage"]}><WhatsappSettings /></RequirePermission>;
}

// ARFAPOS WhatsApp Settings (24 Dec 2026): tabs Connection, Auto-Send (per order type), Templates (preview, character
// count), Advanced (Minimum delay, Maximum delay), WhatsApp API (Business Account ID, Phone Number ID, Access token,
// Message templates, Send a test); header buttons Save Settings | Connect | Reset. EasAlpha's Manual Send, Bulk Send
// and Send Logs tabs follow. Save Settings and Reset act on the settings card of the open tab.
function WhatsappSettings() {
  const settings = useSettings();
  const screens = settings.data?.groups.store?.screens ?? {};
  const allKeys = screens["WhatsApp"] ?? [];
  const providerKey = allKeys.find((k) => k.key === PROVIDER_KEY);
  const keys = allKeys.filter((k) => k.key !== PROVIDER_KEY);
  const master = keys.find((k) => k.key === "whatsapp.account.master_enabled")?.value === true;
  const usage = useQuery({ queryKey: ["whatsapp_usage"], queryFn: () => api<WhatsappUsage>("/whatsapp/usage") });
  const [tab, setTab] = useState<Tab>("connection");
  const pane = useRef<HTMLDivElement>(null);
  const start = useAction<void, WhatsappConnection>(["whatsapp_connection"], () => api("/whatsapp/connection/start", { method: "POST", body: {} }));
  const clickIn = (selector: string, nothing: string) => {
    const btn = pane.current?.querySelector<HTMLButtonElement>(selector);
    if (btn && !btn.disabled) btn.click(); else toast.info(nothing);
  };
  const connect = () => {
    setTab("connection");
    if ((providerKey?.value ?? "cloud") === "web") start.mutate(); else toast.info("Cloud API: enter the credentials under WhatsApp API", "Switch to Link a phone by QR under Connection to pair a phone.");
  };
  const denied = noAccessFor(usage.error);
  if (denied) return denied;
  return (
    <>
      <PageHeader icon={MessageCircle} title="WhatsApp Settings" description="WhatsApp connection, auto-send and templates. Statements and receipts go out from the cashier desktop app; the master toggle switches off every send button everywhere."
        actions={<>
          <Button onClick={() => clickIn("[data-settings-save]", "Nothing to save on this tab")}><Save className="h-4 w-4" /> Save Settings</Button>
          <Button variant="secondary" onClick={connect} loading={start.isPending}><Smartphone className="h-4 w-4" /> Connect</Button>
          <Button variant="secondary" onClick={() => clickIn("[data-settings-reset]", "Nothing to reset on this tab")}><RotateCcw className="h-4 w-4" /> Reset</Button>
        </>} />
      <SettingsVersion version={settings.data?.version} />
      {!master && !settings.isLoading ? <p className="mb-4 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning-ink">Sending is switched off. Templates can still be edited; Manual Send and Bulk Send stay disabled until the master toggle under Connection is on.</p> : null}
      <Tabs value={tab} onChange={setTab} className="mb-4" items={[
        { value: "connection", label: "Connection" }, { value: "auto_send", label: "Auto-Send" }, { value: "templates", label: "Templates" }, { value: "advanced", label: "Advanced" }, { value: "api", label: "WhatsApp API" },
        { value: "manual", label: "Manual Send" }, { value: "bulk", label: "Bulk Send" }, { value: "logs", label: "Send Logs" },
      ]} />
      <div ref={pane}>
        {settings.isLoading ? <Loading /> : tab === "connection" ? (
          <>
            <ConnectPhoneCard providerKey={providerKey} className="mb-4" />
            <div className="grid gap-4 lg:grid-cols-3">
              <SettingsScreenCard screen="Sending" keys={keys} className="lg:col-span-2" showReset />
              <div className="grid gap-4 self-start">
                <SummaryCard label="Messages this month" value={usage.data?.used ?? 0} sub={usage.data?.limit != null ? `of ${usage.data.limit} on the plan` : "No plan limit"} tone={usage.data?.limit != null && usage.data.used >= usage.data.limit ? "danger" : "info"} />
                <SummaryCard label="Sending" value={master ? "On" : "Off"} sub={master ? "Send buttons are live" : "Every send button is disabled"} tone={master ? "success" : "warning"} />
              </div>
            </div>
          </>
        ) : tab === "auto_send" ? (
          <div className="grid gap-4 lg:grid-cols-3">
            <SettingsScreenCard screen="Auto-Send by order type" keys={screens["WhatsApp Auto-Send"] ?? []} className="lg:col-span-2" showReset />
            <Card className="self-start"><CardHeader><CardTitle>How auto-send works</CardTitle></CardHeader><CardBody className="text-sm text-fg-secondary">The receipt goes to the customer on the order as soon as it is paid, using the receipt template under Templates. Account statements on payment are under Connection, Sending.</CardBody></Card>
          </div>
        ) : tab === "templates" ? <TemplatesTab />
        : tab === "advanced" ? (
          <div className="grid gap-4 lg:grid-cols-3">
            <SettingsScreenCard screen="Advanced" keys={screens["WhatsApp Advanced"] ?? []} className="lg:col-span-2" showReset />
            <Card className="self-start"><CardHeader><CardTitle>Why a delay</CardTitle></CardHeader><CardBody className="text-sm text-fg-secondary">A bulk send waits a random time between the minimum and maximum between messages, so a linked phone is not flagged for sending too fast.</CardBody></Card>
          </div>
        ) : tab === "api" ? (
          <div className="grid gap-4 lg:grid-cols-3">
            <SettingsScreenCard screen="WhatsApp API" keys={screens["WhatsApp API"] ?? []} className="lg:col-span-2" showReset />
            <div className="grid gap-4 self-start">
              <Card>
                <CardHeader><CardTitle>Message templates</CardTitle></CardHeader>
                <CardBody className="space-y-3 text-sm text-fg-secondary">
                  <p>The Cloud API only sends templates Meta has approved. Keep the names here the same as under Templates.</p>
                  <Button variant="secondary" size="sm" onClick={() => setTab("templates")}>Open Templates</Button>
                </CardBody>
              </Card>
              <Card>
                <CardHeader><CardTitle>Send a test</CardTitle></CardHeader>
                <CardBody className="space-y-3 text-sm text-fg-secondary">
                  <p>Send one template to a customer of your choice and watch it under Send Logs.</p>
                  <Button variant="secondary" size="sm" onClick={() => setTab("manual")} disabled={!master}>Send a test</Button>
                </CardBody>
              </Card>
            </div>
          </div>
        ) : tab === "manual" ? <ManualSendTab disabled={!master} /> : tab === "bulk" ? <BulkSendTab disabled={!master} /> : <SendLogsTab />}
      </div>
    </>
  );
}

/** Provider choice plus the QR pairing flow. Polls GET /whatsapp/connection every 3 seconds while a code is showing. */
function ConnectPhoneCard({ providerKey, className }: { providerKey?: SettingKey; className?: string }) {
  const connection = useQuery({
    queryKey: ["whatsapp_connection"],
    queryFn: () => api<WhatsappConnection>("/whatsapp/connection"),
    refetchInterval: (q) => (q.state.data && PAIRING.has(q.state.data.status) ? 3000 : false),
  });
  const saved = (providerKey?.value as WhatsappProvider | null | undefined) ?? connection.data?.provider ?? "cloud";
  const setProvider = useAction<WhatsappProvider>(["settings", "whatsapp_connection"], (p) => api("/settings", { method: "PATCH", body: { values: { [PROVIDER_KEY]: p } } }), "Provider saved");
  const start = useAction<void, WhatsappConnection>(["whatsapp_connection"], () => api("/whatsapp/connection/start", { method: "POST", body: {} }));
  const logout = useAction<void, WhatsappConnection>(["whatsapp_connection"], () => api("/whatsapp/connection/logout", { method: "POST", body: {} }), "Phone disconnected");
  const c = connection.data;
  const pairing = !!c && PAIRING.has(c.status);
  const status = c ? STATUS[c.status] ?? { label: c.status, tone: "neutral" as const } : null;
  const Option = ({ value, icon: Icon, title, text }: { value: WhatsappProvider; icon: typeof Smartphone; title: string; text: string }) => (
    <button type="button" aria-pressed={saved === value} disabled={setProvider.isPending} onClick={() => saved !== value && setProvider.mutate(value)}
      className={`flex flex-1 items-start gap-3 rounded-lg border p-3 text-left transition-colors ${saved === value ? "border-primary bg-primary-soft" : "hover:bg-fg/4"}`}>
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${saved === value ? "text-primary-ink" : "text-fg-muted"}`} />
      <span><span className="block text-sm font-medium">{title}</span><span className="block text-xs text-fg-secondary">{text}</span></span>
    </button>
  );
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Smartphone className="h-4 w-4 text-primary" /> Connect a phone</CardTitle>
        {status ? <Badge variant={status.tone}>{status.label}</Badge> : null}
      </CardHeader>
      <CardBody className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <Option value="cloud" icon={MessageCircle} title="Meta Cloud API" text="Official WhatsApp Business API. Enter the phone number id and access token in the WhatsApp card below." />
          <Option value="web" icon={QrCode} title="Link a phone by QR" text="Scan a code with the shop's WhatsApp, like WhatsApp Web. Messages go out from that number." />
        </div>
        {saved === "web" ? (
          connection.isLoading ? <p className="text-sm text-fg-muted">Checking the connection...</p>
          : connection.isError ? <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger-ink">Could not read the connection: {errorMessage(connection.error)}</p>
          : c ? (
            <div className="grid gap-4 md:grid-cols-[auto_1fr] md:items-start">
              {c.status === "qr" && c.qr ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.qr} alt="WhatsApp pairing code" width={240} height={240} className="h-60 w-60 rounded-lg border bg-white p-2" />
              ) : (
                <div className="grid h-60 w-60 place-items-center rounded-lg border bg-muted text-center text-sm text-fg-muted">
                  {c.status === "connected" ? <Smartphone className="h-10 w-10 text-success" /> : c.status === "connecting" ? "Linking the phone..." : c.status === "qr" ? "Preparing the code..." : <QrCode className="h-10 w-10" />}
                </div>
              )}
              <div className="space-y-3 text-sm">
                {!c.gateway_configured ? (
                  <p className="rounded-md bg-warning-soft px-3 py-2 text-warning-ink">The phone gateway is not configured on the server, so a phone cannot be linked yet. Set the gateway address in the server environment, or use the Meta Cloud API.</p>
                ) : null}
                {c.status === "connected" ? (
                  <>
                    <p>Connected as <span className="font-medium tabular">{c.phone ?? "unknown number"}</span>{c.connected_at ? <span className="text-fg-secondary"> since {formatDateTime(c.connected_at)}</span> : null}.</p>
                    <p className="text-fg-secondary">Keep that phone on and online. If WhatsApp on the phone signs this device out, come back here and link again.</p>
                  </>
                ) : c.status === "qr" ? (
                  <>
                    <p className="font-medium">Scan with WhatsApp: Settings, Linked devices, Link a device.</p>
                    <p className="text-fg-secondary">Point the phone&apos;s camera at the code. It refreshes on its own while this page is open.</p>
                  </>
                ) : c.status === "connecting" ? (
                  <p className="text-fg-secondary">The phone was scanned and is finishing the link. This takes a few seconds.</p>
                ) : c.status === "unavailable" ? (
                  <p className="text-fg-secondary">The gateway cannot be reached right now. Try again in a moment.</p>
                ) : (
                  <p className="text-fg-secondary">No phone is linked. Start pairing, then scan the code with the shop&apos;s WhatsApp.</p>
                )}
                {c.last_error ? <p className="rounded-md bg-danger-soft px-3 py-2 text-danger-ink">Last error: {c.last_error}</p> : null}
                <div className="flex flex-wrap gap-2">
                  {c.status === "connected"
                    ? <Button variant="destructive" size="sm" loading={logout.isPending} onClick={() => logout.mutate()}>Disconnect</Button>
                    : <Button size="sm" loading={start.isPending || pairing} disabled={!c.gateway_configured} onClick={() => start.mutate()}>{pairing ? "Waiting for the phone" : c.status === "unavailable" ? "Try again" : "Start pairing"}</Button>}
                  {pairing ? <Button variant="ghost" size="sm" loading={logout.isPending} onClick={() => logout.mutate()}>Cancel</Button> : null}
                </div>
              </div>
            </div>
          ) : null
        ) : (
          <p className="text-sm text-fg-secondary">Messages are sent through the Meta Cloud API with the credentials saved below. Switch to &quot;Link a phone by QR&quot; to send from an ordinary WhatsApp number instead.</p>
        )}
      </CardBody>
    </Card>
  );
}
