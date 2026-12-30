// Pure helpers for the Reports screens (SPEC "Report catalogue"): share bars, the Sales Calendar grid, AI badge
// labels and tones, and flattening nested rows for CSV and PDF export. No React here so Vitest can cover them.
import type { BadgeVariant } from "@/components/ui";
import type { AiPricingSuggestion, ProfitLoss, SalesCalendarDay, StockUrgency } from "@/lib/types";
import { formatMoney, formatPercent } from "@/lib/money";

/** Width of a share bar as a percentage string. Clamped to 0..100; anything above zero shows at least a sliver. */
export function shareWidth(percent: number | null | undefined): string {
  const n = Number(percent ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "0%";
  return `${Math.min(100, Math.max(2, n))}%`;
}

/** Percentage of part in total, one decimal, 0 when the total is zero. */
export function pctOf(part: number, total: number): number {
  if (!total) return 0;
  return Math.round((part * 1000) / total) / 10;
}

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Monday-first column index for a JS weekday (0 = Sunday). */
export function weekColumn(wday: number): number {
  return (wday + 6) % 7;
}

/**
 * Lays a month's days out as rows of seven cells, Monday first. Leading cells before the first day and trailing
 * cells after the last are null so the grid lines up with the weekday header.
 */
export function buildCalendarGrid<T extends Pick<SalesCalendarDay, "wday">>(days: T[]): (T | null)[][] {
  if (!days.length) return [];
  const cells: (T | null)[] = Array.from({ length: weekColumn(days[0].wday) }, () => null);
  cells.push(...days);
  while (cells.length % 7) cells.push(null);
  const rows: (T | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

/** "2026-10" plus or minus whole months. */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** "October 2026" for a YYYY-MM month. */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

export function currentMonth(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function suggestionLabel(s: AiPricingSuggestion | string | null | undefined): string {
  switch (s) {
    case "raise_price": return "Raise price";
    case "promote": return "Promote";
    case "review_cost": return "Review cost";
    case "ok": return "Fine as is";
    default: return "-";
  }
}

export function suggestionTone(s: AiPricingSuggestion | string | null | undefined): BadgeVariant {
  switch (s) {
    case "raise_price": return "success";
    case "promote": return "info";
    case "review_cost": return "warning";
    default: return "neutral";
  }
}

export function urgencyLabel(u: StockUrgency | string | null | undefined): string {
  switch (u) {
    case "critical": return "Critical";
    case "soon": return "Soon";
    case "ok": return "Covered";
    default: return "-";
  }
}

export function urgencyTone(u: StockUrgency | string | null | undefined): BadgeVariant {
  switch (u) {
    case "critical": return "danger";
    case "soon": return "warning";
    case "ok": return "success";
    default: return "neutral";
  }
}

/**
 * The profit and loss revenue block, gross sales down to net sales, each amount signed as it adds up (discounts and
 * refunds negative): the lines above Net sales sum to it. Tax and tips are collected for others, so they are shown
 * beside it (taxAndTips), not in it.
 */
export function revenueLines(r: ProfitLoss["revenue"]): { label: string; minor: number; indent?: boolean; strong?: boolean }[] {
  return [
    { label: "Gross sales", minor: r.gross_sales_minor },
    { label: "Discounts", minor: -r.discounts_minor, indent: true },
    { label: "Service charge", minor: r.service_charge_minor, indent: true },
    { label: "Delivery charge", minor: r.delivery_charge_minor, indent: true },
    { label: "Rounding", minor: r.rounding_minor, indent: true },
    { label: "Refunds", minor: -r.refunds_minor, indent: true },
    { label: "Net sales", minor: r.net_sales_minor, strong: true },
  ];
}

/** What customers paid beyond net sales, none of it income: the tax (owed to the tax authority) and the tips (the staff's). */
export function taxAndTips(r: ProfitLoss["revenue"]): { label: string; minor: number }[] {
  return [
    { label: "Tax collected", minor: r.tax_collected_minor },
    { label: "Tips", minor: r.tips_minor },
  ];
}

/** Margin badge: healthy above 50, thin between 20 and 50, loss or near loss below 20. */
export function marginTone(percent: number | null | undefined): BadgeVariant {
  if (percent === null || percent === undefined) return "neutral";
  if (percent < 0) return "danger";
  if (percent < 20) return "warning";
  if (percent < 50) return "info";
  return "success";
}

export function hourLabel(hour: number | null | undefined): string {
  if (hour === null || hour === undefined) return "-";
  const h = hour % 12 || 12;
  return `${h}${hour < 12 ? "am" : "pm"}`;
}

export function minutesLabel(m: number | null | undefined): string {
  if (m === null || m === undefined) return "-";
  return `${Number(m).toFixed(1)} min`;
}

/** "cash Rs 1,200, card Rs 300" from a by-method map, largest first. */
export function methodTotalsText(map: Record<string, number> | null | undefined): string {
  return Object.entries(map ?? {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k.replace(/_/g, " ")} ${formatMoney(v)}`).join(", ");
}

type Flat = Record<string, string | number | boolean | null>;

/**
 * Flattens a nested row for CSV: objects become parent_child keys, arrays of scalars join with ", ", arrays of
 * objects are counted, and *_minor keys are formatted as money so the export reads like the screen.
 */
export function flattenRow(row: Record<string, unknown>, prefix = ""): Flat {
  const out: Flat = {};
  for (const [key, value] of Object.entries(row)) {
    const name = prefix ? `${prefix}_${key}` : key;
    if (value === null || value === undefined) out[name] = null;
    else if (Array.isArray(value)) {
      out[name] = value.length && typeof value[0] === "object" ? value.length : value.map((v) => String(v)).join(", ");
    } else if (typeof value === "object") Object.assign(out, flattenRow(value as Record<string, unknown>, name));
    else if (typeof value === "number" && /_minor$/.test(key)) out[name] = formatMoney(value);
    else out[name] = value as string | number | boolean;
  }
  return out;
}

export function flattenRows(rows: Record<string, unknown>[]): Flat[] {
  return rows.map((r) => flattenRow(r));
}

/** Column list from flattened rows: header is the key in words, so a one-off export needs no column spec. */
export function columnsFor(rows: Flat[]): { header: string; key: string }[] {
  const keys = new Set<string>();
  rows.forEach((r) => Object.keys(r).forEach((k) => keys.add(k)));
  return [...keys].map((k) => ({ header: k.replace(/_minor$/, "").replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()), key: k }));
}

// ---- Quantities sold (Reports::Sales#items and #categories) ----
// A line's quantity is in its unit: pieces ("pcs"), or the weight of an item sold by weight (kg, g). Pieces and
// kilograms are never added together; a total is one figure per unit.
export const PIECES = "pcs";

/** One row's quantity with its unit when it is not pieces: "3" (pieces), "2.5 kg". */
export function quantityText(quantity: number | null | undefined, unit?: string | null): string {
  const q = Math.round(Number(quantity ?? 0) * 1000) / 1000;
  return !unit || unit === PIECES ? String(q) : `${q} ${unit}`;
}

/** Quantities summed per unit over item rows ({ quantity, unit }) or category rows ({ quantities }). */
export function quantityByUnit(rows: { quantity?: number | null; unit?: string | null; quantities?: Record<string, number> | null }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) {
    const parts = r.quantities ?? { [r.unit || PIECES]: Number(r.quantity ?? 0) };
    for (const [unit, q] of Object.entries(parts)) out[unit] = Math.round(((out[unit] ?? 0) + Number(q)) * 1000) / 1000;
  }
  return out;
}

/** "12" for pieces alone, "2.5 kg" for one weight unit, "12 pcs · 2.5 kg" when units are mixed, "0" for none. Pieces first. */
export function quantitiesText(byUnit: Record<string, number> | null | undefined): string {
  const entries = Object.entries(byUnit ?? {}).sort(([a], [b]) => (a === PIECES ? -1 : b === PIECES ? 1 : a.localeCompare(b)));
  if (!entries.length) return "0";
  if (entries.length === 1) return quantityText(entries[0][1], entries[0][0]);
  return entries.map(([unit, q]) => `${quantityText(q)} ${unit}`).join(" · ");
}

/** What the item and category reports call their money column: the lines' own prices, not the period's revenue. */
export const ITEM_SALES_NOTE = "Item sales are the items' prices including tax, after discounts and refunds. Service charge, delivery and rounding are not on an item, so they do not match Revenue.";

/** "Showing the latest 200 of 340 discounts" when a list is cut short, "" when every row is there. */
export function shownOfText(shown: number, total: number, noun: string): string {
  return shown < total ? `Showing the latest ${shown} of ${total} ${noun}` : "";
}

export interface PnlRow { label: string; minor: number; strong?: boolean; indent?: boolean; result?: boolean }

/**
 * The Financial report's Profit & Loss Statement, in the order the books' Profit and Loss under it has its lines (30 Dec
 * 2026: the two were worked out apart and showed two gross profits and two net profits). Gross profit is net sales less
 * cost of goods; waste, stock differences and the other entries in the books are operating costs with the expenses; a
 * line of nothing for the last two is left out. The rows add up: gross profit less total operating is net profit.
 */
export function financialPnlRows(pnl: { sales_minor: number; tax_minor: number; net_minor: number; cogs_minor: number; waste_minor: number; gross_profit_minor: number; gross_margin_percent: number | null; expenses_minor: number; stock_differences_minor?: number; other_minor?: number; operating_minor: number; net_profit_minor: number }, netMarginPercent: number | null): PnlRow[] {
  const withPct = (label: string, pct: number | null) => (pct === null || pct === undefined ? label : `${label} (${formatPercent(pct)})`);
  return [
    { label: "Total Sales", minor: pnl.sales_minor },
    { label: "Less sales tax", minor: -pnl.tax_minor, indent: true },
    { label: "Revenue (net)", minor: pnl.net_minor, strong: true },
    { label: "COGS", minor: -pnl.cogs_minor, indent: true },
    { label: withPct("Gross Profit", pnl.gross_margin_percent), minor: pnl.gross_profit_minor, strong: true },
    { label: "General Expenses", minor: -pnl.expenses_minor, indent: true },
    { label: "Wastage", minor: -pnl.waste_minor, indent: true },
    ...(pnl.stock_differences_minor ? [{ label: "Stock count differences", minor: -pnl.stock_differences_minor, indent: true }] : []),
    ...(pnl.other_minor ? [{ label: "Other entries in the books", minor: -pnl.other_minor, indent: true }] : []),
    { label: "Total Operating Expenses", minor: -pnl.operating_minor },
    { label: withPct("Net Profit", netMarginPercent), minor: pnl.net_profit_minor, strong: true, result: true },
  ];
}
