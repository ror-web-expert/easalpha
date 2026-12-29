// The cash drawer block of a Z report, shared by the till's dialog, the admin shift page (ZReportView) and the
// printed slip (zReportLines), so all three list the same rows and those rows add up to Expected (QA B8, review
// contracts#3: refunds, expenses, khata and supplier money were in Expected but on none of the three).
import type { ZReport, ZReportCash } from "@/lib/types";
import { formatDate } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { methodNetRows } from "./method-refunds";

/** One drawer row: signed, money into the drawer positive and money out negative. */
export interface ZCashRow { key: keyof ZReportCash; label: string; minor: number }

const ROWS: { key: keyof ZReportCash; label: string; out?: boolean; always?: boolean }[] = [
  { key: "opening_minor", label: "Opening", always: true },
  { key: "cash_sales_minor", label: "Cash sales", always: true },
  { key: "cash_refunds_minor", label: "Cash refunds", out: true },
  { key: "khata_collected_minor", label: "Khata collected" },
  { key: "khata_paid_out_minor", label: "Khata paid out", out: true },
  { key: "cash_in_minor", label: "Cash in", always: true },
  { key: "cash_out_minor", label: "Cash out", out: true, always: true },
  { key: "drops_minor", label: "Drops to safe", out: true },
  { key: "payouts_minor", label: "Payouts", out: true },
  { key: "expenses_minor", label: "Expenses", out: true },
  { key: "supplier_payments_minor", label: "Paid to suppliers", out: true },
  { key: "supplier_refunds_minor", label: "Supplier refunds" },
  { key: "rider_float_minor", label: "Rider float" },
  { key: "other_minor", label: "Other" },
];

/** The rows to show: the usual four always, every other one the shift had. */
export function zCashRows(cash: Partial<ZReportCash> | null | undefined): ZCashRow[] {
  const c = cash ?? {};
  return ROWS.filter((r) => r.always || Number(c[r.key] ?? 0) !== 0).map((r) => {
    const v = Number(c[r.key] ?? 0);
    return { key: r.key, label: r.label, minor: (r.out ? -v : v) || 0 }; // never -0, which prints as "-0"
  });
}

/** What the rows add up to: Expected, for a Z report built from the drawer ledger. */
export const zCashTotal = (rows: ZCashRow[]) => rows.reduce((s, r) => s + r.minor, 0);

/** One SALES row. info rows (tax inside the prices) follow Net sales and are not part of the sum. */
export interface ZSalesRow { key: string; label: string; minor: number; info?: boolean }

/**
 * The SALES block of a Z report, for the screen and the slip alike: Gross - Discounts + Service charge + Delivery +
 * Tax (added on top) + Rounding + Tips = Net sales, as the orders' totals are made (Orders::Pricing). Tax already
 * inside inclusive prices is in Gross, so it follows as "Includes tax", as the bill does (lib/bill.ts). The Tax row was
 * all tax, counted twice on inclusive menus, and there was no Delivery row although Net held the delivery charges.
 * A Z report stored before the split has no delivery or inclusive figures: its Tax row stays all tax.
 */
export function zSalesRows(s: Partial<ZReport["sales"]> | null | undefined): ZSalesRow[] {
  const v = s ?? {};
  const n = (x: number | null | undefined) => Number(x ?? 0) || 0;
  const split = v.tax_exclusive_minor !== undefined && v.tax_exclusive_minor !== null;
  const rows: ZSalesRow[] = [
    { key: "gross_minor", label: "Gross", minor: n(v.gross_minor) },
    { key: "discount_minor", label: "Discounts", minor: -n(v.discount_minor) || 0 },
    { key: "service_charge_minor", label: "Service charge", minor: n(v.service_charge_minor) },
  ];
  if (n(v.delivery_minor)) rows.push({ key: "delivery_minor", label: "Delivery", minor: n(v.delivery_minor) });
  rows.push(
    { key: "tax_minor", label: "Tax", minor: split ? n(v.tax_exclusive_minor) : n(v.tax_minor) },
    { key: "rounding_minor", label: "Rounding", minor: n(v.rounding_minor) },
    { key: "tips_minor", label: "Tips", minor: n(v.tips_minor) },
    { key: "net_minor", label: "Net sales", minor: n(v.net_minor) },
  );
  if (split && n(v.tax_inclusive_minor)) rows.push({ key: "tax_inclusive_minor", label: "Includes tax", minor: n(v.tax_inclusive_minor), info: true });
  return rows;
}

/** The facts under the title: till, shift number, cashier and the business day as dates read elsewhere ("5 Dec 2026"). */
export function zHeaderRows(z: Pick<ZReport, "till" | "shift_number" | "cashier" | "business_day">): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  if (z.till) rows.push({ label: "Till", value: z.till });
  if (z.shift_number) rows.push({ label: "Shift", value: `#${z.shift_number}` });
  rows.push({ label: "Cashier", value: z.cashier ?? "-" }, { label: "Day", value: formatDate(z.business_day) || z.business_day || "-" });
  return rows;
}

/**
 * The By payment method block, for the screen and the printed slip alike: each method's takings, and under a method
 * that gave money back its refunds and what it keeps (lib/method-refunds). A Z report stored before 30 Dec 2026 has
 * no refunds per method and lists the takings as before.
 */
export function zMethodRows(z: Pick<ZReport, "by_payment_method" | "refunds_by_payment_method" | "payment_method_names">): { key: string; label: string; minor: number; kind: "collected" | "refunds" | "net" }[] {
  return methodNetRows(z.by_payment_method, z.refunds_by_payment_method).flatMap((r) => {
    const name = zMethodLabel(z, r.code);
    const taken = { key: r.code, label: name, minor: r.collected_minor, kind: "collected" as const };
    return r.refunds_minor ? [taken, { key: `${r.code}-refunds`, label: `${name} refunds`, minor: -r.refunds_minor, kind: "refunds" as const }, { key: `${r.code}-net`, label: `${name} net`, minor: r.net_minor, kind: "net" as const }] : [taken];
  });
}

/** A payment method as the report prints it: its name ("Bank transfer"), else the code made readable. */
export const zMethodLabel = (z: Pick<ZReport, "payment_method_names">, code: string): string => z.payment_method_names?.[code]?.trim() || titleCase(code);
