"use client";
// Daily Stock Sheet to the ARFAPOS spec (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md): per-item movement for one day in one
// section. Cards Items | Moved | Sale cost | Waste | Closing stock value | Below zero count; filters Section | Day with
// previous and next | Sort | Search | Only items that moved; buttons Refresh | CSV | Print sheet.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, ClipboardList, Printer } from "lucide-react";
import { api } from "@/lib/api";
import type { InvDailySheet, InvDailySheetRow } from "@/lib/types-inventory-reports";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/dates";
import { formatBaseQty, formatSignedQty } from "@/lib/units";
import { Cards, FilterBar, PageHeader, SearchInput, useBusinessToday } from "@/components/admin/page";
import { useSections } from "@/components/admin/stock";
import { ReportButtons } from "@/components/admin/inventory-reports";
import { Button, Checkbox, EmptyRow, Input, Loading, Select, SummaryCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui";
import { cn } from "@/lib/utils";

type Sort = "name" | "category" | "sale_cost" | "waste";
const SORTS: { value: Sort; label: string }[] = [{ value: "name", label: "Sort: name" }, { value: "category", label: "Sort: category" }, { value: "sale_cost", label: "Sort: highest sale cost" }, { value: "waste", label: "Sort: highest waste" }];

function Qty({ v, code, signed }: { v: string; code: string; signed?: boolean }) {
  const n = Number(v);
  if (n === 0) return <span className="text-fg-muted">-</span>;
  return <span className={cn(signed && n < 0 && "text-danger", signed && n > 0 && "text-success")}>{signed ? formatSignedQty(v, code) : formatBaseQty(v, code)}</span>;
}

const shiftDay = (day: string, by: number) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + by); return d.toISOString().slice(0, 10); };

export default function DailySheetPage() {
  const today = useBusinessToday();
  const sections = useSections();
  const [section, setSection] = useState("");
  const [day, setDay] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("name");
  const [q, setQ] = useState("");
  const [movedOnly, setMovedOnly] = useState(false);
  const theDay = day ?? today;
  const sectionId = section || sections.data?.find((s) => s.is_default)?.id || sections.data?.[0]?.id || "";
  const query = useQuery({ queryKey: ["inv_daily_sheet", sectionId, theDay], queryFn: () => api<InvDailySheet>("/inventory_reports/daily_sheet", { query: { section_id: sectionId, business_day: theDay } }), enabled: !!sectionId });
  const d = query.data;
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = (d?.rows ?? []).filter((r) => (!movedOnly || r.moved) && (!needle || r.item.name.toLowerCase().includes(needle) || (r.item.sku ?? "").toLowerCase().includes(needle) || (r.item.category ?? "").toLowerCase().includes(needle)));
    const by: Record<Sort, (a: InvDailySheetRow, b: InvDailySheetRow) => number> = {
      name: (a, b) => a.item.name.localeCompare(b.item.name),
      category: (a, b) => (a.item.category ?? "").localeCompare(b.item.category ?? "") || a.item.name.localeCompare(b.item.name),
      sale_cost: (a, b) => b.sale_cost_minor - a.sale_cost_minor,
      waste: (a, b) => b.waste_value_minor - a.waste_value_minor || Number(a.waste) - Number(b.waste),
    };
    return [...list].sort(by[sort]);
  }, [d, q, movedOnly, sort]);
  const c = d?.cards;
  const file = d ? {
    name: `daily-stock-sheet-${d.section.slug}-${theDay}`, title: `Daily Stock Sheet - ${d.section.name}`, subtitle: formatDate(theDay), landscape: true,
    columns: [{ header: "ITEM", key: "item" }, { header: "OPENING", key: "opening", align: "right" as const }, { header: "TRANSFER IN", key: "tin", align: "right" as const }, { header: "TRANSFER OUT", key: "tout", align: "right" as const }, { header: "WASTE", key: "waste", align: "right" as const }, { header: "SALE", key: "sale", align: "right" as const }, { header: "ADJUSTED", key: "adj", align: "right" as const }, { header: "CLOSING", key: "closing", align: "right" as const }, { header: "NOW", key: "now", align: "right" as const }, { header: "SALE COST", key: "cost", align: "right" as const }, { header: "RECEIVED", key: "recv", align: "right" as const }, { header: "OTHER OUT", key: "oout", align: "right" as const }, { header: "VALUE", key: "value", align: "right" as const }],
    rows: rows.map((r) => { const code = r.item.base_unit.code; return { item: r.item.name, opening: formatBaseQty(r.opening, code), tin: formatBaseQty(r.transfer_in, code), tout: formatBaseQty(r.transfer_out, code), waste: formatBaseQty(r.waste, code), sale: formatBaseQty(r.sale, code), adj: formatSignedQty(r.adjusted, code), closing: formatBaseQty(r.closing, code), now: formatBaseQty(r.now, code), cost: formatMoney(r.sale_cost_minor), recv: formatBaseQty(r.received, code), oout: formatBaseQty(r.other_out, code), value: formatMoney(r.closing_value_minor) }; }),
    footer: c ? [`${c.items} items  |  ${c.moved} moved  |  Sale cost ${formatMoney(c.sale_cost_minor)}  |  Waste ${formatMoney(c.waste_value_minor)}  |  Closing stock value ${formatMoney(c.closing_value_minor)}  |  ${c.below_zero} below zero`] : undefined,
  } : null;
  return (
    <>
      <PageHeader icon={ClipboardList} title="Daily Stock Sheet" description="Per-item movement for one day in one section. Closing = opening + transfer in + received - transfer out - other out - waste - sale ± adjusted; NOW is the quantity on hand this minute."
        actions={<ReportButtons onRefresh={() => query.refetch()} refreshing={query.isFetching && !query.isLoading} csv={file}><Button variant="secondary" onClick={() => window.print()} disabled={!rows.length}><Printer className="h-4 w-4" /> Print sheet</Button></ReportButtons>} />
      <Cards>
        <SummaryCard label="Items" value={c?.items ?? 0} sub={d ? `${d.section.name} · ${formatDate(theDay)}` : undefined} tone="neutral" />
        <SummaryCard label="Moved" value={c?.moved ?? 0} sub="Items with a movement that day" tone="info" />
        <SummaryCard label="Sale cost" value={formatMoney(c?.sale_cost_minor)} sub="Cost of what sales deducted" tone="primary" />
        <SummaryCard label="Waste" value={formatMoney(c?.waste_value_minor)} sub={`${d?.rows.filter((r) => Number(r.waste) !== 0).length ?? 0} items wasted`} tone={c?.waste_value_minor ? "danger" : "neutral"} />
        <SummaryCard label="Closing stock value" value={formatMoney(c?.closing_value_minor)} sub="At average cost" tone="success" />
        <SummaryCard label="Below zero count" value={c?.below_zero ?? 0} sub="Items closing below zero" tone={c?.below_zero ? "danger" : "neutral"} />
      </Cards>
      <FilterBar className="no-print">
        <Select className="w-auto" value={sectionId} onChange={(e) => setSection(e.target.value)} aria-label="Section">{sections.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" onClick={() => setDay(shiftDay(theDay, -1))} aria-label="Previous day"><ChevronLeft className="h-4 w-4" /></Button>
          <Input type="date" className="w-auto" value={theDay} onChange={(e) => setDay(e.target.value || today)} aria-label="Day" />
          <Button variant="ghost" size="icon-sm" onClick={() => setDay(shiftDay(theDay, 1))} disabled={theDay >= today} aria-label="Next day"><ChevronRight className="h-4 w-4" /></Button>
        </div>
        <Select className="w-auto" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">{SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select>
        <SearchInput value={q} onChange={setQ} placeholder="Search item, SKU or category" />
        <Checkbox label="Only items that moved" checked={movedOnly} onChange={(e) => setMovedOnly(e.target.checked)} />
      </FilterBar>
      {query.isLoading || !sectionId ? <Loading /> : (
        <Table>
          <THead><tr><TH>ITEM</TH><TH right>OPENING</TH><TH right>TRANSFER IN</TH><TH right>TRANSFER OUT</TH><TH right>WASTE</TH><TH right>SALE</TH><TH right>ADJUSTED</TH><TH right>CLOSING</TH><TH right>NOW</TH><TH right>SALE COST</TH><TH right>Received</TH><TH right>Other out</TH><TH right>Value</TH></tr></THead>
          <TBody>
            {rows.length ? rows.map((r) => {
              const code = r.item.base_unit.code;
              return (
                <TR key={r.item.id}>
                  <TD className="whitespace-nowrap"><Link href={`/admin/inventory/items/${r.item.id}`} className="font-medium text-primary hover:underline">{r.item.name}</Link>{r.item.sku ? <span className="ml-2 font-mono text-xs text-fg-muted">{r.item.sku}</span> : null}{r.item.category ? <span className="ml-2 text-xs text-fg-muted">{r.item.category}</span> : null}</TD>
                  <TD right className="text-fg-secondary">{formatBaseQty(r.opening, code)}</TD>
                  <TD right><Qty v={r.transfer_in} code={code} signed /></TD>
                  <TD right><Qty v={r.transfer_out} code={code} signed /></TD>
                  <TD right><Qty v={r.waste} code={code} signed /></TD>
                  <TD right><Qty v={r.sale} code={code} signed /></TD>
                  <TD right><Qty v={r.adjusted} code={code} signed /></TD>
                  <TD right className={cn("font-medium", Number(r.closing) < 0 && "text-danger")}>{formatBaseQty(r.closing, code)}</TD>
                  <TD right className={cn(Number(r.now) < 0 ? "text-danger" : "text-fg-secondary")}>{formatBaseQty(r.now, code)}</TD>
                  <TD right className="font-medium">{r.sale_cost_minor ? formatMoney(r.sale_cost_minor) : <span className="text-fg-muted">-</span>}</TD>
                  <TD right><Qty v={r.received} code={code} signed /></TD>
                  <TD right><Qty v={r.other_out} code={code} signed /></TD>
                  <TD right className="text-fg-secondary">{formatMoney(r.closing_value_minor)}</TD>
                </TR>
              );
            }) : <EmptyRow colSpan={13}>{d?.rows.length ? "No items match the search or the moved filter." : `No stock movements for this section up to ${formatDate(theDay)}.`}</EmptyRow>}
          </TBody>
        </Table>
      )}
    </>
  );
}
