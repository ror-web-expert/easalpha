"use client";
// Shared pieces of the Inventory Reports pages (ARFAPOS spec, 24 Dec 2026): the header's Refresh / CSV / PDF buttons
// in the spec's order, the staff and recipe lookups, and the ledger table every page that lists movements shares.
import Link from "next/link";
import { FileDown, FileSpreadsheet, RefreshCw } from "lucide-react";
import type { Recipe } from "@/lib/types";
import type { InvLedgerEntry } from "@/lib/types-inventory-reports";
import { downloadCsv, type CsvColumn } from "@/lib/csv";
import { exportTablePdf, type PdfColumn } from "@/lib/pdf";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/dates";
import { formatBaseQty, formatSignedQty, formatUnitCost } from "@/lib/units";
import { titleCase } from "@/lib/utils";
import { useList } from "@/components/admin/crud";
import { ledgerKindVariant } from "@/components/admin/stock";
import { Badge, Button, EmptyRow, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

export interface ReportFile { name: string; title: string; subtitle?: string; columns: PdfColumn[]; rows: Record<string, unknown>[]; footer?: string[]; landscape?: boolean }

/** Refresh | CSV | PDF followed by the page's own extras. Every report that offers CSV offers the same rows as a PDF;
 *  `pdf` only needs passing when the PDF differs, and `pdf={null}` shows the button disabled. */
export function ReportButtons({ onRefresh, refreshing, csv, pdf, children }: { onRefresh?: () => void; refreshing?: boolean; csv?: ReportFile | null; pdf?: ReportFile | null; children?: React.ReactNode }) {
  const pdfFile = pdf === undefined ? csv : pdf;
  const save = (f: ReportFile) => downloadCsv(`${f.name}.csv`, f.columns as CsvColumn[], f.rows);
  const print = (f: ReportFile) => exportTablePdf({ title: f.title, subtitle: f.subtitle, columns: f.columns, rows: f.rows, footer: f.footer, filename: `${f.name}.pdf`, landscape: f.landscape ?? f.columns.length > 6 });
  return (
    <>
      {onRefresh ? <Button variant="outline" onClick={onRefresh} loading={refreshing}><RefreshCw className="h-4 w-4" /> Refresh</Button> : null}
      {csv !== undefined ? <Button variant="success-outline" onClick={() => csv && save(csv)} disabled={!csv?.rows.length}><FileSpreadsheet className="h-4 w-4" /> CSV</Button> : null}
      {pdfFile !== undefined ? <Button variant="danger-outline" onClick={() => pdfFile && print(pdfFile)} disabled={!pdfFile?.rows.length}><FileDown className="h-4 w-4" /> PDF</Button> : null}
      {children}
    </>
  );
}

export function useRecipes(query: Record<string, string> = {}) { return useList<Recipe>("recipes", "/recipes", query); }

export const LEDGER_COLUMNS: PdfColumn[] = [
  { header: "DATE", key: "date" }, { header: "SECTION", key: "section" }, { header: "ITEM", key: "item" }, { header: "TYPE", key: "type" }, { header: "QUANTITY", key: "qty", align: "right" },
  { header: "BEFORE > AFTER", key: "before_after", align: "right" }, { header: "COST", key: "cost", align: "right" }, { header: "DOCUMENT", key: "document" }, { header: "WHO", key: "who" }, { header: "REASON / DISH / NOTE", key: "note" },
];

export function ledgerNote(e: InvLedgerEntry): string { return [e.dish, e.reason].filter((x, i, a) => x && a.indexOf(x) === i).join(" · "); }

export function ledgerExportRow(e: InvLedgerEntry): Record<string, unknown> {
  return {
    date: formatDateTime(e.occurred_at), section: e.section_name ?? "", item: e.item_name ?? "", type: titleCase(e.kind), qty: formatSignedQty(e.quantity, e.unit_code),
    before_after: `${formatBaseQty(e.before_qty, e.unit_code)} > ${formatBaseQty(e.after_qty, e.unit_code)}`, cost: formatMoney(e.value_minor), document: e.document_label ?? "", who: e.who_name ?? "", note: ledgerNote(e),
  };
}

/** The spec's ledger: DATE | SECTION | ITEM | TYPE | QUANTITY | BEFORE > AFTER | COST | DOCUMENT | WHO | REASON / DISH / NOTE, plus EasAlpha's unit cost after them. */
export function LedgerTable({ rows, empty }: { rows: InvLedgerEntry[]; empty: string }) {
  const docHref = (e: InvLedgerEntry) => (e.ref_table === "stock_documents" && e.ref_id ? `/admin/inventory/stock-actions/${e.ref_id}` : e.ref_table === "orders" && e.document_label ? `/admin/orders?q=${encodeURIComponent(e.document_label)}` : null);
  return (
    <Table>
      <THead><tr><TH>DATE</TH><TH>SECTION</TH><TH>ITEM</TH><TH>TYPE</TH><TH right>QUANTITY</TH><TH right>BEFORE &gt; AFTER</TH><TH right>COST</TH><TH>DOCUMENT</TH><TH>WHO</TH><TH>REASON / DISH / NOTE</TH><TH right>Unit cost</TH></tr></THead>
      <TBody>
        {rows.length ? rows.map((e) => {
          const href = docHref(e);
          return (
            <TR key={e.id} className={e.reversed_by_entry_id ? "opacity-60" : ""}>
              <TD className="whitespace-nowrap text-fg-secondary">{formatDateTime(e.occurred_at)}</TD>
              <TD className="text-fg-secondary">{e.section_name ?? "-"}</TD>
              <TD className="whitespace-nowrap"><Link href={`/admin/inventory/items/${e.stock_item_id}`} className="font-medium text-primary hover:underline">{e.item_name}</Link></TD>
              <TD><Badge variant={ledgerKindVariant(e.kind)}>{titleCase(e.kind)}</Badge>{e.reversed_by_entry_id ? <Badge className="ml-1" variant="outline">reversed</Badge> : null}</TD>
              <TD right className={Number(e.quantity) < 0 ? "font-medium text-danger" : "font-medium text-success"}>{formatSignedQty(e.quantity, e.unit_code)}</TD>
              <TD right className="whitespace-nowrap tabular text-fg-secondary">{formatBaseQty(e.before_qty, e.unit_code)} &gt; <span className={Number(e.after_qty) < 0 ? "text-danger" : "text-fg"}>{formatBaseQty(e.after_qty, e.unit_code)}</span></TD>
              <TD right className={e.value_minor < 0 ? "text-danger" : ""}>{formatMoney(e.value_minor)}</TD>
              <TD className="whitespace-nowrap font-mono text-xs">{href && e.document_label ? <Link href={href} className="text-primary hover:underline">{e.document_label}</Link> : e.document_label ?? <span className="text-fg-muted">-</span>}</TD>
              <TD className="whitespace-nowrap text-fg-secondary">{e.who_name ?? "-"}</TD>
              <TD className="max-w-xs text-sm text-fg-secondary">{ledgerNote(e) || "-"}</TD>
              <TD right className="text-fg-secondary">{formatUnitCost(e.unit_cost_minor, e.unit_code, formatMoney)}</TD>
            </TR>
          );
        }) : <EmptyRow colSpan={11}>{empty}</EmptyRow>}
      </TBody>
    </Table>
  );
}
