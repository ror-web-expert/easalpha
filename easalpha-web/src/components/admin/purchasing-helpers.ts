// Pure helpers for the purchasing and supplier screens (SPEC "Purchasing, suppliers and expenses").
// Kept free of React so they can be unit tested.
import type { BadgeVariant } from "@/components/ui";
import type { PoPaymentStatus, PriceHistoryRow, PriceVerdict, PurchaseOrderStatus, SupplierBalanceLabel, SupplierLedgerType, SupplierRow } from "@/lib/types";
import type { PriceHistorySort } from "@/lib/types-purchasing";
import { csvCell as guardedCsvCell } from "@/lib/csv";
import { formatMoney, formatUnitPrice } from "@/lib/money";
import { formatBaseQty } from "@/lib/units";

// ---- Supplier balance direction (SPEC: To Pay, To Receive, Settled) ----
export function balanceLabelFor(balanceMinor: number): SupplierBalanceLabel {
  return balanceMinor > 0 ? "to_pay" : balanceMinor < 0 ? "to_receive" : "settled";
}
export function balanceLabel(label: SupplierBalanceLabel | null | undefined, balanceMinor?: number): { text: string; variant: BadgeVariant } {
  const l = label ?? balanceLabelFor(balanceMinor ?? 0);
  switch (l) {
    case "to_pay": return { text: "To Pay", variant: "danger" };
    case "to_receive": return { text: "To Receive", variant: "success" };
    default: return { text: "Settled", variant: "neutral" };
  }
}

// ---- Purchase order payment status (SPEC: Payment column badge Unpaid / Partial / Paid) ----
export function paymentStatusFor(totalMinor: number, paidMinor: number): PoPaymentStatus {
  if (paidMinor <= 0) return "unpaid";
  return paidMinor >= totalMinor && totalMinor > 0 ? "paid" : "partial";
}
export function poPaymentLabel(status: PoPaymentStatus | null | undefined): { text: string; variant: BadgeVariant } {
  switch (status) {
    case "paid": return { text: "Paid", variant: "success" };
    case "partial": return { text: "Partial", variant: "warning" };
    default: return { text: "Unpaid", variant: "danger" };
  }
}
/** The ordered total less the payments. For what an order still owes use orderDue. */
export function outstandingOnOrder(totalMinor: number, paidMinor: number | null | undefined): number {
  return Math.max(0, totalMinor - (paidMinor ?? 0));
}
/** What is still owed on an order; the Pay button and dialog default to this. It is the API's due_minor, measured
 *  against what the order's receipts billed: an order of Rs 5,200 that came in at Rs 7,200 owes Rs 2,000 after
 *  Rs 5,200 is paid, and one that came in at Rs 5,000 owes nothing once Rs 5,000 is paid (29 Dec 2026 review: the
 *  screen subtracted the payments from the ordered total). */
export function orderDue(po: { total_minor: number; paid_minor: number | null | undefined; due_minor?: number | null }): number {
  return po.due_minor ?? outstandingOnOrder(po.total_minor, po.paid_minor);
}

/** Totals for a list of orders, cancelled ones left out of both Total and Paid (the PDF footer added cancelled
 *  orders' payments to Paid but not their value to Total, so Paid could exceed Total). Money paid against a
 *  cancelled order is reported on its own. */
export function poListTotals(rows: { status: string; total_minor: number; paid_minor: number; due_minor?: number | null }[]): { count: number; cancelled: number; total_minor: number; paid_minor: number; due_minor: number; cancelled_paid_minor: number } {
  const live = rows.filter((r) => r.status !== "cancelled");
  const cancelled = rows.filter((r) => r.status === "cancelled");
  const total_minor = live.reduce((a, r) => a + r.total_minor, 0);
  const paid_minor = live.reduce((a, r) => a + r.paid_minor, 0);
  return { count: rows.length, cancelled: cancelled.length, total_minor, paid_minor, due_minor: live.reduce((a, r) => a + orderDue(r), 0), cancelled_paid_minor: cancelled.reduce((a, r) => a + r.paid_minor, 0) };
}

/** The PDF footer lines for poListTotals. */
export function poListFooter(t: ReturnType<typeof poListTotals>): string[] {
  return [
    `${t.count} orders${t.cancelled ? ` (${t.cancelled} cancelled, left out of the totals)` : ""}`,
    `Total ${formatMoney(t.total_minor)} · Paid ${formatMoney(t.paid_minor)} · Still to pay ${formatMoney(t.due_minor)}`,
    ...(t.cancelled_paid_minor ? [`Paid against cancelled orders: ${formatMoney(t.cancelled_paid_minor)}`] : []),
  ];
}

// ---- Price history verdicts ----
export function verdictVariant(verdict: PriceVerdict | string | null | undefined): BadgeVariant {
  switch (verdict) {
    case "ok": return "neutral";
    case "wrong_unit": return "danger";
    case "below": case "above": case "no_cost": return "warning";
    default: return "neutral";
  }
}

// ---- Ledger line type badges ----
export function ledgerTypeVariant(type: SupplierLedgerType | string | null | undefined): BadgeVariant {
  switch (type) {
    case "Purchase": return "warning";
    case "Payment": return "success";
    case "Return": return "info";
    case "Adjustment": return "accent";
    case "Opening": return "neutral";
    default: return "neutral";
  }
}

// ---- Permissions and allowed actions ----
/** SPEC codes with the legacy EasAlpha code that implies each (see the API's Permission catalogue). */
export const PO_PERMS = {
  view: ["PURCHASE_ORDERS", "purchasing.manage", "stock.view"],
  create: ["PO_CREATE", "purchasing.manage"],
  edit: ["PO_EDIT", "purchasing.manage"],
  delete: ["PO_DELETE", "purchasing.manage"],
  receive: ["PO_RECEIVE", "purchasing.manage"],
  return: ["PO_RETURN", "purchasing.manage"],
  pay: ["PO_PAYMENT", "purchasing.manage"],
  addItem: ["PO_ADD_ITEM", "stock.actions"],
  addSupplier: ["PO_ADD_SUPPLIER", "SUPPLIERS", "suppliers.manage"],
} as const;
export const SUPPLIER_PERMS = {
  manage: ["SUPPLIERS", "suppliers.manage"],
  ledger: ["SUPPLIER_LEDGER", "suppliers.manage"],
  recordPayment: ["SUPPLIER_RECORD_PAYMENT", "suppliers.manage"],
} as const;

export type Can = (...codes: string[]) => boolean;
export interface PoActions { send: boolean; receive: boolean; cancel: boolean; edit: boolean; delete: boolean; pay: boolean }

/** Which buttons a purchase order shows, from its status and the user's permissions (mirrors the API's rules).
 *  dueMinor is what the order still owes (orderDue): with nothing due there is nothing to pay. 29 Dec 2026 review: an
 *  order received and then returned in full on a credit note owes Rs 0 with nothing paid, which the API calls
 *  Unpaid, so the page offered "Pay Rs 0". A caller that does not pass the amount gets the button as before. */
export function poActions(status: PurchaseOrderStatus | string, can: Can, paymentStatus?: PoPaymentStatus | null, dueMinor?: number | null): PoActions {
  const draft = status === "draft";
  const open = status === "sent" || status === "partial";
  const payable = (open || status === "received") && paymentStatus !== "paid" && (dueMinor == null || dueMinor > 0);
  return {
    send: draft && can(...PO_PERMS.edit),
    edit: draft && can(...PO_PERMS.edit),
    delete: draft && can(...PO_PERMS.delete),
    cancel: (draft || status === "sent") && can(...PO_PERMS.edit),
    receive: (draft || open) && can(...PO_PERMS.receive),
    pay: payable && can(...PO_PERMS.pay),
  };
}

/** Close ends a partly received order whose rest will not come: what was received stays and is owed, the rest no
 *  longer counts as on order (29 Dec 2026 review: such an order could be neither cancelled nor finished). The API
 *  asks for the right to edit orders, as it does for cancel. */
export function canCloseOrder(status: PurchaseOrderStatus | string, can: Can): boolean {
  return status === "partial" && can(...PO_PERMS.edit);
}

// ---- Manual ledger adjustments ----
export type AdjustmentDirection = "owe_more" | "owe_less";
/** The API takes a signed amount: positive = we owe the supplier more. */
export function adjustmentAmount(direction: AdjustmentDirection, amountMinor: number): number {
  const abs = Math.abs(Math.round(amountMinor));
  return direction === "owe_less" ? -abs : abs;
}

// ---- CSV ----
// One rule for every file the browser builds (lib/csv.ts): quoting, and the apostrophe in front of text a spreadsheet
// would run as a formula. 29 Dec 2026 review: this copy quoted but had no formula guard.
export function csvCell(v: unknown): string {
  return guardedCsvCell(v);
}
export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}
/** Same columns the import accepts (name, contact, phone, email, address, terms, opening_balance) plus the read-only figures. */
export function suppliersCsv(rows: SupplierRow[]): string {
  return toCsv(
    ["name", "contact", "phone", "email", "address", "terms", "opening_balance", "balance", "direction", "items", "purchases"],
    rows.map((s) => [s.name, s.contact_name, s.phone, s.email, s.address, s.payment_terms_days, s.opening_balance_minor / 100, s.balance_minor / 100, balanceLabel(s.balance_label, s.balance_minor).text, s.items_count, s.purchases_count]),
  );
}
export function downloadText(filename: string, text: string, mime = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ---- Formatting ----
/** A receipt line's quantity in the item's own base unit: 2 dz of buns is "24 pcs", 5 kg of an item counted in kg is
 *  "5 kg". The API names the unit (base_unit_code). 29 Dec 2026 review: the page guessed it from the unit the line was
 *  written in, so those two read "24 dz" and "5 g". The guess stays only for a line without the code. */
export function lineBaseQty(l: { base_quantity: string; unit_code: string; base_unit_code?: string | null }): string {
  return formatBaseQty(l.base_quantity, l.base_unit_code ?? (l.unit_code === "kg" ? "g" : l.unit_code === "l" ? "ml" : l.unit_code));
}
/** "Rs 520 / kg" from a minor-unit cost per base unit. */
export function moneyPerUnit(minorPerBase: string | number | null | undefined, unitCode: string | null | undefined): string {
  const n = Number(minorPerBase ?? 0);
  if (!n) return "-";
  return `${formatUnitPrice(n)} / ${unitCode ?? "unit"}`;
}
export function signedPercent(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "-";
  return `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
}
export const AGING_BUCKETS: { key: "current" | "31_60" | "61_90" | "over_90"; label: string }[] = [
  { key: "current", label: "Current (0-30 days)" }, { key: "31_60", label: "31-60 days" }, { key: "61_90", label: "61-90 days" }, { key: "over_90", label: "Over 90 days" },
];

/** ARFAPOS Purchase Price History sort: needs a look keeps the API order (flagged first, then by spend). */
export function sortPriceRows(rows: PriceHistoryRow[], sort: PriceHistorySort): PriceHistoryRow[] {
  const out = [...rows];
  switch (sort) {
    case "name": return out.sort((a, b) => a.item.name.localeCompare(b.item.name));
    case "spent": return out.sort((a, b) => b.spent_minor - a.spent_minor);
    case "difference": return out.sort((a, b) => Math.abs(b.difference_percent ?? 0) - Math.abs(a.difference_percent ?? 0));
    default: return out;
  }
}
