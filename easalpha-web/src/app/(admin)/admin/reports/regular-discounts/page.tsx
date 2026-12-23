"use client";
import { useState } from "react";
import { Percent } from "lucide-react";
import type { ArfaRegularDiscounts, RegularDiscountsReport } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { useDebounced } from "@/lib/hooks";
import { Cards, SearchInput, type DateRange, useBusinessToday } from "@/components/admin/page";
import { ReportShell, ShareBar, useArfa, useReport } from "@/components/admin/report-shell";
import { Badge, Card, CardHeader, CardTitle, EmptyRow, Select, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

const days = (n: number | null) => (n === null ? "-" : `${n} day${n === 1 ? "" : "s"}`);

export default function RegularDiscountsPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [tier, setTier] = useState("");
  const [search, setSearch] = useState("");
  const dq = useDebounced(search.trim());
  const q = useArfa<ArfaRegularDiscounts>("regular_discounts", range, { tier_id: tier || undefined, q: dq || undefined });
  const old = useReport<RegularDiscountsReport>("regular_discounts", range);
  const d = q.data;
  const c = d?.cards;
  const tiers = old.data?.tiers ?? [];
  const refresh = () => { q.refetch(); old.refetch(); };
  return (
    <ReportShell icon={Percent} title="Regular Discount Report" description="What automatic returning-customer rewards cost and whether they brought people back."
      range={range} onRange={setRange} loading={q.isLoading} error={q.isError} onRetry={refresh} onRefresh={refresh} refreshing={q.isFetching}
      filters={<>
        <Select className="w-auto" value={tier} onChange={(e) => setTier(e.target.value)} aria-label="Tier"><option value="">All tiers</option>{(d?.tiers ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
        <SearchInput value={search} onChange={setSearch} placeholder="Search customer or order" />
      </>}
      exportData={{
        name: "regular-discounts",
        columns: [{ header: "WHEN", key: "when" }, { header: "CUSTOMER", key: "customer" }, { header: "TIER", key: "tier" }, { header: "ORDER", key: "order" }, { header: "DISCOUNT", key: "discount", align: "right" }, { header: "ORDER TOTAL", key: "total", align: "right" }],
        rows: (d?.ledger ?? []).map((r) => ({ when: formatDateTime(r.at), customer: r.customer ?? "", tier: r.tier ?? "", order: r.order, discount: formatMoney(r.discount_minor), total: formatMoney(r.order_total_minor) })),
        footer: c ? [`${c.rewards} rewards worth ${formatMoney(c.total_reward_minor)} on ${c.share_percent}% of orders  |  Rewarded sales ${formatMoney(c.rewarded_sales_minor)}  |  ${c.came_back} customers came back after`] : undefined,
        sections: d ? [{ title: "By tier", columns: [{ header: "TIER", key: "tier" }, { header: "WITHIN", key: "within" }, { header: "ORDERS", key: "orders", align: "right" }, { header: "AMOUNT", key: "amount", align: "right" }, { header: "SHARE", key: "share", align: "right" }], rows: d.by_tier.map((t) => ({ tier: t.tier, within: days(t.within_days), orders: t.orders, amount: formatMoney(t.amount_minor), share: `${t.share_percent}%` })) }] : undefined,
      }}>
      {c ? (
        <>
          <Cards>
            <SummaryCard label="Rewards given" value={c.rewards} tone="info" />
            <SummaryCard label="Total reward" value={formatMoney(c.total_reward_minor)} tone="warning" />
            <SummaryCard label="Share of orders" value={`${c.share_percent}%`} sub="Orders that carried a reward" tone="neutral" />
            <SummaryCard label="Cost of the scheme" value={formatMoney(c.cost_minor)} tone="danger" />
            <SummaryCard label="On rewarded bills" value={formatMoney(c.rewarded_sales_minor)} sub="Sales on orders with a reward" tone="success" />
            <SummaryCard label="Came back after" value={c.came_back} sub="Customers who ordered again" tone="primary" />
            <SummaryCard label="Typical return gap" value={days(c.return_gap_days)} sub="Median days between visits" tone="neutral" />
            <SummaryCard label="Rewarded more than once" value={c.rewarded_more_than_once} tone="info" />
            <SummaryCard label="Average time away" value={days(c.avg_time_away_days)} sub="Before the rewarded visit" tone="neutral" />
            <SummaryCard label="Avg rewarded ticket" value={formatMoney(c.avg_ticket_minor)} tone="success" />
          </Cards>
          <div className="mb-4 grid gap-4 lg:grid-cols-[2fr_3fr]">
            <Card>
              <CardHeader><CardTitle>By tier</CardTitle></CardHeader>
              <Table>
                <THead><tr><TH>TIER</TH><TH>WITHIN</TH><TH right>ORDERS</TH><TH right>AMOUNT</TH><TH>SHARE</TH></tr></THead>
                <TBody>{d?.by_tier.length ? d.by_tier.map((t) => <TR key={t.tier_id ?? t.tier}><TD className="font-medium">{t.tier}</TD><TD className="text-fg-secondary">{days(t.within_days)}</TD><TD right>{t.orders}</TD><TD right className="font-medium">{formatMoney(t.amount_minor)}</TD><TD className="min-w-24"><ShareBar percent={t.share_percent} /></TD></TR>) : <EmptyRow colSpan={5}>No rewards given in this period</EmptyRow>}</TBody>
              </Table>
            </Card>
            <Card>
              <CardHeader><CardTitle>Current tiers</CardTitle><span className="text-sm text-fg-secondary">The reward a customer earns by returning within the window</span></CardHeader>
              <Table>
                <THead><tr><TH>Tier</TH><TH>Returns within</TH><TH>Reward</TH><TH right>Min order</TH><TH>Status</TH></tr></THead>
                <TBody>{tiers.length ? tiers.map((t) => <TR key={t.id}><TD className="font-medium">{t.name}</TD><TD>{days(t.within_days)}</TD><TD>{t.kind === "percent" ? `${t.value}% off` : formatMoney(t.value * 100)}</TD><TD right className="text-fg-secondary">{t.min_order_minor ? formatMoney(t.min_order_minor) : "-"}</TD><TD><Badge variant={t.active && !t.archived_at ? "success" : "neutral"}>{t.active && !t.archived_at ? "Active" : "Off"}</Badge></TD></TR>) : <EmptyRow colSpan={5}>No tiers configured. Set them up under Customers › Regular discounts.</EmptyRow>}</TBody>
              </Table>
            </Card>
          </div>
          <Card>
            <CardHeader><CardTitle>Reward ledger</CardTitle><Badge variant="outline">{d?.ledger.length ?? 0}</Badge></CardHeader>
            <Table>
              <THead><tr><TH>WHEN</TH><TH>CUSTOMER</TH><TH>TIER</TH><TH>ORDER</TH><TH right>DISCOUNT</TH><TH right>ORDER TOTAL</TH></tr></THead>
              <TBody>{d?.ledger.length ? d.ledger.map((r) => <TR key={r.id}><TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(r.at)}</TD><TD className="font-medium">{r.customer ?? "-"}</TD><TD>{r.tier ? <Badge variant="outline">{r.tier}</Badge> : "-"}</TD><TD className="font-mono">{r.order}</TD><TD right className="font-medium">{formatMoney(r.discount_minor)}</TD><TD right>{formatMoney(r.order_total_minor)}</TD></TR>) : <EmptyRow colSpan={6}>No rewards match this period and filters</EmptyRow>}</TBody>
            </Table>
          </Card>
        </>
      ) : null}
    </ReportShell>
  );
}
