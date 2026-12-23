"use client";
// ARFAPOS "Detail views" (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md, 24 Dec 2026): the drawers and popups that open from a
// list row. Each one shows the spec's header, cards, tabs and CAPS table headings over EasAlpha's own data and colours.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Download, ExternalLink, History, RefreshCw, UserCheck, UserX } from "lucide-react";
import { api } from "@/lib/api";
import type { Customer, Delivery, Ledger, Membership, Page, PurchaseOrder, Rider, Shift, StockItem, StockLedgerEntry, Supplier, SupplierLedger, SupplierPayment, ArfaOrderTakerDaily, StaffType } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime, daysAgo } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { downloadCsv } from "@/lib/csv";
import { usePagedList } from "@/lib/hooks";
import { useCan } from "@/store/auth";
import { Cards, DateRangePicker, LoadMore, useBusinessToday, type DateRange } from "@/components/admin/page";
import { useAction, useList } from "@/components/admin/crud";
import { useArfa } from "@/components/admin/report-shell";
import { LEDGER_KINDS, ledgerKindVariant, sectionName, useSections } from "@/components/admin/stock";
import { customerStatusLabel, customerStatusVariant, customerSourceLabel } from "@/components/admin/marketing-helpers";
import { riderStatusVariant } from "@/components/admin/delivery";
import { Badge, Button, Dialog, EmptyRow, Input, KeyValue, Loading, Select, Sheet, SummaryCard, Table, Tabs, TBody, TD, TH, THead, TR } from "@/components/ui";

const pageRows = <T,>(r: Page<T> | T[]) => (Array.isArray(r) ? r : r.data);

// ---- Supplier drawer: header, six cards and the Ledger / Purchases / Payments tabs ----
export function SupplierDrawer({ supplierId, onClose }: { supplierId: string | null; onClose: () => void }) {
  const [tab, setTab] = useState<"ledger" | "purchases" | "payments">("ledger");
  const open = !!supplierId;
  const supplier = useQuery({ queryKey: ["supplier", supplierId], queryFn: () => api<Supplier>(`/suppliers/${supplierId}`), enabled: open });
  const ledger = useQuery({ queryKey: ["supplier_ledger", supplierId], queryFn: () => api<SupplierLedger>(`/suppliers/${supplierId}/ledger`), enabled: open });
  const orders = useQuery({ queryKey: ["purchase_orders", { supplier_id: supplierId, limit: 100 }], queryFn: () => api<Page<PurchaseOrder>>("/purchase_orders", { query: { supplier_id: supplierId, limit: 100 } }), select: pageRows, enabled: open });
  const payments = useQuery({ queryKey: ["supplier_payments", supplierId], queryFn: () => api<Page<SupplierPayment>>(`/suppliers/${supplierId}/payments`, { query: { limit: 100 } }), select: pageRows, enabled: open });
  const s = supplier.data;
  const entries = ledger.data?.entries ?? [];
  const purchased = entries.filter((e) => e.kind === "receipt").reduce((a, e) => a + e.amount_minor, 0);
  const paid = (payments.data ?? []).filter((p) => p.direction === "paid").reduce((a, p) => a + p.amount_minor, 0);
  const lastPurchase = entries.filter((e) => e.kind === "receipt").map((e) => e.business_day ?? e.at).sort().at(-1);
  const lastPayment = (payments.data ?? []).map((p) => p.business_day).sort().at(-1);
  const loading = supplier.isLoading || ledger.isLoading;
  return (
    <Sheet open={open} onClose={onClose} title={s?.name ?? "Supplier"} description={s ? [s.contact_name, s.phone, `Since ${formatDate(s.created_at)}`].filter(Boolean).join(" · ") : undefined}
      footer={<><Link href={`/admin/suppliers/${supplierId}`} className="inline-flex"><Button variant="secondary"><ExternalLink className="h-4 w-4" /> Full page</Button></Link><Button variant="ghost" onClick={onClose}>Close</Button></>}>
      {loading ? <Loading /> : (
        <div className="space-y-4">
          <Cards>
            <SummaryCard size="compact" label="Purchased" value={formatMoney(purchased)} />
            <SummaryCard size="compact" label="Paid" value={formatMoney(paid)} tone="success" />
            <SummaryCard size="compact" label="Balance" value={formatMoney(Math.abs(s?.balance_minor ?? 0))} sub={(s?.balance_minor ?? 0) > 0 ? "We owe" : (s?.balance_minor ?? 0) < 0 ? "They owe" : "Settled"} tone={(s?.balance_minor ?? 0) > 0 ? "danger" : "neutral"} />
            <SummaryCard size="compact" label="Purchase Orders" value={orders.data?.length ?? 0} />
            <SummaryCard size="compact" label="Last purchase date" value={lastPurchase ? formatDate(lastPurchase) : "-"} />
            <SummaryCard size="compact" label="Last payment date" value={lastPayment ? formatDate(lastPayment) : "-"} />
          </Cards>
          <Tabs value={tab} onChange={setTab} items={[{ value: "ledger", label: "Ledger", count: entries.length }, { value: "purchases", label: "Purchases", count: orders.data?.length }, { value: "payments", label: "Payments", count: payments.data?.length }]} />
          {tab === "ledger" ? (
            <Table>
              <THead><tr><TH>DATE</TH><TH>TYPE</TH><TH right>DEBIT</TH><TH right>CREDIT</TH><TH right>BALANCE</TH><TH>REFERENCE</TH></tr></THead>
              <TBody>{entries.length ? entries.map((e, i) => (
                <TR key={`${e.ref ?? i}-${i}`}>
                  <TD className="text-fg-secondary">{formatDate(e.business_day ?? e.at)}</TD>
                  <TD><Badge variant={e.amount_minor > 0 ? "warning" : "success"}>{e.type ?? titleCase(e.kind)}</Badge></TD>
                  <TD right className={e.amount_minor < 0 ? "text-success" : "text-fg-muted"}>{e.amount_minor < 0 ? formatMoney(-e.amount_minor) : "-"}</TD>
                  <TD right className={e.amount_minor > 0 ? "text-danger" : "text-fg-muted"}>{e.amount_minor > 0 ? formatMoney(e.amount_minor) : "-"}</TD>
                  <TD right className="font-medium">{formatMoney(e.balance_minor)}</TD>
                  <TD className="font-mono text-xs text-fg-secondary">{e.number ?? "-"}{e.description ? <span className="ml-1 font-sans text-fg-muted">{e.description}</span> : null}</TD>
                </TR>
              )) : <EmptyRow colSpan={6}>No ledger entries yet.</EmptyRow>}</TBody>
            </Table>
          ) : tab === "purchases" ? (
            <Table>
              <THead><tr><TH>PO #</TH><TH>DATE</TH><TH>STATUS</TH><TH right>ITEMS</TH><TH right>DISCOUNT</TH><TH right>TOTAL</TH></tr></THead>
              <TBody>{orders.data?.length ? orders.data.map((o) => (
                <TR key={o.id}>
                  <TD><Link href={`/admin/purchasing/orders/${o.id}`} className="font-mono text-primary hover:underline">{o.label}</Link></TD>
                  <TD className="text-fg-secondary">{formatDate(o.created_at)}</TD>
                  <TD><Badge variant={o.status === "received" ? "success" : o.status === "cancelled" ? "danger" : o.status === "draft" ? "neutral" : "info"}>{titleCase(o.status)}</Badge></TD>
                  <TD right>{o.line_count}</TD>
                  <TD right className="text-fg-muted">-</TD>
                  <TD right className="font-medium">{formatMoney(o.total_minor)}</TD>
                </TR>
              )) : <EmptyRow colSpan={6}>No purchase orders for this supplier.</EmptyRow>}</TBody>
            </Table>
          ) : (
            <Table>
              <THead><tr><TH>DATE</TH><TH>REFERENCE</TH><TH>METHOD</TH><TH right>AMOUNT</TH><TH>NOTES</TH></tr></THead>
              <TBody>{payments.data?.length ? payments.data.map((p) => (
                <TR key={p.id}>
                  <TD className="text-fg-secondary">{formatDate(p.paid_on)}</TD>
                  <TD className="font-mono text-xs">{p.label}{p.reference ? <span className="ml-1 font-sans text-fg-muted">{p.reference}</span> : null}</TD>
                  <TD>{p.method_code ? titleCase(p.method_code) : "-"}</TD>
                  <TD right className={p.direction === "paid" ? "font-medium text-success" : "font-medium text-danger"}>{p.direction === "paid" ? "" : "-"}{formatMoney(p.amount_minor)}</TD>
                  <TD className="text-fg-secondary">{p.note ?? "-"}</TD>
                </TR>
              )) : <EmptyRow colSpan={5}>No payments recorded.</EmptyRow>}</TBody>
            </Table>
          )}
        </div>
      )}
    </Sheet>
  );
}

// ---- Customer details popup: header, four cards, Contact / Activity / Saved addresses / Groups ----
export function CustomerDetailsDialog({ customerId, onClose }: { customerId: string | null; onClose: () => void }) {
  const open = !!customerId;
  const can = useCan();
  const customer = useQuery({ queryKey: ["customer", customerId], queryFn: () => api<Customer>(`/customers/${customerId}`), enabled: open });
  const ledger = useQuery({ queryKey: ["ledger", customerId], queryFn: () => api<Ledger>(`/customers/${customerId}/ledger`), enabled: open });
  const setStatus = useAction<{ id: string; status: string }>(["customers", "customer", "customer_status_counts"], ({ id, status }) => api(`/customers/${id}`, { method: "PATCH", body: { status } }), "Customer updated");
  const c = customer.data;
  const lastPayment = ledger.data?.entries.filter((e) => e.kind === "payment").map((e) => e.at).sort().at(-1);
  const addresses = c?.addresses ?? [];
  return (
    <Dialog open={open} onClose={onClose} size="xl" title={c?.name ?? "Customer"} description={c ? [c.khata_no ? `Khata ${c.khata_no}` : null, customerStatusLabel(c.status), `Since ${formatDate(c.created_at)}`].filter(Boolean).join(" · ") : undefined}
      footer={<>
        {c && !c.is_walk_in && can("customers.manage") ? (c.status === "deactivated"
          ? <Button variant="secondary" loading={setStatus.isPending} onClick={() => setStatus.mutate({ id: c.id, status: "active" })}><UserCheck className="h-4 w-4" /> Reactivate</Button>
          : <Button variant="destructive" loading={setStatus.isPending} onClick={() => setStatus.mutate({ id: c.id, status: "deactivated" })}><UserX className="h-4 w-4" /> Deactivate</Button>) : null}
        <Link href={`/admin/customers/${customerId}#pay`} className="inline-flex"><Button variant="soft">Record Payment</Button></Link>
        <Link href={`/admin/customers/${customerId}#edit`} className="inline-flex"><Button variant="secondary">Edit</Button></Link>
        <Button onClick={onClose}>Close</Button>
      </>}>
      {!c ? <Loading /> : (
        <div className="space-y-4">
          <Cards>
            <SummaryCard size="compact" label="Balance" value={formatMoney(Math.abs(c.balance_minor))} sub={c.balance_minor > 0 ? "To receive" : c.balance_minor < 0 ? "In credit" : "Settled"} tone={c.balance_minor > 0 ? "danger" : "success"} />
            <SummaryCard size="compact" label="Credit limit" value={c.credit_limit_minor != null ? formatMoney(c.credit_limit_minor) : "None"} />
            <SummaryCard size="compact" label="Orders" value={c.orders_count} />
            <SummaryCard size="compact" label="Total spent" value={formatMoney(c.net_spent_minor)} tone="success" />
          </Cards>
          <div className="grid gap-4 md:grid-cols-2">
            <section className="rounded-lg border p-3">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-secondary">Contact</h4>
              <KeyValue items={[{ label: "PHONE", value: c.phone ?? "-" }, { label: "EMAIL", value: c.email ?? "-" }, { label: "NAME ON WEBSITE/APP", value: c.source === "online" || c.source === "app" ? c.name : "-" }, { label: "COMPANY", value: c.company ?? "-" }, { label: "DEPARTMENT", value: c.room ?? c.member_no ?? "-" }, { label: "ADDRESS", value: addresses.find((a) => a.is_default)?.text ?? addresses[0]?.text ?? "-" }]} />
            </section>
            <section className="rounded-lg border p-3">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-secondary">Activity</h4>
              <KeyValue items={[{ label: "LAST ORDER", value: c.last_order_at ? formatDateTime(c.last_order_at) : "-" }, { label: "LAST PAYMENT", value: lastPayment ? formatDateTime(lastPayment) : ledger.isLoading ? "…" : "-" }, { label: "CUSTOMER SINCE", value: formatDate(c.created_at) }, { label: "STATUS", value: <Badge variant={customerStatusVariant(c.status)}>{customerStatusLabel(c.status)}</Badge> }, { label: "SOURCE", value: customerSourceLabel(c.source) }, { label: "LOYALTY POINTS", value: c.loyalty_points }]} />
            </section>
            <section className="rounded-lg border p-3">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-secondary">Saved addresses</h4>
              {addresses.length ? <ul className="space-y-1 text-sm">{addresses.map((a) => <li key={a.id}>{a.is_default ? <Badge variant="primary" className="mr-2">Default</Badge> : null}{a.label ? <span className="font-medium">{a.label}: </span> : null}{a.text}</li>)}</ul> : <p className="text-sm text-fg-muted">No saved addresses.</p>}
            </section>
            <section className="rounded-lg border p-3">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-secondary">Groups</h4>
              {c.group ? <p className="text-sm"><Badge variant="info">{c.group.name}</Badge>{c.group.discount_percent ? <span className="ml-2 text-fg-secondary">{c.group.discount_percent}% discount</span> : null}</p> : <p className="text-sm text-fg-muted">Not in a group.</p>}
            </section>
          </div>
        </div>
      )}
    </Dialog>
  );
}

// ---- Stock card drawer: one item's movements with Opening / In / Out / Closing ----
export function StockCardDrawer({ item, onClose }: { item: StockItem | null; onClose: () => void }) {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: daysAgo(30), to: today });
  const [section, setSection] = useState("");
  const [kind, setKind] = useState("");
  const [newest, setNewest] = useState(true);
  const sections = useSections();
  const staff = useList<Membership>("staff", "/staff", { limit: 200 });
  const q = usePagedList<StockLedgerEntry>(["stock_ledger"], "/stock/ledger", { item_id: item?.id, section_id: section || undefined, kind: kind || undefined, from: range.from, to: range.to, limit: 100 }, { enabled: !!item });
  const full = useQuery({ queryKey: ["stock_item", item?.id], queryFn: () => api<StockItem>(`/stock_items/${item!.id}`), enabled: !!item });
  const rows = useMemo(() => (newest ? q.rows : [...q.rows].reverse()), [q.rows, newest]);
  const desc = q.rows; // the API answers newest first
  const totals = { opening: desc.length ? Number(desc[desc.length - 1].before_qty) : Number(full.data?.quantity ?? item?.quantity ?? 0), in: desc.reduce((a, e) => a + Math.max(0, Number(e.quantity)), 0), out: desc.reduce((a, e) => a + Math.max(0, -Number(e.quantity)), 0), closing: desc.length ? Number(desc[0].after_qty) : Number(full.data?.quantity ?? item?.quantity ?? 0) };
  const who = (id: string | null) => (id ? staff.data?.find((m) => m.id === id)?.user?.name ?? "Staff" : "-");
  const unit = item?.base_unit?.code ?? "";
  const docLabel = (e: StockLedgerEntry) => (e.ref_table ? `${titleCase(e.ref_table.replace(/_/g, " ").replace(/s$/, ""))} ${e.ref_id ? e.ref_id.slice(0, 8) : ""}` : "-");
  const csv = () => downloadCsv(`stock-card-${item?.sku ?? item?.id}.csv`, [{ header: "Date", key: "d" }, { header: "Type", key: "t" }, { header: "In / Out", key: "q" }, { header: "Balance", key: "b" }, { header: "Document", key: "doc" }, { header: "Who", key: "w" }, { header: "Reason / notes", key: "r" }],
    rows.map((e) => ({ d: formatDateTime(e.occurred_at), t: e.kind, q: e.quantity, b: e.after_qty, doc: docLabel(e), w: who(e.completed_by_membership_id ?? e.punched_by_membership_id), r: e.reason ?? "" })));
  return (
    <Sheet open={!!item} onClose={onClose} title={item?.name ?? "Stock card"} description={item ? [item.sku ? `SKU ${item.sku}` : null, `Unit ${unit}`, `Avg cost ${formatMoney(Number(item.avg_cost_minor_per_base))} / ${unit}`].filter(Boolean).join(" · ") : undefined}
      footer={<><Button variant="secondary" onClick={() => q.refetch()} loading={q.isFetching}><RefreshCw className="h-4 w-4" /> Reload</Button><Button variant="secondary" onClick={csv} disabled={!rows.length}><Download className="h-4 w-4" /> CSV</Button><Link href={`/admin/inventory/items/${item?.id}`} className="inline-flex"><Button variant="soft"><ExternalLink className="h-4 w-4" /> Full ledger</Button></Link><Button variant="ghost" onClick={onClose}>Close</Button></>}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1">{(full.data?.levels ?? item?.levels ?? []).map((l) => <Badge key={l.section_id} variant="outline">{sectionName(sections.data, l.section_id)}: {Number(l.quantity)} {unit}</Badge>)}</div>
        <Cards>
          <SummaryCard size="compact" label="Opening" value={`${totals.opening} ${unit}`} />
          <SummaryCard size="compact" label="In" value={`${+totals.in.toFixed(3)} ${unit}`} tone="success" />
          <SummaryCard size="compact" label="Out" value={`${+totals.out.toFixed(3)} ${unit}`} tone="warning" />
          <SummaryCard size="compact" label="Closing" value={`${totals.closing} ${unit}`} tone="info" />
        </Cards>
        <div className="flex flex-wrap items-center gap-2">
          <Select className="h-9 w-auto" value={section} onChange={(e) => setSection(e.target.value)} aria-label="Section"><option value="">All sections</option>{sections.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          <DateRangePicker value={range} onChange={setRange} />
          <Button size="sm" variant={newest ? "soft" : "ghost"} onClick={() => setNewest((v) => !v)}>{newest ? "Newest first" : "Oldest first"}</Button>
        </div>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant={kind === "" ? "primary" : "ghost"} onClick={() => setKind("")}>All</Button>
          {LEDGER_KINDS.map((k) => <Button key={k} size="sm" variant={kind === k ? "primary" : "ghost"} onClick={() => setKind(k)}>{titleCase(k.replace(/_/g, " "))}</Button>)}
        </div>
        {q.isLoading ? <Loading /> : (
          <Table>
            <THead><tr><TH>DATE</TH><TH>TYPE</TH><TH right>IN / OUT</TH><TH right>BALANCE</TH><TH>DOCUMENT</TH><TH>DISH</TH><TH>WHO</TH><TH>REASON / NOTES</TH></tr></THead>
            <TBody>{rows.length ? rows.map((e) => (
              <TR key={e.id}>
                <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(e.occurred_at)}</TD>
                <TD><Badge variant={ledgerKindVariant(e.kind)}>{titleCase(e.kind.replace(/_/g, " "))}</Badge></TD>
                <TD right className={Number(e.quantity) >= 0 ? "font-medium text-success" : "font-medium text-danger"}>{Number(e.quantity) > 0 ? "+" : ""}{Number(e.quantity)} {e.unit_code ?? unit}</TD>
                <TD right>{Number(e.after_qty)}</TD>
                <TD className="font-mono text-xs text-fg-secondary">{docLabel(e)}</TD>
                <TD className="text-fg-secondary">{e.kind === "sale" || e.kind === "sale_return" ? e.reason ?? "Sale" : "-"}</TD>
                <TD className="text-fg-secondary">{who(e.completed_by_membership_id ?? e.punched_by_membership_id)}</TD>
                <TD className="max-w-56 truncate text-fg-secondary" title={e.reason ?? undefined}>{e.kind === "sale" || e.kind === "sale_return" ? "-" : e.reason ?? "-"}</TD>
              </TR>
            )) : <EmptyRow colSpan={8}>No movements in this period.</EmptyRow>}</TBody>
          </Table>
        )}
        <LoadMore cursor={q.nextCursor} onLoad={() => q.fetchNextPage()} loading={q.isFetchingNextPage} />
      </div>
    </Sheet>
  );
}

// ---- Rider details popup with the Delivery History tab ----
export function RiderDetailsDialog({ rider, initialTab = "details", onClose }: { rider: Rider | null; initialTab?: "details" | "history"; onClose: () => void }) {
  const [tab, setTab] = useState<"details" | "history">(initialTab);
  const [day, setDay] = useState("");
  const [status, setStatus] = useState("");
  const q = usePagedList<Delivery>(["rider_deliveries", rider?.id], `/riders/${rider?.id}/deliveries`, { status: status || undefined, limit: 50 }, { enabled: !!rider });
  const rows = day ? q.rows.filter((d) => d.created_at.slice(0, 10) === day) : q.rows;
  const assigned = rider?.assigned_count ?? 0; const completed = rider?.completed_count ?? 0;
  const key = `${rider?.id}-${initialTab}`;
  return (
    <Dialog key={key} open={!!rider} onClose={onClose} size="xl" title={rider?.name ?? "Rider"} description={rider ? [rider.phone, rider.vehicle ? titleCase(rider.vehicle) : null].filter(Boolean).join(" · ") : undefined} footer={<Button onClick={onClose}>Close</Button>}>
      {rider ? (
        <div className="space-y-4">
          <Tabs value={tab} onChange={setTab} items={[{ value: "details", label: "Details" }, { value: "history", label: "Delivery History" }]} />
          {tab === "details" ? (
            <>
              <Cards>
                <SummaryCard size="compact" label="Total Assigned" value={assigned} />
                <SummaryCard size="compact" label="Completed" value={completed} tone="success" />
                <SummaryCard size="compact" label="Charges Earned" value={formatMoney(completed * rider.charge_per_delivery_minor)} sub="At the current rate" tone="info" />
                <SummaryCard size="compact" label="Completion Rate" value={assigned ? `${Math.round((completed * 100) / assigned)}%` : "-"} />
              </Cards>
              <section className="rounded-lg border p-3">
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-secondary">Basic info</h4>
                <KeyValue items={[{ label: "Name", value: rider.name }, { label: "Vehicle Type", value: rider.vehicle ? `${titleCase(rider.vehicle)}${rider.vehicle_no ? ` · ${rider.vehicle_no}` : ""}` : "-" }, { label: "Status", value: <Badge variant={riderStatusVariant(rider.status)}>{titleCase(rider.status)}</Badge> }, { label: "Address", value: rider.address ?? "-" }, { label: "Phone", value: rider.phone ?? "-" }, { label: "Charge per delivery", value: formatMoney(rider.charge_per_delivery_minor) }]} />
              </section>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Input type="date" className="h-9 w-auto" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Date" />
                <Select className="h-9 w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All statuses</option>{["assigned", "picked_up", "on_the_way", "arrived", "delivered", "failed"].map((s) => <option key={s} value={s}>{titleCase(s.replace(/_/g, " "))}</option>)}</Select>
                {day ? <Button size="sm" variant="ghost" onClick={() => setDay("")}>Clear date</Button> : null}
              </div>
              {q.isLoading ? <Loading /> : (
                <Table>
                  <THead><tr><TH>ORDER #</TH><TH>DATE & TIME</TH><TH>CUSTOMER</TH><TH right>ORDER VALUE</TH><TH right>DELIVERY CHARGE</TH><TH>STATUS</TH><TH right>ACTIONS</TH></tr></THead>
                  <TBody>{rows.length ? rows.map((d) => (
                    <TR key={d.id}>
                      <TD className="font-mono">{d.order_label}</TD>
                      <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(d.delivered_at ?? d.assigned_at ?? d.created_at)}</TD>
                      <TD>{d.customer_name ?? d.customer?.name ?? d.guest_name ?? "-"}{d.phone ? <span className="ml-1 text-xs text-fg-muted">{d.phone}</span> : null}</TD>
                      <TD right>{formatMoney(d.order_total_minor)}</TD>
                      <TD right>{formatMoney(d.charge_minor)}</TD>
                      <TD><Badge variant={d.status === "delivered" ? "success" : d.status === "failed" ? "danger" : "info"}>{titleCase(d.status.replace(/_/g, " "))}</Badge></TD>
                      <TD right><Link href={`/admin/orders?q=${encodeURIComponent(d.order_label)}`} className="inline-flex"><Button size="sm" variant="ghost"><ExternalLink className="h-4 w-4" /> View Order</Button></Link></TD>
                    </TR>
                  )) : <EmptyRow colSpan={7}>{day || status ? "No deliveries match" : "No deliveries yet"}</EmptyRow>}</TBody>
                </Table>
              )}
              <LoadMore cursor={q.nextCursor} onLoad={() => q.fetchNextPage()} loading={q.isFetchingNextPage} />
            </>
          )}
        </div>
      ) : null}
    </Dialog>
  );
}

// ---- Cashier / Order taker / Admin staff popups ----
export function StaffDetailsDialog({ member, staffType, onClose }: { member: Membership | null; staffType: StaffType; onClose: () => void }) {
  const [tab, setTab] = useState<"details" | "daily" | "access">("details");
  const today = useBusinessToday();
  const [day, setDay] = useState(today);
  const isCashier = staffType === "cashier"; const isTaker = staffType === "order_taker"; const isAdmin = staffType === "admin";
  const shifts = useQuery({ queryKey: ["shifts", { limit: 200 }], queryFn: () => api<Page<Shift>>("/shifts", { query: { limit: 200 } }), select: pageRows, enabled: !!member && isCashier });
  const mine = (shifts.data ?? []).filter((s) => s.cashier_membership_id === member?.id);
  const daily = useArfa<ArfaOrderTakerDaily>("order_taker_daily", null, { day }, !!member && isTaker && tab === "daily");
  const admins = useList<Membership>("staff", "/staff", { staff_type: "admin", limit: 200 }, !!member && isAdmin && tab === "access");
  const m = member;
  const info = m ? [{ label: isCashier ? "Cashier Name" : "Name", value: m.user?.name ?? "-" }, { label: "Phone", value: m.user?.phone ?? "-" }, { label: "Email", value: m.user?.email ?? "-" }, { label: "Role", value: m.role.name }, { label: "Status", value: <Badge variant={m.status === "active" ? "success" : "neutral"}>{titleCase(m.status)}</Badge> }, { label: "Created At", value: m.created_at ? formatDateTime(m.created_at) : "-" }, { label: "Last Login", value: m.user?.last_login_at ? formatDateTime(m.user.last_login_at) : "-" }, { label: "Last Updated", value: m.deactivated_at ? formatDateTime(m.deactivated_at) : m.created_at ? formatDateTime(m.created_at) : "-" }] : [];
  const codes = daily.data?.method_codes ?? [];
  const total = (f: (r: ArfaOrderTakerDaily["rows"][number]) => number) => (daily.data?.rows ?? []).reduce((a, r) => a + f(r), 0);
  const csv = () => daily.data && downloadCsv(`order-takers-${day}.csv`, [{ header: "Order taker", key: "n" }, { header: "Orders", key: "o" }, { header: "Revenue", key: "r" }, ...codes.map((c) => ({ header: c.toUpperCase(), key: c })), { header: "Account", key: "a" }],
    daily.data.rows.map((r) => ({ n: r.name, o: r.orders, r: formatMoney(r.revenue_minor), ...Object.fromEntries(codes.map((c) => [c, formatMoney(r.methods[c] ?? 0)])), a: formatMoney(r.account_minor) })));
  const tabs = [{ value: "details" as const, label: "Details" }, ...(isTaker ? [{ value: "daily" as const, label: "Daily Report" }] : []), ...(isAdmin ? [{ value: "access" as const, label: "Manage Access" }] : [])];
  return (
    <Dialog key={m?.id} open={!!m} onClose={onClose} size={isTaker ? "2xl" : "lg"} title={m?.user?.name ?? "Staff"} description={m ? `${m.role.name} · ${titleCase(m.status)}` : undefined}
      footer={<>{isCashier ? <Link href="/admin/staff/sessions" className="inline-flex"><Button variant="secondary"><History className="h-4 w-4" /> View Sessions</Button></Link> : null}{m ? <Link href={`/admin/staff/${m.id}/access`} className="inline-flex"><Button variant="soft">Manage access</Button></Link> : null}<Button onClick={onClose}>Close</Button></>}>
      {m ? (
        <div className="space-y-4">
          {tabs.length > 1 ? <Tabs value={tab} onChange={setTab} items={tabs} /> : null}
          {tab === "details" ? (
            <>
              {isCashier ? (
                <Cards>
                  <SummaryCard size="compact" label="Total Sessions" value={shifts.isLoading ? "…" : mine.length} />
                  <SummaryCard size="compact" label="Active Sessions" value={shifts.isLoading ? "…" : mine.filter((s) => s.status === "open").length} tone="success" />
                </Cards>
              ) : null}
              <section className="rounded-lg border p-3">
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-secondary">Basic Information</h4>
                <KeyValue items={info} />
              </section>
            </>
          ) : tab === "daily" ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Input type="date" className="h-9 w-auto" value={day} max={today} onChange={(e) => setDay(e.target.value)} aria-label="Business day" />
                <Button size="sm" variant="secondary" onClick={() => daily.refetch()} loading={daily.isFetching}><RefreshCw className="h-4 w-4" /> Refresh</Button>
                <Button size="sm" variant="secondary" onClick={csv} disabled={!daily.data?.rows.length}><Download className="h-4 w-4" /> Export CSV</Button>
              </div>
              <Cards>
                <SummaryCard size="compact" label="Total Orders" value={daily.data?.cards.orders ?? 0} />
                <SummaryCard size="compact" label="Total Revenue" value={formatMoney(daily.data?.cards.revenue_minor)} tone="success" />
                <SummaryCard size="compact" label="Staff Active" value={daily.data?.cards.staff_active ?? 0} tone="info" />
              </Cards>
              {daily.isLoading ? <Loading /> : (
                <Table>
                  <THead><tr><TH>ORDER TAKER</TH><TH right>ORDERS</TH><TH right>REVENUE</TH>{codes.map((c) => <TH key={c} right>{c.toUpperCase()}</TH>)}<TH right>ACCOUNT</TH></tr></THead>
                  <TBody>
                    {daily.data?.rows.length ? daily.data.rows.map((r) => (
                      <TR key={r.membership_id ?? "none"} className={r.membership_id === m.id ? "bg-primary/5 font-medium" : ""}>
                        <TD>{r.name}</TD><TD right>{r.orders}</TD><TD right>{formatMoney(r.revenue_minor)}</TD>
                        {codes.map((c) => <TD key={c} right className={r.methods[c] ? "" : "text-fg-muted"}>{r.methods[c] ? formatMoney(r.methods[c]) : "-"}</TD>)}
                        <TD right className={r.account_minor ? "text-warning" : "text-fg-muted"}>{r.account_minor ? formatMoney(r.account_minor) : "-"}</TD>
                      </TR>
                    )) : <EmptyRow colSpan={4 + codes.length}>No orders on {formatDate(day)}.</EmptyRow>}
                    {daily.data?.rows.length ? (
                      <TR className="bg-muted/40 font-medium"><TD>Total</TD><TD right>{total((r) => r.orders)}</TD><TD right>{formatMoney(total((r) => r.revenue_minor))}</TD>{codes.map((c) => <TD key={c} right>{formatMoney(total((r) => r.methods[c] ?? 0))}</TD>)}<TD right>{formatMoney(total((r) => r.account_minor))}</TD></TR>
                    ) : null}
                  </TBody>
                </Table>
              )}
            </>
          ) : (
            <Table>
              <THead><tr><TH>NAME</TH><TH>ROLE</TH><TH>STATUS</TH><TH right>ACTIONS</TH></tr></THead>
              <TBody>{admins.data?.length ? admins.data.map((a) => (
                <TR key={a.id}><TD className="font-medium">{a.user?.name}</TD><TD>{a.role.name}</TD><TD><Badge variant={a.status === "active" ? "success" : "neutral"}>{titleCase(a.status)}</Badge></TD><TD right><Link href={`/admin/staff/${a.id}/access`} className="inline-flex"><Button size="sm" variant="soft">Manage access</Button></Link></TD></TR>
              )) : <EmptyRow colSpan={4}>No admin staff.</EmptyRow>}</TBody>
            </Table>
          )}
        </div>
      ) : null}
    </Dialog>
  );
}
