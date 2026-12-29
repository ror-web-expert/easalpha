"use client";
import { useState } from "react";
import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { StockCardDrawer } from "@/components/admin/detail-views";
import { Package, Plus, Upload, Pencil, Archive, Boxes, Download } from "lucide-react";
import { api } from "@/lib/api";
import type { StockItem } from "@/lib/types";
import type { StockItemsPage } from "@/lib/types-inventory";
import { formatMoney } from "@/lib/money";
import { formatBaseQty, formatUnitCost } from "@/lib/units";
import { downloadCsv } from "@/lib/csv";
import { useDebounced } from "@/lib/hooks";
import { Cards, FilterBar, LoadMore, PageHeader, SearchInput } from "@/components/admin/page";
import { useAction, useRemove } from "@/components/admin/crud";
import { useSections, useStockCategories } from "@/components/admin/stock";
import { InventoryItemDialog } from "@/components/admin/inventory-item-dialog";
import { isShort, QUANTITY_NOTICE } from "@/components/admin/inventory-helpers";
import { Badge, Button, Checkbox, ConfirmDialog, EmptyRow, Loading, Select, SummaryCard, Switch, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

// SPEC Items: cards Items count | Sections count; filters Search by name or SKU | Inactive items | Pagination;
// buttons Stock in Hand | Export | Import CSV | Add Item; table Item Details | Category | Unit | one column per section | Actions.
// EasAlpha's own columns (SKU, buy unit, on hand, minimum, average cost, value, flags, active) follow the spec's.
export default function StockItemsPage() {
  const [q, setQ] = useState("");
  const [card, setCard] = useState<StockItem | null>(null);
  const dq = useDebounced(q);
  const [category, setCategory] = useState("");
  const [inactive, setInactive] = useState(false);
  const [low, setLow] = useState(false);
  const [packaging, setPackaging] = useState(false);
  const cats = useStockCategories();
  const sections = useSections();
  const query = { q: dq, category, inactive: inactive ? "true" : "", low: low ? "true" : "", packaging: packaging ? "true" : "" };
  const list = useInfiniteQuery({
    queryKey: ["stock_items", query],
    queryFn: ({ pageParam }) => api<StockItemsPage<StockItem>>("/stock_items", { query: { ...query, cursor: pageParam || undefined } }),
    initialPageParam: "",
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];
  const total = list.data?.pages[0]?.total;
  const [editing, setEditing] = useState<StockItem | "new" | null>(null);
  const [archiving, setArchiving] = useState<StockItem | null>(null);
  const remove = useRemove(["stock_items", "stock_levels", "stock_categories"], (id) => `/stock_items/${id}`, "Item archived");
  const toggleActive = useAction<{ id: string; active: boolean }, StockItem>(["stock_items", "stock_item", "stock_levels"], (i) => api<StockItem>(`/stock_items/${i.id}`, { method: "PATCH", body: { active: i.active } }));
  const secs = sections.data ?? [];
  const qtyIn = (i: StockItem, sectionId: string) => i.levels?.find((l) => l.section_id === sectionId)?.quantity ?? "0";
  const exportCsv = () => downloadCsv("items.csv", [
    { header: "Item", key: "name" }, { header: "SKU", key: "sku" }, { header: "Category", key: "category" }, { header: "Unit", key: "unit" },
    ...secs.map((s) => ({ header: s.name, key: `s_${s.id}` })),
    { header: "On hand", key: "on_hand" }, { header: "Minimum", key: "minimum" }, { header: "Average cost", key: "avg" }, { header: "Value", key: "value" }, { header: "Active", key: "active" },
  ], rows.map((i) => ({ name: i.name, sku: i.sku ?? "", category: i.purchase_category ?? i.category ?? "", unit: i.base_unit.code,
    ...Object.fromEntries(secs.map((s) => [`s_${s.id}`, formatBaseQty(qtyIn(i, s.id), i.base_unit.code)])),
    on_hand: formatBaseQty(i.quantity ?? "0", i.base_unit.code), minimum: Number(i.minimum_qty) > 0 ? formatBaseQty(i.minimum_qty, i.base_unit.code) : "", avg: formatUnitCost(i.avg_cost_minor_per_base, i.base_unit.code, formatMoney), value: formatMoney(i.value_minor), active: i.active === false ? "No" : "Yes" })));
  const colSpan = 12 + secs.length;
  return (
    <>
      <PageHeader icon={Package} title="Items" description={`Item master: names, SKUs, units, categories and minimum stock. Quantities are read only. ${QUANTITY_NOTICE}`} actions={<>
        <Link href="/admin/inventory/stock-in-hand"><Button variant="secondary"><Boxes className="h-4 w-4" /> Stock in Hand</Button></Link>
        <Button variant="secondary" onClick={exportCsv} disabled={!rows.length}><Download className="h-4 w-4" /> Export</Button>
        <Link href="/admin/inventory/items/import"><Button variant="secondary"><Upload className="h-4 w-4" /> Import CSV</Button></Link>
        <Button onClick={() => setEditing("new")}><Plus className="h-4 w-4" /> Add Item</Button>
      </>} />
      <Cards>
        <SummaryCard label="Items count" value={total ?? rows.length} sub={inactive ? "Inactive items" : "Active items in the list"} />
        <SummaryCard label="Sections count" value={secs.length} sub="Stock sections in this branch" />
      </Cards>
      <FilterBar>
        <SearchInput value={q} onChange={setQ} placeholder="Search by name or SKU" />
        <Checkbox label="Inactive items" checked={inactive} onChange={(e) => setInactive(e.target.checked)} />
        <Select className="w-auto" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Purchase category"><option value="">All purchase categories</option>{cats.data?.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
        <Checkbox label="Low only" checked={low} onChange={(e) => setLow(e.target.checked)} />
        <Checkbox label="Packaging" checked={packaging} onChange={(e) => setPackaging(e.target.checked)} />
      </FilterBar>
      {list.isLoading ? <Loading /> : (
        <Table>
          <THead><tr><TH>Item Details</TH><TH>Category</TH><TH>Unit</TH>{secs.map((s) => <TH key={s.id} right>{s.name}</TH>)}<TH>Actions</TH><TH>SKU</TH><TH right>On hand</TH><TH right>Minimum</TH><TH right>Avg cost</TH><TH right>Value</TH><TH>Flags</TH><TH>Active</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map((i) => {
              const code = i.base_unit.code;
              const qty = Number(i.quantity ?? 0);
              const short = isShort(qty);
              const lowFlag = !short && Number(i.minimum_qty) > 0 && qty < Number(i.minimum_qty);
              const pending = toggleActive.isPending && toggleActive.variables?.id === i.id;
              return (
                <TR key={i.id} className={i.active === false ? "opacity-60" : ""}>
                  <TD><button type="button" className="text-left font-medium text-primary hover:underline" onClick={() => setCard(i)}>{i.name}</button>{i.name_ur ? <span className="ml-2 text-fg-muted">{i.name_ur}</span> : null}{i.sku ? <div className="font-mono text-xs text-fg-muted">{i.sku}</div> : null}</TD>
                  <TD className="text-fg-secondary">{i.purchase_category ?? i.category ?? "-"}</TD>
                  <TD className="text-fg-secondary">{code}{i.purchase_unit ? <span className="text-fg-muted"> · buy in {i.purchase_unit.code}</span> : null}</TD>
                  {secs.map((s) => { const v = Number(qtyIn(i, s.id)); return <TD key={s.id} right className={v < 0 ? "text-danger" : v === 0 ? "text-fg-muted" : "tabular"}>{v === 0 ? "-" : formatBaseQty(v, code)}</TD>; })}
                  <TD className="whitespace-nowrap">
                    <Button variant="ghost" size="icon-sm" onClick={() => setEditing(i)} aria-label="Edit"><Pencil className="h-4 w-4" /></Button>
                    <Button variant="ghost" size="icon-sm" onClick={() => setArchiving(i)} aria-label="Archive"><Archive className="h-4 w-4 text-danger" /></Button>
                  </TD>
                  <TD className="whitespace-nowrap font-mono text-xs text-fg-secondary">{i.sku ?? "-"}</TD>
                  <TD right className={short ? "font-medium text-danger" : lowFlag ? "font-medium text-warning" : "font-medium"}>{short ? `${formatBaseQty(Math.abs(qty), code)} short` : formatBaseQty(i.quantity, code)}</TD>
                  <TD right className="text-fg-secondary">{Number(i.minimum_qty) > 0 ? formatBaseQty(i.minimum_qty, code) : "-"}</TD>
                  <TD right className="text-fg-secondary">{formatUnitCost(i.avg_cost_minor_per_base, code, formatMoney)}</TD>
                  <TD right>{formatMoney(i.value_minor)}</TD>
                  <TD className="space-x-1">{i.is_packaging ? <Badge variant="info">packaging</Badge> : null}{i.track_expiry ? <Badge variant="accent">expiry</Badge> : null}{short ? <Badge variant="danger">short</Badge> : lowFlag ? <Badge variant="warning">low</Badge> : null}</TD>
                  <TD><Switch checked={i.active !== false} disabled={pending} onChange={(v) => toggleActive.mutate({ id: i.id, active: v })} /></TD>
                </TR>
              );
            }) : <EmptyRow colSpan={colSpan}>{inactive ? "No inactive items." : "No stock items. Add one or import a CSV."}</EmptyRow>}
          </TBody>
        </Table>
      )}
      <LoadMore cursor={list.hasNextPage ? "more" : null} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
      <InventoryItemDialog item={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog open={!!archiving} onClose={() => setArchiving(null)} onConfirm={() => archiving && remove.mutate(archiving.id, { onSuccess: () => setArchiving(null) })} title={`Archive ${archiving?.name ?? "item"}?`} description="Its stock must be zero in every section first, and no recipe, Order Inventory line or modifier may still use it. Past documents and ledger rows keep it. To hide an item while keeping its stock, switch it to inactive instead." confirmLabel="Archive" destructive loading={remove.isPending} />
      <StockCardDrawer item={card} onClose={() => setCard(null)} />
    </>
  );
}
