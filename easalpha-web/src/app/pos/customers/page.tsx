"use client";
// Customers on the till (EASALPHA_POS_SPEC 1.11): the khata accounts with what each owes, a payment taken against one,
// a new customer, a CSV of many. It replaces the admin page the dashboard's More panel opened.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, CheckCircle2, CreditCard, Eye, Plus, RefreshCw, Search, Star, TrendingUp, Upload, Users, WifiOff, type LucideIcon } from "lucide-react";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { Customer, CustomerGroup, CustomerInsights } from "@/lib/types";
import { useDebounced, usePagedList } from "@/lib/hooks";
import { formatMoney } from "@/lib/money";
import { moduleOn } from "@/lib/modules";
import { tillKey } from "@/lib/till-keys";
import { cn } from "@/lib/utils";
import { useApproval } from "@/components/approval";
import { AddCustomer, ImportCustomers } from "@/components/pos/customer-forms";
import { CustomerPanel } from "@/components/pos/customer-panel";
import { ReceivePaymentDialog } from "@/components/pos/receive-payment";
import { NewOrderButton, SimplePill, TillBottomBar, TillEmpty, TillTopBar, useNewOrderKey } from "@/components/pos/simple-chrome";
import { ConfirmDialog } from "@/components/ui";
import { useCatalogStore } from "@/store/catalog";
import { usePosCan } from "@/store/device";
import { useSyncStore } from "@/store/sync";
import { toast } from "@/store/toast";

export type TillCustomer = Customer & { address?: string | null };
const KEY = "till_customers";
const FILTERS = [["active", "Active"], ["deactivated", "Deactivated"], ["", "All"]] as const;
const ROW = "grid h-9 min-w-11 place-items-center rounded-lg px-2.5 text-xs font-bold disabled:opacity-40";
const GROUP_TINTS = ["bg-blue-100 text-blue-900", "bg-violet-100 text-violet-900", "bg-amber-100 text-amber-900", "bg-green-100 text-green-900", "bg-slate-200 text-slate-800"];
const TOOL = "flex h-11 items-center gap-1.5 rounded-[10px] px-3.5 text-sm font-bold";

function Stat({ icon: Icon, tint, label, value }: { icon: LucideIcon; tint: string; label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-high px-3.5 py-3">
      <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-[10px]", tint)}><Icon className="h-[18px] w-[18px]" /></span>
      <span className="min-w-0"><span className="block text-xs text-fg-secondary">{label}</span><span className="block truncate text-lg font-extrabold tabular">{value}</span></span>
    </div>
  );
}

export default function TillCustomersPage() {
  useNewOrderKey();
  const can = usePosCan();
  const qc = useQueryClient();
  const settings = useCatalogStore((s) => s.catalog?.business.settings);
  const currency = useCatalogStore((s) => s.catalog?.business.currency);
  const offline = useSyncStore((s) => s.status === "offline");
  const khata = moduleOn(settings, "customer_accounts");
  const sees = can("customers.view", "customers.manage", "orders.create");
  const manages = can("customers.manage");
  const [status, setStatus] = useState<string>("active");
  const [q, setQ] = useState("");
  const dq = useDebounced(q.trim());
  const [viewId, setViewId] = useState<TillCustomer | null>(null);
  const [paying, setPaying] = useState<TillCustomer | null>(null);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [switching, setSwitching] = useState<TillCustomer | null>(null);
  const [busy, setBusy] = useState(false);
  const [fromSettings, setFromSettings] = useState(false);
  useEffect(() => setFromSettings(new URLSearchParams(window.location.search).get("from") === "settings"), []);
  const searchRef = useRef<HTMLInputElement>(null);
  const { run, dialog } = useApproval();
  const list = usePagedList<TillCustomer>([KEY], "/customers", { q: dq, status, limit: 50 }, { enabled: sees && !offline, auth: "pos" });
  const groups = useQuery({ queryKey: [KEY, "groups"], enabled: sees && !offline, queryFn: () => api<{ data: CustomerGroup[] }>("/customer_groups", { auth: "pos" }).then((r) => r.data) });
  // The money of every customer together is for those who manage them (GET /customers/insights needs customers.manage).
  const totals = useQuery({ queryKey: [KEY, "totals"], enabled: manages && !offline, queryFn: () => api<CustomerInsights>("/customers/insights", { auth: "pos", query: { from: "2000-01-01", limit: 1 } }) });
  const refresh = useCallback(() => void qc.invalidateQueries({ queryKey: [KEY] }), [qc]);
  const groupOf = useMemo(() => new Map((groups.data ?? []).map((g, i) => [g.id, { name: g.name, tint: GROUP_TINTS[i % GROUP_TINTS.length] }])), [groups.data]);
  const rows = list.rows.filter((c) => !c.is_walk_in);
  const by = totals.data?.totals.by_status ?? {};
  const known = !dq && totals.data ? (status ? by[status] ?? 0 : Object.values(by).reduce((a, b) => a + b, 0)) : null;
  const top = totals.data?.rows[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (tillKey(e) === "F2" && !document.querySelector("[role=dialog]")) { e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggle = async (c: TillCustomer) => {
    const to = c.status === "deactivated" ? "active" : "deactivated";
    setBusy(true);
    try {
      await api(`/customers/${c.id}`, { method: "PATCH", auth: "pos", body: { status: to } });
      toast.success(`${c.name} ${to === "active" ? "activated" : "deactivated"}`);
      setSwitching(null); setViewId(null); refresh();
    } catch (e) { toast.error("Could not change the customer", errorMessage(e)); }
    finally { setBusy(false); }
  };
  const approve = async <T,>(fn: (pin?: string) => Promise<T>, label: string): Promise<T | null> => {
    try { return await run(fn, label); } catch (e) { if (!(e instanceof ApiError && e.code === "approval.cancelled")) throw e; return null; }
  };
  const receivable = (c: TillCustomer) => khata && c.balance_minor > 0;

  return (
    <div className="flex h-dvh flex-col bg-page text-sm text-fg">
      <TillTopBar back={fromSettings ? "/pos/settings?tab=pos" : undefined} title="Customers" subtitle="View and manage all customer profiles" action={<NewOrderButton />} />
      <main className="scrollbar-visible min-h-0 flex-1 overflow-y-auto">
        {!sees ? <TillEmpty icon={Users} title="Your role cannot see customers" hint="Ask a manager to open this screen." /> : offline ? (
          <TillEmpty icon={WifiOff} title="Customers need the internet" hint="In a new order, F3 still finds the customers saved on this till, and payments can be received there." />
        ) : (
          <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-3.5 px-4 pb-8 pt-4 lg:px-6">
            {manages ? (
              <section aria-label="Customer totals" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat icon={Users} tint="bg-blue-100 text-blue-900" label="Active customers" value={totals.data ? String(by.active ?? 0) : "…"} />
                <Stat icon={TrendingUp} tint="bg-green-100 text-green-900" label="Total revenue" value={totals.data ? formatMoney(totals.data.totals.spent_minor, currency) : "…"} />
                <Stat icon={Star} tint="bg-amber-100 text-amber-900" label="Top spender" value={totals.data ? (top && top.spent_minor > 0 ? top.customer.name : "None yet") : "…"} />
                {khata ? <Stat icon={CreditCard} tint="bg-red-100 text-red-900" label="Balance due (khata)" value={totals.data ? formatMoney(totals.data.totals.balance_minor, currency) : "…"} /> : null}
              </section>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 font-bold" data-testid="customer-count">{known ?? `${rows.length}${list.nextCursor ? "+" : ""}`} {(known ?? rows.length) === 1 ? "customer" : "customers"}</span>
              <div role="group" aria-label="Status" className="flex gap-1.5">
                {FILTERS.map(([v, label]) => <button key={label} type="button" aria-pressed={status === v} onClick={() => setStatus(v)} className={cn("h-11 rounded-full border px-3.5 text-sm font-bold", status === v ? "border-[#0b1f3a] bg-[#0b1f3a] text-white" : "border-border-strong bg-high text-fg hover:bg-muted")}>{label}</button>)}
              </div>
              <label className="ml-auto flex h-11 min-w-0 flex-[1_1_240px] items-center gap-2 rounded-[10px] border border-border-strong bg-high px-3 text-fg-secondary focus-within:border-teal-700 lg:max-w-[340px]">
                <Search className="h-[18px] w-[18px] shrink-0" />
                <input ref={searchRef} type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers" placeholder="Search khata no., name, phone" className="min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-fg-secondary"
                  onKeyDown={(e) => { if (e.key === "Enter" && dq === q.trim() && !list.isFetching && rows[0]) { e.preventDefault(); setViewId(rows[0]); } }} />
              </label>
              {manages ? <button type="button" onClick={() => setImporting(true)} className={cn(TOOL, "border border-border-strong bg-high hover:bg-muted")}><Upload className="h-[18px] w-[18px]" />Import CSV</button> : null}
              {manages ? <button type="button" onClick={() => setAdding(true)} className={cn(TOOL, "bg-teal-700 text-white hover:bg-teal-800")}><Plus className="h-[18px] w-[18px]" />Add customer</button> : null}
              <button type="button" aria-label="Refresh" title="Refresh" onClick={refresh} className="grid h-11 w-11 place-items-center rounded-[10px] border border-border-strong bg-high hover:bg-muted"><RefreshCw className={cn("h-[18px] w-[18px]", list.isFetching && "animate-spin")} /></button>
            </div>
            {list.isError ? <TillEmpty icon={Users} title="Could not load the customers" hint={errorMessage(list.error)} /> : list.isLoading ? <p className="py-10 text-center text-fg-secondary">Loading customers…</p> : !rows.length ? (
              <TillEmpty icon={Users} title={dq ? `No customer matches “${dq}”` : "No customers here"} hint={dq ? "Try the khata number, another spelling or the phone." : undefined} />
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border bg-high">
                <table className="w-full min-w-[860px]" aria-label="Customers">
                  <thead><tr className="bg-muted text-left text-[11px] font-bold uppercase tracking-wide text-fg-secondary">{["Khata", "Name", "Phone", "Group", "Address"].map((h) => <th key={h} scope="col" className="px-3 py-2.5">{h}</th>)}{khata ? <th scope="col" className="px-3 py-2.5 text-right">Balance</th> : null}<th scope="col" className="px-3 py-2.5 text-right">Actions</th></tr></thead>
                  <tbody>
                    {rows.map((c) => {
                      const g = c.group_id ? groupOf.get(c.group_id) : null;
                      const off = c.status === "deactivated";
                      return (
                        <tr key={c.id} className="border-t border-border/70 hover:bg-muted/50">
                          <td className="px-3 py-2">{c.khata_no ? <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-extrabold text-amber-900">#{c.khata_no}</span> : "-"}</td>
                          <th scope="row" className="px-3 py-2 text-left font-bold">{c.name}{off ? <span className="ml-1.5 rounded bg-slate-200 px-1.5 py-px text-[10px] text-slate-800">OFF</span> : c.status === "pending_approval" ? <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-px text-[10px] text-amber-900">NEW</span> : null}</th>
                          <td className="whitespace-nowrap px-3 py-2 tabular">{c.phone ?? "-"}</td>
                          <td className="px-3 py-2">{g ? <SimplePill className={cn("px-2 py-0.5 text-xs", g.tint)}>{g.name}</SimplePill> : "-"}</td>
                          <td className="max-w-56 truncate px-3 py-2 text-fg-secondary" title={c.address ?? undefined}>{c.address ?? "-"}</td>
                          {khata ? <td className={cn("whitespace-nowrap px-3 py-2 text-right font-extrabold tabular", c.balance_minor > 0 ? "text-red-700 dark:text-red-300" : "text-fg-secondary")}>{c.balance_minor < 0 ? `${formatMoney(-c.balance_minor, currency)} advance` : formatMoney(c.balance_minor, currency)}</td> : null}
                          <td className="px-3 py-2"><div className="flex justify-end gap-1.5">
                            {khata ? <button type="button" disabled={!receivable(c)} title={receivable(c) ? "Receive a payment" : "No balance due"} aria-label={`Receive payment from ${c.name}`} onClick={() => setPaying(c)} className={cn(ROW, "bg-teal-100 text-teal-900 hover:bg-teal-200")}>Receive</button> : null}
                            <button type="button" title="View" aria-label={`View ${c.name}`} onClick={() => setViewId(c)} className={cn(ROW, "bg-blue-100 text-blue-950 hover:bg-blue-200")}><Eye className="h-[18px] w-[18px]" /></button>
                            {manages ? <button type="button" title={off ? "Activate" : "Deactivate"} aria-label={`${off ? "Activate" : "Deactivate"} ${c.name}`} onClick={() => (off ? void toggle(c) : setSwitching(c))} className={cn(ROW, off ? "bg-green-100 text-green-900 hover:bg-green-200" : "bg-red-100 text-red-900 hover:bg-red-200")}>{off ? <CheckCircle2 className="h-[18px] w-[18px]" /> : <Ban className="h-[18px] w-[18px]" />}</button> : null}
                          </div></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex items-center justify-between text-xs text-fg-secondary">
              <span>Showing {rows.length}{known !== null ? ` of ${known}` : ""}</span>
              {list.nextCursor ? <button type="button" onClick={() => void list.fetchNextPage()} disabled={list.isFetchingNextPage} className="h-10 rounded-[10px] border border-border-strong bg-high px-4 text-sm font-bold text-fg hover:bg-muted">{list.isFetchingNextPage ? "Loading…" : "Show more"}</button> : null}
            </div>
          </div>
        )}
      </main>
      <TillBottomBar keys={[["F1", "New order"], ["F2", "Search"], ["Enter", "Open customer"]]} />
      <CustomerPanel customer={viewId} group={viewId?.group_id ? groupOf.get(viewId.group_id)?.name : undefined} khata={khata} onClose={() => setViewId(null)} onReceive={(c) => { setViewId(null); setPaying(c); }} />
      {paying ? <ReceivePaymentDialog open customer={{ id: paying.id, name: paying.name, khata_no: paying.khata_no, balance_minor: paying.balance_minor }} onClose={() => setPaying(null)} onReceived={refresh} /> : null}
      <AddCustomer open={adding} groups={groups.data ?? []} khata={khata} approve={approve} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); setStatus("active"); setQ(""); refresh(); }} />
      <ImportCustomers open={importing} khata={khata} onClose={() => setImporting(false)} onDone={refresh} />
      <ConfirmDialog open={!!switching} onClose={() => setSwitching(null)} onConfirm={() => { if (switching) void toggle(switching); }} loading={busy} destructive title={`Deactivate ${switching?.name ?? ""}?`}
        description={switching && switching.balance_minor > 0 ? `They still owe ${formatMoney(switching.balance_minor, currency)}. The account and its history stay; activate them again any time.` : "The account and its history stay; activate them again any time."} confirmLabel="Deactivate" />
      {dialog}
    </div>
  );
}
