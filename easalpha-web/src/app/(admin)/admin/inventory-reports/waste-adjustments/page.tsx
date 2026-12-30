"use client";
// Waste & Adjustments to the ARFAPOS spec (docs/FLOWS.md): stock thrown away, corrected or
// found by counts. Cards Waste | Adjusted down | Adjusted up | Entries; filters Date | Section | Kind | Search; tabs
// Entries, By reason, By item; buttons Refresh | CSV. The spec saw no entries, so the table headings are EasAlpha's.
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Trash2, Plus } from "lucide-react";
import { api } from "@/lib/api";
import type { InvWaste, InvWasteKind } from "@/lib/types-inventory-reports";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { rangeLabel } from "@/lib/pdf";
import { useDebounced } from "@/lib/hooks";
import { Cards, DateRangePicker, FilterBar, PageHeader, SearchInput, type DateRange, useBusinessToday } from "@/components/admin/page";
import { useSections } from "@/components/admin/stock";
import { LEDGER_COLUMNS, LedgerTable, ReportButtons, ledgerExportRow, type ReportFile } from "@/components/admin/inventory-reports";
import { Button, EmptyRow, Loading, Select, SummaryCard, Table, Tabs, TBody, TD, TH, THead, TR } from "@/components/ui";

type Tab = "entries" | "reason" | "item" | "refunded";
const TABS: { value: Tab; label: string }[] = [{ value: "entries", label: "Entries" }, { value: "reason", label: "By reason" }, { value: "item", label: "By item" }, { value: "refunded", label: "Refunded food" }];
const KINDS: { value: InvWasteKind; label: string }[] = [{ value: "all", label: "Waste and adjustments" }, { value: "waste", label: "Waste only" }, { value: "adjustments", label: "Adjustments & counts only" }];

export default function WastePage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange | null>(null);
  const r = range ?? { from: today, to: today };
  const [section, setSection] = useState("");
  const [kind, setKind] = useState<InvWasteKind>("all");
  const [tab, setTab] = useState<Tab>("entries");
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const sections = useSections();
  const query = useQuery({ queryKey: ["inv_waste", r, section, kind, dq], queryFn: () => api<InvWaste>("/inventory_reports/waste", { query: { from: r.from, to: r.to, section_id: section, kind, q: dq } }) });
  const d = query.data;
  const c = d?.cards;
  const groups = tab === "reason" ? d?.by_reason ?? [] : d?.by_item ?? [];
  const stem = `waste-adjustments-${tab}-${r.from}-${r.to}`;
  const footer = c ? [`Waste ${formatMoney(c.waste_value_minor)}  |  Adjusted down ${formatMoney(c.adjusted_down_minor)}  |  Adjusted up ${formatMoney(c.adjusted_up_minor)}  |  ${c.entries} entries  |  Refunded food ${formatMoney(c.refunded_food_minor)} (in cost of goods)`] : undefined;
  const itemsText = (items: InvWaste["refunded_food"][number]["items"]) => items.map((i) => `${i.name} ${Number(i.quantity).toLocaleString("en-US", { maximumFractionDigits: 3 })}`).join(", ");
  const refunded = d?.refunded_food ?? [];
  const file: ReportFile = tab === "refunded"
    ? { name: stem, title: "Refunded food", subtitle: rangeLabel(r.from, r.to), footer, columns: [{ header: "Date", key: "date" }, { header: "Order", key: "order" }, { header: "Reason", key: "reason" }, { header: "Stock used", key: "items" }, { header: "Cost", key: "cost", align: "right" }],
        rows: refunded.map((o) => ({ date: formatDate(o.business_day), order: o.day_number ?? o.order, reason: o.reason ?? "", items: itemsText(o.items), cost: formatMoney(o.value_minor) })) }
    : tab === "entries"
    ? { name: stem, title: "Waste & Adjustments", subtitle: rangeLabel(r.from, r.to), footer, columns: LEDGER_COLUMNS, rows: (d?.entries ?? []).map(ledgerExportRow), landscape: true }
    : { name: stem, title: tab === "reason" ? "Waste & Adjustments by reason" : "Waste & Adjustments by item", subtitle: rangeLabel(r.from, r.to), footer,
        columns: [{ header: tab === "reason" ? "Reason" : "Item", key: "key" }, { header: "Entries", key: "entries", align: "right" }, { header: "Quantity", key: "qty", align: "right" }, { header: "Value", key: "value", align: "right" }, { header: "Of which waste", key: "waste", align: "right" }],
        rows: groups.map((g) => ({ key: g.key, entries: g.entries, qty: Number(g.quantity).toLocaleString("en-US", { maximumFractionDigits: 3 }), value: formatMoney(g.value_minor), waste: g.waste_value_minor ? formatMoney(g.waste_value_minor) : "" })) };
  return (
    <>
      <PageHeader icon={Trash2} title="Waste & Adjustments" description="Stock thrown away, corrected or found by counts in the period. Negative values are stock lost; a count that found more than the ledger expected adjusts up."
        actions={<ReportButtons onRefresh={() => query.refetch()} refreshing={query.isFetching && !query.isLoading} csv={file}><Link href="/admin/inventory/stock-actions/new"><Button><Plus className="h-4 w-4" /> Record waste</Button></Link></ReportButtons>} />
      <Cards>
        <SummaryCard label="Waste" value={formatMoney(c?.waste_value_minor)} sub="Waste documents only" tone={c?.waste_value_minor ? "danger" : "neutral"} />
        <SummaryCard label="Refunded food" value={formatMoney(c?.refunded_food_minor)} sub="Food made and refunded; already in cost of goods" tone={c?.refunded_food_minor ? "danger" : "neutral"} />
        <SummaryCard label="Adjusted down" value={formatMoney(c?.adjusted_down_minor)} sub="Adjustments and counts that removed stock" tone="warning" />
        <SummaryCard label="Adjusted up" value={formatMoney(c?.adjusted_up_minor)} sub="Adjustments and counts that found stock" tone="success" />
        <SummaryCard label="Entries" value={c?.entries ?? 0} sub={rangeLabel(r.from, r.to)} tone="neutral" />
      </Cards>
      <FilterBar>
        <DateRangePicker value={r} onChange={setRange} />
        <Select className="w-auto" value={section} onChange={(e) => setSection(e.target.value)} aria-label="Section"><option value="">All sections</option>{sections.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        <Select className="w-auto" value={kind} onChange={(e) => setKind(e.target.value as InvWasteKind)} aria-label="Kind">{KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</Select>
        <SearchInput value={q} onChange={setQ} placeholder="Search item or reason" />
        <Tabs value={tab} onChange={setTab} items={TABS} />
      </FilterBar>
      {query.isLoading ? <Loading /> : tab === "entries" ? (
        <>
          <LedgerTable rows={d?.entries ?? []} empty="No waste or adjustments in this range." />
          {d && d.entries.length >= 500 ? <p className="mt-2 text-xs text-fg-muted">Showing the latest 500 entries; narrow the dates or use the Stock Ledger for the rest.</p> : null}
        </>
      ) : tab === "refunded" ? (
        <Table>
          <THead><tr><TH>Date</TH><TH>Order</TH><TH>Reason</TH><TH>Stock used</TH><TH right>Cost</TH></tr></THead>
          <TBody>
            {refunded.length ? refunded.map((o) => (
              <TR key={o.order_id}>
                <TD className="whitespace-nowrap">{formatDate(o.business_day)}</TD>
                <TD className="font-medium">{o.day_number ?? o.order}</TD>
                <TD>{o.reason ?? "-"}</TD>
                <TD className="text-fg-secondary">{itemsText(o.items)}</TD>
                <TD right>{formatMoney(o.value_minor)}</TD>
              </TR>
            )) : <EmptyRow colSpan={5}>No refunded food in this range.</EmptyRow>}
          </TBody>
        </Table>
      ) : (
        <Table>
          <THead><tr><TH>{tab === "reason" ? "Reason" : "Item"}</TH><TH right>Entries</TH><TH right>Quantity</TH><TH right>Value</TH><TH right>Of which waste</TH></tr></THead>
          <TBody>
            {groups.length ? groups.map((g) => (
              <TR key={g.key}>
                <TD className="font-medium">{g.key}</TD>
                <TD right>{g.entries}</TD>
                <TD right className={Number(g.quantity) < 0 ? "text-danger" : ""}>{Number(g.quantity).toLocaleString("en-US", { maximumFractionDigits: 3 })}</TD>
                <TD right className={g.value_minor < 0 ? "text-danger" : ""}>{formatMoney(g.value_minor)}</TD>
                <TD right className="text-fg-secondary">{g.waste_value_minor ? formatMoney(g.waste_value_minor) : "-"}</TD>
              </TR>
            )) : <EmptyRow colSpan={5}>No waste or adjustments in this range.</EmptyRow>}
          </TBody>
        </Table>
      )}
      {tab === "item" ? <p className="mt-2 text-xs text-fg-muted">Quantities are in each item&apos;s base unit.</p> : null}
    </>
  );
}
