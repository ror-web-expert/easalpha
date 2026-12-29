"use client";
import type { ZReport } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { zCashRows, zHeaderRows, zSalesRows, zMethodRows } from "@/lib/z-report-rows";
import { Stat } from "@/components/ui";

export function ZReportView({ z, currency, hideExpected }: { z: ZReport; currency?: string; hideExpected?: boolean }) {
  const m = (v: number | null | undefined) => formatMoney(v, currency);
  const os = z.cash?.over_short_minor;
  return (
    <div className="space-y-4 text-sm">
      {z.business_name || z.branch_name ? <div className="text-sm font-semibold">{[z.business_name, z.branch_name].filter(Boolean).join(" · ")}</div> : null}
      <div className="grid grid-cols-2 gap-x-6 text-xs text-fg-secondary">
        {zHeaderRows(z).map((h) => <div key={h.label}>{h.label} <b className="text-fg">{h.value}</b></div>)}
        <div>Opened <b className="text-fg">{formatDateTime(z.opened_at)}</b></div>
        <div>Closed <b className="text-fg">{formatDateTime(z.closed_at)}</b></div>
      </div>
      <section>
        <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-fg-secondary">Sales</h4>
        {/* Rows that add up to Net sales; tax inside the prices follows as "Includes tax" (lib/z-report-rows). */}
        {zSalesRows(z.sales).map((r) => (
          <Stat key={r.key} label={r.label} value={r.key === "net_minor" ? <b>{m(r.minor)}</b> : r.key === "discount_minor" ? `-${m(Math.abs(r.minor))}` : m(r.minor)} tone={r.key === "discount_minor" ? "danger" : undefined} />
        ))}
      </section>
      <section>
        <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-fg-secondary">By payment method</h4>
        {/* A method that gave money back lists its refunds and what it keeps under it (lib/z-report-rows). */}
        {zMethodRows(z).map((r) => <Stat key={r.key} label={r.label} className={r.kind === "collected" ? undefined : "pl-3"} value={r.kind === "refunds" ? `-${m(-r.minor)}` : r.kind === "net" ? <b>{m(r.minor)}</b> : m(r.minor)} tone={r.kind === "refunds" ? "danger" : undefined} />)}
        {!zMethodRows(z).length ? <p className="text-xs text-fg-muted">No payments</p> : null}
      </section>
      <section>
        <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-fg-secondary">By order type</h4>
        {Object.entries(z.by_order_type ?? {}).map(([k, v]) => <Stat key={k} label={titleCase(k)} value={m(v)} />)}
      </section>
      <section>
        <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-fg-secondary">Orders</h4>
        <Stat label="Paid" value={z.orders?.paid ?? 0} />
        <Stat label="Voided" value={`${z.voids?.count ?? 0} · ${m(z.voids?.amount_minor)}`} tone="danger" />
        <Stat label="Refunds" value={`${z.refunds?.count ?? 0} · ${m(z.refunds?.amount_minor)}`} tone="danger" />
        <Stat label="Discounts" value={`${z.discounts?.count ?? 0} · ${m(z.discounts?.amount_minor)}`} />
        <Stat label="Staff meals" value={z.orders?.staff_meals ?? 0} />
        <Stat label="Still open" value={z.orders?.open ?? 0} />
      </section>
      <section>
        <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-fg-secondary">Cash drawer</h4>
        {/* Every kind of money that moved through the drawer, so the rows add up to Expected (QA B8). */}
        {zCashRows(z.cash).map((r) => <Stat key={r.key} label={r.label} value={r.minor < 0 ? `-${m(-r.minor)}` : m(r.minor)} tone={r.key === "opening_minor" || r.minor === 0 ? undefined : r.minor > 0 ? "success" : "danger"} />)}
        {!hideExpected ? <Stat label="Expected" value={<b>{m(z.cash?.expected_minor)}</b>} /> : null}
        {z.cash?.counted_minor !== null && z.cash?.counted_minor !== undefined ? <Stat label="Counted" value={m(z.cash.counted_minor)} /> : null}
        {!hideExpected && os !== null && os !== undefined ? <Stat label={os >= 0 ? "Over" : "Short"} value={m(Math.abs(os))} tone={os >= 0 ? "success" : "danger"} /> : null}
      </section>
      <section>
        <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-fg-secondary">Khata</h4>
        <Stat label="Put on account" value={m(z.khata?.on_account_minor)} />
        <Stat label="Collected" value={m(z.khata?.collected_minor)} tone="success" />
      </section>
      {z.movements?.length ? (
        <section>
          <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-fg-secondary">Cash movements</h4>
          {z.movements.map((mv, i) => <Stat key={i} label={`${titleCase(mv.kind)}${mv.reason ? ` · ${mv.reason}` : ""}`} value={m(mv.amount_minor)} tone={mv.amount_minor >= 0 ? "success" : "danger"} />)}
        </section>
      ) : null}
    </div>
  );
}
