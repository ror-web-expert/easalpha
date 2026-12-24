"use client";
// Prep Batches to the ARFAPOS spec (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md): what the kitchen made against what each
// recipe says one batch makes. Filters Date (Last 7 Days) | Recipe; tabs By recipe, All batches; buttons Refresh | CSV.
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Factory, Plus } from "lucide-react";
import { api } from "@/lib/api";
import type { InvPrepBatches } from "@/lib/types-inventory-reports";
import { formatMoney, formatPercent } from "@/lib/money";
import { daysAgo, formatDateTime } from "@/lib/dates";
import { rangeLabel } from "@/lib/pdf";
import { formatUnitQty } from "@/lib/units";
import { Cards, DateRangePicker, FilterBar, PageHeader, type DateRange, useBusinessToday } from "@/components/admin/page";
import { ReportButtons, useRecipes, type ReportFile } from "@/components/admin/inventory-reports";
import { Button, EmptyRow, Loading, Select, SummaryCard, Table, Tabs, TBody, TD, TH, THead, TR } from "@/components/ui";
import { cn } from "@/lib/utils";

type Tab = "recipe" | "batches";
const TABS: { value: Tab; label: string }[] = [{ value: "recipe", label: "By recipe" }, { value: "batches", label: "All batches" }];

function Variance({ v, unit }: { v: string; unit: string | null }) {
  const n = Number(v);
  if (n === 0) return <span className="text-fg-muted">on target</span>;
  return <span className={cn("font-medium", n > 0 ? "text-success" : "text-danger")}>{n > 0 ? "+" : ""}{formatUnitQty(v, unit)}</span>;
}

export default function PrepBatchesPage() {
  const today = useBusinessToday();
  // The one list page the spec opens on Last 7 Days rather than Today.
  const [range, setRange] = useState<DateRange | null>(null);
  const r = range ?? { from: daysAgo(6), to: today };
  const [recipe, setRecipe] = useState("");
  const [tab, setTab] = useState<Tab>("recipe");
  const recipes = useRecipes({ sub_recipes: "true" });
  const q = useQuery({ queryKey: ["inv_prep_batches", r, recipe], queryFn: () => api<InvPrepBatches>("/inventory_reports/prep_batches", { query: { from: r.from, to: r.to, recipe_id: recipe } }) });
  const d = q.data;
  const c = d?.cards;
  const footer = c ? [`${c.batches} batches  |  ${c.recipes} recipes  |  Production cost ${formatMoney(c.cost_minor)}  |  ${c.over} over, ${c.under} under`] : undefined;
  const files: Record<Tab, ReportFile> = {
    recipe: { name: `prep-batches-by-recipe-${r.from}-${r.to}`, title: "Prep Batches by recipe", subtitle: rangeLabel(r.from, r.to), footer,
      columns: [{ header: "RECIPE", key: "recipe" }, { header: "BATCHES", key: "batches", align: "right" }, { header: "MADE", key: "made", align: "right" }, { header: "EXPECTED", key: "expected", align: "right" }, { header: "VARIANCE", key: "variance", align: "right" }, { header: "VARIANCE %", key: "pct", align: "right" }, { header: "COST", key: "cost", align: "right" }],
      rows: (d?.by_recipe ?? []).map((x) => ({ recipe: x.recipe, batches: x.batches, made: formatUnitQty(x.made_qty, x.unit), expected: formatUnitQty(x.expected_qty, x.unit), variance: formatUnitQty(x.variance, x.unit), pct: formatPercent(x.variance_percent), cost: formatMoney(x.cost_minor) })) },
    batches: { name: `prep-batches-${r.from}-${r.to}`, title: "Prep Batches", subtitle: rangeLabel(r.from, r.to), footer, landscape: true,
      columns: [{ header: "WHEN", key: "at" }, { header: "DOCUMENT", key: "document" }, { header: "RECIPE", key: "recipe" }, { header: "MADE", key: "made", align: "right" }, { header: "EXPECTED", key: "expected", align: "right" }, { header: "VARIANCE", key: "variance", align: "right" }, { header: "COST", key: "cost", align: "right" }, { header: "BY", key: "by" }],
      rows: (d?.batches ?? []).map((x) => ({ at: formatDateTime(x.at), document: x.document ?? "", recipe: x.recipe, made: formatUnitQty(x.made_qty, x.unit), expected: formatUnitQty(x.expected_qty, x.unit), variance: formatUnitQty(x.variance, x.unit), cost: formatMoney(x.cost_minor), by: x.by ?? "" })) },
  };
  return (
    <>
      <PageHeader icon={Factory} title="Prep Batches" description="What the kitchen made against what each recipe says one batch makes. Every production run is one batch; the variance is the quantity made less the recipe's yield."
        actions={<ReportButtons onRefresh={() => q.refetch()} refreshing={q.isFetching && !q.isLoading} csv={files[tab]}><Link href="/admin/inventory/production"><Button><Plus className="h-4 w-4" /> Produce a batch</Button></Link></ReportButtons>} />
      <Cards>
        <SummaryCard label="Batches" value={c?.batches ?? 0} sub={rangeLabel(r.from, r.to)} tone="info" />
        <SummaryCard label="Recipes produced" value={c?.recipes ?? 0} sub="Sub-recipes with a batch in the period" tone="neutral" />
        <SummaryCard label="Production cost" value={formatMoney(c?.cost_minor)} sub="Ingredients consumed, at cost" tone="primary" />
        <SummaryCard label="Batches off target" value={(c?.over ?? 0) + (c?.under ?? 0)} sub={c ? `${c.over} over the yield, ${c.under} under` : undefined} tone={c && c.over + c.under ? "warning" : "neutral"} />
      </Cards>
      <FilterBar>
        <DateRangePicker value={r} onChange={setRange} />
        <Select className="w-auto" value={recipe} onChange={(e) => setRecipe(e.target.value)} aria-label="Recipe"><option value="">All recipes</option>{recipes.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
        <Tabs value={tab} onChange={setTab} items={TABS} />
      </FilterBar>
      {q.isLoading ? <Loading /> : tab === "recipe" ? (
        <Table>
          <THead><tr><TH>RECIPE</TH><TH right>BATCHES</TH><TH right>MADE</TH><TH right>EXPECTED</TH><TH right>VARIANCE</TH><TH right>VARIANCE %</TH><TH right>COST</TH></tr></THead>
          <TBody>
            {d?.by_recipe.length ? d.by_recipe.map((x) => (
              <TR key={x.recipe_id}>
                <TD><Link href={`/admin/inventory/recipes/${x.recipe_id}`} className="font-medium text-primary hover:underline">{x.recipe}</Link></TD>
                <TD right>{x.batches}</TD>
                <TD right className="font-medium">{formatUnitQty(x.made_qty, x.unit)}</TD>
                <TD right className="text-fg-secondary">{formatUnitQty(x.expected_qty, x.unit)}</TD>
                <TD right><Variance v={x.variance} unit={x.unit} /></TD>
                <TD right className={cn(x.variance_percent > 0 ? "text-success" : x.variance_percent < 0 ? "text-danger" : "text-fg-muted")}>{x.variance_percent ? formatPercent(x.variance_percent) : "-"}</TD>
                <TD right>{formatMoney(x.cost_minor)}</TD>
              </TR>
            )) : <EmptyRow colSpan={7}>No batches produced in this range. Produce a sub-recipe under Inventory &gt; Production and it shows here.</EmptyRow>}
          </TBody>
        </Table>
      ) : (
        <Table>
          <THead><tr><TH>WHEN</TH><TH>DOCUMENT</TH><TH>RECIPE</TH><TH right>MADE</TH><TH right>EXPECTED</TH><TH right>VARIANCE</TH><TH right>COST</TH><TH>BY</TH></tr></THead>
          <TBody>
            {d?.batches.length ? d.batches.map((x) => (
              <TR key={x.id}>
                <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(x.at)}</TD>
                <TD className="font-mono text-xs">{x.document_id ? <Link href={`/admin/inventory/stock-actions/${x.document_id}`} className="text-primary hover:underline">{x.document}</Link> : x.document ?? "-"}</TD>
                <TD><Link href={`/admin/inventory/recipes/${x.recipe_id}`} className="font-medium text-primary hover:underline">{x.recipe}</Link></TD>
                <TD right className="font-medium">{formatUnitQty(x.made_qty, x.unit)}</TD>
                <TD right className="text-fg-secondary">{formatUnitQty(x.expected_qty, x.unit)}</TD>
                <TD right><Variance v={x.variance} unit={x.unit} /></TD>
                <TD right>{formatMoney(x.cost_minor)}</TD>
                <TD className="text-fg-secondary">{x.by ?? "-"}</TD>
              </TR>
            )) : <EmptyRow colSpan={8}>No batches produced in this range.</EmptyRow>}
          </TBody>
        </Table>
      )}
    </>
  );
}
