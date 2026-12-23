"use client";
import { useState } from "react";
import { Undo2 } from "lucide-react";
import type { ArfaOrderChanges, DiscountsReport } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { useDebounced } from "@/lib/hooks";
import { Cards, SearchInput, type DateRange, useBusinessToday } from "@/components/admin/page";
import { ReportShell, ShareBar, useArfa, useReport } from "@/components/admin/report-shell";
import { DiscountsSection } from "@/components/admin/report-sections";
import { Badge, Card, CardBody, CardHeader, CardTitle, EmptyRow, Select, SummaryCard, Table, TBody, TD, TH, THead, TR, orderTypeVariant } from "@/components/ui";

const EVENTS = [["", "All events"], ["cancelled", "Cancelled"], ["modified", "Modified"], ["items_added", "Items added"], ["items_removed", "Items removed or reduced"], ["reopened", "Reopened"], ["status_payment", "Status / Payment"], ["no_change", "No Change"]];
const ORDER_TYPES = ["dine_in", "takeaway", "delivery"];
const eventTone = (k: string) => (k === "cancelled" ? "danger" : k === "reopened" ? "warning" : k === "modified" ? "info" : "neutral");

export default function CancelledModifiedPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [search, setSearch] = useState("");
  const [staff, setStaff] = useState("");
  const [orderType, setOrderType] = useState("");
  const [event, setEvent] = useState("");
  const dq = useDebounced(search.trim());
  const q = useArfa<ArfaOrderChanges>("order_changes", range, { q: dq || undefined, staff: staff || undefined, order_type: orderType || undefined, event: event || undefined });
  const discounts = useReport<DiscountsReport>("discounts", range);
  const d = q.data;
  const c = d?.cards;
  const reasonTotal = (d?.reasons ?? []).reduce((a, r) => a + r.count, 0);
  return (
    <ReportShell icon={Undo2} title="Cancelled & Modified Orders" description="Every order cancelled, reopened or edited after it was sent: who did it, what changed and what it cost."
      range={range} onRange={setRange} loading={q.isLoading} error={q.isError} onRetry={() => q.refetch()} onRefresh={() => q.refetch()} refreshing={q.isFetching}
      filters={<>
        <SearchInput value={search} onChange={setSearch} placeholder="Search order, staff or detail" />
        <Select className="w-auto" value={staff} onChange={(e) => setStaff(e.target.value)} aria-label="Staff"><option value="">All staff</option>{(d?.staff ?? []).map((m) => <option key={m.id} value={m.id}>{m.name ?? "Unnamed"}</option>)}</Select>
        <Select className="w-auto" value={orderType} onChange={(e) => setOrderType(e.target.value)} aria-label="Order type"><option value="">All order types</option>{ORDER_TYPES.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}</Select>
        <Select className="w-auto" value={event} onChange={(e) => setEvent(e.target.value)} aria-label="Event">{EVENTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
      </>}
      exportData={{
        name: "order-changes", landscape: true,
        columns: [{ header: "WHEN", key: "when" }, { header: "ORDER", key: "order" }, { header: "PUNCHED / COMPLETED", key: "who" }, { header: "CHANGED BY", key: "by" }, { header: "EVENT", key: "event" }, { header: "DETAIL", key: "detail" }, { header: "IMPACT", key: "impact", align: "right" }],
        rows: (d?.events ?? []).map((e) => ({ when: formatDateTime(e.at), order: `${e.order} (${titleCase(e.order_type)})`, who: [e.punched_by, e.completed_by].filter(Boolean).join(" / ") || "-", by: e.changed_by ? `${e.changed_by}${e.role ? ` (${titleCase(e.role)})` : ""}` : "-", event: e.event, detail: e.detail, impact: formatMoney(e.impact_minor) })),
        footer: c ? [`Cancelled ${c.cancelled} (${formatMoney(c.value_lost_minor)} lost)  |  Modified ${c.modified}  |  Reopened ${c.reopened}  |  Net impact ${formatMoney(c.net_impact_minor)}${c.most_active ? `  |  Most active ${c.most_active.name ?? "Unknown"} (${c.most_active.events})` : ""}`] : undefined,
        sections: d ? [
          { title: "By Staff Member", columns: [{ header: "STAFF", key: "staff" }, { header: "CANCELLED", key: "cancelled", align: "right" }, { header: "MODIFIED", key: "modified", align: "right" }, { header: "REOPENED", key: "reopened", align: "right" }, { header: "NET IMPACT", key: "impact", align: "right" }], rows: d.by_staff.map((r) => ({ staff: r.staff, cancelled: r.cancelled, modified: r.modified, reopened: r.reopened, impact: formatMoney(r.net_impact_minor) })) },
          { title: "By Order Type", columns: [{ header: "ORDER TYPE", key: "type" }, { header: "CANCELLED", key: "cancelled", align: "right" }, { header: "MODIFIED", key: "modified", align: "right" }, { header: "REOPENED", key: "reopened", align: "right" }, { header: "TOTAL EVENTS", key: "total", align: "right" }, { header: "VALUE LOST", key: "lost", align: "right" }], rows: d.by_type.map((r) => ({ type: titleCase(r.order_type), cancelled: r.cancelled, modified: r.modified, reopened: r.reopened, total: r.total, lost: formatMoney(r.lost_minor) })) },
          { title: "Top Cancellation Reasons", columns: [{ header: "REASON", key: "reason" }, { header: "COUNT", key: "count", align: "right" }], rows: d.reasons },
        ] : undefined,
      }}>
      <Cards>
        <SummaryCard label="Cancelled" value={c?.cancelled ?? 0} sub={`${formatMoney(c?.value_lost_minor)} value lost`} tone={c?.cancelled ? "danger" : "neutral"} />
        <SummaryCard label="Modified" value={c?.modified ?? 0} sub="Edited after sending" tone={c?.modified ? "warning" : "neutral"} />
        <SummaryCard label="Reopened" value={c?.reopened ?? 0} sub="Reopened after payment" tone={c?.reopened ? "warning" : "neutral"} />
        <SummaryCard label="Net Impact" value={formatMoney(c?.net_impact_minor)} sub="Money added less money lost" tone={(c?.net_impact_minor ?? 0) < 0 ? "danger" : "primary"} />
        <SummaryCard label="Most Active" value={c?.most_active?.name ?? "-"} sub={c?.most_active ? `${c.most_active.events} events` : "No changes"} tone="info" />
      </Cards>
      <div className="mb-4 grid gap-4 xl:grid-cols-[1fr_1fr_320px]">
        <Card>
          <CardHeader><CardTitle>By Staff Member</CardTitle></CardHeader>
          <Table>
            <THead><tr><TH>STAFF</TH><TH right>CANCELLED</TH><TH right>MODIFIED</TH><TH right>REOPENED</TH><TH right>NET IMPACT</TH></tr></THead>
            <TBody>{d?.by_staff.length ? d.by_staff.map((r) => <TR key={r.staff}><TD className="font-medium">{r.staff}</TD><TD right className={r.cancelled ? "text-danger" : ""}>{r.cancelled}</TD><TD right>{r.modified}</TD><TD right>{r.reopened}</TD><TD right className={r.net_impact_minor < 0 ? "font-medium text-danger" : "font-medium"}>{formatMoney(r.net_impact_minor)}</TD></TR>) : <EmptyRow colSpan={5}>No changes in this period</EmptyRow>}</TBody>
          </Table>
        </Card>
        <Card>
          <CardHeader><CardTitle>By Order Type</CardTitle></CardHeader>
          <Table>
            <THead><tr><TH>ORDER TYPE</TH><TH right>CANCELLED</TH><TH right>MODIFIED</TH><TH right>REOPENED</TH><TH right>TOTAL EVENTS</TH><TH right>VALUE LOST</TH></tr></THead>
            <TBody>{d?.by_type.length ? d.by_type.map((r) => <TR key={r.order_type}><TD><Badge variant={orderTypeVariant(r.order_type)}>{titleCase(r.order_type)}</Badge></TD><TD right>{r.cancelled}</TD><TD right>{r.modified}</TD><TD right>{r.reopened}</TD><TD right className="font-medium">{r.total}</TD><TD right className={r.lost_minor ? "text-danger" : ""}>{formatMoney(r.lost_minor)}</TD></TR>) : <EmptyRow colSpan={6}>No changes in this period</EmptyRow>}</TBody>
          </Table>
        </Card>
        <Card>
          <CardHeader><CardTitle>Top Cancellation Reasons</CardTitle></CardHeader>
          <CardBody className="space-y-2">
            {d?.reasons.length ? d.reasons.map((r) => <div key={r.reason}><div className="flex justify-between text-sm"><span className="font-medium">{r.reason}</span><span className="text-fg-secondary">{r.count}</span></div><ShareBar percent={reasonTotal ? Math.round((r.count * 100) / reasonTotal) : 0} /></div>) : <p className="text-sm text-fg-secondary">No cancellations in this period</p>}
          </CardBody>
        </Card>
      </div>
      <Card className="mb-4">
        <CardHeader><CardTitle>Event Log</CardTitle><Badge variant="outline">{d?.events.length ?? 0}</Badge></CardHeader>
        <Table>
          <THead><tr><TH>WHEN</TH><TH>ORDER</TH><TH>PUNCHED / COMPLETED</TH><TH>CHANGED BY</TH><TH>EVENT</TH><TH>DETAIL</TH><TH right>IMPACT</TH></tr></THead>
          <TBody>{d?.events.length ? d.events.map((e) => (
            <TR key={e.id}>
              <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(e.at)}</TD>
              <TD><span className="font-mono">{e.order}</span><div className="text-xs text-fg-muted">{titleCase(e.order_type)}</div></TD>
              <TD className="text-fg-secondary">{e.punched_by ?? "-"}{e.completed_by ? <div className="text-xs text-fg-muted">done by {e.completed_by}</div> : null}</TD>
              <TD className="font-medium">{e.changed_by ?? "-"}{e.role ? <div className="text-xs font-normal text-fg-muted">{titleCase(e.role)}</div> : null}</TD>
              <TD><Badge variant={eventTone(e.kind)}>{e.event}</Badge></TD>
              <TD className="max-w-md text-sm text-fg-secondary">{e.detail}</TD>
              <TD right className={e.impact_minor < 0 ? "font-medium text-danger" : e.impact_minor > 0 ? "font-medium text-success" : "text-fg-muted"}>{e.impact_minor ? formatMoney(e.impact_minor) : "-"}</TD>
            </TR>
          )) : <EmptyRow colSpan={7}>No events match this period and filters</EmptyRow>}</TBody>
        </Table>
      </Card>
      {discounts.data ? <Card><CardHeader><CardTitle>Manual discounts</CardTitle><span className="text-sm text-fg-secondary">EasAlpha detail · who approved each discount</span></CardHeader><CardBody><DiscountsSection report={discounts.data} cards={false} /></CardBody></Card> : null}
    </ReportShell>
  );
}
