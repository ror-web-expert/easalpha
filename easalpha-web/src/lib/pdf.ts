// SPEC: PDF export on purchase orders, expenses and every report. Built in the browser from the same rows the screen
// shows; the API serves CSV. One helper so every screen exports the same way.
// jspdf and jspdf-autotable (about 160 kB together) are imported inside exportTablePdf, so a page only downloads them
// the first time someone clicks the PDF button rather than on first load.

import { useAuthStore } from "@/store/auth";
import { formatDate, formatDateTime } from "@/lib/dates";

// Table headings in EasAlpha's navy (--primary), not the old Material blue.
const HEAD_FILL: [number, number, number] = [16, 41, 77];
export type PdfColumn = { header: string; key: string; align?: "left" | "right" | "center" };
export type PdfOptions = {
  title: string; subtitle?: string; columns: PdfColumn[]; rows: Record<string, unknown>[]; footer?: string[]; filename?: string; landscape?: boolean;
  /** Label and value pairs printed under the title (Supplier, Status, Expected), two to a line. */
  details?: [string, string][];
  /** Further tables printed under the first, each with its own heading (the ARFAPOS reports print several). */
  sections?: { title: string; columns: PdfColumn[]; rows: Record<string, unknown>[] }[];
};

/** Who the document is from: the business, and the branch's address and phone when the session has them. */
export function letterhead(): { name: string; lines: string[] } | null {
  const s = useAuthStore.getState().session;
  if (!s?.business) return null;
  const b = s.branch;
  const place = [b?.address, b?.city].filter(Boolean).join(", ");
  const contact = [b?.phone ?? s.business.phone, s.business.email].filter(Boolean).join("  ·  ");
  return { name: s.business.legal_name || s.business.name, lines: [b && b.name !== s.business.name ? b.name : null, place, contact].filter((x): x is string => !!x) };
}

// Helvetica, the font jsPDF has built in, prints WinAnsi only (Latin-1 and a few typographic marks); anything else
// came out as garbage, so an Urdu name or note was unreadable. No font with Urdu shaping ships with the web app, so a
// run of characters Helvetica cannot print becomes a readable placeholder: [Urdu] for Arabic script, ? otherwise.
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const UNPRINTABLE = `[^\\t\\n\\r\\x20-\\x7e\\xa0-\\xff${WIN_ANSI_EXTRA}]`;
const UNPRINTABLE_RUN = new RegExp(`${UNPRINTABLE}+(?:[ \\t]+${UNPRINTABLE}+)*`, "g");
const ARABIC_SCRIPT = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;

/** Text Helvetica can print: a run it cannot becomes [Urdu] (Arabic script) or ?. */
export function pdfSafe(text: string): string {
  return text.replace(UNPRINTABLE_RUN, (run) => (ARABIC_SCRIPT.test(run) ? "[Urdu]" : "?"));
}

/** A file name part from free text: Latin letters and digits joined by dashes, accents dropped. An Urdu name has
 *  none of those and used to collapse to "-"; it now falls back to `fallback`. */
export function slugify(text: string | null | undefined, fallback = "export"): string {
  const slug = (text ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || fallback;
}

/** "5 Dec 2026 to 7 Dec 2026" for a subtitle; one day prints once, an open end reads "start" or "today", neither "All time". */
export function rangeLabel(from?: string | null, to?: string | null): string {
  if (!from && !to) return "All time";
  if (from && to && from === to) return formatDate(from);
  return `${from ? formatDate(from) : "start"} to ${to ? formatDate(to) : "today"}`;
}

/** Footer lines wrapped by `wrap`, then laid out from `top`: a line that would run into the bottom margin (where
 *  "Page X of Y" goes) starts the next page at `pageTop`. Returns the page offset (0 = the table's last page) and y. */
export function layoutFooter(lines: string[], wrap: (line: string) => string[], opts: { top: number; pageHeight: number; pageTop?: number; bottomMargin?: number; lineHeight?: number }): { page: number; y: number; text: string }[] {
  const { top, pageHeight, pageTop = 40, bottomMargin = 40, lineHeight = 12 } = opts;
  const out: { page: number; y: number; text: string }[] = [];
  let page = 0;
  let y = top;
  for (const text of lines.flatMap((l) => wrap(l))) {
    if (y > pageHeight - bottomMargin) { page += 1; y = pageTop; }
    out.push({ page, y, text });
    y += lineHeight;
  }
  return out;
}

export async function exportTablePdf({ title: rawTitle, subtitle, columns, rows, footer, filename, landscape, details, sections }: PdfOptions): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "pt", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  const title = pdfSafe(rawTitle);
  let y = 40;
  // Letterhead: the business on the left, the document title on the right, a rule under both.
  const lh = letterhead();
  const head = lh ? { name: pdfSafe(lh.name), lines: lh.lines.map(pdfSafe) } : null;
  if (head) {
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.text(head.name, 40, y);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8);
    head.lines.forEach((l, i) => doc.text(l, 40, y + 12 + i * 10));
    doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.text(title, width - 40, y, { align: "right" });
    doc.setFont("helvetica", "normal");
    y += 12 + head.lines.length * 10 + 4;
    doc.setDrawColor(200); doc.line(40, y, width - 40, y);
    y += 16;
  } else {
    doc.setFontSize(14); doc.text(title, 40, y); y += 16;
  }
  doc.setFontSize(9);
  if (details?.length) {
    // Two pairs to a line, the label in grey.
    for (let i = 0; i < details.length; i += 2) {
      details.slice(i, i + 2).forEach(([label, value], j) => {
        const x = 40 + j * ((width - 80) / 2);
        doc.setTextColor(110); doc.text(`${pdfSafe(label)}:`, x, y);
        doc.setTextColor(0); doc.text(pdfSafe(value), x + doc.getTextWidth(`${pdfSafe(label)}: `), y);
      });
      y += 13;
    }
  }
  doc.setTextColor(110);
  // A subtitle listing many filters wraps rather than running off the page.
  const sub = doc.splitTextToSize(pdfSafe([subtitle, `Printed ${formatDateTime(new Date())}`].filter(Boolean).join("  |  ")), width - 80) as string[];
  doc.text(sub, 40, y);
  y += (sub.length - 1) * 11;
  doc.setTextColor(0);
  autoTable(doc, {
    startY: y + 10,
    head: [columns.map((c) => pdfSafe(c.header))],
    body: rows.map((r) => columns.map((c) => pdfSafe(formatCell(r[c.key])))),
    styles: { fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: HEAD_FILL },
    columnStyles: Object.fromEntries(columns.map((c, i) => [i, { halign: c.align || "left" }])),
    // A heading sits over its figures: right-aligned money and quantities get right-aligned headings.
    didParseCell: (d) => { if (d.section === "head") d.cell.styles.halign = columns[d.column.index]?.align || "left"; },
  });
  for (const sec of sections ?? []) {
    const at = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 80) + 22;
    doc.setFontSize(11);
    doc.setTextColor(0);
    doc.text(pdfSafe(sec.title), 40, at);
    autoTable(doc, {
      startY: at + 8,
      head: [sec.columns.map((c) => pdfSafe(c.header))],
      body: sec.rows.map((r) => sec.columns.map((c) => pdfSafe(formatCell(r[c.key])))),
      styles: { fontSize: 8, cellPadding: 3 },
      headStyles: { fillColor: HEAD_FILL },
      columnStyles: Object.fromEntries(sec.columns.map((c, i) => [i, { halign: c.align || "left" }])),
      didParseCell: (d) => { if (d.section === "head") d.cell.styles.halign = sec.columns[d.column.index]?.align || "left"; },
    });
  }
  if (footer?.length) {
    // Totals wrap to the page width and go on to a new page rather than run off the bottom or the right edge.
    const end = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 80;
    doc.setFontSize(9);
    const first = doc.getNumberOfPages();
    const placed = layoutFooter(footer.map(pdfSafe), (l) => doc.splitTextToSize(l, width - 80) as string[], { top: end + 16, pageHeight: doc.internal.pageSize.getHeight() });
    for (const { page, y: at, text } of placed) {
      while (doc.getNumberOfPages() < first + page) doc.addPage();
      doc.setPage(first + page);
      doc.text(text, 40, at);
    }
  }
  // "Page 1 of 3" on every page, once the page count is known.
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p); doc.setFontSize(8); doc.setTextColor(110);
    doc.text(`Page ${p} of ${pages}`, width - 40, doc.internal.pageSize.getHeight() - 20, { align: "right" });
    if (head) doc.text(head.name, 40, doc.internal.pageSize.getHeight() - 20);
  }
  doc.save(filename || `${slugify(rawTitle)}.pdf`);
}

export function formatCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return v.toLocaleString("en-PK");
  if (v instanceof Date) return formatDate(v);
  return String(v);
}
