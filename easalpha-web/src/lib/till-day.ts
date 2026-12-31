// The Daily sales popup (EASALPHA_POS_SPEC 1.7; Part 2, 2.3 and 2.4): each tab as sections of rows. The screen, the
// slip, the PDF and the WhatsApp message are all made from these, so no two of them can differ.
import { formatDate, formatDateTime, formatTime, isoDay } from "./dates";
import { formatMoney, formatQty } from "./money";
import { ORDER_TYPE_LABELS } from "./pos-rules";
import type { PrintLine } from "./print";
import type { OrderType } from "./types";

interface Counted { orders: number; amount_minor: number }
export interface TillDay {
  day: string; live: boolean; starts_at: string; ends_at: string;
  sales: { total_minor: number; orders: number; subtotal_minor: number; discount_minor: number; charges_minor: number; refunds_minor: number };
  collected: { total_minor: number; orders_minor: number; accounts_minor: number; methods: { name: string; count: number; amount_minor: number }[] };
  khata: Counted; open: Counted; cancelled: Counted;
  order_sales: { total_minor: number; methods: ({ name: string; kind: string } & Counted)[]; charged_minor: number; khata: Counted; unpaid: Counted; over_minor: number };
  items: { name: string; deal: boolean; category: string | null; quantity: number; unit: string; amount_minor: number; orders: number }[];
  order_types: ({ order_type: string } & Counted)[];
  cash: null | {
    sales: number; customers: number; expenses: number; suppliers: number; other: number; change_minor: number; opening_minor: number; closing_minor: number;
    accounts: { id: string; name: string; kind: string; change_minor: number; balance_minor: number }[];
  };
  day_book: null | { in_minor: number; out_minor: number; count: number; rows: { id: string; at: string; kind: string; account: string; description: string | null; amount_minor: number }[] };
}

export type DayTab = "summary" | "orders" | "items" | "cash" | "book" | "report";
export interface DayLine { label: string; value: string; sub?: string; bold?: boolean; tone?: "minus" | "plus" }
export interface DaySection { title: string; rows: DayLine[]; note?: string }

export const DAY_TAB_LABELS: Record<DayTab, string> = { summary: "Summary", orders: "Order sales", items: "Detailed report", cash: "Cash", book: "Day book", report: "My report" };

/** The day `n` days from a YYYY-MM-DD day. */
export function shiftDay(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return isoDay(new Date(y, m - 1, d + n));
}

export const signedMoney = (v: number, currency?: string) => (v < 0 ? `-${formatMoney(-v, currency)}` : formatMoney(v, currency));
const orders = (n: number) => `${n} ${n === 1 ? "order" : "orders"}`;
const share = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "0%");

/** "30 Dec 2026, 6:01 am - now", or to the end of a finished day. */
export function dayWindow(d: TillDay): string {
  return `${formatDateTime(d.starts_at)} - ${d.live ? "now" : formatDateTime(d.ends_at)}`;
}

export function dayCards(d: TillDay, currency?: string): { label: string; value: string; sub: string }[] {
  const m = (v: number) => signedMoney(v, currency);
  return [
    { label: "Total sales", value: m(d.sales.total_minor), sub: `${orders(d.sales.orders)} completed` },
    { label: "Collected", value: m(d.collected.total_minor), sub: `${m(d.collected.accounts_minor)} of it on accounts` },
    { label: "Khata", value: m(d.khata.amount_minor), sub: orders(d.khata.orders) },
    { label: "Unpaid", value: m(d.open.amount_minor), sub: orders(d.open.orders) },
  ];
}

export function daySections(d: TillDay, tab: DayTab, currency?: string): DaySection[] {
  const m = (v: number) => signedMoney(v, currency);
  const minus = (v: number): Pick<DayLine, "value" | "tone"> => ({ value: m(-Math.abs(v)), tone: v ? "minus" : undefined });
  const signed = (v: number): Pick<DayLine, "value" | "tone"> => ({ value: m(v), tone: v < 0 ? "minus" : v > 0 ? "plus" : undefined });
  const counted = (label: string, c: Counted, extra: Partial<DayLine> = {}): DayLine => ({ label, sub: orders(c.orders), value: m(c.amount_minor), ...extra });
  if (tab === "summary") {
    return [
      { title: "How total sales is made up", note: "Completed orders only. An open order counts once it is completed.", rows: [
        { label: "Items subtotal", value: m(d.sales.subtotal_minor) },
        { label: "Discounts", ...minus(d.sales.discount_minor) },
        ...(d.sales.charges_minor ? [{ label: "Delivery, service, tax and tips", value: m(d.sales.charges_minor) }] : []),
        ...(d.sales.refunds_minor ? [{ label: "Refunds", ...minus(d.sales.refunds_minor) }] : []),
        { label: "Total sales", value: m(d.sales.total_minor), bold: true },
      ] },
      { title: "Money collected", rows: [
        ...d.collected.methods.map((x) => ({ label: x.name, sub: `${x.count} ${x.count === 1 ? "payment" : "payments"}`, value: m(x.amount_minor) })),
        { label: "Customers paid on their accounts", value: m(d.collected.accounts_minor) },
        { label: "Collected", value: m(d.collected.total_minor), bold: true },
      ] },
      { title: "Not in total sales", rows: [counted("Open or unpaid orders", d.open), counted("Cancelled", d.cancelled)] },
    ];
  }
  if (tab === "orders") {
    const s = d.order_sales;
    return [
      { title: "Money by payment method", rows: [
        ...s.methods.map((x) => ({ label: x.name, sub: `${orders(x.orders)} · ${share(x.amount_minor, s.total_minor)}`, value: m(x.amount_minor) })),
        { label: "Paid on orders", sub: share(s.charged_minor, s.total_minor), value: m(s.charged_minor), bold: true },
      ] },
      { title: "Sold, but no money in a till", rows: [counted("Customer accounts (khata)", s.khata), counted("Completed but not paid", s.unpaid), ...(s.over_minor ? [{ label: "Taken above the bill", ...minus(s.over_minor) }] : [])] },
      { title: "Bills before refunds", rows: [{ label: "Total of the three parts", value: m(s.total_minor), bold: true }] },
      { title: "Not counted as a sale", rows: [counted("Cancelled", d.cancelled)] },
    ];
  }
  if (tab === "items") return itemSections(d, m);
  if (tab === "cash") {
    const c = d.cash;
    return c ? [
      { title: "Money in and out", note: "Only money that reached an account: a company subsidy, for one, does not.", rows: [
        { label: "Sales received", ...signed(c.sales) }, { label: "Customer payments (khata)", ...signed(c.customers) }, { label: "Expenses", ...signed(c.expenses) },
        { label: "Suppliers paid", ...signed(c.suppliers) }, ...(c.other ? [{ label: "Other", ...signed(c.other) }] : []),
        { label: "Net for the day", value: m(c.change_minor), bold: true },
      ] },
      { title: "All accounts", rows: [{ label: "Opening balance", value: m(c.opening_minor) }, { label: "Change in the day", ...signed(c.change_minor) }, { label: "Closing balance", value: m(c.closing_minor), bold: true }] },
      { title: "Accounts", rows: c.accounts.map((a) => ({ label: a.name, sub: `${a.change_minor > 0 ? "+" : ""}${m(a.change_minor)} in the day`, value: m(a.balance_minor) })) },
    ] : [];
  }
  if (tab === "book") {
    const b = d.day_book;
    return b ? [
      { title: "Totals", rows: [{ label: "Money in", ...signed(b.in_minor) }, { label: "Money out", ...minus(b.out_minor) }, { label: "Net", value: m(b.in_minor - b.out_minor), bold: true }] },
      { title: "Entries", note: b.count > b.rows.length ? `The latest ${b.rows.length} of ${b.count} entries.` : undefined,
        rows: b.rows.map((r) => ({ label: r.description || r.kind.replace(/_/g, " ").replace(/^\w/, (x) => x.toUpperCase()), sub: `${formatTime(r.at)} · ${r.account}`, ...signed(r.amount_minor) })) },
    ] : [];
  }
  const sum = (deal: boolean) => d.items.filter((i) => i.deal === deal).reduce((t, i) => t + i.amount_minor, 0);
  return [
    { title: "At a glance", rows: [{ label: "Deals", value: m(sum(true)) }, { label: "Others", value: m(sum(false)) }, { label: "Total sales", sub: orders(d.sales.orders), value: m(d.sales.total_minor), bold: true }] },
    ...itemSections(d, m),
    { title: "Discounts and cancelled", rows: [{ label: "Discounts", ...minus(d.sales.discount_minor) }, counted("Cancelled", d.cancelled)] },
    { title: "Collected by", rows: [...d.collected.methods.map((x) => ({ label: x.name, value: m(x.amount_minor) })), { label: "Customer accounts", value: m(d.collected.accounts_minor) }, { label: "Collected", value: m(d.collected.total_minor), bold: true }] },
    { title: "Order types", rows: d.order_types.map((t) => counted(ORDER_TYPE_LABELS[t.order_type as OrderType] ?? t.order_type, t)) },
    ...(d.cash ? [{ ...daySections(d, "cash", currency)[0], title: "Money today" }] : []),
  ].filter((s) => s.rows.length);
}

/** Deals first, then every other item under its category with the category's total. */
function itemSections(d: TillDay, m: (v: number) => string): DaySection[] {
  const groups = new Map<string, TillDay["items"]>();
  for (const i of d.items) {
    const key = i.deal ? "Deals" : i.category ?? "Uncategorized";
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  const rank = (k: string) => (k === "Deals" ? 0 : k === "Uncategorized" ? 2 : 1);
  return [...groups].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b)).map(([title, items]) => ({
    title, rows: [...items.map((i) => ({ label: `${formatQty(i.quantity)} × ${i.name}`, value: m(i.amount_minor) })), { label: "Subtotal", value: m(items.reduce((t, i) => t + i.amount_minor, 0)), bold: true }],
  }));
}

export interface DayWho { business?: string; branch?: string; user?: string }
const MAX_TEXT_ROWS = 40;
/** The WhatsApp message. A long item list is cut (the link that opens WhatsApp cannot carry hundreds of rows). */
export function dayMessage(d: TillDay, tab: DayTab, who: DayWho, currency?: string): string {
  const out = [`*${who.business ?? "Daily sales"}*`, `${tab === "report" ? "Daily report" : DAY_TAB_LABELS[tab]}, ${formatDate(d.day)}`, dayWindow(d)];
  for (const s of daySections(d, tab, currency)) {
    out.push("", `*${s.title}*`);
    const over = s.rows.length - MAX_TEXT_ROWS;
    const rows = over > 1 ? [...s.rows.slice(0, MAX_TEXT_ROWS - 1), { label: `and ${over} more`, value: "" }, s.rows[s.rows.length - 1]] : s.rows;
    for (const r of rows) out.push(r.value ? `${r.label}${r.sub ? ` (${r.sub})` : ""}: ${r.bold ? `*${r.value}*` : r.value}` : r.label);
  }
  out.push("", `Sent by ${who.user ?? "the till"} from EasAlpha`);
  return out.join("\n");
}

/** The slip, on the till's own paper width. */
export function dayPrintLines(d: TillDay, tab: DayTab, who: DayWho, width: number, row: (l: string, r: string, w: number, bold?: boolean) => PrintLine[], currency?: string): PrintLine[] {
  const centre = (text: string, extra = {}): PrintLine => ({ text, align: "center", ...extra });
  return [
    ...(who.business ? [centre(who.business, { bold: true })] : []), ...(who.branch ? [centre(who.branch)] : []),
    centre(tab === "report" ? "DAILY REPORT" : DAY_TAB_LABELS[tab].toUpperCase(), { bold: true, size: 2 }), centre(formatDate(d.day)), centre(d.live ? `As at ${formatTime(new Date())}` : "Full day"),
    ...daySections(d, tab, currency).flatMap((s): PrintLine[] => [{ divider: true }, { text: s.title, bold: true }, ...s.rows.flatMap((r) => row(r.label, r.value, width, r.bold))]),
    { feed: 3 }, { cut: true },
  ];
}
