"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { CreditCard, RefreshCw } from "lucide-react";
import type { MembershipCardsReport } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { Cards, type DateRange, SearchInput, useBusinessToday } from "@/components/admin/page";
import { ReportShell, ShareBar, useReport } from "@/components/admin/report-shell";
import { BarsChart } from "@/components/charts/charts";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyRow, Select, SummaryCard, Table, TBody, TD, TH, THead, TR, Tabs } from "@/components/ui";

// ARFAPOS Reports > Membership Card Report: what the cards cost the shop and who uses them.
type Tab = "overview" | "by_card" | "by_customer" | "orders" | "holders";
const STATUS_VARIANT: Record<string, "success" | "neutral" | "danger" | "warning"> = { paid: "success", closed: "success", refunded: "warning", cancelled: "danger", void: "danger" };

export default function MembershipCardsReportPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [typeId, setTypeId] = useState("");
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<Tab>("overview");
  const q = useReport<MembershipCardsReport>("membership_cards", range, { card_type_id: typeId || undefined });
  const d = q.data;
  const needle = search.trim().toLowerCase();
  const hit = (...parts: (string | null | undefined)[]) => !needle || parts.some((p) => p?.toLowerCase().includes(needle));
  const byCard = useMemo(() => (d?.by_card ?? []).filter((r) => hit(r.card)), [d, needle]); // eslint-disable-line react-hooks/exhaustive-deps
  const byCustomer = useMemo(() => (d?.by_customer ?? []).filter((r) => hit(r.customer, r.card, r.number)), [d, needle]); // eslint-disable-line react-hooks/exhaustive-deps
  const orders = useMemo(() => (d?.orders ?? []).filter((r) => hit(r.order, r.customer, r.card)), [d, needle]); // eslint-disable-line react-hooks/exhaustive-deps
  const holders = useMemo(() => (d?.holders ?? []).filter((r) => hit(r.customer_name, r.customer_phone, r.number, r.card)), [d, needle]); // eslint-disable-line react-hooks/exhaustive-deps
  const t = d?.totals;
  const exportData = useMemo(() => {
    const m = (v: number) => formatMoney(v);
    switch (tab) {
      case "by_customer": return { name: "membership-cards-by-customer", columns: [{ header: "Customer", key: "customer" }, { header: "Card", key: "card" }, { header: "Orders", key: "orders", align: "right" as const }, { header: "Card discount", key: "discount", align: "right" as const }, { header: "Sales", key: "sales", align: "right" as const }, { header: "Last used", key: "last" }], rows: byCustomer.map((r) => ({ customer: r.customer, card: r.card, orders: r.orders, discount: m(r.discount_minor), sales: m(r.sales_minor), last: r.last_used_at ? formatDateTime(r.last_used_at) : "" })) };
      case "orders": return { name: "membership-cards-orders", columns: [{ header: "Date", key: "date" }, { header: "Order", key: "order" }, { header: "Customer", key: "customer" }, { header: "Card", key: "card" }, { header: "Status", key: "status" }, { header: "Subtotal", key: "subtotal", align: "right" as const }, { header: "Card discount", key: "discount", align: "right" as const }, { header: "Total", key: "total", align: "right" as const }], rows: orders.map((r) => ({ date: formatDateTime(r.date), order: r.order, customer: r.customer ?? "", card: r.card, status: r.status, subtotal: m(r.subtotal_minor), discount: m(r.discount_minor), total: m(r.total_minor) })) };
      case "holders": return { name: "membership-card-holders", columns: [{ header: "Card No", key: "number" }, { header: "Customer", key: "customer" }, { header: "Phone", key: "phone" }, { header: "Card", key: "card" }, { header: "Issued", key: "issued" }, { header: "Expires", key: "expires" }, { header: "Status", key: "state" }], rows: holders.map((h) => ({ number: h.number, customer: h.customer_name ?? "", phone: h.customer_phone ?? "", card: h.card ?? "", issued: formatDate(h.issued_on), expires: h.expires_on ? formatDate(h.expires_on) : "Never", state: h.state })) };
      default: return { name: "membership-cards-by-card", columns: [{ header: "Card", key: "card" }, { header: "Live holders", key: "live", align: "right" as const }, { header: "Used by", key: "used", align: "right" as const }, { header: "Orders", key: "orders", align: "right" as const }, { header: "Card discount", key: "discount", align: "right" as const }, { header: "Share", key: "share", align: "right" as const }, { header: "Sales", key: "sales", align: "right" as const }, { header: "Avg / order", key: "avg", align: "right" as const }], rows: byCard.map((r) => ({ card: r.card, live: r.live_holders, used: r.used_by, orders: r.orders, discount: m(r.discount_minor), share: `${r.share_percent}%`, sales: m(r.sales_minor), avg: m(r.avg_order_minor) })), footer: t ? [`${t.orders} orders  |  ${formatMoney(t.discount_minor)} card discount  |  ${t.holders_used} holders used a card`] : undefined };
    }
  }, [tab, byCard, byCustomer, orders, holders, t]);
  return (
    <ReportShell icon={CreditCard} title="Membership Card Report" description="What the cards cost the shop and who uses them: discount given, orders and sales per card and per customer."
      range={range} onRange={setRange} loading={q.isLoading} error={q.isError} onRetry={() => q.refetch()} exportData={exportData}
      actions={<><Button variant="outline" onClick={() => q.refetch()} loading={q.isFetching && !q.isLoading}><RefreshCw className="h-4 w-4" /> Refresh</Button><Link href="/admin/settings/membership-cards" className="inline-flex h-10 items-center rounded-full border border-primary px-6 text-sm font-medium text-primary hover:bg-primary-soft">Manage cards</Link></>}
      filters={<>
        <Select value={typeId} onChange={(e) => setTypeId(e.target.value)} className="w-44"><option value="">All cards</option>{(d?.card_types ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <SearchInput value={search} onChange={setSearch} placeholder="Search customer, card or order" className="w-64" />
      </>}>
      <Cards>
        <SummaryCard label="Card discount given" value={formatMoney(t?.discount_minor)} sub={`${t?.effective_percent ?? 0}% of card sales`} tone="warning" />
        <SummaryCard label="Orders with a card" value={t?.orders ?? 0} sub={t?.cancelled_orders ? `${t.cancelled_orders} cancelled` : undefined} tone="primary" />
        <SummaryCard label="Holders who used a card" value={t?.holders_used ?? 0} sub={`${d?.holders.length ?? 0} live holders`} tone="info" />
        <SummaryCard label="Avg order with a card" value={formatMoney(t?.avg_order_minor)} tone="success" />
        <SummaryCard label="Effective discount" value={`${t?.effective_percent ?? 0}%`} sub="Discount over card sales" tone="neutral" />
        <SummaryCard label="Cancelled card orders" value={t?.cancelled_orders ?? 0} tone={t?.cancelled_orders ? "danger" : "neutral"} />
      </Cards>
      <Tabs value={tab} onChange={setTab} className="mb-4 no-print" items={[{ value: "overview", label: "Overview" }, { value: "by_card", label: "By card" }, { value: "by_customer", label: "By customer" }, { value: "orders", label: "Orders" }, { value: "holders", label: "Card holders" }]} />
      {tab === "overview" ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
          <Card><CardHeader><CardTitle>Card discount per business day</CardTitle></CardHeader><CardBody><BarsChart data={d?.per_day ?? []} x="day" series={[{ key: "discount_minor", label: "Card discount", money: true }]} money empty="No card discounts in this period" /></CardBody></Card>
          <Card className="h-fit"><CardHeader><CardTitle>By card</CardTitle></CardHeader>
            <Table><THead><tr><TH>CARD</TH><TH right>ORDERS</TH><TH>SHARE</TH></tr></THead><TBody>{byCard.length ? byCard.map((r) => <TR key={r.card_type_id ?? r.card}><TD className="font-medium">{r.card}</TD><TD right>{r.orders}</TD><TD><ShareBar percent={r.share_percent} /></TD></TR>) : <EmptyRow colSpan={3}>No card used in this period</EmptyRow>}</TBody></Table>
          </Card>
        </div>
      ) : null}
      {tab === "by_card" ? (
        <Table>
          <THead><tr><TH>CARD</TH><TH right>LIVE HOLDERS</TH><TH right>USED BY</TH><TH right>ORDERS</TH><TH right>CARD DISCOUNT</TH><TH>SHARE</TH><TH right>SALES</TH><TH right>AVG / ORDER</TH></tr></THead>
          <TBody>{byCard.length ? byCard.map((r) => <TR key={r.card_type_id ?? r.card}><TD className="font-medium">{r.card}</TD><TD right>{r.live_holders}</TD><TD right>{r.used_by}</TD><TD right>{r.orders}</TD><TD right className="font-medium">{formatMoney(r.discount_minor)}</TD><TD><ShareBar percent={r.share_percent} /></TD><TD right>{formatMoney(r.sales_minor)}</TD><TD right>{formatMoney(r.avg_order_minor)}</TD></TR>) : <EmptyRow colSpan={8}>No card used in this period</EmptyRow>}</TBody>
        </Table>
      ) : null}
      {tab === "by_customer" ? (
        <Table>
          <THead><tr><TH>CUSTOMER</TH><TH>CARD</TH><TH right>ORDERS</TH><TH right>CARD DISCOUNT</TH><TH right>SALES</TH><TH>LAST USED</TH></tr></THead>
          <TBody>{byCustomer.length ? byCustomer.map((r) => <TR key={r.card_id}><TD className="font-medium">{r.customer_id ? <Link href={`/admin/customers/${r.customer_id}`} className="hover:underline">{r.customer}</Link> : r.customer}{r.number ? <span className="ml-2 font-mono text-xs text-fg-muted">{r.number}</span> : null}</TD><TD>{r.card}</TD><TD right>{r.orders}</TD><TD right className="font-medium">{formatMoney(r.discount_minor)}</TD><TD right>{formatMoney(r.sales_minor)}</TD><TD className="text-fg-secondary">{r.last_used_at ? formatDateTime(r.last_used_at) : "-"}</TD></TR>) : <EmptyRow colSpan={6}>No customer used a card in this period</EmptyRow>}</TBody>
        </Table>
      ) : null}
      {tab === "orders" ? (
        <Table>
          <THead><tr><TH>DATE</TH><TH>ORDER</TH><TH>CUSTOMER</TH><TH>CARD</TH><TH>STATUS</TH><TH right>SUBTOTAL</TH><TH right>CARD DISCOUNT</TH><TH right>TOTAL</TH></tr></THead>
          <TBody>{orders.length ? orders.map((r) => <TR key={r.order_id}><TD className="text-fg-secondary">{formatDateTime(r.date)}</TD><TD><Link href={`/admin/orders/${r.order_id}`} className="font-medium hover:underline">{r.order}</Link></TD><TD>{r.customer ?? "-"}</TD><TD>{r.card}</TD><TD><Badge variant={STATUS_VARIANT[r.status] ?? "neutral"}>{r.status}</Badge></TD><TD right>{formatMoney(r.subtotal_minor)}</TD><TD right className="font-medium">{formatMoney(r.discount_minor)}</TD><TD right>{formatMoney(r.total_minor)}</TD></TR>) : <EmptyRow colSpan={8}>No orders with a card in this period</EmptyRow>}</TBody>
        </Table>
      ) : null}
      {tab === "holders" ? (
        <Table>
          <THead><tr><TH>CARD NO</TH><TH>CUSTOMER</TH><TH>PHONE</TH><TH>CARD</TH><TH>ISSUED</TH><TH>EXPIRES</TH><TH>STATUS</TH></tr></THead>
          <TBody>{holders.length ? holders.map((h) => <TR key={h.id}><TD className="font-mono text-sm">{h.number}</TD><TD className="font-medium"><Link href={`/admin/customers/${h.customer_id}`} className="hover:underline">{h.customer_name ?? "Customer"}</Link></TD><TD className="text-fg-secondary">{h.customer_phone ?? "-"}</TD><TD>{h.card ?? "-"}</TD><TD>{formatDate(h.issued_on)}</TD><TD>{h.expires_on ? formatDate(h.expires_on) : "Never"}</TD><TD><Badge variant={h.state === "live" ? "success" : h.state === "expiring" ? "warning" : "neutral"}>{h.state}</Badge></TD></TR>) : <EmptyRow colSpan={7}>No live card holders</EmptyRow>}</TBody>
        </Table>
      ) : null}
    </ReportShell>
  );
}
