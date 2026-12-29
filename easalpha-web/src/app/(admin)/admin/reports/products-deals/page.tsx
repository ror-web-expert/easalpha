"use client";
import { useMemo, useState } from "react";
import { Package, Boxes, FileDown } from "lucide-react";
import { exportTablePdf } from "@/lib/pdf";
import type { ArfaProductRow, ArfaProducts } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { Cards, SearchInput, type DateRange, useBusinessToday } from "@/components/admin/page";
import { ReportShell, ShareBar, useArfa } from "@/components/admin/report-shell";
import { ITEM_SALES_NOTE } from "@/components/admin/report-helpers";
import { useList } from "@/components/admin/crud";
import type { Membership } from "@/lib/types";
import { Badge, Button, Card, CardHeader, CardTitle, Dialog, EmptyRow, Select, SummaryCard, Table, Tabs, TBody, TD, TH, THead, TR } from "@/components/ui";

type Sort = "most" | "least" | "high" | "low";
const SORTS: { value: Sort; label: string }[] = [{ value: "most", label: "Most Sold" }, { value: "least", label: "Least Sold" }, { value: "high", label: "Highest Revenue" }, { value: "low", label: "Lowest Revenue" }];
const sorters: Record<Sort, (a: ArfaProductRow, b: ArfaProductRow) => number> = { most: (a, b) => b.quantity - a.quantity, least: (a, b) => a.quantity - b.quantity, high: (a, b) => b.revenue_minor - a.revenue_minor, low: (a, b) => a.revenue_minor - b.revenue_minor };

export default function ProductsDealsPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [tab, setTab] = useState<"products" | "deals">("products");
  const [orderTaker, setOrderTaker] = useState("");
  const [cashier, setCashier] = useState("");
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("most");
  const [inventory, setInventory] = useState<ArfaProductRow | null>(null);
  const q = useArfa<ArfaProducts>("products", range, { order_taker: orderTaker || undefined, cashier: cashier || undefined, category: category || undefined });
  const staff = useList<Membership>("staff", "/staff", { limit: 200 });
  const d = q.data;
  const c = d?.cards;
  const rows = useMemo(() => {
    const base = (tab === "deals" ? d?.deals : d?.products) ?? [];
    const s = search.trim().toLowerCase();
    return [...base].filter((r) => !s || r.name.toLowerCase().includes(s)).sort(sorters[sort]);
  }, [d, tab, search, sort]);
  const cashiers = (staff.data ?? []).filter((m) => m.status !== "inactive" && m.staff_type !== "order_taker");
  const categoryTotal = (d?.by_category ?? []).reduce((a, r) => a + r.revenue_minor, 0);
  const noun = tab === "deals" ? "DEAL" : "NAME";
  return (
    <ReportShell icon={Package} title="Product & Deal Reports" description={`Products and deals sold in the period with the stock each one used. ${ITEM_SALES_NOTE}`}
      range={range} onRange={setRange} loading={q.isLoading} error={q.isError} onRetry={() => q.refetch()} onRefresh={() => q.refetch()} refreshing={q.isFetching}
      filters={<>
        <Select className="w-auto" value={orderTaker} onChange={(e) => setOrderTaker(e.target.value)} aria-label="Order taker"><option value="">All order takers</option>{(d?.order_takers ?? []).map((m) => <option key={m.id} value={m.id}>{m.name ?? "Unnamed"}</option>)}</Select>
        <Select className="w-auto" value={cashier} onChange={(e) => setCashier(e.target.value)} aria-label="Cashier"><option value="">All cashiers</option>{cashiers.map((m) => <option key={m.id} value={m.id}>{m.user?.name ?? "Unnamed"}</option>)}</Select>
        <Select className="w-auto" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category"><option value="">All categories</option>{(d?.categories ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
        <Tabs value={tab} onChange={(v) => setTab(v as "products" | "deals")} items={[{ value: "products", label: "Products", count: d?.products.length }, { value: "deals", label: "Deals", count: d?.deals.length }]} />
        <SearchInput value={search} onChange={setSearch} placeholder={tab === "deals" ? "Search deals" : "Search products"} />
        <Select className="w-auto" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">{SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select>
      </>}
      exportData={{
        name: `${tab}-report`, landscape: true,
        columns: [{ header: "#", key: "n", align: "right" }, { header: noun, key: "name" }, { header: "QTY SOLD", key: "qty", align: "right" }, { header: "ORDERS", key: "orders", align: "right" }, { header: "REVENUE", key: "revenue", align: "right" }, { header: "AVG PRICE", key: "avg", align: "right" }, { header: "% OF TOTAL", key: "pct", align: "right" }, { header: "INVENTORY", key: "inv" }],
        rows: rows.map((r, i) => ({ n: i + 1, name: r.name, qty: r.quantity, orders: r.orders, revenue: formatMoney(r.revenue_minor), avg: formatMoney(r.avg_price_minor), pct: `${r.percent}%`, inv: r.inventory.map((x) => `${x.item} ${x.used}${x.unit ? ` ${x.unit}` : ""}`).join(", ") })),
        footer: c ? [`${c.products_sold} products ${formatMoney(c.product_revenue_minor)}  |  ${c.deals_sold} deals ${formatMoney(c.deal_revenue_minor)}`] : undefined,
      }}>
      <Cards>
        <SummaryCard label="Products Sold" value={c?.products_sold ?? 0} tone="info" />
        <SummaryCard label="Product Revenue" value={formatMoney(c?.product_revenue_minor)} tone="success" />
        <SummaryCard label="Deals Sold" value={c?.deals_sold ?? 0} tone="primary" />
        <SummaryCard label="Deal Revenue" value={formatMoney(c?.deal_revenue_minor)} tone="neutral" />
      </Cards>
      {d?.by_category.length ? (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-fg-secondary">Sales by Category</span>
          {d.by_category.map((r) => <button type="button" key={r.category} onClick={() => setCategory(d.categories.find((x) => x.name === r.category)?.id ?? "")} className={cn("rounded-full border px-3 py-1 text-xs transition hover:bg-primary/10", category && d.categories.find((x) => x.id === category)?.name === r.category && "border-primary bg-primary/10 text-primary")}>{r.category} <span className="font-medium">{formatMoney(r.revenue_minor)}</span> <span className="text-fg-muted">{categoryTotal ? Math.round((r.revenue_minor * 100) / categoryTotal) : 0}%</span></button>)}
          {category ? <Button variant="link" size="sm" onClick={() => setCategory("")}>Clear</Button> : null}
        </div>
      ) : null}
      <Card>
        <CardHeader><CardTitle>{tab === "deals" ? "Deals" : "Products"}</CardTitle><Badge variant="outline">{rows.length}</Badge></CardHeader>
        <Table>
          <THead><tr><TH>#</TH><TH>{noun}</TH><TH right>QTY SOLD</TH><TH right>ORDERS</TH><TH right>REVENUE</TH><TH right>AVG PRICE</TH><TH>% OF TOTAL</TH><TH>INVENTORY</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map((r, i) => (
              <TR key={`${r.kind}-${r.product_id ?? r.deal_id ?? r.name}`}>
                <TD className="text-fg-secondary">{i + 1}</TD>
                <TD className="font-medium">{r.name}{r.category ? <div className="text-xs font-normal text-fg-muted">{r.category}</div> : null}</TD>
                <TD right>{r.quantity}</TD>
                <TD right>{r.orders}</TD>
                <TD right className="font-medium">{formatMoney(r.revenue_minor)}</TD>
                <TD right className="text-fg-secondary">{formatMoney(r.avg_price_minor)}</TD>
                <TD className="min-w-32"><ShareBar percent={r.percent} /></TD>
                <TD>{r.inventory.length ? <Button variant="soft" size="sm" onClick={() => setInventory(r)}><Boxes className="h-4 w-4" /> View inventory</Button> : <span className="text-xs text-fg-muted">No stock used</span>}</TD>
              </TR>
            )) : <EmptyRow colSpan={8}>{tab === "deals" ? "No deals sold" : "No products sold"} for this period and filters</EmptyRow>}
          </TBody>
        </Table>
      </Card>
      <Dialog open={!!inventory} onClose={() => setInventory(null)} title={inventory?.name ?? ""} description={inventory ? `Stock used by ${inventory.quantity} sold in the period` : ""} size="lg" footer={<><Button variant="secondary" onClick={() => inventory && exportTablePdf({ title: `${inventory.name} - inventory`, subtitle: `Qty sold ${inventory.quantity} · Orders ${inventory.orders} · Revenue ${formatMoney(inventory.revenue_minor)} (${formatMoney(inventory.net_minor)} before tax) · COGS ${inventory.cogs_minor != null ? formatMoney(inventory.cogs_minor) : "-"} · Profit ${inventory.profit_minor != null ? formatMoney(inventory.profit_minor) : "-"} · Margin ${inventory.margin_percent != null ? `${inventory.margin_percent}%` : "-"}`, columns: [{ header: "Stock item", key: "item" }, { header: "Per unit", key: "per" }, { header: "Used", key: "used" }], rows: inventory.inventory.map((x) => ({ item: x.item, per: `${x.per_unit} ${x.unit ?? ""}`, used: `${x.used} ${x.unit ?? ""}` })), filename: `inventory-${inventory.name}` })}><FileDown className="h-4 w-4" /> PDF</Button><Button variant="secondary" onClick={() => setInventory(null)}>Close</Button></>}>
        {inventory ? (
          <>
          <Cards>
            <SummaryCard size="compact" label="Qty Sold" value={inventory.quantity} />
            <SummaryCard size="compact" label="Orders" value={inventory.orders} />
            <SummaryCard size="compact" label="Revenue" value={formatMoney(inventory.revenue_minor)} sub={`${formatMoney(inventory.net_minor)} before tax`} tone="success" />
            <SummaryCard size="compact" label="COGS" value={inventory.cogs_minor != null ? formatMoney(inventory.cogs_minor) : "-"} tone="warning" />
            <SummaryCard size="compact" label="Profit" value={inventory.profit_minor != null ? formatMoney(inventory.profit_minor) : "-"} sub="Before-tax revenue less COGS" tone={inventory.profit_minor != null && inventory.profit_minor < 0 ? "danger" : "success"} />
            <SummaryCard size="compact" label="Margin" value={inventory.margin_percent != null ? `${inventory.margin_percent}%` : "-"} tone="info" />
          </Cards>
          <Table>
            <THead><tr><TH>STOCK ITEM</TH><TH right>PER UNIT</TH><TH right>USED</TH></tr></THead>
            <TBody>{inventory.inventory.map((x) => <TR key={x.item}><TD className="font-medium">{x.item}</TD><TD right className="text-fg-secondary">{x.per_unit} {x.unit ?? ""}</TD><TD right className="font-medium">{x.used} {x.unit ?? ""}</TD></TR>)}</TBody>
          </Table>
          </>
        ) : null}
      </Dialog>
    </ReportShell>
  );
}
