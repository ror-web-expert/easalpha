// Printing bridge for the till (SPEC "Kitchen display, printing and devices").
// Printers live on the desktop POS. The desktop app exposes window.easalphaDesktop; a browser or tablet till prints through the
// desktop's print server (its IP is the "pos.print_server.ip" setting); with neither, the same lines go to the browser's print
// dialog as fixed-width text in a private frame (printInBrowser). The browser cannot cut the paper or open the drawer.
import { dayRows } from "./till-tools";
import QRCode from "qrcode";
import type { MyTill, BusinessSettings, Ledger, Receipt, ZReport } from "@/lib/types";
import { toast } from "@/store/toast";
import { formatMoney } from "@/lib/money";
import { formatDate, formatDateTime, formatTime } from "@/lib/dates";
import { titleCase } from "@/lib/utils";
import { settingValue } from "@/lib/pricing";
import { formatQty } from "@/components/pos/receipt";
import { billRows } from "./bill";
import { accountBalanceText, itemCount, khataAccountLines, modifierNote, paymentLineLabel, paymentMethodLabel, phoneLine, receiptRegistrationLines, receiptTitle, registrationLines, savingsLine, taxInvoiceBlock, taxRowLabel, unitPriceNote } from "./receipt-format";
import { zCashRows, zHeaderRows, zSalesRows, zMethodRows } from "./z-report-rows";
import { loadSymbol, type CodeSymbol } from "@/components/admin/barcode-labels";

export type PrintLine =
  | { text: string; align?: "left" | "center" | "right"; bold?: boolean; size?: 1 | 2 }
  | { qr: string }
  /** Code 128 of the value with the value printed under it. `bars` ("1" a bar module, "0" a space) is filled in by
   *  withBarcodeBars for the paths that draw the bars themselves (the browser, the desktop's system driver). */
  | { barcode: string; bars?: string }
  | { feed: number }
  | { divider: true }
  | { cut: true }
  | { drawer: true };

export type PrintJob = { role: "receipt" | "kitchen" | "report"; printerId?: string; lines: PrintLine[]; copies?: number };

export type DesktopPrinter = { id: string; name: string; kind: "network" | "usb" | "system"; width: 58 | 80; role?: "receipt" | "kitchen" };

/** What the desktop POS app injects on window. The desktop build implements this; the web till only consumes it. */
export interface EasAlphaDesktop {
  version: string;
  listPrinters(): Promise<DesktopPrinter[]>;
  print(job: PrintJob): Promise<{ ok: boolean; error?: string }>;
  openPrinterSettings(): void;
  printServer(): Promise<{ host: string; port: number; running: boolean }>;
  // A copy on the computer's disk of what the till has not sent yet and of each closed shift (lib/till-backup.ts).
  // Desktop app 0.7.0 and later; an older app has none of these.
  backupPut?(rec: unknown): Promise<boolean>;
  backupDone?(ids: { id: string; v?: number }[]): Promise<boolean>;
  backupPending?(businessId: string): Promise<unknown[]>;
  backupSaveShift?(doc: unknown): Promise<{ ok: boolean; file?: string; error?: string }>;
  backupInfo?(): Promise<{ dir: string; files: number; pending: number; keepDays: number; bytes: number }>;
  openBackupFolder?(): void;
  // The window's title and the "Update now?" question after a shift (lib/desktop-shell.ts). Desktop app 0.7.0 and later.
  setBusinessName?(name: string): void;
  shiftClosed?(): Promise<boolean>;
}

declare global {
  interface Window { easalphaDesktop?: EasAlphaDesktop }
}

export type PrintVia = "desktop" | "server" | "browser";
/** hint: set when the job went through the browser's print dialog, which cannot cut the paper (shown once per session). */
export interface PrintResult {
  ok: boolean; via: PrintVia; error?: string; hint?: string;
  /** The print server's HTTP status when it answered: 401 token, 422 its printer failed. None when it did not answer. */
  status?: number;
}

export const BROWSER_PRINT_HINT = "The browser's print dialog cannot cut the paper or open the drawer. For automatic cutting install the EasAlpha desktop app on this computer, or point this till at a print server under Settings, Printers.";

/** The desktop print server listens on 9977. The setting's default (9100) is a raw printer port, so it means "use the server's default". */
export const PRINT_SERVER_PORT = 9977;

export function desktopApp(): EasAlphaDesktop | undefined {
  return typeof window === "undefined" ? undefined : window.easalphaDesktop;
}

export function isDesktop(): boolean {
  return typeof desktopApp()?.print === "function";
}

/** The print server this device prints through, from the till settings; null when none is configured. */
export function printServer(settings: BusinessSettings | undefined | null): { ip: string; port: number; token?: string } | null {
  const ip = String(settingValue<string | null>(settings, "pos.print_server.ip", null) ?? "").trim();
  if (!ip) return null;
  const raw = Number(settingValue<number | string>(settings, "pos.print_server.port", PRINT_SERVER_PORT));
  const port = !Number.isFinite(raw) || raw <= 0 || raw === 9100 ? PRINT_SERVER_PORT : raw;
  const token = String(settingValue<string | null>(settings, "pos.print_server.token", null) ?? "").trim();
  return token ? { ip, port, token } : { ip, port };
}

/** Headers for a request to the print server: the install's token when the owner has entered it. */
export function printServerHeaders(settings: BusinessSettings | undefined | null): Record<string, string> {
  const token = printServer(settings)?.token;
  return { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

export function printServerUrl(settings: BusinessSettings | undefined | null): string | null {
  const ps = printServer(settings);
  return ps ? `http://${ps.ip}:${ps.port}/print` : null;
}

/** True when a job goes to a real printer (desktop app or print server) rather than the browser print dialog. */
export function hasPrinter(settings: BusinessSettings | undefined | null): boolean {
  return isDesktop() || !!printServer(settings);
}

/** ready: jobs have somewhere to go. problem: they do not, with the reason. browser: the browser's own print window. */
export interface PrinterCheck { state: "ready" | "problem" | "browser"; name: string; connection: string; error?: string }

/**
 * What the dashboard's printer icon shows. The desktop app says which printers are added and the print server whether it
 * answers; neither can tell that a printer is switched off or out of paper before a job is sent, so a test slip does.
 */
export async function checkPrinter(settings: BusinessSettings | undefined | null): Promise<PrinterCheck> {
  const desktop = desktopApp();
  if (typeof desktop?.listPrinters === "function") {
    try {
      const all = await desktop.listPrinters();
      const p = all.find((x) => x.role === "receipt") ?? all[0];
      if (!p) return { state: "problem", name: "No printer added", connection: "EasAlpha desktop app", error: "Open printer setup and add your receipt printer." };
      return { state: "ready", name: p.name, connection: `${{ network: "Network", usb: "USB", system: "Windows printer" }[p.kind] ?? p.kind} · ${p.width} mm paper` };
    } catch (e) { return { state: "problem", name: "Printer", connection: "EasAlpha desktop app", error: errText(e) }; }
  }
  const ps = printServer(settings);
  if (!ps) return { state: "browser", name: "Browser print window", connection: "No printer is connected to this till" };
  const at = { name: "Print server", connection: `${ps.ip}:${ps.port}` };
  try {
    const res = await fetch(`http://${ps.ip}:${ps.port}/health`, { signal: AbortSignal.timeout(5000) });
    return res.ok ? { state: "ready", ...at } : { state: "problem", ...at, error: `The print server replied ${res.status}.` };
  } catch { return { state: "problem", ...at, error: "The print server does not answer. Check that its computer is on and the EasAlpha app is open there." }; }
}

/** Characters per line for the thermal paper width. */
export function paperWidth(paper: string | number | null | undefined): number {
  return String(paper ?? "80") === "58" ? 32 : 48;
}

/** SPEC "Receipt branding": logo, footer QR, both phone numbers and paper width come from the settings store. */
export function receiptSettings(settings: BusinessSettings | undefined | null, receipt?: Pick<Receipt, "paper"> | null) {
  const legacy = (settings?.receipt ?? {}) as { paper?: string; show_logo?: boolean };
  return {
    paper: String(settingValue<string | number>(settings, "pos.receipt.paper", receipt?.paper ?? legacy.paper ?? "80")),
    showLogo: settingValue<boolean>(settings, "pos.receipt.show_logo", legacy.show_logo ?? true) !== false,
    footerQrUrl: String(settingValue<string | null>(settings, "pos.receipt.footer_qr_url", null) ?? "").trim() || null,
    secondaryPhone: String(settingValue<string | null>(settings, "store.secondary_phone", null) ?? "").trim() || null,
    /** A Code 128 of the receipt number, so a scan at the till finds the order (on by default). */
    barcode: settingValue<boolean>(settings, "pos.receipt.barcode", true) !== false,
    /** Return or exchange policy printed above the footer. */
    policy: String(settingValue<string | null>(settings, "pos.receipt.policy", null) ?? "").trim() || null,
    /** The business email in the store block, and the cashier's name under the date: both off unless the owner wants them (8 Dec 2026). */
    showEmail: settingValue<boolean>(settings, "pos.receipt.show_email", false) === true,
    showCashier: settingValue<boolean>(settings, "pos.receipt.show_cashier", false) === true,
    showName: settingValue<boolean>(settings, "pos.receipt.print_business_name", true) !== false,
    showFooter: settingValue<boolean>(settings, "pos.receipt.show_footer", true) !== false,
    hashtags: String(settingValue<string | null>(settings, "pos.receipt.hashtags", null) ?? "").trim() || null,
    poweredBy: settingValue<boolean>(settings, "pos.receipt.show_powered_by", true) !== false,
  };
}

// ---- Text layout helpers ----
function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of String(text ?? "").split(/\r?\n/)) {
    let cur = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (!cur) { cur = word; continue; }
      if (cur.length + 1 + word.length <= width) cur += ` ${word}`;
      else { out.push(cur); cur = word; }
    }
    out.push(cur);
  }
  return out.map((l) => (l.length > width ? l.slice(0, width) : l));
}

/** "left ......... right" padded to the width; a long left part goes on its own line(s) first. */
export function row(leftIn: string, rightIn: string, width: number, bold = false): PrintLine[] {
  // Numbers reach here too (a payment number from the API): text them first, so padStart never meets a number.
  const left = String(leftIn ?? ""), right = String(rightIn ?? "");
  const fit = width - right.length - 1;
  if (left.length <= fit) return [{ text: left + " ".repeat(Math.max(1, width - left.length - right.length)) + right, bold }];
  return [...wrap(left, width).map((text) => ({ text, bold })), { text: right.padStart(width), bold }];
}

const text = (t: string, extra: Partial<Extract<PrintLine, { text: string }>> = {}): PrintLine => ({ text: t, ...extra });
const center = (t: string, extra: Partial<Extract<PrintLine, { text: string }>> = {}): PrintLine => ({ text: t, align: "center", ...extra });

/** The store block at the top of every printout: name, legal name, branch, address, phones, email, the tax registrations
 *  given (none on a receipt without tax) and the header. */
function storeBlock(r: Pick<Receipt, "business" | "branch"> & { header?: string | null }, width: number, secondaryPhone: string | null, registrations: string[], showEmail = false, showName = true): PrintLine[] {
  const lines: PrintLine[] = [];
  const centred = (t: string | null | undefined, extra: Partial<Extract<PrintLine, { text: string }>> = {}) => { if (t) lines.push(...wrap(t, width).map((x) => center(x, extra))); };
  if (showName) lines.push(center(r.business?.name ?? "", { bold: true, size: 2 }));
  if (showName && r.business?.legal_name && r.business.legal_name !== r.business.name) centred(r.business.legal_name);
  if (r.branch?.name) centred(r.branch.name);
  if (r.branch?.address) centred(`${r.branch.address}${r.branch.city ? `, ${r.branch.city}` : ""}`);
  centred(phoneLine(r.branch?.phone ?? r.business?.phone ?? null, secondaryPhone));
  if (showEmail && r.business?.email) centred(r.business.email);
  for (const reg of registrations) centred(reg);
  centred(r.header);
  return lines;
}

// ---- Order slip (Simple mode phase 3, docs/FLOWS.md/07-slips.html) ----
export interface SlipItem {
  quantity: number; name: string; notes?: string | null; modifiers: { name: string; price_minor?: number | null }[];
  /** What this line replaces that the kitchen has on paper ("1 Pizza (Small)"): a size or extras changed after it was sent. */
  instead?: string[];
}
export interface SlipOrder { label?: string | null; order_type: string; table_code?: string | null; waiter_name?: string | null; cashier_name?: string | null; guest_name?: string | null; customer_name?: string | null }

/** "#126" between dashed rules with the order type under it, as every slip in docs/FLOWS.md/07-slips.html carries. */
function slipTop(businessName: string | null | undefined, title: string, o: Pick<SlipOrder, "label" | "order_type">): PrintLine[] {
  const lines: PrintLine[] = [];
  if (businessName) lines.push(center(businessName.toUpperCase(), { bold: true }));
  lines.push(center(title, { bold: true }));
  lines.push({ divider: true });
  if (o.label) lines.push(center(o.label, { bold: true, size: 2 }));
  lines.push(center(o.order_type.replace(/_/g, "-").toUpperCase(), { bold: true }));
  lines.push({ divider: true });
  return lines;
}

/** Date, Time and who is on the order: the facts block under the token on every slip. */
function slipFacts(o: SlipOrder, width: number, withCashier: boolean): PrintLine[] {
  const now = new Date();
  const lines: PrintLine[] = [];
  lines.push(...row("Date", formatDate(now.toISOString()), width));
  lines.push(...row("Time", formatTime(now.toISOString()), width));
  if (o.table_code) lines.push(...row("Table", o.table_code, width));
  if (o.waiter_name) lines.push(...row("Waiter", o.waiter_name, width));
  if (o.customer_name || o.guest_name) lines.push(...row(o.customer_name ? "Customer" : "Guest", o.customer_name ?? o.guest_name ?? "", width));
  if (withCashier && o.cashier_name) lines.push(...row("Cashier", o.cashier_name, width));
  return lines;
}

/**
 * The slip the waiter or kitchen works from (docs/FLOWS.md/07-slips.html, slips 1 and 2): token number big,
 * the order facts, then only quantities and items with their notes - no prices - and an item count. An add-on slip
 * carries the same token and only the items added, marked ADD-ON SLIP, with how many the order now has. Printed by
 * itself on every placed order (setting kitchen_ticket_print).
 */
export function orderSlipLines(o: SlipOrder, items: SlipItem[], opts: { settings?: BusinessSettings | null; businessName?: string | null; addon?: boolean; totalItems?: number; /** A per-station slip (canteen speed work, 22 Dec 2026): the station's name under the token. */ station?: string | null; /** The slip's own title ("TOKEN" for the cashier's copy). */ title?: string } = {}): PrintLine[] {
  const width = paperWidth(receiptSettings(opts.settings).paper);
  const lines: PrintLine[] = [];
  lines.push(...slipTop(opts.businessName, opts.title ?? (opts.addon ? "ADD-ON SLIP" : "ORDER SLIP"), o));
  if (opts.station) lines.push(center(`Station: ${opts.station}`, { bold: true }));
  lines.push(...slipFacts(o, width, false));
  lines.push({ divider: true });
  lines.push(text("QTY  ITEM", { bold: true }));
  const indent = "     ";
  for (const it of items) {
    // wrap() joins words with single spaces, so the quantity column is glued on after wrapping the name alone.
    const prefix = `${formatQty(it.quantity).padStart(3)}  `;
    const name = wrap(it.name, width - prefix.length);
    lines.push(text(prefix + name[0], { bold: true }), ...name.slice(1).map((t) => text(indent + t, { bold: true })));
    for (const mo of it.modifiers ?? []) lines.push(...wrap(`+ ${mo.name}`, width - indent.length).map((t) => text(indent + t)));
    if (it.notes) lines.push(...wrap(`* ${it.notes}`, width - indent.length).map((t) => text(indent + t)));
    // Make this one instead of the old one, not as well (review of 22 Dec 2026).
    for (const was of it.instead ?? []) lines.push(...wrap(`Instead of: ${was}`, width - indent.length).map((t) => text(indent + t, { bold: true })));
  }
  lines.push({ divider: true });
  const count = items.reduce((s2, it) => s2 + it.quantity, 0);
  const changed = items.reduce((s2, it) => s2 + (it.instead?.length ? it.quantity : 0), 0);
  const added = count - changed;
  const addon = [added > 0 ? `Added: ${formatQty(added)}.` : null, changed > 0 ? `Changed: ${formatQty(changed)}.` : null, `Order now has ${formatQty(opts.totalItems ?? count)} items.`].filter(Boolean).join(" ");
  lines.push(text(opts.addon ? addon : `Items: ${formatQty(count)}`, { bold: true }));
  lines.push({ feed: 1 }, { cut: true });
  return lines;
}

/**
 * The payment slip (docs/FLOWS.md/07-slips.html, slip 3): prints when the order is paid and completed.
 * Every item with its amount, add-ons included, the TOTAL, what it was paid by, cash received and change, then PAID.
 */
export function paymentSlipLines(r: Receipt, opts: { settings?: BusinessSettings | null } = {}): PrintLine[] {
  const width = paperWidth(receiptSettings(opts.settings, r).paper);
  const c = r.business?.currency ?? "PKR";
  const m = (v: number | null | undefined) => formatMoney(v, c);
  const lines: PrintLine[] = [];
  lines.push(...slipTop(r.business?.name, "PAYMENT SLIP", { label: r.order.label, order_type: r.order.order_type }));
  const when = r.order.paid_at ?? r.printed_at;
  lines.push(...row("Date", formatDate(when), width));
  lines.push(...row("Time", formatTime(when), width));
  if (r.order.table) lines.push(...row("Table", r.order.table, width));
  if (r.order.waiter) lines.push(...row("Waiter", r.order.waiter, width));
  if (r.order.cashier) lines.push(...row("Cashier", r.order.cashier, width));
  lines.push({ divider: true });
  lines.push(...row("QTY  ITEM", "AMOUNT", width, true));
  for (const l of r.lines) {
    const prefix = `${formatQty(Number(l.quantity)).padStart(3)}  `;
    const name = wrap(l.name, width - prefix.length);
    lines.push(...row(prefix + name[0], name.length === 1 ? m(l.line_total_minor) : "", width));
    lines.push(...name.slice(1).map((t, i2) => row("     " + t, i2 === name.length - 2 ? m(l.line_total_minor) : "", width)).flat());
  }
  lines.push({ divider: true });
  lines.push(...row("Items", formatQty(r.lines.reduce((s2, l) => s2 + Number(l.quantity), 0)), width));
  lines.push(...row("TOTAL", m(r.totals.total_minor), Math.floor(width / 2), true).map((x) => ({ ...x, size: 2 as const })));
  for (const p of r.payments) {
    lines.push(...row("Paid by", paymentLineLabel(p), width));
    if (p.tendered_minor != null && p.tendered_minor !== p.amount_minor) lines.push(...row("Cash received", m(p.tendered_minor), width));
    if (p.change_minor) lines.push(...row("Change", m(p.change_minor), width));
  }
  if (r.totals.due_minor > 0) lines.push(...row("Still due", m(r.totals.due_minor), width, true));
  lines.push(center(r.totals.due_minor > 0 ? "PART PAID" : "PAID", { bold: true }));
  lines.push(center("Thank you"));
  lines.push({ feed: 1 }, { cut: true });
  return lines;
}

// ---- Receipt ----
/**
 * The receipt as receipt printers lay it out the world over (and as the on-screen ReceiptView shows it): store block,
 * title, the order facts in two columns, QTY / ITEM / AMOUNT lines, the bill block to a double-size TOTAL, payments
 * and change, then the tax invoice, a barcode of the receipt number, the policy and the footer.
 */
export function receiptLines(r: Receipt, opts: { settings?: BusinessSettings | null; width?: number } = {}): PrintLine[] {
  const rs = receiptSettings(opts.settings, r);
  const width = opts.width ?? paperWidth(rs.paper);
  const c = r.business?.currency ?? "PKR";
  const m = (v: number | null | undefined) => formatMoney(v, c);
  const lines: PrintLine[] = [];
  const centred = (t: string | null | undefined, extra: Partial<Extract<PrintLine, { text: string }>> = {}) => { if (t) lines.push(...wrap(t, width).map((x) => center(x, extra))); };
  if (r.duplicate) lines.push(center("DUPLICATE", { bold: true }));
  lines.push(...storeBlock(r, width, rs.secondaryPhone, receiptRegistrationLines(r), rs.showEmail, rs.showName), { divider: true });
  lines.push(center(receiptTitle(r), { bold: true }));
  lines.push({ divider: true });
  // The order facts: label left, value right
  if (r.receipt_number) lines.push(...row("Receipt", r.receipt_number, width, true));
  // A bill not paid yet has no receipt number: its number with the day says which day's #6 it is (30 Dec 2026).
  else if (r.day_number) lines.push(...row("Order no", r.day_number, width, true));
  lines.push(...row("Order", `${r.order?.label ?? ""}  ${titleCase(r.order?.order_type)}`.trim(), width));
  if (r.order?.table) lines.push(...row("Table", r.order.table, width));
  lines.push(...row("Date", formatDateTime(r.order?.paid_at ?? r.printed_at), width));
  if (r.order?.waiter) lines.push(...row("Waiter", r.order.waiter, width));
  if (rs.showCashier && r.order?.cashier) lines.push(...row("Cashier", r.order.cashier, width));
  if (r.order?.till) lines.push(...row("Till", r.order.till, width));
  if (r.order?.customer) lines.push(...row("Customer", `${r.order.customer.name}${r.order.customer.phone ? ` ${r.order.customer.phone}` : ""}`, width));
  else if (r.order?.guest_name) lines.push(...row("Guest", r.order.guest_name, width));
  lines.push({ divider: true });
  // Items: QTY (3 columns, right-aligned), ITEM, AMOUNT
  lines.push(...row("QTY  ITEM", "AMOUNT", width, true));
  lines.push({ divider: true });
  const indent = "     ";
  const note = (t: string) => lines.push(...wrap(t, width - indent.length).map((x) => text(`${indent}${x}`)));
  // Only the item rows carry an amount, so the AMOUNT column adds up to the Subtotal: a modifier's price is already in
  // its line, and a line discount is in the bill block below (QA T13: modifiers were counted twice).
  for (const l of r.lines ?? []) {
    lines.push(...row(`${formatQty(l.quantity).padStart(3)}  ${l.name}`, m(l.line_subtotal_minor ?? l.line_total_minor), width));
    const each = unitPriceNote(l, m);
    if (each) note(each);
    for (const mo of l.modifiers ?? []) note(modifierNote(mo, m));
    if (l.discount_minor) note(`Discount -${m(l.discount_minor)}`);
    if (l.notes) note(`"${l.notes}"`);
  }
  lines.push({ divider: true });
  // The bill block (lib/bill.ts): the lines above add up to the Subtotal, these rows add up to TOTAL.
  const t = r.totals;
  lines.push(...row("Items", itemCount(r.lines), width));
  if (t) for (const b of billRows({ ...t, is_staff_meal: r.order?.is_staff_meal }, c)) lines.push(...row(taxRowLabel(b.label, b.key, t.tax_lines, c), b.amount_minor < 0 ? `-${m(-b.amount_minor)}` : m(b.amount_minor), width));
  lines.push({ divider: true });
  lines.push(...row("TOTAL", m(t?.total_minor), Math.floor(width / 2), true).map((x) => ({ ...x, size: 2 as const })));
  if (r.order?.is_staff_meal) centred(`STAFF MEAL${r.order.staff_meal_reason ? ` - ${r.order.staff_meal_reason}` : ""}`, { bold: true });
  lines.push({ divider: true });
  // Payments
  for (const p of r.payments ?? []) {
    lines.push(...row(paymentLineLabel(p), m(p.amount_minor), width)); // "Khata · Ali Raza" on a split bill
    // Only a cash-kind method carries a tendered amount, whatever its code (Cash, cash on delivery).
    if (p.tendered_minor) lines.push(...row("  Cash tendered", m(p.tendered_minor), width), ...row("  Change", m(p.change_minor ?? 0), width, true));
    if (p.reference) lines.push(text(`  Ref ${p.reference}`));
  }
  if (t?.due_minor) lines.push(...row("BALANCE DUE", m(t.due_minor), width, true));
  else if (r.payments?.length) lines.push(center("PAID", { bold: true }));
  for (const rf of r.refunds ?? []) lines.push(...row(`Refund ${paymentMethodLabel(rf)}`, `-${m(rf.amount_minor)}`, width));
  centred(savingsLine(r));
  // A split bill lists each account it went on, with the share and the balance after it; one account prints the single row.
  const accounts = khataAccountLines(r.khata, r.order?.customer, m);
  if (accounts.length) {
    lines.push({ divider: true }, text("ON ACCOUNT", { bold: true }));
    for (const a of accounts) lines.push(...row(a.label, a.share, width), ...row("  Balance", a.balance, width));
  } else if (r.khata) lines.push(...row("Account balance", accountBalanceText(r.khata.balance_minor, m), width));
  // Tax invoice: only on a receipt that carries tax
  const fiscal = taxInvoiceBlock(r);
  if (fiscal.text || fiscal.qr) lines.push({ divider: true });
  centred(fiscal.text);
  if (fiscal.qr) lines.push({ qr: fiscal.qr });
  // The receipt number as a barcode: a scan at the till opens the order for a reprint, refund or reopen
  if (rs.barcode && r.receipt_number) lines.push({ divider: true }, { barcode: r.receipt_number });
  lines.push({ divider: true });
  centred(rs.policy);
  if (rs.showFooter) centred(r.footer, { bold: true });
  if (rs.showFooter) centred(rs.hashtags);
  if (rs.showFooter && rs.footerQrUrl) lines.push({ qr: rs.footerQrUrl }, center("Scan for our menu and reviews"));
  if (r.feedback_whatsapp) centred(`WhatsApp ${r.feedback_whatsapp}`);
  if (rs.poweredBy) lines.push(center("Powered by EasAlpha"));
  lines.push({ feed: 3 }, { cut: true });
  return lines;
}

// ---- Account payment receipt ----
/** Money received against a customer's account at the till (lib/customer-payments.ts builds it from the result and the stores). */
export interface AccountPaymentReceipt {
  business: Receipt["business"]; branch: Receipt["branch"]; header?: string | null;
  /** The server's payment number; null for a payment queued offline. */
  number: string | null;
  customer: { name: string; khata_no: string | null };
  amount_minor: number; method: string; reference: string | null;
  /** The account before and after, as the till knows them; null when it has no balance for this customer. */
  previous_balance_minor: number | null; new_balance_minor: number | null;
  received_at: string; cashier: string | null;
  /** Queued on the till: the receipt says so, since the account on the server has not moved yet. */
  offline?: boolean;
}

/**
 * The receipt for money received against an account (review, debit side, item 3): the store block, ACCOUNT PAYMENT,
 * who and when, the amount double-size, method and reference, the balance before and after, a thank you.
 */
export function paymentReceiptLines(p: AccountPaymentReceipt, opts: { settings?: BusinessSettings | null; width?: number } = {}): PrintLine[] {
  const rs = receiptSettings(opts.settings);
  const width = opts.width ?? paperWidth(rs.paper);
  const c = p.business?.currency ?? "PKR";
  const m = (v: number | null | undefined) => formatMoney(v, c);
  const balance = (v: number) => accountBalanceText(v, m);
  // Not a sale, so not a tax document: the registration prints only while the business charges tax.
  const lines: PrintLine[] = [...storeBlock(p, width, rs.secondaryPhone, registrationLines(p.branch?.tax_registration), rs.showEmail, rs.showName), { divider: true }, center("ACCOUNT PAYMENT", { bold: true }), { divider: true }];
  if (p.number != null && p.number !== "") lines.push(...row("Receipt", String(p.number), width, true));
  lines.push(...row("Date", formatDateTime(p.received_at), width));
  if (rs.showCashier && p.cashier) lines.push(...row("Cashier", p.cashier, width));
  lines.push(...row("Customer", p.customer.name, width));
  if (p.customer.khata_no) lines.push(...row("Khata no.", p.customer.khata_no, width));
  lines.push({ divider: true });
  lines.push(...row("RECEIVED", m(p.amount_minor), Math.floor(width / 2), true).map((x) => ({ ...x, size: 2 as const })));
  lines.push(...row("Method", p.method, width));
  if (p.reference) lines.push(...row("Reference", p.reference, width));
  lines.push({ divider: true });
  if (p.previous_balance_minor !== null) lines.push(...row("Balance before", balance(p.previous_balance_minor), width));
  if (p.new_balance_minor !== null) lines.push(...row("Balance now", balance(p.new_balance_minor), width, true));
  if (p.offline) lines.push(...wrap("Recorded on the till; it reaches the account when the till is back online.", width).map((t) => center(t)));
  lines.push({ divider: true }, center("Thank you", { bold: true }), ...(rs.poweredBy ? [center("Powered by EasAlpha")] : []), { feed: 3 }, { cut: true });
  return lines;
}

/** A customer's ledger for a period, on the receipt printer: brought forward, each entry with its running balance, the balance now. */
export function ledgerSlipLines(l: Ledger, opts: { settings?: BusinessSettings | null; business?: string; currency?: string } = {}): PrintLine[] {
  const width = paperWidth(receiptSettings(opts.settings).paper);
  const m = (v: number) => (v < 0 ? `-${formatMoney(-v, opts.currency)}` : formatMoney(v, opts.currency));
  return [
    ...(opts.business ? wrap(opts.business, width).map((x) => center(x, { bold: true })) : []), center("CUSTOMER LEDGER", { bold: true }),
    ...(l.from && l.to ? [center(`${formatDate(l.from)} to ${formatDate(l.to)}`)] : []), { divider: true },
    ...row("Customer", l.customer.name, width), ...(l.customer.khata_no ? row("Khata no.", String(l.customer.khata_no), width) : []), { divider: true },
    ...(l.from ? row("Brought forward", m(l.brought_forward_minor ?? 0), width) : []),
    ...l.entries.flatMap((e) => [...row(`${formatDate(e.date ?? e.business_day)} ${e.order_label ?? e.method_name ?? e.label ?? titleCase(e.kind)}`, m(e.amount_minor), width), ...row("  Balance", m(e.balance_minor), width)]),
    ...(l.entries.length ? [] : [center("No entries in this period")]), { divider: true },
    ...row("BALANCE NOW", accountBalanceText(l.balance_minor, m), width, true), { feed: 3 }, { cut: true },
  ];
}

// ---- Z report ----
/** The Daily Sales slip of the simple till's Home: the popup's own rows (lib/till-tools). */
export function dayLines(t: MyTill, who: { business?: string; cashier?: string }, opts: { currency?: string; settings?: BusinessSettings | null } = {}): PrintLine[] {
  const width = paperWidth(receiptSettings(opts.settings).paper);
  return [
    ...(who.business ? wrap(who.business, width).map((x) => center(x, { bold: true })) : []), center("DAILY SALES", { bold: true, size: 2 }), center(formatDate(t.business_day)),
    ...(who.cashier ? row("Cashier", who.cashier, width) : []), { divider: true },
    ...dayRows(t, opts.currency).flatMap((r) => row(r.label, r.value, width, r.label === "Collected" || r.label === "In my drawer")),
    { feed: 3 }, { cut: true },
  ];
}

export function zReportLines(z: ZReport, opts: { currency?: string; settings?: BusinessSettings | null; width?: number } = {}): PrintLine[] {
  const width = opts.width ?? paperWidth(receiptSettings(opts.settings).paper);
  const m = (v: number | null | undefined) => formatMoney(v, opts.currency);
  const lines: PrintLine[] = [];
  // Whose report it is: business and branch, then till, shift, cashier and the day as the other dates read ("5 Dec 2026").
  if (z.business_name) lines.push(...wrap(z.business_name, width).map((t) => center(t, { bold: true })));
  if (z.branch_name) lines.push(...wrap(z.branch_name, width).map((t) => center(t)));
  lines.push(center("Z REPORT", { bold: true, size: 2 }));
  zHeaderRows(z).forEach((h) => lines.push(...row(h.label, h.value, width)));
  lines.push(...row("Opened", formatDateTime(z.opened_at), width), ...row("Closed", formatDateTime(z.closed_at), width));
  lines.push({ divider: true }, text("SALES", { bold: true }));
  // The rows add up to Net sales; tax inside the prices is an "includes tax" line after it (lib/z-report-rows).
  zSalesRows(z.sales).forEach((r) => lines.push(...row(r.label, r.minor < 0 ? `-${m(-r.minor)}` : m(r.minor), width, r.key === "net_minor")));
  lines.push({ divider: true }, text("BY PAYMENT METHOD", { bold: true }));
  // A method that gave money back prints its refunds and what it keeps under it (lib/z-report-rows).
  const pm = zMethodRows(z);
  if (pm.length) pm.forEach((r) => lines.push(...row(r.kind === "collected" ? r.label : `  ${r.label}`, r.minor < 0 ? `-${m(-r.minor)}` : m(r.minor), width, r.kind === "net"))); else lines.push(text("No payments"));
  lines.push({ divider: true }, text("BY ORDER TYPE", { bold: true }));
  Object.entries(z.by_order_type ?? {}).forEach(([k, v]) => lines.push(...row(titleCase(k), m(v), width)));
  lines.push({ divider: true }, text("ORDERS", { bold: true }));
  lines.push(...row("Paid", String(z.orders?.paid ?? 0), width), ...row("Voided", `${z.voids?.count ?? 0} / ${m(z.voids?.amount_minor)}`, width), ...row("Refunds", `${z.refunds?.count ?? 0} / ${m(z.refunds?.amount_minor)}`, width),
    ...row("Discounts", `${z.discounts?.count ?? 0} / ${m(z.discounts?.amount_minor)}`, width), ...row("Staff meals", String(z.orders?.staff_meals ?? 0), width), ...row("Still open", String(z.orders?.open ?? 0), width));
  lines.push({ divider: true }, text("CASH DRAWER", { bold: true }));
  // The same rows as the screen, every kind of money the drawer moved, so the slip adds up to Expected (QA B8).
  zCashRows(z.cash).forEach((r) => lines.push(...row(r.label, r.minor < 0 ? `-${m(-r.minor)}` : m(r.minor), width)));
  lines.push(...row("Expected", m(z.cash?.expected_minor), width, true));
  if (z.cash?.counted_minor != null) lines.push(...row("Counted", m(z.cash.counted_minor), width));
  const os = z.cash?.over_short_minor;
  if (os != null) lines.push(...row(os >= 0 ? "Over" : "Short", m(Math.abs(os)), width, true));
  lines.push({ divider: true }, text("KHATA", { bold: true }), ...row("Put on account", m(z.khata?.on_account_minor), width), ...row("Collected", m(z.khata?.collected_minor), width));
  if (z.movements?.length) {
    lines.push({ divider: true }, text("CASH MOVEMENTS", { bold: true }));
    z.movements.forEach((mv) => lines.push(...row(`${titleCase(mv.kind)}${mv.reason ? ` - ${mv.reason}` : ""}`, m(mv.amount_minor), width)));
  }
  lines.push({ feed: 3 }, { cut: true });
  return lines;
}

// ---- Browser fallback ----
export type TextRow = { text: string; bold?: boolean; size?: 1 | 2 } | { qr: string } | { barcode: string; bars?: string };

/**
 * The lines as fixed-width rows, exactly as a receipt printer lays them out: `width` columns, alignment by padding,
 * double-size text on half the columns, dividers as dashes, feeds as blank rows. A blank row is a single space so a
 * text-mode printer driver (which prints only text it is given) still moves down a line.
 */
export function textRows(lines: PrintLine[], width: number): TextRow[] {
  const out: TextRow[] = [];
  const pad = (t: string, align: "left" | "center" | "right" | undefined, cols: number) => {
    if (t.length >= cols) return t;
    const space = cols - t.length;
    if (align === "center") return " ".repeat(Math.floor(space / 2)) + t;
    if (align === "right") return " ".repeat(space) + t;
    return t;
  };
  for (const l of lines) {
    if ("text" in l) {
      const cols = l.size === 2 ? Math.floor(width / 2) : width;
      for (const para of String(l.text ?? "").split(/\r?\n/)) {
        if (!para.length) { out.push({ text: " " }); continue; }
        for (let i = 0; i < para.length; i += cols) out.push({ text: pad(para.slice(i, i + cols), l.align, cols), bold: l.bold, size: l.size });
      }
    } else if ("qr" in l) out.push({ qr: l.qr });
    else if ("barcode" in l) { if (l.barcode) out.push({ barcode: l.barcode, bars: l.bars }); }
    else if ("feed" in l) for (let i = 0; i < Math.min(l.feed, 10); i++) out.push({ text: " " });
    else if ("divider" in l) out.push({ text: "-".repeat(width) });
    // cut and drawer: nothing a browser can do
  }
  return out;
}

const escapeHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The bar modules of a linear symbol as one string, quiet zones included: "1" a bar, "0" a space. */
export function barsOf(symbol: CodeSymbol): string | null {
  if (symbol.kind !== "bars") return null;
  const p = symbol.pattern;
  return "0".repeat(p.quietLeft) + p.segments.map((seg) => seg.data).join("") + "0".repeat(p.quietRight);
}

/** The same lines with `bars` on every barcode line (Code 128 via jsbarcode), so a path that draws its own bars can. Unchanged lines are returned as they are. */
export async function withBarcodeBars(lines: PrintLine[]): Promise<PrintLine[]> {
  if (!lines.some((l) => "barcode" in l && l.barcode && !l.bars)) return lines;
  return Promise.all(lines.map(async (l) => {
    if (!("barcode" in l) || !l.barcode || l.bars) return l;
    try { const bars = barsOf(await loadSymbol(l.barcode)); return bars ? { ...l, bars } : l; } catch { return l; }
  }));
}

/** A Code 128 as an inline SVG, 0.33 mm a module (a 14-character receipt number is about 60 mm), 12 mm high. */
export function barcodeSvg(bars: string, heightMm = 12): string {
  const rects: string[] = [];
  for (let i = 0; i < bars.length; i++) {
    if (bars[i] !== "1") continue;
    const start = i;
    while (bars[i + 1] === "1") i++;
    rects.push(`<rect x="${(start * 0.33).toFixed(2)}" y="0" width="${((i - start + 1) * 0.33).toFixed(2)}" height="${heightMm}"/>`);
  }
  const w = (bars.length * 0.33).toFixed(2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${heightMm}mm" viewBox="0 0 ${w} ${heightMm}" shape-rendering="crispEdges">${rects.join("")}</svg>`;
}

/**
 * A complete print document for the lines: a page as wide as the roll, one text run per row in a monospace font sized so
 * `width` columns fill the printable area (1.5 mm a character, the printer's own font A), no opacity, no layout to lose.
 * A text-mode Windows driver prints the rows as they are; a graphics driver prints them as shown.
 */
export async function printDocument(lines: PrintLine[], paper: string | number | null | undefined): Promise<string> {
  const width = paperWidth(paper);
  const narrow = width === 32;
  const rows = textRows(await withBarcodeBars(lines), width);
  const body: string[] = [];
  const pad = (t: string) => " ".repeat(Math.max(0, Math.floor((width - t.length) / 2))) + t;
  for (const r of rows) {
    if ("barcode" in r) {
      // The bars as a graphic for a graphics driver; the number under them as text for either kind of driver.
      if (r.bars) body.push(`<div class="bc">${barcodeSvg(r.bars)}</div>`);
      body.push(`<div class="l">${escapeHtml(pad(r.barcode))}</div>`);
      continue;
    }
    if ("qr" in r) {
      try { body.push(`<img src="${await QRCode.toDataURL(r.qr, { margin: 0, width: narrow ? 96 : 120, errorCorrectionLevel: "M" })}" alt="">`); }
      catch { body.push(`<div class="l">${escapeHtml(r.qr)}</div>`); }
      continue;
    }
    const cls = ["l", r.bold ? "b" : "", r.size === 2 ? "s2" : ""].filter(Boolean).join(" ");
    body.push(`<div class="${cls}">${escapeHtml(r.text)}</div>`);
  }
  return `<!doctype html><html><head><meta charset="utf-8"><title>Print</title><style id="page-size">@page { size: ${narrow ? 58 : 80}mm 297mm; margin: 0; }</style><style>
html, body { margin: 0; padding: 0; background: #fff; color: #000; }
body { width: ${narrow ? 48 : 72}mm; padding: 2mm 0 ${CUT_MARGIN_MM}mm ${narrow ? 2 : 3}mm; font-family: "Courier New", Consolas, "Liberation Mono", monospace; font-size: 9.5px; line-height: 1.25; }
.l { white-space: pre; }
.b { font-weight: 700; }
.s2 { font-size: 19px; }
img { display: block; margin: 2mm auto; }
.bc { text-align: center; padding: 1mm 0 0; }
.bc svg { display: inline-block; max-width: 100%; height: auto; }
</style></head><body>${body.join("")}</body></html>`;
}

/** Blank paper after the last row, so a driver that cuts at the end of the page does not cut through the text. */
export const CUT_MARGIN_MM = 12;

/**
 * The page rule for a receipt `contentPx` tall (96 px an inch): the roll's width and exactly the receipt's length.
 * Browsers have no "auto" page height: "80mm auto" printed on the driver's default page, so a long receipt was split
 * over two pages (cut, or half printed, in the middle) and a short one fed out blank paper (5 Dec 2026 report).
 * Held between 50 mm and 3 m, the range thermal drivers take.
 */
export function pageSizeCss(paper: string | number | null | undefined, contentPx: number): string {
  const rollMm = paperWidth(paper) === 32 ? 58 : 80;
  const mm = Math.min(3000, Math.max(50, Math.ceil((Math.max(0, contentPx) * 25.4) / 96) + 1));
  return `@page { size: ${rollMm}mm ${mm}mm; margin: 0; }`;
}

let hinted = false;

/**
 * Prints the job through the browser's dialog from a private frame holding printDocument(), so the printout is the
 * printer's text layout rather than the page on screen (which a text-mode driver turned into glued words with the
 * labels missing: first client report, 30 Oct 2026). The frame is removed after printing.
 */
async function printInBrowser(job: PrintJob, settings: BusinessSettings | undefined | null): Promise<PrintResult> {
  if (typeof window === "undefined" || typeof document === "undefined" || typeof window.print !== "function") return { ok: false, via: "browser", error: "No printer available" };
  const result: PrintResult = { ok: true, via: "browser", hint: BROWSER_PRINT_HINT };
  if (!hinted) { hinted = true; toast.info("Printed through the browser", BROWSER_PRINT_HINT); }
  let frame: HTMLIFrameElement | null = null;
  try {
    const html = await printDocument(job.lines, receiptSettings(settings).paper);
    frame = document.createElement("iframe");
    frame.title = "Print";
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;overflow:hidden";
    document.body.appendChild(frame);
    const win = frame.contentWindow;
    const doc = frame.contentDocument ?? win?.document;
    if (!win || !doc) throw new Error("No print frame");
    doc.open(); doc.write(html); doc.close();
    await Promise.all(Array.from(doc.images).map((img) => (img.complete ? null : new Promise<void>((res) => { img.onload = () => res(); img.onerror = () => res(); }))));
    // The page as long as the receipt, measured now that the rows and pictures are laid out.
    const sizeRule = doc.getElementById("page-size");
    if (sizeRule) sizeRule.textContent = pageSizeCss(receiptSettings(settings).paper, Math.ceil(doc.documentElement.scrollHeight || doc.body?.scrollHeight || 0));
    const done = () => { frame?.remove(); frame = null; };
    win.addEventListener("afterprint", done, { once: true });
    setTimeout(done, 120_000);
    win.focus();
    win.print();
    return result;
  } catch {
    frame?.remove();
    window.print();
    return result;
  }
}

// ---- Dispatch ----
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * A failed print in words a cashier can act on (owner's report, 22 Dec 2026: the desktop app's "No printers are set
 * up. Open Printers from the app menu to add one." flashed past and nobody knew what to do). Says what happened and
 * the one thing to do next; the technical reason, when there is one, stays at the end for whoever helps. openPrinters:
 * the desktop app's Printers window is the fix, and the toast offers it as a button.
 */
export function explainPrintError(res: Pick<PrintResult, "via" | "error" | "status">): { text: string; openPrinters: boolean } {
  const raw = (res.error ?? "").trim().replace(/\.$/, "");
  const why = raw ? ` (${raw.length > 120 ? `${raw.slice(0, 117)}...` : raw})` : "";
  // Desktop 0.6.0 and older: "No printers are set up..."; 0.6.1 on: "No printer has been added on this computer yet...".
  const noPrinter = /no printers? (?:are |is |has been )?(?:set up|added)/i.test(raw);
  const unmatched = /no printer matched|no printer on this computer is set/i.test(raw);
  if (res.via === "desktop") {
    if (noPrinter) return { text: "No printer has been added on this computer yet, so nothing printed. Press Open Printers, add the receipt printer, then print again.", openPrinters: true };
    if (unmatched) return { text: "No printer on this computer is set to print this. Press Open Printers and pick one for it, then print again.", openPrinters: true };
    return { text: `The printer did not print${why}. Check it is switched on, has paper and its cable or Wi-Fi is connected, then print again.`, openPrinters: true };
  }
  if (res.via === "server") {
    if (noPrinter || unmatched) return { text: "The computer that prints for this till has no printer added for this yet, so nothing printed. On that computer, open the EasAlpha menu, choose Printers and add the printer, then print again.", openPrinters: false };
    if (res.status === 401 || /print server token/i.test(raw)) return { text: `The print server refused this till${why}. Copy the token shown under Printers on the computer that prints into Admin, Settings, Print Server, then print again.`, openPrinters: false };
    // 422: the computer that prints took the job and its printer failed; the reason is the printer's own (switched
    // off, no paper, cable out), so the advice is the printer's, not "is the computer on" (review of 22 Dec 2026).
    if (res.status === 422) return { text: `The printer did not print${why}. Check it is switched on, has paper and its cable or Wi-Fi is connected, then print again.`, openPrinters: false };
    // No answer: the computer is off or the app is closed, or the app refused this web address, which a browser sees
    // only as no answer (the refusal carries no CORS headers). Both causes, most likely first (review of 22 Dec 2026).
    if (res.status === undefined) return { text: `The print server did not take the job${why}. Check the computer with the printer is switched on and the EasAlpha app is open on it. If it is, open the till from its usual web address, then print again.`, openPrinters: false };
    return { text: `The print server did not take the job${why}. Check the computer with the printer is switched on and the EasAlpha app is open on it, then print again.`, openPrinters: false };
  }
  return { text: `This browser could not print${why}. Print from the EasAlpha desktop app, or set a print server under Settings, Printers.`, openPrinters: false };
}

/** Tells the cashier a print failed and why, for 10 seconds; on the desktop app the message has an Open Printers button. */
export function toastPrintFailed(title: string, res: Pick<PrintResult, "via" | "error" | "status">): void {
  const { text, openPrinters } = explainPrintError(res);
  const desktop = desktopApp();
  const fix = openPrinters && typeof desktop?.openPrinterSettings === "function" ? { label: "Open Printers", onClick: () => desktop.openPrinterSettings() } : undefined;
  toast.error(title, text, fix);
}

/**
 * Send a job to (a) the desktop app, else (b) the print server from the till settings, else (c) the browser print dialog
 * with the same lines as fixed-width text (printInBrowser). Never throws: the result says which path was used and why it failed.
 */
export async function printJob(input: PrintJob, opts: { settings?: BusinessSettings | null } = {}): Promise<PrintResult> {
  const lines = await withBarcodeBars(input.lines);
  const job = lines === input.lines ? input : { ...input, lines };
  const desktop = desktopApp();
  if (typeof desktop?.print === "function") {
    try { const r = await desktop.print(job); return { ok: !!r?.ok, via: "desktop", error: r?.ok ? undefined : r?.error ?? "The desktop app could not print" }; }
    catch (e) { return { ok: false, via: "desktop", error: errText(e) }; }
  }
  const url = printServerUrl(opts.settings);
  if (url) {
    try {
      const res = await fetch(url, { method: "POST", headers: printServerHeaders(opts.settings), body: JSON.stringify(job) });
      if (res.ok) return { ok: true, via: "server" };
      // The desktop's print server says why in its JSON reply (no printer added, token wrong, printer offline).
      const reason = await res.json().then((b: { error?: unknown }) => (typeof b?.error === "string" ? b.error : null)).catch(() => null);
      return { ok: false, via: "server", status: res.status, error: reason ?? `Print server replied ${res.status}` };
    } catch (e) { return { ok: false, via: "server", error: `Print server unreachable: ${errText(e)}` }; }
  }
  return printInBrowser(job, opts.settings);
}
