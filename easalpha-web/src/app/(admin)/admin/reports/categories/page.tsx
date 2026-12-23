"use client";
import { useMemo, useState } from "react";
import { Layers } from "lucide-react";
import type { ArfaCategories } from "@/lib/types";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { Cards, type DateRange, useBusinessToday } from "@/components/admin/page";
import { ReportShell, ShareBar, useArfa } from "@/components/admin/report-shell";
import { ITEM_SALES_NOTE, quantitiesText } from "@/components/admin/report-helpers";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyRow, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";
import { BarsChart, DonutChart } from "@/components/charts/charts";

export default function CategoryReportPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange>({ from: today, to: today });
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const q = useArfa<ArfaCategories>("categories", range);
  const d = q.data;
  const all = useMemo(() => d?.rows ?? [], [d]);
  const rows = picked ? all.filter((r) => picked.has(r.category)) : all;
  const combined = picked && picked.size > 1 ? { items: rows.reduce((a, r) => a + (r.items_sold ?? 0), 0), revenue: rows.reduce((a, r) => a + r.revenue_minor, 0), products: rows.reduce((a, r) => a + r.products, 0) } : null;
  const toggle = (name: string) => setPicked((p) => { const n = new Set(p ?? []); if (n.has(name)) n.delete(name); else n.add(name); return n.size ? n : null; });
  const qty = (r: ArfaCategories["rows"][number]) => (r.quantities && Object.keys(r.quantities).length > 1 ? quantitiesText(r.quantities) : String(r.items_sold ?? 0));
  return (
    <ReportShell icon={Layers} title="Category Report" description={`Sales and performance by menu category for the period. Pick categories to combine them into one line. ${ITEM_SALES_NOTE}`}
      range={range} onRange={setRange} loading={q.isLoading} error={q.isError} onRetry={() => q.refetch()} onRefresh={() => q.refetch()} refreshing={q.isFetching}
      exportData={{
        name: "categories",
        columns: [{ header: "#", key: "n", align: "right" }, { header: "CATEGORY", key: "category" }, { header: "ITEMS SOLD", key: "items", align: "right" }, { header: "REVENUE", key: "revenue", align: "right" }, { header: "% SHARE", key: "share", align: "right" }, { header: "PRODUCTS", key: "products", align: "right" }],
        rows: rows.map((r, i) => ({ n: i + 1, category: r.category, items: qty(r), revenue: formatMoney(r.revenue_minor), share: `${r.share_percent}%`, products: r.products })),
        footer: d ? [`Revenue ${formatMoney(d.cards.revenue_minor)}  |  ${d.cards.items_sold} items sold  |  ${d.cards.categories} categories  |  Average ${formatMoney(d.cards.avg_per_category_minor)} per category`] : undefined,
      }}>
      <Cards>
        <SummaryCard label="Total Revenue" value={formatMoney(d?.cards.revenue_minor)} tone="success" />
        <SummaryCard label="Items Sold" value={d?.cards.items_sold ?? 0} tone="info" />
        <SummaryCard label="Categories" value={d?.cards.categories ?? 0} sub="With sales in the period" tone="primary" />
        <SummaryCard label="Avg Revenue/Category" value={formatMoney(d?.cards.avg_per_category_minor)} tone="neutral" />
      </Cards>
      {all.length ? (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-fg-secondary">Combine categories</span>
          <Button variant={picked ? "secondary" : "soft"} size="sm" onClick={() => setPicked(null)}>All</Button>
          <Button variant="secondary" size="sm" onClick={() => setPicked(new Set())} disabled={!picked}>None</Button>
          {all.map((r) => <button type="button" key={r.category} onClick={() => toggle(r.category)} className={cn("rounded-full border px-3 py-1 text-xs transition hover:bg-primary/10", picked?.has(r.category) && "border-primary bg-primary/10 text-primary")}>{r.category}</button>)}
        </div>
      ) : null}
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Revenue by Category</CardTitle></CardHeader><CardBody><BarsChart data={rows.map((r) => ({ category: r.category, revenue: r.revenue_minor }))} x="category" series={[{ key: "revenue", label: "Revenue", money: true }]} money empty="No sales in this period" /></CardBody></Card>
        <Card><CardHeader><CardTitle>Revenue Share</CardTitle></CardHeader><CardBody><DonutChart data={rows.map((r) => ({ label: r.category, value: r.revenue_minor }))} money empty="No sales in this period" /></CardBody></Card>
      </div>
      <Card>
        <CardHeader><CardTitle>Categories</CardTitle><Badge variant="outline">{rows.length}</Badge></CardHeader>
        <Table>
          <THead><tr><TH>#</TH><TH>CATEGORY</TH><TH right>ITEMS SOLD</TH><TH right>REVENUE</TH><TH>% SHARE</TH><TH right>PRODUCTS</TH></tr></THead>
          <TBody>
            {combined ? <TR className="bg-primary/5"><TD /><TD className="font-medium">Combined ({rows.length})</TD><TD right>{combined.items}</TD><TD right className="font-medium">{formatMoney(combined.revenue)}</TD><TD><ShareBar percent={d?.cards.revenue_minor ? Math.round((combined.revenue * 100) / d.cards.revenue_minor) : 0} /></TD><TD right>{combined.products}</TD></TR> : null}
            {rows.length ? rows.map((r, i) => <TR key={r.category_id ?? r.category}><TD className="text-fg-secondary">{i + 1}</TD><TD className="font-medium">{r.category}</TD><TD right>{qty(r)}</TD><TD right className="font-medium">{formatMoney(r.revenue_minor)}</TD><TD className="min-w-32"><ShareBar percent={r.share_percent} /></TD><TD right>{r.products}</TD></TR>) : <EmptyRow colSpan={6}>No sales in this period</EmptyRow>}
          </TBody>
        </Table>
      </Card>
    </ReportShell>
  );
}
