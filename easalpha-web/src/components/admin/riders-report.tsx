"use client";
// SPEC Rider Reports (Riders group) and Delivery Riders (Reports group) are the same report in two places: delivery
// performance, fees and rider efficiency over a period (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md), with EasAlpha's pay,
// cash-collected and float figures underneath.
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Eye, type LucideIcon } from "lucide-react";
import { api } from "@/lib/api";
import type { ArfaRiders, RiderReport } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { titleCase } from "@/lib/utils";
import { Cards, type DateRange, useBusinessToday } from "@/components/admin/page";
import { ReportShell, ShareBar, useArfa } from "@/components/admin/report-shell";
import { lifetimeLabel } from "@/components/admin/riders-helpers";
import { Badge, Card, CardHeader, CardTitle, EmptyRow, Select, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

const STATUSES = ["active", "inactive"];

export function RidersReport({ icon, title, description }: { icon: LucideIcon; title: string; description: string }) {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [rider, setRider] = useState("");
  const [status, setStatus] = useState("");
  const q = useArfa<ArfaRiders>("riders", range, { rider_id: rider || undefined, status: status || undefined });
  const legacy = useQuery({ queryKey: ["reports_riders", range], queryFn: () => api<RiderReport>("/reports/riders", { query: { from: range.from, to: range.to } }) });
  const d = q.data;
  const c = d?.cards;
  const rows = d?.rows ?? [];
  const r = legacy.data;
  const refresh = () => { q.refetch(); legacy.refetch(); };
  return (
    <ReportShell icon={icon} title={title} description={description}
      range={range} onRange={setRange} loading={q.isLoading} error={q.isError} onRetry={refresh} onRefresh={refresh} refreshing={q.isFetching}
      filters={<>
        <Select className="w-auto" value={rider} onChange={(e) => setRider(e.target.value)} aria-label="Rider"><option value="">All riders</option>{(d?.riders_list ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
        <Select className="w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</Select>
      </>}
      exportData={{
        name: "delivery-riders", landscape: true,
        columns: [{ header: "RANK", key: "rank", align: "right" }, { header: "RIDER", key: "rider" }, { header: "TOTAL", key: "total", align: "right" }, { header: "COMPLETED", key: "completed", align: "right" }, { header: "PENDING", key: "pending", align: "right" }, { header: "CANCELLED", key: "cancelled", align: "right" }, { header: "ORDER VALUE", key: "value", align: "right" }, { header: "DELIVERY FEES", key: "fees", align: "right" }, { header: "SUCCESS", key: "success", align: "right" }],
        rows: rows.map((x) => ({ rank: x.rank, rider: x.rider, total: x.total, completed: x.completed, pending: x.pending, cancelled: x.cancelled, value: formatMoney(x.order_value_minor), fees: formatMoney(x.fees_minor), success: `${x.success_percent}%` })),
        footer: c ? [`${c.riders} riders, ${c.active} active  |  ${c.deliveries} deliveries, ${c.completed} completed  |  Order value ${formatMoney(c.order_value_minor)}  |  Delivery fees ${formatMoney(c.fees_minor)}`] : undefined,
        sections: r ? [{ title: "Rider pay, cash collected and float", columns: [{ header: "Rider", key: "rider" }, { header: "Rider pay", key: "pay", align: "right" }, { header: "Cash collected", key: "cash", align: "right" }, { header: "Avg min", key: "avg", align: "right" }, { header: "Float", key: "float", align: "right" }],
          rows: r.rows.map((x) => ({ rider: x.rider.name, pay: formatMoney(x.rider_pay_minor), cash: formatMoney(x.cash_collected_minor), avg: x.avg_minutes ?? "-", float: formatMoney(x.float_minor) })) }] : undefined,
      }}>
      <Cards>
        <SummaryCard label="Total Riders" value={c?.riders ?? 0} tone="info" />
        <SummaryCard label="Active Riders" value={c?.active ?? 0} sub="Delivered in the period" tone="success" />
        <SummaryCard label="Total Deliveries" value={c?.deliveries ?? 0} tone="primary" />
        <SummaryCard label="Completed" value={c?.completed ?? 0} sub={c && c.deliveries ? `${Math.round((c.completed / c.deliveries) * 100)}% of deliveries` : "No deliveries"} tone="success" />
        <SummaryCard label="Order Value" value={formatMoney(c?.order_value_minor)} tone="neutral" />
        <SummaryCard label="Delivery Fees" value={formatMoney(c?.fees_minor)} sub="Charged to customers" tone="warning" />
      </Cards>
      <Card className="mb-4">
        <CardHeader><CardTitle>Rider Performance</CardTitle><Badge variant="outline">{rows.length}</Badge></CardHeader>
        <Table>
          <THead><tr><TH>RANK</TH><TH>RIDER</TH><TH right>TOTAL</TH><TH right>COMPLETED</TH><TH right>PENDING</TH><TH right>CANCELLED</TH><TH right>ORDER VALUE</TH><TH right>DELIVERY FEES</TH><TH>SUCCESS</TH><TH>ACTIONS</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map((x) => (
              <TR key={x.rider_id}>
                <TD className="text-fg-secondary">#{x.rank}</TD>
                <TD><div className="font-medium">{x.rider}</div><div className="text-xs text-fg-muted">{x.phone ?? titleCase(x.status)}</div></TD>
                <TD right>{x.total}</TD>
                <TD right className="font-medium">{x.completed}</TD>
                <TD right className={x.pending ? "text-warning-ink" : "text-fg-muted"}>{x.pending}</TD>
                <TD right className={x.cancelled ? "text-danger" : "text-fg-muted"}>{x.cancelled}</TD>
                <TD right>{formatMoney(x.order_value_minor)}</TD>
                <TD right>{formatMoney(x.fees_minor)}</TD>
                <TD className="min-w-28"><ShareBar percent={x.success_percent} /></TD>
                <TD><Link href={`/admin/riders/manage?rider=${x.rider_id}`} className="inline-flex items-center gap-1 text-sm text-primary hover:underline"><Eye className="h-4 w-4" /> View</Link></TD>
              </TR>
            )) : <EmptyRow colSpan={10}>No deliveries were assigned to riders in this period.</EmptyRow>}
          </TBody>
        </Table>
      </Card>
      {r ? (
        <Card>
          <CardHeader><CardTitle>Rider pay, cash collected and float</CardTitle><span className="text-sm text-fg-secondary">EasAlpha detail · pay is completed deliveries times each rider&apos;s charge</span></CardHeader>
          <Table>
            <THead><tr><TH>Rider</TH><TH right>Assigned</TH><TH right>Failed</TH><TH right>Open</TH><TH right>Rider pay</TH><TH right>Cash collected</TH><TH right>Avg minutes</TH><TH right>Float</TH></tr></THead>
            <TBody>
              {r.rows.length ? r.rows.map((x) => (
                <TR key={x.rider.id}>
                  <TD><div className="font-medium">{x.rider.name}</div>{x.temporary ? <Badge variant="outline">Temporary · {x.rider.lifetime_label ?? lifetimeLabel(x.rider.lifetime_kind, x.rider.lifetime_value)}</Badge> : null}</TD>
                  <TD right>{x.assigned}</TD><TD right className={x.failed ? "text-danger" : "text-fg-muted"}>{x.failed}</TD><TD right className={x.open ? "" : "text-fg-muted"}>{x.open}</TD>
                  <TD right>{formatMoney(x.rider_pay_minor)}</TD><TD right>{formatMoney(x.cash_collected_minor)}</TD><TD right className="text-fg-secondary">{x.avg_minutes ?? "-"}</TD><TD right className={x.float_minor ? "font-medium" : "text-fg-muted"}>{formatMoney(x.float_minor)}</TD>
                </TR>
              )) : <EmptyRow colSpan={8}>No deliveries in this period.</EmptyRow>}
            </TBody>
            {r.rows.length ? <tfoot><tr className="border-t bg-muted/40 font-medium"><TD>Total</TD><TD right>{r.totals.assigned}</TD><TD right>{r.totals.failed}</TD><TD right>{r.rows.reduce((a, x) => a + x.open, 0)}</TD><TD right>{formatMoney(r.totals.rider_pay_minor)}</TD><TD right>{formatMoney(r.totals.cash_collected_minor)}</TD><TD /><TD right>{formatMoney(r.rows.reduce((a, x) => a + x.float_minor, 0))}</TD></tr></tfoot> : null}
          </Table>
        </Card>
      ) : null}
    </ReportShell>
  );
}
