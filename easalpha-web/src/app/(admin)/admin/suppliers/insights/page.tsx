"use client";
import { useMemo, useState } from "react";
import { SupplierDrawer } from "@/components/admin/detail-views";
import { useQuery } from "@tanstack/react-query";
import { Lightbulb, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import type { SupplierRanking, SupplierRankingSort } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { daysAgo, formatDate, isoDay } from "@/lib/dates";
import { useDebounced } from "@/lib/hooks";
import { Cards, DateRangePicker, FilterBar, PageHeader, SearchInput, type DateRange } from "@/components/admin/page";
import { balanceLabel } from "@/components/admin/purchasing-helpers";
import { Badge, Button, Checkbox, EmptyRow, Loading, Select, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

const SORTS: { value: SupplierRankingSort; label: string }[] = [{ value: "purchased", label: "Sort: Total Purchased" }, { value: "outstanding", label: "Sort: Outstanding" }, { value: "paid", label: "Sort: Total Paid" }, { value: "name", label: "Sort: Name" }];

// ARFAPOS Supplier Insights: cards Total Suppliers | Total Purchased | Total Paid | Outstanding | Top Supplier | With
// Balance; filters Search | Sort; button Refresh; a supplier's name opens the drawer; table SUPPLIER | POS | PURCHASED |
// PAID | BALANCE (LIFETIME) | LAST PURCHASE. The date range and All time are EasAlpha's own.
export default function SupplierInsightsPage() {
  const [sort, setSort] = useState<SupplierRankingSort>("purchased");
  const [q, setQ] = useState("");
  const dq = useDebounced(q).trim().toLowerCase();
  const [openId, setOpenId] = useState<string | null>(null);
  const [range, setRange] = useState<DateRange>({ from: daysAgo(89), to: isoDay() });
  const [allTime, setAllTime] = useState(false);
  const query = allTime ? { sort } : { sort, from: range.from, to: range.to };
  const ranking = useQuery({ queryKey: ["supplier_ranking", query], queryFn: () => api<SupplierRanking>("/suppliers/ranking", { query }) });
  const r = ranking.data;
  const rows = useMemo(() => (r?.rows ?? []).filter((x) => !dq || x.supplier.name.toLowerCase().includes(dq) || (x.supplier.contact_name ?? "").toLowerCase().includes(dq) || (x.supplier.phone ?? "").includes(dq)), [r, dq]);
  const top = r?.rows.reduce<SupplierRanking["rows"][number] | null>((best, x) => (x.purchased_minor > (best?.purchased_minor ?? 0) ? x : best), null) ?? null;
  const withBalance = r?.rows.filter((x) => x.outstanding_minor !== 0).length ?? 0;
  const periodText = allTime ? "All time" : `${formatDate(range.from)} to ${formatDate(range.to)}`;
  return (
    <>
      <PageHeader icon={Lightbulb} title="Supplier Insights" description="Rank suppliers by what you bought, what you paid and what is still owed. Purchased and paid follow the date range; the balance is lifetime, as of today." actions={<Button variant="secondary" onClick={() => ranking.refetch()}><RefreshCw className="h-4 w-4" /> Refresh</Button>} />
      <Cards>
        <SummaryCard label="Total Suppliers" value={r?.rows.length ?? 0} sub={`${r?.rows.filter((x) => x.purchased_minor > 0).length ?? 0} bought from`} tone="primary" />
        <SummaryCard label="Total Purchased" value={formatMoney(r?.totals.purchased_minor)} sub={periodText} tone="warning" />
        <SummaryCard label="Total Paid" value={formatMoney(r?.totals.paid_minor)} sub={periodText} tone="success" />
        <SummaryCard label="Outstanding" value={formatMoney(r?.totals.outstanding_minor)} sub={`${r?.rows.filter((x) => x.outstanding_minor > 0).length ?? 0} suppliers to pay`} tone={r?.totals.outstanding_minor ? "danger" : "neutral"} />
        <SummaryCard label="Top Supplier" value={top?.supplier.name ?? "-"} sub={top ? `${formatMoney(top.purchased_minor)} purchased` : "No purchases in this period"} tone="success" size="compact" />
        <SummaryCard label="With Balance" value={withBalance} sub="Owed either way today" tone="info" />
      </Cards>
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder="Search suppliers" className="w-64" />
        <Select className="w-auto" value={sort} onChange={(e) => setSort(e.target.value as SupplierRankingSort)} aria-label="Sort">{SORTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
        <DateRangePicker value={range} onChange={(v) => { setRange(v); setAllTime(false); }} />
        <Checkbox label="All time" checked={allTime} onChange={(e) => setAllTime(e.target.checked)} />
      </FilterBar>
      {ranking.isLoading || !r ? <Loading /> : (
        <Table>
          <THead><tr><TH>SUPPLIER</TH><TH right>POS</TH><TH right>PURCHASED</TH><TH right>PAID</TH><TH right>BALANCE (LIFETIME)</TH><TH>LAST PURCHASE</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map((row, i) => {
              const dir = balanceLabel(row.supplier.balance_label, row.outstanding_minor);
              return (
                <TR key={row.supplier.id}>
                  <TD><span className="mr-2 text-xs text-fg-muted">{i + 1}</span><button type="button" className="font-medium text-primary hover:underline" onClick={() => setOpenId(row.supplier.id)}>{row.supplier.name}</button>{row.supplier.contact_name ? <span className="ml-2 text-xs text-fg-muted">{row.supplier.contact_name}</span> : null}</TD>
                  <TD right>{row.po_count}</TD>
                  <TD right className={row.purchased_minor ? "" : "text-fg-muted"}>{row.purchased_minor ? formatMoney(row.purchased_minor) : "-"}</TD>
                  <TD right className={row.paid_minor ? "text-success" : "text-fg-muted"}>{row.paid_minor ? formatMoney(row.paid_minor) : "-"}</TD>
                  <TD right><span className={row.outstanding_minor > 0 ? "font-medium text-danger" : row.outstanding_minor < 0 ? "font-medium text-success" : "text-fg-muted"}>{row.outstanding_minor ? formatMoney(Math.abs(row.outstanding_minor)) : "-"}</span>{row.outstanding_minor ? <Badge variant={dir.variant} className="ml-2">{dir.text}</Badge> : null}</TD>
                  <TD className="text-fg-secondary">{row.last_purchase_on ? formatDate(row.last_purchase_on) : "-"}</TD>
                </TR>
              );
            }) : <EmptyRow colSpan={6}>{dq ? "No supplier matches that search." : "No suppliers yet."}</EmptyRow>}
            {rows.length ? (
              <TR className="bg-muted/40 font-medium">
                <TD>Total ({rows.length} suppliers)</TD>
                <TD right>{rows.reduce((a, x) => a + x.po_count, 0)}</TD>
                <TD right>{formatMoney(rows.reduce((a, x) => a + x.purchased_minor, 0))}</TD><TD right>{formatMoney(rows.reduce((a, x) => a + x.paid_minor, 0))}</TD><TD right>{formatMoney(rows.reduce((a, x) => a + x.outstanding_minor, 0))}</TD>
                <TD></TD>
              </TR>
            ) : null}
          </TBody>
        </Table>
      )}
      <SupplierDrawer supplierId={openId} onClose={() => setOpenId(null)} />
    </>
  );
}
