"use client";
// Stock Ledger to the ARFAPOS spec (docs/ARFAPOS-ADMIN-SPEC-2026-12-23.md): every stock movement with who and which
// document. Cards Movements | Sales value; filters Date | Section | Item | Who | Document no | Search | chips | Show
// transfers once; buttons Refresh | CSV (all rows) | PDF; ledger DATE | SECTION | ITEM | TYPE | QUANTITY |
// BEFORE > AFTER | COST | DOCUMENT | WHO | REASON / DISH / NOTE.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { History, FileDown, FileSpreadsheet } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import type { Page, StockItem } from "@/lib/types";
import type { InvLedgerEntry, InvLedgerGroup, InvLedgerTotals } from "@/lib/types-inventory-reports";
import { downloadCsv } from "@/lib/csv";
import { exportTablePdf } from "@/lib/pdf";
import { formatMoney } from "@/lib/money";
import { rangeLabel } from "@/lib/pdf";
import { useDebounced, usePagedList } from "@/lib/hooks";
import { Cards, DateRangePicker, FilterBar, LoadMore, PageHeader, SearchInput, type DateRange, useBusinessToday } from "@/components/admin/page";
import { ItemPicker, useSections } from "@/components/admin/stock";
import { useStaff } from "@/components/admin/phase3";
import { LEDGER_COLUMNS, LedgerTable, ReportButtons, ledgerExportRow } from "@/components/admin/inventory-reports";
import { Button, Checkbox, Input, Loading, Select, SummaryCard, Tabs } from "@/components/ui";
import { toast } from "@/store/toast";

const CHIPS: { value: InvLedgerGroup; label: string }[] = [
  { value: "", label: "All movements" }, { value: "received", label: "Received" }, { value: "transfers", label: "Transfers" }, { value: "sales", label: "Sales" }, { value: "sale_reversed", label: "Sale reversed" },
  { value: "waste", label: "Waste" }, { value: "adjustments", label: "Adjustments & counts" }, { value: "production", label: "Production" }, { value: "supplier_returns", label: "Supplier returns" },
];

export default function StockLedgerPage() {
  const today = useBusinessToday();
  const [range, setRange] = useState<DateRange | null>(null);
  const r = range ?? { from: today, to: today };
  const [group, setGroup] = useState<InvLedgerGroup>("");
  const [section, setSection] = useState("");
  const [item, setItem] = useState<StockItem | null>(null);
  const [who, setWho] = useState("");
  const [docNo, setDocNo] = useState("");
  const [q, setQ] = useState("");
  const [once, setOnce] = useState(false);
  const [exporting, setExporting] = useState(false);
  const sections = useSections();
  const staff = useStaff();
  const filters = { from: r.from, to: r.to, group, section_id: section, item_id: item?.id ?? "", who, document_no: useDebounced(docNo), q: useDebounced(q), transfers_once: once ? "true" : "" };
  const list = usePagedList<InvLedgerEntry>(["inv_ledger"], "/inventory_reports/ledger", filters);
  const totals = useQuery({ queryKey: ["inv_ledger_totals", filters], queryFn: () => api<InvLedgerTotals>("/inventory_reports/ledger_totals", { query: filters }) });
  const refresh = () => { list.refetch(); totals.refetch(); };
  const stem = `stock-ledger-${r.from}-${r.to}`;
  const file = { name: stem, title: "Stock Ledger", subtitle: rangeLabel(r.from, r.to), columns: LEDGER_COLUMNS, rows: list.rows.map(ledgerExportRow), landscape: true,
    footer: totals.data ? [`${totals.data.movements} movements  |  Sales value ${formatMoney(totals.data.sales_value_minor)}`] : undefined };
  // CSV (all rows): walks every page of the same filters on the server (200 a call), so the file is the whole ledger, not the screen.
  const exportAll = async () => {
    setExporting(true);
    try {
      const rows: InvLedgerEntry[] = [];
      let cursor: string | null | undefined;
      do {
        const page: Page<InvLedgerEntry> = await api<Page<InvLedgerEntry>>("/inventory_reports/ledger", { query: { ...filters, limit: 200, cursor: cursor || undefined } });
        rows.push(...page.data);
        cursor = page.next_cursor;
      } while (cursor && rows.length < 20_000);
      downloadCsv(`${stem}.csv`, LEDGER_COLUMNS, rows.map(ledgerExportRow));
      toast.success("CSV ready", `${rows.length} movements`);
    } catch (e) { toast.error("Could not export", errorMessage(e)); } finally { setExporting(false); }
  };
  return (
    <>
      <PageHeader icon={History} title="Stock Ledger" description="Every stock movement with who made it and which document or order it came from, with the balance before and after each one."
        actions={<ReportButtons onRefresh={refresh} refreshing={list.isFetching && !list.isLoading}>
          <Button variant="success-outline" onClick={exportAll} loading={exporting} disabled={!list.rows.length}><FileSpreadsheet className="h-4 w-4" /> CSV (all rows)</Button>
          <Button variant="danger-outline" onClick={() => exportTablePdf({ title: file.title, subtitle: file.subtitle, columns: file.columns, rows: file.rows, footer: file.footer, filename: `${stem}.pdf`, landscape: true })} disabled={!list.rows.length}><FileDown className="h-4 w-4" /> PDF</Button>
        </ReportButtons>} />
      <Cards>
        <SummaryCard label="Movements" value={totals.data?.movements ?? (totals.isLoading ? "…" : 0)} sub={rangeLabel(r.from, r.to)} tone="info" />
        <SummaryCard label="Sales value" value={formatMoney(totals.data?.sales_value_minor)} sub="Cost of what sales deducted, net of reversals" tone="primary" />
      </Cards>
      <FilterBar>
        <DateRangePicker value={r} onChange={setRange} />
        <Select className="w-auto" value={section} onChange={(e) => setSection(e.target.value)} aria-label="Section"><option value="">All sections</option>{sections.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        <ItemPicker className="w-full sm:w-56" value={item} onPick={setItem} />
        {item ? <Button variant="ghost" size="sm" onClick={() => setItem(null)}>Clear item</Button> : null}
        <Select className="w-auto" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Who"><option value="">Who: anyone</option>{staff.data?.map((m) => <option key={m.id} value={m.id}>{m.user?.name ?? m.id}</option>)}</Select>
        <Input className="w-40 font-mono" value={docNo} onChange={(e) => setDocNo(e.target.value)} placeholder="Document no" aria-label="Document no" />
        <SearchInput value={q} onChange={setQ} placeholder="Search item, SKU or reason" />
      </FilterBar>
      <FilterBar>
        <Tabs value={group} onChange={setGroup} items={CHIPS} />
        <Checkbox label="Show transfers once" checked={once} onChange={(e) => setOnce(e.target.checked)} title="Hide the receiving side of each transfer so a transfer is one row" />
      </FilterBar>
      {list.isLoading ? <Loading /> : <LedgerTable rows={list.rows} empty="No movements match. Widen the dates or clear a filter." />}
      <LoadMore cursor={list.nextCursor} onLoad={() => list.fetchNextPage()} loading={list.isFetchingNextPage} />
    </>
  );
}
