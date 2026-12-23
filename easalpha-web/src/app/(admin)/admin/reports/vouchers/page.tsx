"use client";
import { useState } from "react";
import { Ticket } from "lucide-react";
import type { ArfaVouchers } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { useDebounced } from "@/lib/hooks";
import { Cards, SearchInput, type DateRange, useBusinessToday } from "@/components/admin/page";
import { ReportShell, ShareBar, useArfa } from "@/components/admin/report-shell";
import { Badge, Card, CardBody, CardHeader, CardTitle, EmptyRow, Select, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";
import { BarsChart, Breakdown } from "@/components/charts/charts";

export default function VouchersReportPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [kind, setKind] = useState("");
  const [batch, setBatch] = useState("");
  const [search, setSearch] = useState("");
  const dq = useDebounced(search.trim());
  const q = useArfa<ArfaVouchers>("vouchers", range, { kind: kind || undefined, batch_id: batch || undefined, q: dq || undefined });
  const d = q.data;
  const c = d?.cards;
  const l = d?.lifecycle;
  const attemptsTotal = (d?.attempts.redeemed ?? 0) + (d?.attempts.failed ?? 0);
  return (
    <ReportShell icon={Ticket} title="Voucher Performance" description="What voucher campaigns cost, what they earned and where redemptions fail."
      range={range} onRange={setRange} loading={q.isLoading} error={q.isError} onRetry={() => q.refetch()} onRefresh={() => q.refetch()} refreshing={q.isFetching}
      filters={<>
        <Select className="w-auto" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Voucher type"><option value="">All voucher types</option><option value="personal">Personal</option><option value="public">Public</option></Select>
        <Select className="w-auto" value={batch} onChange={(e) => setBatch(e.target.value)} aria-label="Batch"><option value="">All batches</option>{(d?.batch_list ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>
        <SearchInput value={search} onChange={setSearch} placeholder="Search code, order or customer" />
      </>}
      exportData={{
        name: "vouchers", landscape: true,
        columns: [{ header: "BATCH", key: "batch" }, { header: "OFFER", key: "offer" }, { header: "MADE", key: "made", align: "right" }, { header: "SENT", key: "sent", align: "right" }, { header: "USED", key: "used", align: "right" }, { header: "RATE", key: "rate", align: "right" }, { header: "DISCOUNT", key: "discount", align: "right" }, { header: "REVENUE", key: "revenue", align: "right" }, { header: "AVG BASKET", key: "basket", align: "right" }],
        rows: (d?.batches ?? []).map((b) => ({ batch: b.batch, offer: b.offer, made: b.made, sent: b.sent, used: b.used, rate: `${b.rate_percent}%`, discount: formatMoney(b.discount_minor), revenue: formatMoney(b.revenue_minor), basket: formatMoney(b.avg_basket_minor) })),
        footer: c ? [`${c.redemptions} redemptions  |  Discount ${formatMoney(c.discount_minor)}  |  Revenue moved ${formatMoney(c.revenue_minor)}  |  Net ${formatMoney(c.net_revenue_minor)}  |  Ratio ${c.discount_ratio_percent}%  |  Reversed ${c.reversed}`] : undefined,
        sections: d ? [{ title: "Redemption ledger", columns: [{ header: "WHEN", key: "when" }, { header: "CODE", key: "code" }, { header: "BATCH", key: "batch" }, { header: "ORDER", key: "order" }, { header: "CUSTOMER", key: "customer" }, { header: "CASHIER", key: "cashier" }, { header: "DISCOUNT", key: "discount", align: "right" }, { header: "ORDER TOTAL", key: "total", align: "right" }, { header: "STATUS", key: "status" }],
          rows: d.ledger.map((r) => ({ when: formatDateTime(r.at), code: r.code ?? "", batch: r.batch ?? "", order: r.order, customer: r.customer ?? "", cashier: r.cashier ?? "", discount: formatMoney(r.discount_minor), total: formatMoney(r.order_total_minor), status: titleCase(r.status) })) }] : undefined,
      }}>
      <Cards>
        <SummaryCard label="Redemptions" value={c?.redemptions ?? 0} tone="info" />
        <SummaryCard label="Discount given" value={formatMoney(c?.discount_minor)} tone="warning" />
        <SummaryCard label="Revenue moved" value={formatMoney(c?.revenue_minor)} sub="Orders that used a voucher" tone="success" />
        <SummaryCard label="Net revenue" value={formatMoney(c?.net_revenue_minor)} sub="After the discount" tone="primary" />
        <SummaryCard label="Discount ratio" value={`${c?.discount_ratio_percent ?? 0}%`} sub="Discount over revenue moved" tone="neutral" />
        <SummaryCard label="Reversed" value={c?.reversed ?? 0} sub="Redemptions undone" tone={c?.reversed ? "danger" : "neutral"} />
      </Cards>
      {l ? (
        <Card className="mb-4">
          <CardHeader><CardTitle>Personal code lifecycle</CardTitle><Badge variant="outline">{l.rate_percent}% redemption rate</Badge></CardHeader>
          <CardBody>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <SummaryCard size="compact" label="Codes made" value={l.made} tone="neutral" />
              <SummaryCard size="compact" label="Sent" value={l.sent} tone="info" />
              <SummaryCard size="compact" label="Redeemed" value={l.redeemed} tone="success" />
              <SummaryCard size="compact" label="Cancelled" value={l.cancelled} tone={l.cancelled ? "danger" : "neutral"} />
              <SummaryCard size="compact" label="Still usable" value={l.usable} tone="primary" />
              <SummaryCard size="compact" label="Expired unused" value={l.expired_unused} tone={l.expired_unused ? "warning" : "neutral"} />
            </div>
          </CardBody>
        </Card>
      ) : null}
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Discount given per day</CardTitle></CardHeader><CardBody><BarsChart data={(d?.per_day ?? []).map((r) => ({ day: formatDate(r.date).slice(0, 6), discount: r.discount_minor, redeemed: r.redeemed }))} x="day" series={[{ key: "discount", label: "Discount", money: true }]} money empty="No redemptions in this period" /></CardBody></Card>
        <Card>
          <CardHeader><CardTitle>Redeemed vs failed attempts</CardTitle><span className="text-sm text-fg-secondary">{attemptsTotal} attempts</span></CardHeader>
          <CardBody>
            <div className="space-y-3">
              <div><div className="flex justify-between text-sm"><span>Redeemed</span><span className="font-medium">{d?.attempts.redeemed ?? 0}</span></div><ShareBar percent={attemptsTotal ? Math.round(((d?.attempts.redeemed ?? 0) * 100) / attemptsTotal) : 0} /></div>
              <div><div className="flex justify-between text-sm"><span>Failed</span><span className="font-medium text-danger">{d?.attempts.failed ?? 0}</span></div><ShareBar percent={attemptsTotal ? Math.round(((d?.attempts.failed ?? 0) * 100) / attemptsTotal) : 0} /></div>
            </div>
          </CardBody>
        </Card>
        <Card><CardHeader><CardTitle>Why redemptions failed</CardTitle></CardHeader><CardBody><Breakdown money={false} data={(d?.attempts.reasons ?? []).map((r) => ({ label: titleCase(r.reason.replace(/^voucher\./, "")), value: r.count }))} empty="No failed attempts in this period" /></CardBody></Card>
        <Card><CardHeader><CardTitle>Who is applying vouchers</CardTitle></CardHeader><CardBody><Breakdown money={false} data={(d?.by_cashier ?? []).map((r) => ({ label: r.name, value: r.redemptions }))} empty="No redemptions in this period" /></CardBody></Card>
      </div>
      <Card className="mb-4">
        <CardHeader><CardTitle>Batch performance</CardTitle><Badge variant="outline">{d?.batches.length ?? 0}</Badge></CardHeader>
        <Table>
          <THead><tr><TH>BATCH</TH><TH>OFFER</TH><TH right>MADE</TH><TH right>SENT</TH><TH right>USED</TH><TH>RATE</TH><TH right>DISCOUNT</TH><TH right>REVENUE</TH><TH right>AVG BASKET</TH></tr></THead>
          <TBody>{d?.batches.length ? d.batches.map((b) => <TR key={b.batch_id}><TD className="font-medium">{b.batch}<div className="text-xs font-normal text-fg-muted">{titleCase(b.kind)}</div></TD><TD className="text-fg-secondary">{b.offer}</TD><TD right>{b.made}</TD><TD right>{b.sent}</TD><TD right className="font-medium">{b.used}</TD><TD className="min-w-24"><ShareBar percent={b.rate_percent} /></TD><TD right>{formatMoney(b.discount_minor)}</TD><TD right>{formatMoney(b.revenue_minor)}</TD><TD right className="text-fg-secondary">{formatMoney(b.avg_basket_minor)}</TD></TR>) : <EmptyRow colSpan={9}>No voucher batches used in this period</EmptyRow>}</TBody>
        </Table>
      </Card>
      <Card>
        <CardHeader><CardTitle>Redemption ledger</CardTitle><Badge variant="outline">{d?.ledger.length ?? 0}</Badge></CardHeader>
        <Table>
          <THead><tr><TH>WHEN</TH><TH>CODE</TH><TH>BATCH</TH><TH>ORDER</TH><TH>CUSTOMER</TH><TH>CASHIER</TH><TH right>DISCOUNT</TH><TH right>ORDER TOTAL</TH><TH>STATUS</TH></tr></THead>
          <TBody>{d?.ledger.length ? d.ledger.map((r) => <TR key={r.id}><TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(r.at)}</TD><TD className="font-mono">{r.code ?? "-"}</TD><TD>{r.batch ?? "-"}</TD><TD className="font-mono">{r.order}</TD><TD>{r.customer ?? "-"}</TD><TD className="text-fg-secondary">{r.cashier ?? "-"}</TD><TD right className="font-medium">{formatMoney(r.discount_minor)}</TD><TD right>{formatMoney(r.order_total_minor)}</TD><TD><Badge variant={r.status === "reversed" ? "danger" : "success"}>{titleCase(r.status)}</Badge></TD></TR>) : <EmptyRow colSpan={9}>No redemptions match this period and filters</EmptyRow>}</TBody>
        </Table>
      </Card>
    </ReportShell>
  );
}
