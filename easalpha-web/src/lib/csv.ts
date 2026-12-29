// SPEC: CSV export on every report, built in the browser from the rows the screen already holds.
export type CsvColumn = { header: string; key: string };

// Excel and Google Sheets run a text cell that starts with = + - @, a tab or a carriage return as a formula. Such a
// cell is written with a leading apostrophe, the rule the server's exports already follow (SafeCsv in the API).
// 29 Dec 2026 review: the browser's export had no such guard, so a visitor who typed =HYPERLINK(...) as their name on
// the online-order page became a live link in the owner's spreadsheet.
const FORMULA = /^[=+\-@\t\r]/;
// The reports' own figures start with a sign too and stay as they are, as numbers do on the server: the dash of an
// empty cell, a signed number or percent, an amount as formatMoney writes it and a quantity with its unit ("-", "-3",
// "+12.5%", "-Rs 5,037", "-$3.20", "-24 pcs"). With an apostrophe every negative amount of a report would read as
// text. Nothing this shape allows can call a function or another program: no brackets, quotes, operators, | or !.
const FIGURE = /^[+-](?:(?:(?:Rs|[A-Z]{3}) |[$£€])?\d[\d,]*(?:\.\d+)?(?:%| [A-Za-z]{1,12})?)?$/;

/** One cell of a CSV file: formula-guarded, and quoted when it holds a quote, a comma or a line break. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : String(v);
  // A number is written as it is (-25 stays a number); everything else is text, a list of names included.
  if (typeof v !== "number" && FORMULA.test(s) && !FIGURE.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(columns: CsvColumn[], rows: Record<string, unknown>[]): string {
  return [columns.map((c) => csvCell(c.header)).join(","), ...rows.map((r) => columns.map((c) => csvCell(r[c.key])).join(","))].join("\n");
}

export function downloadCsv(filename: string, columns: CsvColumn[], rows: Record<string, unknown>[]) {
  const blob = new Blob(["﻿" + toCsv(columns, rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
