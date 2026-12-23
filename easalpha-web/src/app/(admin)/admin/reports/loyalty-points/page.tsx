"use client";
import { useState } from "react";
import { Star } from "lucide-react";
import type { ArfaLoyalty, LoyaltyPointsReport } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { useDebounced } from "@/lib/hooks";
import { Cards, SearchInput, type DateRange, useBusinessToday } from "@/components/admin/page";
import { ReportShell, useArfa, useReport } from "@/components/admin/report-shell";
import { Badge, Card, CardBody, CardHeader, CardTitle, EmptyRow, Select, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";
import { BarsChart } from "@/components/charts/charts";

const MOVEMENTS = ["earned", "adjusted", "redeemed", "reversed", "restored"];
const kindTone = (k: string) => (k === "earned" || k === "restored" ? "success" : k === "redeemed" ? "primary" : k === "reversed" ? "danger" : "neutral");

export default function LoyaltyPointsPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [movement, setMovement] = useState("");
  const [search, setSearch] = useState("");
  const dq = useDebounced(search.trim());
  const q = useArfa<ArfaLoyalty>("loyalty", range, { movement: movement || undefined, q: dq || undefined });
  const old = useReport<LoyaltyPointsReport>("loyalty_points", range);
  const d = q.data;
  const c = d?.cards;
  const o = old.data;
  const refresh = () => { q.refetch(); old.refetch(); };
  return (
    <ReportShell icon={Star} title="Loyalty Points Report" description="What the programme gave, what came back and what is still owed to customers."
      range={range} onRange={setRange} loading={q.isLoading} error={q.isError} onRetry={refresh} onRefresh={refresh} refreshing={q.isFetching}
      filters={<>
        <Select className="w-auto" value={movement} onChange={(e) => setMovement(e.target.value)} aria-label="Movement"><option value="">All movements</option>{MOVEMENTS.map((m) => <option key={m} value={m}>{titleCase(m)}</option>)}</Select>
        <SearchInput value={search} onChange={setSearch} placeholder="Search customer or order" />
      </>}
      exportData={{
        name: "loyalty-points", landscape: true,
        columns: [{ header: "WHEN", key: "when" }, { header: "CUSTOMER", key: "customer" }, { header: "MOVEMENT", key: "kind" }, { header: "POINTS", key: "points", align: "right" }, { header: "BALANCE AFTER", key: "balance", align: "right" }, { header: "ORDER", key: "order" }, { header: "NOTE", key: "note" }, { header: "BY", key: "by" }],
        rows: (d?.ledger ?? []).map((r) => ({ when: formatDateTime(r.at), customer: r.customer ?? "", kind: titleCase(r.kind), points: r.points, balance: r.balance_after, order: r.order ?? "", note: r.note ?? "", by: r.by ?? "" })),
        footer: c ? [`Issued ${c.issued}, taken back ${c.taken_back}, net ${c.net_issued}  |  Redeemed ${c.redeemed} (${c.redemption_rate_percent}%) worth ${formatMoney(c.discount_minor)}  |  Outstanding ${c.outstanding} ≈ ${formatMoney(c.liability_minor)}`] : undefined,
      }}>
      {c ? (
        <>
          <Cards>
            <SummaryCard label="Points issued" value={c.issued.toLocaleString()} tone="success" />
            <SummaryCard label="Taken back" value={c.taken_back.toLocaleString()} sub="Reversed on refunds and adjustments" tone={c.taken_back ? "warning" : "neutral"} />
            <SummaryCard label="Net issued" value={c.net_issued.toLocaleString()} tone="info" />
            <SummaryCard label="Points redeemed" value={c.redeemed.toLocaleString()} tone="primary" />
            <SummaryCard label="Redemption rate" value={`${c.redemption_rate_percent}%`} sub="Redeemed over net issued" tone="neutral" />
            <SummaryCard label="Discount given" value={formatMoney(c.discount_minor)} sub="Value of redemptions" tone="warning" />
            <SummaryCard label="A point is worth" value={c.point_worth_minor === null ? "-" : formatMoney(c.point_worth_minor)} sub={`${c.rupees_per_point} rupees spent earn one point`} tone="neutral" />
            <SummaryCard label="Points outstanding" value={c.outstanding.toLocaleString()} sub="Across all customers" tone="info" />
            <SummaryCard label="Estimated liability" value={formatMoney(c.liability_minor)} sub="If every point were redeemed" tone={c.liability_minor ? "danger" : "neutral"} />
            <SummaryCard label="Never redeemed" value={c.never_redeemed.toLocaleString()} sub="Customers with points who never used any" tone="neutral" />
            <SummaryCard label="Orders in range" value={c.orders.toLocaleString()} tone="neutral" />
            <SummaryCard label="Orders that earned" value={c.orders_earned.toLocaleString()} tone="success" />
            <SummaryCard label="Attach rate" value={`${c.attach_rate_percent}%`} sub="Orders that earned points" tone="info" />
            <SummaryCard label="Sales that earned" value={formatMoney(c.sales_earned_minor)} tone="primary" />
            <SummaryCard label="Programme cost" value={formatMoney(c.cost_minor)} sub="Discounts given through points" tone="warning" />
          </Cards>
          <Card className="mb-4">
            <CardHeader><CardTitle>Points ledger</CardTitle><Badge variant="outline">{d?.ledger.length ?? 0}</Badge></CardHeader>
            <Table>
              <THead><tr><TH>WHEN</TH><TH>CUSTOMER</TH><TH>MOVEMENT</TH><TH right>POINTS</TH><TH right>BALANCE AFTER</TH><TH>ORDER</TH><TH>NOTE</TH><TH>BY</TH></tr></THead>
              <TBody>{d?.ledger.length ? d.ledger.map((r) => <TR key={r.id}><TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(r.at)}</TD><TD className="font-medium">{r.customer ?? "-"}</TD><TD><Badge variant={kindTone(r.kind)}>{titleCase(r.kind)}</Badge></TD><TD right className={r.points < 0 ? "text-danger" : "font-medium text-success"}>{r.points > 0 ? `+${r.points}` : r.points}</TD><TD right>{r.balance_after}</TD><TD className="font-mono text-fg-secondary">{r.order ?? "-"}</TD><TD className="text-sm text-fg-secondary">{r.note ?? "-"}</TD><TD className="text-fg-secondary">{r.by ?? "-"}</TD></TR>) : <EmptyRow colSpan={8}>No loyalty activity matches this period and filters</EmptyRow>}</TBody>
            </Table>
          </Card>
          {o ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <Card><CardHeader><CardTitle>Points by day</CardTitle></CardHeader><CardBody><BarsChart data={o.by_day.map((r) => ({ day: formatDate(r.date).slice(0, 6), issued: r.issued, redeemed: r.redeemed }))} x="day" series={[{ key: "issued", label: "Issued" }, { key: "redeemed", label: "Redeemed" }]} empty="No points moved in this period" /></CardBody></Card>
              <Card><CardHeader><CardTitle>Redemption options</CardTitle><span className="text-sm text-fg-secondary">What customers can spend points on</span></CardHeader>
                <Table><THead><tr><TH>Option</TH><TH right>Points</TH><TH>Reward</TH></tr></THead><TBody>{o.options.length ? o.options.map((x) => <TR key={x.id}><TD className="font-medium">{x.name}</TD><TD right>{x.points}</TD><TD className="text-fg-secondary">{x.kind === "product" ? x.product_name ?? "Free item" : x.kind === "percent" ? `${x.value}% off` : formatMoney(x.value * 100)}</TD></TR>) : <EmptyRow colSpan={3}>No redemption options set up</EmptyRow>}</TBody></Table>
              </Card>
            </div>
          ) : null}
        </>
      ) : null}
    </ReportShell>
  );
}
