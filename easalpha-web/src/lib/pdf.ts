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

export async function exportTablePdf({ title, subtitle, columns, rows, footer, filename, landscape, details }: PdfOptions): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "pt", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  let y = 40;
  // Letterhead: the business on the left, the document title on the right, a rule under both.
  const head = letterhead();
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
        doc.setTextColor(110); doc.text(`${label}:`, x, y);
        doc.setTextColor(0); doc.text(value, x + doc.getTextWidth(`${label}: `), y);
      });
      y += 13;
    }
  }
  doc.setTextColor(110);
  doc.text([subtitle, `Printed ${formatDateTime(new Date())}`].filter(Boolean).join("  |  "), 40, y);
  doc.setTextColor(0);
  autoTable(doc, {
    startY: y + 10,
    head: [columns.map((c) => c.header)],
    body: rows.map((r) => columns.map((c) => formatCell(r[c.key]))),
    styles: { fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: [25, 118, 210] },
    columnStyles: Object.fromEntries(columns.map((c, i) => [i, { halign: c.align || "left" }])),
    // A heading sits over its figures: right-aligned money and quantities get right-aligned headings.
    didParseCell: (d) => { if (d.section === "head") d.cell.styles.halign = columns[d.column.index]?.align || "left"; },
  });
  if (footer?.length) {
    const end = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 80;
    doc.setFontSize(9);
    footer.forEach((line, i) => doc.text(line, 40, end + 16 + i * 12));
  }
  // "Page 1 of 3" on every page, once the page count is known.
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p); doc.setFontSize(8); doc.setTextColor(110);
    doc.text(`Page ${p} of ${pages}`, width - 40, doc.internal.pageSize.getHeight() - 20, { align: "right" });
    if (head) doc.text(head.name, 40, doc.internal.pageSize.getHeight() - 20);
  }
  doc.save(filename || `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pdf`);
}

export function formatCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return v.toLocaleString("en-PK");
  if (v instanceof Date) return formatDate(v);
  return String(v);
}
