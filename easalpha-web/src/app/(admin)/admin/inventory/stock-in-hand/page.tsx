"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Boxes, ClipboardList, Download, Flame, Package, Plus, RefreshCw, RotateCcw, Warehouse } from "lucide-react";
import { api } from "@/lib/api";
import type { StockValuationRow } from "@/lib/types";
import type { StockInHandReport, StockInHandRow } from "@/lib/types-inventory";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { formatBaseQty, formatUnitCost } from "@/lib/units";
import { downloadCsv } from "@/lib/csv";
import { useDebounced } from "@/lib/hooks";
import { Cards, FilterBar, PageHeader, SearchInput, useBusinessToday } from "@/components/admin/page";
import { StockCardDrawer } from "@/components/admin/detail-views";
import { sectionName, useSections, useStockCategories } from "@/components/admin/stock";
import { stockStatusLabel } from "@/components/admin/stockreport-helpers";
import { Badge, Button, Checkbox, ConfirmDialog, EmptyRow, Input, Loading, Select, SummaryCard, Table, TBody, TD, TH, THead, TR, Tabs } from "@/components/ui";

// SPEC Stock in Hand: cards Items | Value | Low count | Short count and value | Archived; section tabs; search, category,
// low / short / hide zero, Quantity or Value, As of date; Refresh | Reset stock | Export CSV | Check usage;
// table ITEM | QUANTITY | MINIMUM | AVERAGE | VALUE | LAST CHANGE | ACTIONS. EasAlpha's per-section value cards follow.
export default function StockOverviewPage() {
  const router = useRouter();
  const today = useBusinessToday();
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [section, setSection] = useState("");
  const [category, setCategory] = useState("");
  const [low, setLow] = useState(false);
  const [short, setShort] = useState(false);
  const [hideZero, setHideZero] = useState(false);
  const [show, setShow] = useState<"quantity" | "value">("quantity");
  const [asOf, setAsOf] = useState("");
  const [resetOpen, setResetOpen] = useState(false);
  const [card, setCard] = useState<StockInHandRow["item"] | null>(null);
  const sections = useSections();
  const cats = useStockCategories();
  const asOfParam = asOf && asOf < today ? asOf : "";
  const levels = useQuery({ queryKey: ["stock_levels", { section, dq, low, asOf: asOfParam }], queryFn: () => api<StockInHandReport>("/stock/levels", { query: { section_id: section, q: dq, low: low ? "true" : "", as_of: asOfParam } }) });
  const valuation = useQuery({ queryKey: ["stock_valuation"], queryFn: () => api<{ data: StockValuationRow[] }>("/stock/valuation"), select: (r) => r.data });
  const d = levels.data;
  const rows = useMemo(() => {
    let out = d?.rows ?? [];
    if (category) out = out.filter((r) => r.item.category === category);
    if (short) out = out.filter((r) => r.negative);
    if (hideZero) out = out.filter((r) => Number(r.quantity) !== 0);
    return show === "value" ? [...out].sort((a, b) => b.value_minor - a.value_minor) : out;
  }, [d, category, short, hideZero, show]);
  const exportCsv = () => downloadCsv(`stock-in-hand-${asOfParam || today}.csv`, [
    { header: "Item", key: "item" }, { header: "SKU", key: "sku" }, { header: "Category", key: "category" }, { header: "Quantity", key: "quantity" }, { header: "Minimum", key: "minimum" },
    { header: "Average", key: "average" }, { header: "Value", key: "value" }, { header: "Last change", key: "last" }, { header: "Status", key: "status" },
  ], rows.map((r) => ({ item: r.item.name, sku: r.item.sku ?? "", category: r.item.category ?? "", quantity: formatBaseQty(r.quantity, r.item.base_unit.code), minimum: Number(r.item.minimum_qty) > 0 ? formatBaseQty(r.item.minimum_qty, r.item.base_unit.code) : "",
    average: formatUnitCost(r.item.avg_cost_minor_per_base, r.item.base_unit.code, formatMoney), value: formatMoney(r.value_minor), last: r.last_change_at ? formatDateTime(r.last_change_at) : "", status: stockStatusLabel(r).label })));
  const sectionTabs = [{ value: "", label: "All sections" }, ...(sections.data?.map((s) => ({ value: s.id, label: s.name })) ?? [])];
  return (
    <>
      <PageHeader icon={Boxes} title="Stock in Hand" description="Quantity of each item in each section right now. Sales deduct stock automatically; receive, move, waste and count with documents. Negative stock is permitted and shown as short." actions={<>
        <Button variant="secondary" onClick={() => { levels.refetch(); valuation.refetch(); }} loading={levels.isFetching}><RefreshCw className="h-4 w-4" /> Refresh</Button>
        <Button variant="secondary" onClick={() => setResetOpen(true)}><RotateCcw className="h-4 w-4" /> Reset stock</Button>
        <Button variant="secondary" onClick={exportCsv} disabled={!rows.length}><Download className="h-4 w-4" /> Export CSV</Button>
        <Link href="/admin/inventory-reports/consumption"><Button variant="secondary"><Flame className="h-4 w-4" /> Check usage</Button></Link>
        <Link href="/admin/inventory/items"><Button variant="secondary"><Package className="h-4 w-4" /> Items</Button></Link>
        <Link href="/admin/inventory/stock-actions/new"><Button><Plus className="h-4 w-4" /> New document</Button></Link>
      </>} />
      <Cards>
        <SummaryCard label="Items" value={d?.items_count ?? 0} sub={asOfParam ? `As of ${asOfParam}` : "Active stock items"} />
        <SummaryCard label="Value" value={formatMoney(d?.total_value_minor)} sub="Quantity at average cost" icon={Boxes} tone="primary" />
        <SummaryCard label="Low count" value={d?.below_minimum_count ?? 0} sub="Items under their minimum" tone={d?.below_minimum_count ? "warning" : "neutral"} />
        <SummaryCard label="Short count and value" value={d?.negative_count ?? 0} sub={`${formatMoney(d?.negative_value_minor)} below zero`} tone={d?.negative_count ? "danger" : "neutral"} />
        <SummaryCard label="Archived" value={d?.archived_count ?? 0} sub="Items taken out of use" tone="neutral" />
      </Cards>
      {valuation.data?.length ? (
        <Cards>
          {valuation.data.map((v) => (
            <SummaryCard key={v.section.id} label={`${v.section.name} value`} value={formatMoney(v.value_minor)} sub={`${v.items} items with stock`} icon={Warehouse} tone="info" />
          ))}
        </Cards>
      ) : null}
      <FilterBar>
        <Tabs value={section} onChange={setSection} items={sectionTabs} />
        <SearchInput value={q} onChange={setQ} placeholder="Search name or SKU" />
        <Select className="w-auto" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category"><option value="">All categories</option>{cats.data?.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
        <Checkbox label="Low stock only" checked={low} onChange={(e) => setLow(e.target.checked)} />
        <Checkbox label="Short only" checked={short} onChange={(e) => setShort(e.target.checked)} />
        <Checkbox label="Hide zero" checked={hideZero} onChange={(e) => setHideZero(e.target.checked)} />
        <Select className="w-auto" value={show} onChange={(e) => setShow(e.target.value as "quantity" | "value")} aria-label="Quantity or Value"><option value="quantity">Quantity</option><option value="value">Value</option></Select>
        <Input type="date" className="w-auto" max={today} value={asOf} onChange={(e) => setAsOf(e.target.value)} aria-label="As of date" />
      </FilterBar>
      {levels.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>ITEM</TH><TH right>QUANTITY</TH><TH right>MINIMUM</TH><TH right>AVERAGE</TH><TH right>VALUE</TH><TH>LAST CHANGE</TH><TH>ACTIONS</TH><TH>Category</TH><TH>By section</TH><TH>Status</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map((r) => {
              const code = r.item.base_unit.code;
              const status = stockStatusLabel(r);
              return (
                <TR key={r.item.id}>
                  <TD><button type="button" className="text-left font-medium text-primary hover:underline" onClick={() => setCard(r.item)}>{r.item.name}</button>{r.item.sku ? <span className="ml-2 font-mono text-xs text-fg-muted">{r.item.sku}</span> : null}</TD>
                  <TD right className={r.negative ? "font-medium text-danger" : r.below_minimum ? "font-medium text-warning" : "font-medium"}>{formatBaseQty(r.quantity, code)}</TD>
                  <TD right className="text-fg-secondary">{Number(r.item.minimum_qty) > 0 ? formatBaseQty(r.item.minimum_qty, code) : "-"}</TD>
                  <TD right className="text-fg-secondary">{formatUnitCost(r.item.avg_cost_minor_per_base, code, formatMoney)}</TD>
                  <TD right>{formatMoney(r.value_minor)}</TD>
                  <TD className="whitespace-nowrap text-fg-secondary">{r.last_change_at ? formatDateTime(r.last_change_at) : "-"}</TD>
                  <TD className="whitespace-nowrap">
                    <Button variant="ghost" size="sm" onClick={() => setCard(r.item)}><ClipboardList className="h-4 w-4" /> Stock card</Button>
                    <Link href={`/admin/inventory/items/${r.item.id}`}><Button variant="ghost" size="sm">Open</Button></Link>
                  </TD>
                  <TD className="text-fg-secondary">{r.item.category ?? "-"}</TD>
                  <TD className="text-xs text-fg-secondary">{r.sections.length ? r.sections.map((s) => <span key={s.section_id} className="mr-3 whitespace-nowrap">{sectionName(sections.data, s.section_id)}: <span className="tabular">{show === "value" ? formatMoney(s.value_minor) : formatBaseQty(s.quantity, code)}</span></span>) : "-"}</TD>
                  <TD><Badge variant={status.variant}>{status.label}</Badge></TD>
                </TR>
              );
            }) : <EmptyRow colSpan={10}>{low || short ? "Nothing is low or short." : hideZero ? "Every item is at zero." : "No stock items yet. Add items or import a CSV."}</EmptyRow>}
          </TBody>
        </Table>
      )}
      <p className="mt-2 text-xs text-fg-muted">{asOfParam ? `Quantities rebuilt from the ledger up to ${asOfParam}, valued at today's average cost.` : "Quantities are live. Pick an earlier As of date to see what was on hand at the end of that day."}</p>
      <ConfirmDialog open={resetOpen} onClose={() => setResetOpen(false)} onConfirm={() => { setResetOpen(false); router.push("/admin/inventory/stock-actions/new?kind=count"); }}
        title="Reset stock with a count?" description="Stock is never zeroed silently. A Stock Count document opens next: enter what is really on the shelf and the difference posts as an adjustment, so the ledger keeps the trail. Counting must be open in Inventory Settings." confirmLabel="Open a Stock Count" />
      <StockCardDrawer item={card} onClose={() => setCard(null)} />
    </>
  );
}
