"use client";
import { useState } from "react";
import Link from "next/link";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, SlidersHorizontal, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import type { NotificationFeedPage, NotificationFeedRow, NotificationTab } from "@/lib/types-settings-store";
import { formatAgo, formatDateTime } from "@/lib/dates";
import { LoadMore, PageHeader } from "@/components/admin/page";
import { useAction } from "@/components/admin/crud";
import { SettingsScreenCard, SettingsVersion, useSettings } from "@/components/admin/settings-screen";
import { PushCard } from "@/components/admin/push-enable";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Checkbox, ConfirmDialog, EmptyState, Loading, Tabs, type BadgeVariant } from "@/components/ui";

// ARFAPOS Notifications (24 Dec 2026): tabs All | Unread | Stock Alerts | Expiry Alerts with paging, buttons Clear All |
// Delete, and an alert card of Title | Item | SKU | Stock | Severity badge | Time over GET /notifications/feed. EasAlpha's
// alert switches (which events notify) and the browser push card sit under the feed.

const KIND_LABEL: Record<string, string> = { low_stock: "Low stock", negative_stock: "Below zero", out_of_stock: "Out of stock", cash_short: "Cash short", big_void: "Big void", offline_price_lower: "Offline sale below menu price", daily_summary: "Daily summary", online_order: "Online order", preorder_due: "Pre-order due", expiry: "Expiry", support_reply: "Support reply", table_request: "Table request", qr_order: "QR order", pending_customers: "Pending customers", campaign_not_sent: "Campaign not sent" };
const SEVERITY: Record<string, { label: string; variant: BadgeVariant }> = { danger: { label: "Critical", variant: "danger" }, warning: { label: "Warning", variant: "warning" }, info: { label: "Info", variant: "info" } };

export default function NotificationsSettingsPage() {
  const [tab, setTab] = useState<NotificationTab>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<"clear" | "delete" | null>(null);
  const qc = useQueryClient();
  const feed = useInfiniteQuery({
    queryKey: ["notifications", "feed", tab],
    queryFn: ({ pageParam }) => api<NotificationFeedPage>("/notifications/feed", { query: { tab, limit: 20, cursor: pageParam || undefined } }),
    initialPageParam: "" as string, getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const rows = feed.data?.pages.flatMap((p) => p.data) ?? [];
  const counts = feed.data?.pages[0]?.counts;
  const invalidate = () => { qc.invalidateQueries({ queryKey: ["notifications"] }); qc.invalidateQueries({ queryKey: ["me"] }); setSelected(new Set()); };
  const clearAll = useAction<NotificationTab, { deleted: number }>(["notifications"], (t) => api("/notifications/clear_all", { method: "POST", body: { tab: t } }), "Notifications cleared");
  const remove = useAction<string[]>(["notifications"], async (ids) => { for (const id of ids) await api(`/notifications/${id}`, { method: "DELETE" }); }, "Notifications deleted");
  const markRead = useAction<string>(["notifications"], (id) => api(`/notifications/${id}/read`, { method: "POST" }));
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const settings = useSettings();
  const keys = settings.data?.groups.store?.screens["Notifications"] ?? [];
  const item = (label: string, value: React.ReactNode) => <div className="min-w-0"><div className="text-[11px] font-semibold uppercase tracking-wide text-fg-muted">{label}</div><div className="truncate text-sm">{value}</div></div>;
  return (
    <>
      <PageHeader icon={Bell} title="Notifications" description="Every alert the business raised: stock, cash, voids, online orders and the daily summary. Click one to mark it read; the switches below choose which events raise one."
        actions={<>
          <Button variant="secondary" onClick={() => setConfirm("clear")} disabled={!rows.length}><Trash2 className="h-4 w-4" /> Clear All</Button>
          <Button variant="destructive" onClick={() => setConfirm("delete")} disabled={!selected.size}><Trash2 className="h-4 w-4" /> Delete{selected.size ? ` (${selected.size})` : ""}</Button>
        </>} />
      <Tabs value={tab} onChange={(t) => { setTab(t); setSelected(new Set()); }} className="mb-4" items={[
        { value: "all", label: "All", count: counts?.all }, { value: "unread", label: "Unread", count: counts?.unread }, { value: "stock", label: "Stock Alerts", count: counts?.stock }, { value: "expiry", label: "Expiry Alerts", count: counts?.expiry },
      ]} />
      {feed.isLoading ? <Loading /> : rows.length ? (
        <div className="grid gap-2">
          {rows.map((n) => <AlertCard key={n.id} n={n} checked={selected.has(n.id)} onCheck={() => toggle(n.id)} onOpen={() => { if (!n.read_at) markRead.mutate(n.id); }} />)}
        </div>
      ) : (
        <EmptyState icon={Bell} title={tab === "expiry" ? "No expiry alerts" : tab === "unread" ? "Nothing unread" : "No notifications"}
          hint={tab === "expiry" ? "Stock batches carry no expiry date yet, so nothing can expire here; the Expiry switch under Stock Alerts is stored for when they do." : "Alerts appear here as the business raises them."} />
      )}
      <LoadMore cursor={feed.hasNextPage ? "more" : null} onLoad={() => feed.fetchNextPage()} loading={feed.isFetchingNextPage} />
      <h2 className="mb-3 mt-8 text-lg font-semibold text-heading">What raises an alert</h2>
      <SettingsVersion version={settings.data?.version} />
      {settings.isLoading ? <Loading /> : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="grid gap-4 lg:col-span-2">
            <SettingsScreenCard screen="Notifications" keys={keys} />
            <PushCard />
          </div>
          <Card className="self-start">
            <CardHeader><CardTitle>What each one does</CardTitle></CardHeader>
            <CardBody>
              <ul className="space-y-2 text-sm text-fg-secondary">
                <li><span className="font-medium text-fg">Low stock</span>: an item falls below its minimum in Stock Alerts.</li>
                <li><span className="font-medium text-fg">Cash short</span>: a shift closes with less cash than expected.</li>
                <li><span className="font-medium text-fg">Big void</span>: a void above the usual size needs the owner to look.</li>
                <li><span className="font-medium text-fg">Daily summary</span>: the figures for the day at close.</li>
                <li><span className="font-medium text-fg">New online order</span>: the POS is alerted when a website or app order arrives.</li>
                <li><span className="font-medium text-fg">Pending customers</span>: a badge for online sign-ups waiting for approval.</li>
              </ul>
              <p className="mt-3 text-xs text-fg-muted">Stock thresholds live under <Link href="/admin/settings?s=stock-alerts" className="font-medium text-primary"><SlidersHorizontal className="inline h-3 w-3" /> Stock Alerts</Link>.</p>
            </CardBody>
          </Card>
        </div>
      )}
      <ConfirmDialog open={confirm === "clear"} onClose={() => setConfirm(null)} onConfirm={() => clearAll.mutate(tab, { onSuccess: () => { setConfirm(null); invalidate(); } })}
        title={`Clear every notification on ${tab === "all" ? "All" : tab === "unread" ? "Unread" : tab === "stock" ? "Stock Alerts" : "Expiry Alerts"}?`} description="They are removed for everyone on this store. The events themselves stay in the audit log and the stock ledger." confirmLabel="Clear All" destructive loading={clearAll.isPending} />
      <ConfirmDialog open={confirm === "delete"} onClose={() => setConfirm(null)} onConfirm={() => remove.mutate([...selected], { onSuccess: () => { setConfirm(null); invalidate(); } })}
        title={`Delete ${selected.size} notification${selected.size === 1 ? "" : "s"}?`} description="Removed for everyone on this store." confirmLabel="Delete" destructive loading={remove.isPending} />
    </>
  );
  function AlertCard({ n, checked, onCheck, onOpen }: { n: NotificationFeedRow; checked: boolean; onCheck: () => void; onOpen: () => void }) {
    const sev = SEVERITY[n.severity] ?? SEVERITY.info;
    const stock = n.item ? `${Number(n.item.on_hand).toLocaleString(undefined, { maximumFractionDigits: 3 })} ${n.item.unit ?? ""}`.trim() : null;
    // The feed gives the page each alert opens (Notification#admin_path on the server). 29 Dec 2026 review: it gave the
    // link as stored, and /admin in front of that was no page for orders, tables, riders, shifts, billing and support.
    const href = n.link ? (n.link.startsWith("/admin") ? n.link : `/admin${n.link}`) : null;
    return (
      <Card className={`transition-colors ${n.read_at ? "" : "border-primary/40 bg-primary-soft/20"}`}>
        <CardBody className="flex flex-wrap items-center gap-4 py-3">
          <Checkbox checked={checked} onChange={onCheck} aria-label={`Select ${n.title}`} />
          <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_6rem_7rem_6rem_8rem] sm:items-center">
            {item("Title", href ? <Link href={href} onClick={onOpen} className={`font-medium hover:underline ${n.read_at ? "" : "text-primary"}`}>{n.title}</Link> : <button type="button" onClick={onOpen} className="font-medium text-left hover:underline">{n.title}</button>)}
            {item("Item", n.item?.name ?? KIND_LABEL[n.kind] ?? n.kind)}
            {item("SKU", n.item?.sku ?? "-")}
            {item("Stock", stock ?? "-")}
            {item("Severity", <Badge variant={sev.variant}>{sev.label}</Badge>)}
            {item("Time", <span title={formatDateTime(n.created_at)}>{formatAgo(n.created_at)}</span>)}
          </div>
          {!n.read_at ? <Badge variant="primary">new</Badge> : null}
        </CardBody>
      </Card>
    );
  }
}
