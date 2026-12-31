// SPEC: PDF export on purchase orders, expenses and every report. Built in the browser from the same rows the screen
// shows; the API serves CSV. One helper so every screen exports the same way.
// jspdf and jspdf-autotable (about 160 kB together) are imported inside exportTablePdf, so a page only downloads them
// the first time someone clicks the PDF button rather than on first load.

import { useAuthStore } from "@/store/auth";
import { formatDate, formatDateTime } from "@/lib/dates";

export type PdfColumn = { header: string; key: string; align?: "left" | "right" | "center" };
export type PdfOptions = {
  title: string; subtitle?: string; columns: PdfColumn[]; rows: Record<string, unknown>[]; footer?: string[]; filename?: string; landscape?: boolean;
  /** Label and value pairs printed under the title (Supplier, Status, Expected), two to a line. */
  details?: [string, string][];
  /** Further tables printed under the first, each with its own heading (the ARFAPOS reports print several). */
  sections?: { title: string; columns: PdfColumn[]; rows: Record<string, unknown>[] }[];
  /** Who it is from, when that is not the admin login (the till's reports). */
  from?: { name: string; lines: string[] };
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

/** Keeps a money figure and a short date on one line in a narrow column: "Rs 78,403" and "13 Oct 2026" used to break
 *  after "Rs" or before the year. The joining space is a no-break space, which Helvetica prints. */
export function keepTogether(text: string): string {
  return text.replace(/(-?Rs) (?=-?\d)/g, "$1\u00a0").replace(/\b(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})\b/g, "$1\u00a0$2\u00a0$3");
}

// The house colours, as jsPDF wants them.
const NAVY: RGB = [11, 31, 58];
const TEAL: RGB = [15, 118, 110];
const ORANGE: RGB = [194, 65, 12];
const INK: RGB = [30, 41, 59];
const MUTED: RGB = [100, 116, 139];
const RULE: RGB = [226, 232, 240];
const ZEBRA: RGB = [246, 248, 251];
const PANEL: RGB = [240, 249, 247];
type RGB = [number, number, number];
const M = 36; // page margin
const TOTAL_ROW = /^(grand |sub ?|net )?totals?\b/i;

/** Totals lines as separate figures: "Sales Rs 5  |  Net Rs 4" and "Opening Rs 1 · Balance Rs 2" become one cell each. */
export function summaryItems(lines: string[]): string[] {
  return lines.flatMap((l) => l.split(/\s+\|\s+|\s+·\s+/)).map((t) => t.trim()).filter(Boolean);
}

/** A totals figure as label and value: "Sales Rs 5" is Sales / Rs 5, "45 orders" is orders / 45; anything else is all value. */
export function splitFigure(text: string): { label: string; value: string } {
  const money = text.match(/^(.*?):?\s+(-?Rs\s?-?[\d,.]+.*)$/);
  if (money && money[1]) return { label: money[1], value: money[2] };
  const count = text.match(/^(-?[\d,.]+%?)\s+(\D.*)$/);
  if (count) return { label: count[2].replace(/^./, (c) => c.toUpperCase()), value: count[1] };
  const tail = text.match(/^(.*?):?\s+(-?[\d,.]+%?)$/);
  if (tail && tail[1]) return { label: tail[1], value: tail[2] };
  return { label: "", value: text };
}

export async function exportTablePdf({ title: rawTitle, subtitle, columns, rows, footer, filename, landscape, details, sections, from }: PdfOptions): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "pt", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const title = pdfSafe(rawTitle);
  const lh = from ?? letterhead();
  const head = lh ? { name: pdfSafe(lh.name), lines: lh.lines.map(pdfSafe) } : null;
  const printed = `Printed ${formatDateTime(new Date())}`;
  const TOP = 46; // where content starts on a continuation page, under the slim band
  const fill = (c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
  const ink = (c: RGB) => doc.setTextColor(c[0], c[1], c[2]);
  // The navy-to-teal band, drawn as thin strips (jsPDF has no gradient fill), with the orange rule under it.
  const band = (h: number) => {
    const steps = 80;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      doc.setFillColor(Math.round(NAVY[0] + (TEAL[0] - NAVY[0]) * t), Math.round(NAVY[1] + (TEAL[1] - NAVY[1]) * t), Math.round(NAVY[2] + (TEAL[2] - NAVY[2]) * t));
      doc.rect((width / steps) * i, 0, width / steps + 0.6, h, "F");
    }
    fill(ORANGE); doc.rect(0, h, width, 2.5, "F");
  };
  const lastY = () => (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 80;

  // Page 1: the business on the left, the document title on the right, both white on the band.
  const titleLines = (doc.setFont("helvetica", "bold"), doc.setFontSize(17), doc.splitTextToSize(title, width * 0.5) as string[]).slice(0, 2);
  const bandH = Math.max(72, 30 + Math.max(head ? 16 + head.lines.length * 10 : 0, titleLines.length * 19 + (subtitle ? 0 : 0)) + 14);
  band(bandH);
  doc.setTextColor(255, 255, 255);
  if (head) {
    doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text(head.name, M, 34);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8);
    head.lines.forEach((l, i) => doc.text(l, M, 48 + i * 10));
    doc.setFont("helvetica", "bold"); doc.setFontSize(17); doc.text(titleLines, width - M, 36, { align: "right" });
  } else {
    doc.setFont("helvetica", "bold"); doc.setFontSize(17); doc.text(titleLines, M, 36);
  }
  doc.setFont("helvetica", "normal");
  let y = bandH + 20;

  // The period and filters, then label and value pairs, in one tinted box.
  doc.setFontSize(9);
  const sub = subtitle ? (doc.splitTextToSize(pdfSafe(subtitle), width - M * 2 - 24) as string[]) : [];
  const pairRows = Math.ceil((details?.length ?? 0) / 2);
  if (sub.length || pairRows) {
    const boxH = 14 + sub.length * 12 + pairRows * 13;
    fill(ZEBRA); doc.roundedRect(M, y - 4, width - M * 2, boxH, 4, 4, "F");
    fill(TEAL); doc.rect(M, y - 4, 3, boxH, "F");
    let ty = y + 9;
    if (sub.length) { doc.setFont("helvetica", "bold"); ink(NAVY); doc.text(sub, M + 12, ty); doc.setFont("helvetica", "normal"); ty += sub.length * 12; }
    for (let i = 0; i < (details?.length ?? 0); i += 2) {
      details!.slice(i, i + 2).forEach(([label, value], j) => {
        const x = M + 12 + j * ((width - M * 2 - 24) / 2);
        ink(MUTED); doc.text(`${pdfSafe(label)}:`, x, ty);
        ink(INK); doc.text(pdfSafe(value), x + doc.getTextWidth(`${pdfSafe(label)}: `), ty);
      });
      ty += 13;
    }
    y += boxH + 8;
  }

  const table = (cols: PdfColumn[], data: Record<string, unknown>[], startY: number) => autoTable(doc, {
    startY,
    margin: { left: M, right: M, top: TOP, bottom: 44 },
    head: [cols.map((c) => pdfSafe(c.header))],
    body: data.length ? data.map((r) => cols.map((c) => keepTogether(pdfSafe(formatCell(r[c.key]))))) : [[{ content: "No records for this period", colSpan: cols.length, styles: { halign: "center", textColor: MUTED, fontStyle: "italic" } }]],
    theme: "plain",
    styles: { fontSize: 8, cellPadding: { top: 4.5, bottom: 4.5, left: 5, right: 5 }, textColor: INK, lineColor: RULE, lineWidth: { bottom: 0.5 }, overflow: "linebreak" },
    headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8, lineWidth: 0 },
    alternateRowStyles: { fillColor: ZEBRA },
    columnStyles: Object.fromEntries(cols.map((c, i) => [i, { halign: c.align || "left" }])),
    didParseCell: (d) => {
      // A heading sits over its figures: right-aligned money and quantities get right-aligned headings.
      if (d.section === "head") d.cell.styles.halign = cols[d.column.index]?.align || "left";
      // A totals row reads as one: bold on a tint.
      if (d.section === "body" && data.length && TOTAL_ROW.test(String((d.row.raw as unknown[])[0] ?? ""))) { d.cell.styles.fontStyle = "bold"; d.cell.styles.fillColor = [226, 240, 238]; d.cell.styles.textColor = NAVY; }
    },
  });
  /** A heading with an orange tick; moves to a new page when the heading and a few rows would not fit. */
  const heading = (text: string, at: number): number => {
    let top = at;
    if (top > height - 110) { doc.addPage(); top = TOP + 14; }
    fill(ORANGE); doc.rect(M, top - 9, 3, 12, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); ink(NAVY); doc.text(pdfSafe(text), M + 9, top);
    doc.setFont("helvetica", "normal");
    return top;
  };

  table(columns, rows, y + 4);
  for (const sec of sections ?? []) {
    const at = heading(sec.title, lastY() + 26);
    table(sec.columns, sec.rows, at + 8);
  }

  if (footer?.length) {
    // The totals as a panel of figures, three or four to a row; a row that would run into the page foot starts a new page.
    const items = summaryItems(footer.map(pdfSafe));
    const per = landscape ? 4 : 3;
    const cellW = (width - M * 2) / per;
    let top = heading("Summary", lastY() + 26) + 8;
    for (let i = 0; i < items.length; i += per) {
      const cells = items.slice(i, i + per).map((t) => {
        const f = splitFigure(t);
        doc.setFontSize(7.5); const label = f.label ? (doc.splitTextToSize(f.label, cellW - 16) as string[]) : [];
        doc.setFontSize(10); const value = doc.splitTextToSize(f.value, cellW - 16) as string[];
        return { label, value };
      });
      const rowH = Math.max(...cells.map((c) => c.label.length * 9 + c.value.length * 12)) + 14;
      if (top + rowH > height - 44) { doc.addPage(); top = TOP + 6; }
      cells.forEach((c, j) => {
        const x = M + j * cellW;
        fill(PANEL); doc.roundedRect(x, top, cellW - 6, rowH - 6, 3, 3, "F");
        fill(TEAL); doc.rect(x, top, 2.5, rowH - 6, "F");
        doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); ink(MUTED);
        if (c.label.length) doc.text(c.label, x + 9, top + 11);
        doc.setFont("helvetica", "bold"); doc.setFontSize(10); ink(NAVY);
        doc.text(c.value, x + 9, top + 12 + c.label.length * 9 + (c.label.length ? 3 : 2));
      });
      doc.setFont("helvetica", "normal");
      top += rowH;
    }
  }

  // Every page: a slim band from page 2 on, and a foot with the business, when it was printed and "Page 1 of 3".
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    if (p > 1) {
      band(26);
      doc.setTextColor(255, 255, 255); doc.setFontSize(9);
      doc.setFont("helvetica", "bold"); doc.text(title, M, 17);
      doc.setFont("helvetica", "normal"); if (head) doc.text(head.name, width - M, 17, { align: "right" });
    }
    doc.setDrawColor(RULE[0], RULE[1], RULE[2]); doc.setLineWidth(0.5); doc.line(M, height - 32, width - M, height - 32);
    doc.setFontSize(8); ink(MUTED);
    if (head) doc.text(head.name, M, height - 20);
    doc.text(printed, width / 2, height - 20, { align: "center" });
    doc.text(`Page ${p} of ${pages}`, width - M, height - 20, { align: "right" });
  }
  doc.save(filename || `${slugify(rawTitle)}.pdf`);
}

export function formatCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return v.toLocaleString("en-PK");
  if (v instanceof Date) return formatDate(v);
  return String(v);
}
