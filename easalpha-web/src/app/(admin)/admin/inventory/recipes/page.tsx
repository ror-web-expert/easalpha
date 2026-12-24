"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { BookOpenText, Plus, AlertTriangle, ChevronDown, ChevronUp, Printer } from "lucide-react";
import { api } from "@/lib/api";
import type { Recipe, RecipeCoverage, RecipeFlag } from "@/lib/types";
import { formatMoney, formatPercent } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { useDebounced } from "@/lib/hooks";
import { exportTablePdf } from "@/lib/pdf";
import { Cards, FilterBar, PageHeader, SearchInput } from "@/components/admin/page";
import { Badge, Button, EmptyRow, Loading, SummaryCard, Table, TBody, TD, TH, THead, TR, Tabs } from "@/components/ui";

type Kind = "all" | "products" | "sub";

export default function RecipesPage() {
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [kind, setKind] = useState<Kind>("all");
  const [showMissing, setShowMissing] = useState(false);
  const list = useQuery({ queryKey: ["recipes", { q: dq, kind }], queryFn: () => api<{ data: Recipe[] }>("/recipes", { query: { q: dq, products: kind === "products" ? "true" : "", sub_recipes: kind === "sub" ? "true" : "" } }), select: (r) => r.data });
  const coverage = useQuery({ queryKey: ["recipe_coverage"], queryFn: () => api<RecipeCoverage>("/recipes/coverage") });
  const flags = useQuery({ queryKey: ["recipe_flags"], queryFn: () => api<{ data: RecipeFlag[] }>("/recipes/flags"), select: (r) => r.data });
  const cov = coverage.data;
  const sourceOf = (r: Recipe) => (r.is_sub_recipe ? `Sub-recipe · ${Number(r.yield_qty)} ${r.yield_unit?.code ?? ""} ${r.output_item_name ?? ""}`.trim() : `Product · ${r.product_name ?? ""}${r.variant_name ? ` · ${r.variant_name}` : ""}`);
  // SPEC Print Recipes: the list as a PDF with #, Name, Source, Ingredients and EasAlpha's cost columns.
  const printRecipes = () => void exportTablePdf({ title: "Recipes", subtitle: `${list.data?.length ?? 0} recipes`, filename: "recipes.pdf", landscape: true,
    columns: [{ header: "#", key: "n", align: "right" }, { header: "Name", key: "name" }, { header: "Source", key: "source" }, { header: "Ingredients", key: "lines", align: "right" }, { header: "Cost", key: "cost", align: "right" }, { header: "Food cost", key: "food", align: "right" }],
    rows: (list.data ?? []).map((r, i) => ({ n: i + 1, name: r.name, source: sourceOf(r), lines: r.line_count, cost: formatMoney(r.cost_minor), food: r.food_cost?.percent == null ? "" : formatPercent(r.food_cost.percent) })) });
  return (
    <>
      <PageHeader icon={BookOpenText} title="Recipes" description="Recipes built from inventory items with yield and cost. What each product uses, so stock is deducted on every sale and food cost is known. Sub-recipes produce a stock item in batches." actions={<>
        <Button variant="secondary" onClick={printRecipes} disabled={!list.data?.length}><Printer className="h-4 w-4" /> Print Recipes</Button>
        <Link href="/admin/inventory/recipes/new"><Button><Plus className="h-4 w-4" /> Create Recipe</Button></Link>
        <Link href="/admin/inventory/food-cost"><Button variant="secondary">Food cost</Button></Link>
      </>} />
      <Cards>
        <SummaryCard label="Saved recipes" value={list.data?.length ?? 0} sub={cov ? `${cov.with_recipe} of ${cov.products} products covered` : undefined} />
      </Cards>
      {cov ? (
        <div className={`mb-4 rounded-lg border px-4 py-3 text-sm ${cov.percent >= 100 ? "border-success/50 bg-success-soft" : "border-warning/50 bg-warning-soft"}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-2xl font-semibold tabular">{formatPercent(cov.percent, 0)}</span>
              <span>of products have a recipe <span className="text-fg-secondary">({cov.with_recipe} of {cov.products})</span>{cov.missing.length ? <span className="text-fg-secondary">. {cov.missing.length} still sell without stock deduction.</span> : null}</span>
            </div>
            {cov.missing.length ? <Button size="sm" variant="secondary" onClick={() => setShowMissing((v) => !v)}>{showMissing ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />} Missing products</Button> : null}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-card"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, cov.percent)}%` }} /></div>
          {showMissing && cov.missing.length ? (
            <ul className="mt-3 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
              {cov.missing.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 rounded-md bg-card px-3 py-1.5">
                  <span className="truncate">{p.name}</span>
                  <Link href={`/admin/inventory/recipes/new?product_id=${p.id}`} className="shrink-0 text-xs font-medium text-primary hover:underline">Create recipe</Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {flags.data?.length ? (
        <div className="mb-4 rounded-lg border border-danger/40 bg-danger-soft/40 px-4 py-3 text-sm">
          <div className="mb-1 flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4 text-danger" /> {flags.data.length} line{flags.data.length === 1 ? "" : "s"} look like a wrong unit</div>
          <ul className="space-y-1 text-fg-secondary">{flags.data.map((f, i) => <li key={`${f.recipe_id}-${f.stock_item_id}-${i}`}>{f.message} <Link href={`/admin/inventory/recipes/${f.recipe_id}`} className="text-primary hover:underline">Open {f.recipe}</Link></li>)}</ul>
        </div>
      ) : null}
      <FilterBar>
        <Tabs value={kind} onChange={setKind} items={[{ value: "all", label: "All" }, { value: "products", label: "Product recipes" }, { value: "sub", label: "Sub-recipes" }]} />
        <SearchInput value={q} onChange={setQ} placeholder="Search recipes" />
      </FilterBar>
      {list.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH right>#</TH><TH>Name</TH><TH>Source</TH><TH right>Ingredients</TH><TH>Actions</TH><TH right>Cost</TH><TH right>Food cost</TH><TH>Updated</TH></tr></THead>
          <TBody>
            {list.data?.length ? list.data.map((r, i) => (
              <TR key={r.id}>
                <TD right className="text-fg-muted tabular">{i + 1}</TD>
                <TD><Link href={`/admin/inventory/recipes/${r.id}`} className="font-medium text-primary hover:underline">{r.name}</Link>{r.notes ? <div className="max-w-xs truncate text-xs text-fg-muted">{r.notes}</div> : null}</TD>
                <TD>{r.is_sub_recipe ? <><Badge variant="accent">Sub-recipe</Badge> <span className="ml-1 text-fg-secondary">{Number(r.yield_qty)} {r.yield_unit?.code ?? ""} {r.output_item_name}</span></> : <><Badge variant="primary">Product</Badge> <span className="ml-1 text-fg-secondary">{r.product_name}{r.variant_name ? ` · ${r.variant_name}` : ""}</span></>}</TD>
                <TD right>{r.line_count}</TD>
                <TD className="whitespace-nowrap"><Link href={`/admin/inventory/recipes/${r.id}`}><Button variant="ghost" size="sm">Open</Button></Link></TD>
                <TD right>{formatMoney(r.cost_minor)}{r.is_sub_recipe && r.yield_unit ? <div className="text-xs text-fg-muted">{formatMoney(r.unit_cost_minor)} / {r.yield_unit.code}</div> : null}</TD>
                <TD right>{r.food_cost ? <span className={r.food_cost.over_target ? "font-medium text-danger" : ""}>{r.food_cost.percent === null ? "-" : formatPercent(r.food_cost.percent)}{r.food_cost.over_target ? <Badge className="ml-1" variant="danger">over</Badge> : null}</span> : "-"}</TD>
                <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(r.updated_at)}</TD>
              </TR>
            )) : <EmptyRow colSpan={8}>No recipes yet. Create one for each product so sales deduct stock.</EmptyRow>}
          </TBody>
        </Table>
      )}
    </>
  );
}
