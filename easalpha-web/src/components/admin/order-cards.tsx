"use client";
// ARFAPOS Orders Management card and chart layouts, beside the table (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md).
import type { OrderSummary, OrdersSummary, Rider } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { Badge, Card, CardBody, CardHeader, CardTitle, EmptyState, orderTypeVariant } from "@/components/ui";
import { BarsChart, Breakdown, DonutChart } from "@/components/charts/charts";
import { hourLabel } from "./report-helpers";
import { paymentMethods, sourceLabel, specPaymentVariant, specStatusVariant } from "./order-helpers";
import { customerLabel } from "./order-table";

export function OrderCards({ rows, onSelect, riders, empty = "No orders match these filters" }: { rows: OrderSummary[]; onSelect: (id: string) => void; riders?: Rider[]; empty?: string }) {
  if (!rows.length) return <EmptyState title={empty} />;
  const riderName = (id: string | null) => (id ? riders?.find((r) => r.id === id)?.name ?? "Rider" : null);
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {rows.map((o) => (
        <button type="button" key={o.id} onClick={() => onSelect(o.id)} className="rounded-xl border bg-card p-4 text-left shadow-sm transition hover:border-primary/40 hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <div className="flex items-start justify-between gap-2">
            <div><div className="font-mono text-base font-semibold">{o.label}</div><div className="text-xs text-fg-muted">{formatDateTime(o.placed_at ?? o.created_at)}</div></div>
            <Badge variant={specStatusVariant(o.spec_status)}>{titleCase(o.spec_status)}</Badge>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <Badge variant={orderTypeVariant(o.order_type)}>{titleCase(o.order_type)}</Badge>
            <Badge variant={specPaymentVariant(o.spec_payment_status)}>{titleCase(o.spec_payment_status)}</Badge>
            {o.is_staff_meal ? <Badge variant="accent">Complimentary</Badge> : null}
          </div>
          <div className="mt-3 text-sm">{customerLabel(o)}{o.customer_phone ? <span className="ml-2 text-xs text-fg-muted tabular">{o.customer_phone}</span> : null}</div>
          <div className="text-xs text-fg-muted">{sourceLabel(o.source)}{riderName(o.rider_id) ? ` · ${riderName(o.rider_id)}` : ""}{o.payment_method_summary ? ` · ${paymentMethods(o.payment_method_summary)}` : ""}</div>
          <div className="mt-3 flex items-end justify-between"><span className="text-xs text-fg-secondary">{o.item_count ?? ""}{o.item_count ? " items" : ""}</span><span className="text-lg font-semibold tabular">{formatMoney(o.total_minor)}</span></div>
          {o.due_minor > 0 ? <div className="mt-1 text-right text-xs text-danger">Due {formatMoney(o.due_minor)}</div> : null}
        </button>
      ))}
    </div>
  );
}

/** Chart layout: one day's summary from the server when the range is one day, otherwise the loaded rows. */
export function OrderCharts({ rows, summary }: { rows: OrderSummary[]; summary?: OrdersSummary }) {
  const count = (key: (o: OrderSummary) => string) => rows.reduce<Record<string, number>>((m, o) => { const k = key(o); m[k] = (m[k] ?? 0) + 1; return m; }, {});
  const byType = summary?.by_type ?? count((o) => o.order_type);
  const byStatus = count((o) => o.spec_status);
  const bySource = summary?.by_source ?? count((o) => o.source);
  const byHour = rows.reduce<Record<number, { orders: number; amount: number }>>((m, o) => { const h = new Date(o.placed_at ?? o.created_at).getHours(); m[h] = m[h] ?? { orders: 0, amount: 0 }; m[h].orders += 1; m[h].amount += o.total_minor; return m; }, {});
  const hours = Object.keys(byHour).map(Number).sort((a, b) => a - b).map((h) => ({ hour: hourLabel(h), orders: byHour[h].orders, amount: byHour[h].amount }));
  const byPayment = count((o) => o.spec_payment_status);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card><CardHeader><CardTitle>Orders by status</CardTitle></CardHeader><CardBody><DonutChart data={byStatus} labelFor={titleCase} colorBy="status" empty="No orders" /></CardBody></Card>
      <Card><CardHeader><CardTitle>Orders by type</CardTitle></CardHeader><CardBody><DonutChart data={byType} labelFor={titleCase} empty="No orders" /></CardBody></Card>
      <Card><CardHeader><CardTitle>Orders by hour</CardTitle><span className="text-sm text-fg-secondary">Count and value</span></CardHeader><CardBody><BarsChart data={hours} x="hour" series={[{ key: "orders", label: "Orders" }]} empty="No orders" /></CardBody></Card>
      <Card><CardHeader><CardTitle>Source and payment</CardTitle></CardHeader><CardBody className="grid gap-4 sm:grid-cols-2"><Breakdown money={false} data={bySource} labelFor={sourceLabel} empty="No orders" /><Breakdown money={false} data={byPayment} labelFor={titleCase} empty="No orders" /></CardBody></Card>
    </div>
  );
}
