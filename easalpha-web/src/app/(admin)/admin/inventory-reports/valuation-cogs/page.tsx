"use client";
// Valuation & COGS to the ARFAPOS spec (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md): stock value at average cost. Cards
// Stock value | Items in stock | Short value | Items with stock but no cost; filters Stock as of date | Section; tabs
// By section, By category, Items, Cost of sales; buttons Refresh | CSV | PDF; By section SECTION | ITEMS IN STOCK |
// VALUE | SHARE | SHORT. EasAlpha's COGS, revenue and gross margin cards follow the spec's.
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Calculator } from "lucide-react";
import { api } from "@/lib/api";
import type { ValuationCogsReport } from "@/lib/types";
import type { InvValuation } from "@/lib/types-inventory-reports";
import { formatMoney, formatPercent } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { rangeLabel } from "@/lib/pdf";
import { formatBaseQty } from "@/lib/units";
import { Cards, DateRangePicker, FilterBar, PageHeader, type DateRange, useBusinessToday } from "@/components/admin/page";
import { useSections } from "@/components/admin/stock";
import { Breakdown } from "@/components/charts/charts";
import { ReportButtons, type ReportFile } from "@/components/admin/inventory-reports";
import { Card, CardBody, CardHeader, CardTitle, EmptyRow, Input, Loading, Select, SummaryCard, Table, Tabs, TBody, TD, TH, THead, TR } from "@/components/ui";

type Tab = "section" | "category" | "items" | "cogs";
const TABS: { value: Tab; label: string }[] = [{ value: "section", label: "By section" }, { value: "category", label: "By category" }, { value: "items", label: "Items" }, { value: "cogs", label: "Cost of sales" }];
const monthStart = (day: string) => `${day.slice(0, 7)}-01`;

export default function ValuationCogsPage() {
  const today = useBusinessToday();
  const [asOf, setAsOf] = useState<string | null>(null);
  const day = asOf ?? today;
  const [section, setSection] = useState("");
  const [tab, setTab] = useState<Tab>("section");
  const [range, setRange] = useState<DateRange | null>(null);
  const r = range ?? { from: monthStart(today), to: today };
  const sections = useSections();
  const val = useQuery({ queryKey: ["inv_valuation", day, section], queryFn: () => api<InvValuation>("/inventory_reports/valuation", { query: { as_of: day, section_id: section } }) });
  const cogs = useQuery({ queryKey: ["stock_valuation_cogs", r], queryFn: () => api<ValuationCogsReport>("/stock/valuation_cogs", { query: { from: r.from, to: r.to } }) });
  const v = val.data;
  const c = v?.cards;
  const k = cogs.data;
  const margin = k?.gross_margin_percent;
  const groupCols = (first: string) => [{ header: first, key: "key" }, { header: "ITEMS IN STOCK", key: "items", align: "right" as const }, { header: "VALUE", key: "value", align: "right" as const }, { header: "SHARE", key: "share", align: "right" as const }, { header: "SHORT", key: "short", align: "right" as const }];
  const shortCell = (minor: number) => (minor ? formatMoney(minor) : "");
  const files: Record<Tab, ReportFile> = {
    section: { name: `valuation-by-section-${day}`, title: "Valuation by section", subtitle: `Stock as of ${formatDate(day)}`, columns: groupCols("SECTION"), rows: (v?.by_section ?? []).map((x) => ({ key: x.section.name, items: x.items, value: formatMoney(x.value_minor), share: formatPercent(x.share), short: shortCell(x.short_minor) })), footer: c ? [`Stock value ${formatMoney(c.stock_value_minor)}  |  ${c.items_in_stock} items in stock  |  Short value ${formatMoney(c.short_value_minor)}  |  ${c.no_cost_items} items with stock but no cost`] : undefined },
    category: { name: `valuation-by-category-${day}`, title: "Valuation by category", subtitle: `Stock as of ${formatDate(day)}`, columns: groupCols("CATEGORY"), rows: (v?.by_category ?? []).map((x) => ({ key: x.category, items: x.items, value: formatMoney(x.value_minor), share: formatPercent(x.share), short: shortCell(x.short_minor) })) },
    items: { name: `valuation-items-${day}`, title: "Valuation by item", subtitle: `Stock as of ${formatDate(day)}`, columns: [{ header: "ITEM", key: "item" }, { header: "SECTION", key: "section" }, { header: "CATEGORY", key: "category" }, { header: "QUANTITY", key: "qty", align: "right" }, { header: "VALUE", key: "value", align: "right" }, { header: "SHORT", key: "short", align: "right" }],
      rows: (v?.items ?? []).map((x) => ({ item: x.item.name, section: x.section_name ?? "", category: x.category, qty: formatBaseQty(x.quantity, x.item.base_unit.code), value: formatMoney(x.value_minor), short: shortCell(x.short_minor) })) },
    cogs: { name: `cost-of-sales-${r.from}-${r.to}`, title: "Cost of sales", subtitle: rangeLabel(r.from, r.to), columns: [{ header: "ITEM", key: "item" }, { header: "CATEGORY", key: "category" }, { header: "COGS", key: "cogs", align: "right" }, { header: "SHARE", key: "share", align: "right" }],
      rows: (k?.cogs_by_item ?? []).map((x) => ({ item: x.item.name, category: x.item.category ?? "", cogs: formatMoney(x.cogs_minor), share: formatPercent(k?.cogs_minor ? (x.cogs_minor * 100) / k.cogs_minor : 0) })), footer: k ? [`COGS ${formatMoney(k.cogs_minor)}  |  Revenue ${formatMoney(k.revenue_minor)}  |  Gross margin ${margin == null ? "-" : formatPercent(margin)}`] : undefined },
  };
  const groupTable = (first: string, rows: { key: string; items: number; value_minor: number; share: number; short_minor: number }[]) => (
    <Table>
      <THead><tr><TH>{first}</TH><TH right>ITEMS IN STOCK</TH><TH right>VALUE</TH><TH right>SHARE</TH><TH right>SHORT</TH></tr></THead>
      <TBody>
        {rows.length ? rows.map((x) => (
          <TR key={x.key}>
            <TD className="font-medium">{x.key}</TD>
            <TD right className="text-fg-secondary">{x.items}</TD>
            <TD right className="font-medium">{formatMoney(x.value_minor)}</TD>
            <TD right className="text-fg-secondary">{formatPercent(x.share)}</TD>
            <TD right className={x.short_minor ? "text-danger" : "text-fg-muted"}>{x.short_minor ? formatMoney(x.short_minor) : "-"}</TD>
          </TR>
        )) : <EmptyRow colSpan={5}>Nothing held stock as of {formatDate(day)}.</EmptyRow>}
      </TBody>
    </Table>
  );
  return (
    <>
      <PageHeader icon={Calculator} title="Valuation & COGS" description="Stock value at average cost as of a day, by section, category and item, and the cost of goods sold in the period set against revenue before tax. Short is stock the ledger shows below zero."
        actions={<ReportButtons onRefresh={() => { val.refetch(); cogs.refetch(); }} refreshing={(val.isFetching && !val.isLoading) || (cogs.isFetching && !cogs.isLoading)} csv={files[tab]} pdf={files[tab]} />} />
      <Cards>
        <SummaryCard label="Stock value" value={formatMoney(c?.stock_value_minor)} sub={`At average cost as of ${formatDate(day)}`} tone="primary" />
        <SummaryCard label="Items in stock" value={c?.items_in_stock ?? 0} sub={section ? "In the chosen section" : "Across all sections"} tone="info" />
        <SummaryCard label="Short value" value={formatMoney(c?.short_value_minor)} sub="Stock below zero, at average cost" tone={c?.short_value_minor ? "danger" : "neutral"} />
        <SummaryCard label="Items with stock but no cost" value={c?.no_cost_items ?? 0} sub="Receive them with a price to value them" tone={c?.no_cost_items ? "warning" : "neutral"} />
      </Cards>
      <Cards>
        <SummaryCard label="COGS" value={formatMoney(k?.cogs_minor)} sub={`Cost of what was sold ${rangeLabel(r.from, r.to)}`} tone="warning" />
        <SummaryCard label="Revenue" value={formatMoney(k?.revenue_minor)} sub="Completed orders, before tax" tone="info" />
        <SummaryCard label="Gross margin" value={margin === null || margin === undefined ? "-" : formatPercent(margin)} sub={k?.revenue_minor ? `${formatMoney(k.revenue_minor - k.cogs_minor)} gross profit` : "No revenue in the period"} tone={margin === null || margin === undefined ? "neutral" : margin < 50 ? "danger" : margin < 65 ? "warning" : "success"} />
      </Cards>
      <FilterBar>
        <label className="flex items-center gap-2 text-sm text-fg-secondary">Stock as of <Input type="date" className="w-auto" value={day} max={today} onChange={(e) => setAsOf(e.target.value || today)} aria-label="Stock as of date" /></label>
        <Select className="w-auto" value={section} onChange={(e) => setSection(e.target.value)} aria-label="Section"><option value="">All sections</option>{sections.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        <Tabs value={tab} onChange={setTab} items={TABS} />
        {tab === "cogs" ? <DateRangePicker value={r} onChange={setRange} /> : null}
      </FilterBar>
      {tab !== "cogs" && val.isLoading ? <Loading /> : tab === "section" ? groupTable("SECTION", (v?.by_section ?? []).map((x) => ({ ...x, key: x.section.name })))
        : tab === "category" ? groupTable("CATEGORY", (v?.by_category ?? []).map((x) => ({ ...x, key: x.category })))
        : tab === "items" ? (
          <Table>
            <THead><tr><TH>ITEM</TH><TH>SECTION</TH><TH>CATEGORY</TH><TH right>QUANTITY</TH><TH right>VALUE</TH><TH right>SHORT</TH></tr></THead>
            <TBody>
              {v?.items.length ? v.items.map((x) => (
                <TR key={`${x.item.id}-${x.section_id}`}>
                  <TD><Link href={`/admin/inventory/items/${x.item.id}`} className="font-medium text-primary hover:underline">{x.item.name}</Link>{x.no_cost ? <span className="ml-2 text-xs text-warning">no cost</span> : null}</TD>
                  <TD className="text-fg-secondary">{x.section_name ?? "-"}</TD>
                  <TD className="text-fg-secondary">{x.category}</TD>
                  <TD right className={Number(x.quantity) < 0 ? "text-danger" : ""}>{formatBaseQty(x.quantity, x.item.base_unit.code)}</TD>
                  <TD right className="font-medium">{formatMoney(x.value_minor)}</TD>
                  <TD right className={x.short_minor ? "text-danger" : "text-fg-muted"}>{x.short_minor ? formatMoney(x.short_minor) : "-"}</TD>
                </TR>
              )) : <EmptyRow colSpan={6}>Nothing held stock as of {formatDate(day)}.</EmptyRow>}
            </TBody>
          </Table>
        ) : cogs.isLoading ? <Loading /> : (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>COGS by category</CardTitle><span className="text-sm text-fg-secondary">{formatMoney(k?.cogs_minor)}</span></CardHeader>
              <CardBody><Breakdown data={k?.cogs_by_category.map((x) => ({ label: x.category, value: x.cogs_minor }))} /></CardBody>
            </Card>
            <Card>
              <CardHeader><CardTitle>COGS by item</CardTitle><span className="text-sm text-fg-secondary">Top {k?.cogs_by_item.length ?? 0}</span></CardHeader>
              <Table>
                <THead><tr><TH>ITEM</TH><TH>CATEGORY</TH><TH right>COGS</TH><TH right>SHARE</TH></tr></THead>
                <TBody>
                  {k?.cogs_by_item.length ? k.cogs_by_item.map((x) => (
                    <TR key={x.item.id}>
                      <TD><Link href={`/admin/inventory/items/${x.item.id}`} className="font-medium text-primary hover:underline">{x.item.name}</Link>{x.item.is_packaging ? <span className="ml-2 text-xs text-fg-muted">packaging</span> : null}</TD>
                      <TD className="text-fg-secondary">{x.item.category ?? "-"}</TD>
                      <TD right className="font-medium">{formatMoney(x.cogs_minor)}</TD>
                      <TD right className="text-fg-secondary">{formatPercent(k.cogs_minor ? (x.cogs_minor * 100) / k.cogs_minor : 0)}</TD>
                    </TR>
                  )) : <EmptyRow colSpan={4}>Nothing sold with a recipe in this range.</EmptyRow>}
                </TBody>
              </Table>
            </Card>
          </div>
        )}
    </>
  );
}
