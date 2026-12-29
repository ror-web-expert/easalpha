"use client";
import { useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import type { ArfaOrderTakerDaily } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { downloadCsv } from "@/lib/csv";
import { Cards, useBusinessToday } from "@/components/admin/page";
import { useArfa } from "@/components/admin/report-shell";
import { Button, EmptyRow, Input, Loading, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

// ARFAPOS Order Takers, Daily Report (24 Dec 2026): orders and revenue per order taker for one business day, split by
// payment method, with the amount put on account. Shown on the Order Takers screen's Daily Report tab and inside the
// order taker's details popup (highlighting that taker's row); one component so the two never drift apart.
// Orders and revenue are the sold orders by the one revenue rule, refunds taken off, so the method columns and Account
// add up to the revenue; orders still open stand in the Open column and are not revenue yet (29 Dec 2026 review:
// they were counted as revenue, and a refund never came off).
export function OrderTakerDailyReport({ highlightId, enabled = true }: { highlightId?: string | null; enabled?: boolean }) {
  const today = useBusinessToday();
  const [day, setDay] = useState(today);
  const daily = useArfa<ArfaOrderTakerDaily>("order_taker_daily", null, { day }, enabled);
  const codes = daily.data?.method_codes ?? [];
  const total = (f: (r: ArfaOrderTakerDaily["rows"][number]) => number) => (daily.data?.rows ?? []).reduce((a, r) => a + f(r), 0);
  const csv = () => daily.data && downloadCsv(`order-takers-${day}.csv`, [{ header: "Order taker", key: "n" }, { header: "Orders", key: "o" }, { header: "Revenue", key: "r" }, ...codes.map((c) => ({ header: c.toUpperCase(), key: c })), { header: "Account", key: "a" }, { header: "Open orders", key: "oo" }, { header: "Open (not in revenue)", key: "om" }],
    daily.data.rows.map((r) => ({ n: r.name, o: r.orders, r: formatMoney(r.revenue_minor), ...Object.fromEntries(codes.map((c) => [c, formatMoney(r.methods[c] ?? 0)])), a: formatMoney(r.account_minor), oo: r.open_orders, om: formatMoney(r.open_minor) })));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input type="date" className="h-9 w-auto" value={day} max={today} onChange={(e) => setDay(e.target.value)} aria-label="Business day" />
        <Button size="sm" variant="secondary" onClick={() => daily.refetch()} loading={daily.isFetching}><RefreshCw className="h-4 w-4" /> Refresh</Button>
        <Button size="sm" variant="secondary" onClick={csv} disabled={!daily.data?.rows.length}><Download className="h-4 w-4" /> Export CSV</Button>
      </div>
      <Cards>
        <SummaryCard size="compact" label="Total Orders" value={daily.data?.cards.orders ?? 0} />
        <SummaryCard size="compact" label="Total Revenue" value={formatMoney(daily.data?.cards.revenue_minor)} sub="Sold orders, refunds taken off" tone="success" />
        <SummaryCard size="compact" label="Still Open" value={formatMoney(daily.data?.cards.open_minor)} sub={`${daily.data?.cards.open_orders ?? 0} open orders, not in revenue`} tone={daily.data?.cards.open_orders ? "warning" : "neutral"} />
        <SummaryCard size="compact" label="Staff Active" value={daily.data?.cards.staff_active ?? 0} tone="info" />
      </Cards>
      {daily.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>ORDER TAKER</TH><TH right>ORDERS</TH><TH right>REVENUE</TH>{codes.map((c) => <TH key={c} right>{c.toUpperCase()}</TH>)}<TH right>ACCOUNT</TH><TH right>OPEN</TH></tr></THead>
          <TBody>
            {daily.data?.rows.length ? daily.data.rows.map((r) => (
              <TR key={r.membership_id ?? "none"} className={highlightId && r.membership_id === highlightId ? "bg-primary/5 font-medium" : ""}>
                <TD>{r.name}</TD><TD right>{r.orders}</TD><TD right>{formatMoney(r.revenue_minor)}</TD>
                {codes.map((c) => <TD key={c} right className={r.methods[c] ? "" : "text-fg-muted"}>{r.methods[c] ? formatMoney(r.methods[c]) : "-"}</TD>)}
                <TD right className={r.account_minor ? "text-warning" : "text-fg-muted"}>{r.account_minor ? formatMoney(r.account_minor) : "-"}</TD>
                <TD right className={r.open_orders ? "text-warning" : "text-fg-muted"}>{r.open_orders ? `${formatMoney(r.open_minor)} (${r.open_orders})` : "-"}</TD>
              </TR>
            )) : <EmptyRow colSpan={5 + codes.length}>No orders on {formatDate(day)}.</EmptyRow>}
            {daily.data?.rows.length ? (
              <TR className="bg-muted/40 font-medium"><TD>Total</TD><TD right>{total((r) => r.orders)}</TD><TD right>{formatMoney(total((r) => r.revenue_minor))}</TD>{codes.map((c) => <TD key={c} right>{formatMoney(total((r) => r.methods[c] ?? 0))}</TD>)}<TD right>{formatMoney(total((r) => r.account_minor))}</TD><TD right>{formatMoney(total((r) => r.open_minor))}</TD></TR>
            ) : null}
          </TBody>
        </Table>
      )}
    </div>
  );
}
