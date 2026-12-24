"use client";
// Consumption to the ARFAPOS spec (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md): what sales used, net of cancelled and edited
// orders. Cards Cost of sales | Orders | Per order; filters Date | Section | Search; tabs By ingredient, By dish, By
// section, By day; buttons Refresh | CSV | Check every recipe's units; By ingredient INGREDIENT | SECTION | USED |
// ORDERS | COST | SHARE.
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Flame, Ruler } from "lucide-react";
import { api } from "@/lib/api";
import type { InvConsumption } from "@/lib/types-inventory-reports";
import { formatMoney, formatPercent } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { rangeLabel } from "@/lib/pdf";
import { formatBaseQty, formatUnitCost } from "@/lib/units";
import { Cards, DateRangePicker, FilterBar, PageHeader, SearchInput, type DateRange, useBusinessToday } from "@/components/admin/page";
import { useSections } from "@/components/admin/stock";
import { ReportButtons, type ReportFile } from "@/components/admin/inventory-reports";
import { Button, EmptyRow, Loading, Select, SummaryCard, Table, Tabs, TBody, TD, TH, THead, TR } from "@/components/ui";

type Tab = "ingredient" | "dish" | "section" | "day";
const TABS: { value: Tab; label: string }[] = [{ value: "ingredient", label: "By ingredient" }, { value: "dish", label: "By dish" }, { value: "section", label: "By section" }, { value: "day", label: "By day" }];

export default function ConsumptionPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange | null>(null);
  const r = range ?? { from: today, to: today };
  const [section, setSection] = useState("");
  const [tab, setTab] = useState<Tab>("ingredient");
  const [q, setQ] = useState("");
  const sections = useSections();
  const report = useQuery({ queryKey: ["inv_consumption", r, section], queryFn: () => api<InvConsumption>("/inventory_reports/consumption", { query: { from: r.from, to: r.to, section_id: section } }) });
  const d = report.data;
  const c = d?.cards;
  const needle = q.trim().toLowerCase();
  const hit = (...parts: (string | null | undefined)[]) => !needle || parts.some((p) => (p ?? "").toLowerCase().includes(needle));
  const ingredients = (d?.by_ingredient ?? []).filter((x) => hit(x.item.name, x.item.sku, x.item.category, x.section_name));
  const dishes = (d?.by_dish ?? []).filter((x) => hit(x.dish));
  const bySection = (d?.by_section ?? []).filter((x) => hit(x.section_name));
  const days = d?.by_day ?? [];
  const stem = `consumption-${tab}-${r.from}-${r.to}`;
  const footer = c ? [`Cost of sales ${formatMoney(c.cost_minor)}  |  ${c.orders} orders  |  ${formatMoney(c.per_order_minor)} per order`] : undefined;
  const files: Record<Tab, ReportFile> = {
    ingredient: { name: stem, title: "Consumption by ingredient", subtitle: rangeLabel(r.from, r.to), footer, columns: [{ header: "INGREDIENT", key: "item" }, { header: "SECTION", key: "section" }, { header: "USED", key: "used", align: "right" }, { header: "ORDERS", key: "orders", align: "right" }, { header: "COST", key: "cost", align: "right" }, { header: "SHARE", key: "share", align: "right" }, { header: "Avg cost", key: "avg", align: "right" }],
      rows: ingredients.map((x) => ({ item: x.item.name, section: x.section_name ?? "", used: formatBaseQty(x.used, x.item.base_unit.code), orders: x.orders, cost: formatMoney(x.cost_minor), share: formatPercent(x.share), avg: formatUnitCost(x.item.avg_cost_minor_per_base, x.item.base_unit.code, formatMoney) })) },
    dish: { name: stem, title: "Consumption by dish", subtitle: rangeLabel(r.from, r.to), footer, columns: [{ header: "DISH", key: "dish" }, { header: "ORDERS", key: "orders", align: "right" }, { header: "LINES", key: "lines", align: "right" }, { header: "COST", key: "cost", align: "right" }, { header: "SHARE", key: "share", align: "right" }],
      rows: dishes.map((x) => ({ dish: x.dish, orders: x.orders, lines: x.lines, cost: formatMoney(x.cost_minor), share: formatPercent(x.share) })) },
    section: { name: stem, title: "Consumption by section", subtitle: rangeLabel(r.from, r.to), footer, columns: [{ header: "SECTION", key: "section" }, { header: "ORDERS", key: "orders", align: "right" }, { header: "COST", key: "cost", align: "right" }, { header: "SHARE", key: "share", align: "right" }],
      rows: bySection.map((x) => ({ section: x.section_name ?? "", orders: x.orders, cost: formatMoney(x.cost_minor), share: formatPercent(x.share) })) },
    day: { name: stem, title: "Consumption by day", subtitle: rangeLabel(r.from, r.to), footer, columns: [{ header: "DAY", key: "day" }, { header: "ORDERS", key: "orders", align: "right" }, { header: "COST", key: "cost", align: "right" }, { header: "PER ORDER", key: "per", align: "right" }],
      rows: days.map((x) => ({ day: formatDate(x.day), orders: x.orders, cost: formatMoney(x.cost_minor), per: formatMoney(x.per_order_minor) })) },
  };
  const share = (v: number) => <TD right className="text-fg-secondary">{formatPercent(v)}</TD>;
  return (
    <>
      <PageHeader icon={Flame} title="Consumption" description="What sales used in the period, net of cancelled and edited orders, valued at the cost when each movement was written. Sales deduct stock only for products with a recipe."
        actions={<ReportButtons onRefresh={() => report.refetch()} refreshing={report.isFetching && !report.isLoading} csv={files[tab]}><Link href="/admin/inventory-reports/deduction-health?tab=units"><Button variant="secondary"><Ruler className="h-4 w-4" /> Check every recipe&apos;s units</Button></Link></ReportButtons>} />
      <Cards>
        <SummaryCard label="Cost of sales" value={formatMoney(c?.cost_minor)} sub={`${ingredients.length} ingredients`} tone="primary" />
        <SummaryCard label="Orders" value={c?.orders ?? 0} sub="Orders that moved stock" tone="info" />
        <SummaryCard label="Per order" value={formatMoney(c?.per_order_minor)} sub="Cost of sales divided by orders" tone="neutral" />
      </Cards>
      <FilterBar>
        <DateRangePicker value={r} onChange={setRange} />
        <Select className="w-auto" value={section} onChange={(e) => setSection(e.target.value)} aria-label="Section"><option value="">All sections</option>{sections.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        <SearchInput value={q} onChange={setQ} placeholder="Search ingredient, dish or section" />
        <Tabs value={tab} onChange={setTab} items={TABS} />
      </FilterBar>
      {report.isLoading ? <Loading /> : tab === "ingredient" ? (
        <Table>
          <THead><tr><TH>INGREDIENT</TH><TH>SECTION</TH><TH right>USED</TH><TH right>ORDERS</TH><TH right>COST</TH><TH right>SHARE</TH><TH right>Avg cost</TH></tr></THead>
          <TBody>
            {ingredients.length ? ingredients.map((x) => (
              <TR key={`${x.item.id}-${x.section_id}`}>
                <TD><Link href={`/admin/inventory/items/${x.item.id}`} className="font-medium text-primary hover:underline">{x.item.name}</Link>{x.item.is_packaging ? <span className="ml-2 text-xs text-fg-muted">packaging</span> : null}{x.item.category ? <span className="ml-2 text-xs text-fg-muted">{x.item.category}</span> : null}</TD>
                <TD className="text-fg-secondary">{x.section_name ?? "-"}</TD>
                <TD right>{formatBaseQty(x.used, x.item.base_unit.code)}</TD>
                <TD right>{x.orders}</TD>
                <TD right className="font-medium">{formatMoney(x.cost_minor)}</TD>
                {share(x.share)}
                <TD right className="text-fg-secondary">{formatUnitCost(x.item.avg_cost_minor_per_base, x.item.base_unit.code, formatMoney)}</TD>
              </TR>
            )) : <EmptyRow colSpan={7}>Nothing consumed in this range. Sales deduct stock only for products with a recipe.</EmptyRow>}
          </TBody>
        </Table>
      ) : tab === "dish" ? (
        <Table>
          <THead><tr><TH>DISH</TH><TH right>ORDERS</TH><TH right>LINES</TH><TH right>COST</TH><TH right>SHARE</TH></tr></THead>
          <TBody>
            {dishes.length ? dishes.map((x) => <TR key={x.dish}><TD className="font-medium">{x.dish}</TD><TD right>{x.orders}</TD><TD right className="text-fg-secondary">{x.lines}</TD><TD right className="font-medium">{formatMoney(x.cost_minor)}</TD>{share(x.share)}</TR>) : <EmptyRow colSpan={5}>No dish used stock in this range.</EmptyRow>}
          </TBody>
        </Table>
      ) : tab === "section" ? (
        <Table>
          <THead><tr><TH>SECTION</TH><TH right>ORDERS</TH><TH right>COST</TH><TH right>SHARE</TH></tr></THead>
          <TBody>
            {bySection.length ? bySection.map((x) => <TR key={x.section_id}><TD className="font-medium">{x.section_name ?? "-"}</TD><TD right>{x.orders}</TD><TD right className="font-medium">{formatMoney(x.cost_minor)}</TD>{share(x.share)}</TR>) : <EmptyRow colSpan={4}>No section used stock in this range.</EmptyRow>}
          </TBody>
        </Table>
      ) : (
        <Table>
          <THead><tr><TH>DAY</TH><TH right>ORDERS</TH><TH right>COST</TH><TH right>PER ORDER</TH></tr></THead>
          <TBody>
            {days.length ? days.map((x) => <TR key={x.day}><TD className="font-medium">{formatDate(x.day)}</TD><TD right>{x.orders}</TD><TD right className="font-medium">{formatMoney(x.cost_minor)}</TD><TD right className="text-fg-secondary">{formatMoney(x.per_order_minor)}</TD></TR>) : <EmptyRow colSpan={4}>No day used stock in this range.</EmptyRow>}
          </TBody>
        </Table>
      )}
    </>
  );
}
