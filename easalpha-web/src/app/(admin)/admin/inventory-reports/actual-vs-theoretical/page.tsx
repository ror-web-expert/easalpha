"use client";
// Actual vs Theoretical to the ARFAPOS spec (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md): recipe usage compared with
// physical stock counts. Filters Date | Section | Search; buttons Refresh | CSV | Count items | See what sales used.
// The spec saw no counts, so the table is EasAlpha's own.
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ClipboardCheck, Flame, Scale } from "lucide-react";
import { api } from "@/lib/api";
import type { ActualVsTheoreticalReport } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { rangeLabel } from "@/lib/pdf";
import { formatBaseQty } from "@/lib/units";
import { Cards, DateRangePicker, FilterBar, PageHeader, SearchInput, type DateRange, useBusinessToday } from "@/components/admin/page";
import { useSections } from "@/components/admin/stock";
import { formatVariance, varianceClass } from "@/components/admin/stockreport-helpers";
import { ReportButtons } from "@/components/admin/inventory-reports";
import { Badge, Button, EmptyRow, Loading, Select, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

export default function ActualVsTheoreticalPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange | null>(null);
  const r = range ?? { from: today, to: today };
  const [section, setSection] = useState("");
  const [q, setQ] = useState("");
  const sections = useSections();
  const report = useQuery({ queryKey: ["stock_actual_vs_theoretical", r, section], queryFn: () => api<ActualVsTheoreticalReport>("/stock/actual_vs_theoretical", { query: { from: r.from, to: r.to, section_id: section } }) });
  const d = report.data;
  const needle = q.trim().toLowerCase();
  const rows = (d?.rows ?? []).filter((x) => !needle || x.item.name.toLowerCase().includes(needle) || (x.item.sku ?? "").toLowerCase().includes(needle) || (x.item.category ?? "").toLowerCase().includes(needle));
  const counted = rows.filter((x) => x.counted).length;
  const short = rows.filter((x) => Number(x.variance) < 0).length;
  const file = {
    name: `actual-vs-theoretical-${r.from}-${r.to}`, title: "Actual vs Theoretical", subtitle: rangeLabel(r.from, r.to), landscape: true,
    columns: [{ header: "Item", key: "item" }, { header: "Theoretical", key: "theoretical", align: "right" as const }, { header: "Actual", key: "actual", align: "right" as const }, { header: "Variance", key: "variance", align: "right" as const }, { header: "Variance value", key: "value", align: "right" as const }, { header: "Used by sales", key: "used", align: "right" as const }, { header: "Waste", key: "waste", align: "right" as const }, { header: "Counted", key: "counted" }],
    rows: rows.map((x) => ({ item: x.item.name, theoretical: formatBaseQty(x.theoretical, x.unit_code), actual: formatBaseQty(x.actual, x.unit_code), variance: formatVariance(x.variance, x.unit_code), value: x.variance_value_minor ? formatMoney(x.variance_value_minor) : "", used: Number(x.used_by_sales) ? formatBaseQty(x.used_by_sales, x.unit_code) : "", waste: Number(x.waste) ? formatBaseQty(x.waste, x.unit_code) : "", counted: x.counted ? "counted" : "not counted" })),
    footer: d ? [`Total variance value ${formatMoney(d.variance_value_minor)}  |  ${counted} counted  |  ${short} short`] : undefined,
  };
  return (
    <>
      <PageHeader icon={Scale} title="Actual vs Theoretical" description="Recipe usage compared with physical stock counts. Theoretical is the balance the ledger expected from sales, receipts and other movements; a count posts the difference, so the count entries in the period are the variance."
        actions={<ReportButtons onRefresh={() => report.refetch()} refreshing={report.isFetching && !report.isLoading} csv={file}>
          <Link href="/admin/inventory/stock-actions/new?kind=count"><Button variant="secondary"><ClipboardCheck className="h-4 w-4" /> Count items</Button></Link>
          <Link href="/admin/inventory-reports/consumption"><Button variant="secondary"><Flame className="h-4 w-4" /> See what sales used</Button></Link>
        </ReportButtons>} />
      <Cards>
        <SummaryCard label="Total variance value" value={formatMoney(d?.variance_value_minor)} sub={d && d.variance_value_minor < 0 ? "Less was found than recipes expected" : d && d.variance_value_minor > 0 ? "More was found than recipes expected" : "Counts match the recipes"} tone={d && d.variance_value_minor < 0 ? "danger" : d && d.variance_value_minor > 0 ? "success" : "neutral"} />
        <SummaryCard label="Items counted" value={counted} sub={`of ${rows.length} items used or counted`} tone="info" />
        <SummaryCard label="Items short" value={short} sub="Counted below the theoretical balance" tone={short ? "warning" : "neutral"} />
      </Cards>
      <FilterBar>
        <DateRangePicker value={r} onChange={setRange} />
        <Select className="w-auto" value={section} onChange={(e) => setSection(e.target.value)} aria-label="Section"><option value="">All sections</option>{sections.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        <SearchInput value={q} onChange={setQ} placeholder="Search item, SKU or category" />
      </FilterBar>
      {report.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>Item</TH><TH right>Theoretical</TH><TH right>Actual</TH><TH right>Variance</TH><TH right>Variance value</TH><TH right>Used by sales</TH><TH right>Waste</TH><TH>Counted</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map((x) => (
              <TR key={x.item.id}>
                <TD><Link href={`/admin/inventory/items/${x.item.id}`} className="font-medium text-primary hover:underline">{x.item.name}</Link>{x.item.category ? <span className="ml-2 text-xs text-fg-muted">{x.item.category}</span> : null}</TD>
                <TD right className="text-fg-secondary">{formatBaseQty(x.theoretical, x.unit_code)}</TD>
                <TD right className={Number(x.actual) < 0 ? "font-medium text-danger" : "font-medium"}>{formatBaseQty(x.actual, x.unit_code)}</TD>
                <TD right className={varianceClass(x.variance)}>{formatVariance(x.variance, x.unit_code)}</TD>
                <TD right className={varianceClass(x.variance_value_minor)}>{x.variance_value_minor ? formatMoney(x.variance_value_minor) : "-"}</TD>
                <TD right className="text-fg-secondary">{Number(x.used_by_sales) ? formatBaseQty(x.used_by_sales, x.unit_code) : "-"}</TD>
                <TD right className={Number(x.waste) ? "text-danger" : "text-fg-muted"}>{Number(x.waste) ? formatBaseQty(x.waste, x.unit_code) : "-"}</TD>
                <TD>{x.counted ? <Badge variant="success">counted</Badge> : <Badge variant="outline">not counted</Badge>}</TD>
              </TR>
            )) : <EmptyRow colSpan={8}>{d?.rows.length ? "No items match the search." : "No sales or counts in this range. Count items to measure variance."}</EmptyRow>}
          </TBody>
        </Table>
      )}
    </>
  );
}
