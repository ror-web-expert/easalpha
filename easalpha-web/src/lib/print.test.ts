import { afterEach, describe, expect, it, vi } from "vitest";
import { orderSlipLines, paymentSlipLines, BROWSER_PRINT_HINT, CUT_MARGIN_MM, pageSizeCss, hasPrinter, paperWidth, paymentReceiptLines, printDocument, printJob, printServer, receiptLines, row, textRows, withBarcodeBars, zReportLines, type PrintLine, printServerHeaders } from "./print";
import type { Receipt, ZReport } from "./types";

const receipt: Receipt = {
  receipt_number: "R-0007", duplicate: false, printed_at: "2026-10-10T12:00:00Z",
  business: { name: "Karachi Grill", legal_name: null, phone: "021-1111111", logo_key: null, currency: "PKR" },
  branch: { name: "DHA", address: "12 Khayaban-e-Ittehad", city: "Karachi", phone: "0300-1234567", tax_registration: { ntn: "1234567-8" } },
  header: null, footer: "Thank you", language: "en", paper: "80",
  order: { id: "o1", serial: 42, label: "A-42", order_type: "dine_in", table: "T4", business_day: "2026-10-10", placed_at: null, paid_at: "2026-10-10T12:00:00Z", cashier: "Ali", customer: null, guest_name: null, notes: null },
  lines: [
    { name: "Chicken Biryani", quantity: "2", unit_price_minor: 50000, modifiers: [{ name: "Extra raita", price_minor: 5000 }], line_total_minor: 99000, discount_minor: 11000, notes: "less spicy" },
    { name: "Water", quantity: "1", unit_price_minor: 8000, modifiers: [], line_total_minor: 8000, discount_minor: 0, notes: null },
  ],
  totals: { subtotal_minor: 118000, discount_minor: 11000, service_charge_minor: 10700, tax_minor: 0, tax_lines: [], delivery_charge_minor: 0, rounding_minor: 0, tip_minor: 0, total_minor: 117700, paid_minor: 117700, due_minor: 0 },
  payments: [{ method: "cash", amount_minor: 117700, tendered_minor: 120000, change_minor: 2300, reference: null }],
  refunds: [], khata: null, tax_invoice: { number: null, qr: null, status: "not_registered" }, feedback_whatsapp: "0300-1234567",
};

const texts = (lines: PrintLine[]) => lines.filter((l): l is Extract<PrintLine, { text: string }> => "text" in l).map((l) => l.text);

describe("receiptLines", () => {
  it("starts with the store block (name, phones), says RECEIPT, lists the order facts and ends with a cut", () => {
    const lines = receiptLines(receipt, { settings: { "store.secondary_phone": "021-2222222", "pos.receipt.show_cashier": true } });
    expect(lines[0]).toEqual({ text: "Karachi Grill", align: "center", bold: true, size: 2 });
    const t = texts(lines);
    expect(t).toContain("0300-1234567 | 021-2222222");
    // Tax is on (the receipt is not marked not_taxed), so the registration prints even on a sale with no tax.
    expect(t).toContain("NTN 1234567-8");
    expect(lines).toContainEqual({ text: "RECEIPT", align: "center", bold: true });
    expect(lines.find((l) => "text" in l && l.text.startsWith("Receipt "))).toMatchObject({ bold: true, text: expect.stringMatching(/R-0007$/) });
    expect(t.find((x) => x.startsWith("Order"))).toMatch(/A-42  Dine In$/);
    expect(t.find((x) => x.startsWith("Table"))).toMatch(/T4$/);
    expect(t.find((x) => x.startsWith("Cashier"))).toMatch(/Ali$/);
    expect(lines.at(-1)).toEqual({ cut: true });
    expect(lines.at(-2)).toEqual({ feed: 3 });
  });
  it("lists items as QTY / ITEM / AMOUNT with modifiers, line discounts and notes, then the bill, a double-size TOTAL and the payment", () => {
    const lines = receiptLines(receipt);
    const t = texts(lines);
    expect(t.find((x) => x.startsWith("QTY  ITEM"))).toMatch(/AMOUNT$/);
    expect(t.find((x) => x.startsWith("  2  Chicken Biryani"))).toMatch(/Rs 990$/);
    expect(t).toContain("     @ Rs 500 each");
    expect(t).toContain("     + Extra raita (Rs 50)");
    expect(t).toContain("     Discount -Rs 110");
    expect(t).toContain('     "less spicy"');
    expect(t.find((x) => x.startsWith("Items"))).toMatch(/3 items$/);
    expect(t.find((x) => x.startsWith("Discount"))).toMatch(/-Rs 110$/);
    expect(t.find((x) => x.startsWith("Service charge"))).toMatch(/Rs 107$/);
    const total = lines.find((l) => "text" in l && l.text.startsWith("TOTAL")) as Extract<PrintLine, { text: string }>;
    expect(total).toMatchObject({ bold: true, size: 2 });
    expect(total.text).toMatch(/Rs 1,177$/);
    expect(total.text.length).toBe(24);
    expect(t.find((x) => /^Cash\s/.test(x))).toMatch(/Rs 1,177$/);
    expect(t.find((x) => x.startsWith("  Cash tendered"))).toMatch(/Rs 1,200$/);
    expect(t.find((x) => x.startsWith("  Change"))).toMatch(/Rs 23$/);
    expect(lines).toContainEqual({ text: "PAID", align: "center", bold: true });
    expect(t).toContain("You saved Rs 110");
    expect(lines).toContainEqual({ text: "Thank you", align: "center", bold: true });
  });
  // QA T13: the modifier's price was listed under its item as well as inside the item's amount, so the AMOUNT column
  // did not add up to the Subtotal.
  it("puts an amount on the item rows only, so the AMOUNT column adds up to the Subtotal", () => {
    const r = { ...receipt, lines: [{ ...receipt.lines[0], line_subtotal_minor: 110000 }, { ...receipt.lines[1], line_subtotal_minor: 8000 }] };
    const all = receiptLines(r);
    const head = all.findIndex((l) => "text" in l && l.text.startsWith("QTY  ITEM"));
    const start = head + 2; // past the heading and its divider
    const block = all.slice(start, all.findIndex((l, i) => i >= start && "divider" in l));
    // A figure in the AMOUNT column is right-aligned on a full-width row; the notes under an item end short of it.
    const amounts = block.filter((l): l is Extract<PrintLine, { text: string }> => "text" in l && l.text.length === 48).map((l) => /(-?)Rs ([\d,]+)$/.exec(l.text)).filter((x): x is RegExpExecArray => !!x).map((x) => (x[1] ? -1 : 1) * Number(x[2].replace(/,/g, "")));
    expect(amounts).toEqual([1100, 80]);
    expect(amounts.reduce((s, v) => s + v, 0) * 100).toBe(r.totals.subtotal_minor);
    expect(texts(block)).toEqual(expect.arrayContaining(["     + Extra raita (Rs 50)", "     Discount -Rs 110"]));
  });

  it("prints what was tendered and the change for any cash-kind method, and none for a card", () => {
    // Only a cash-kind method carries a tendered amount (the server and the offline till both set it by kind).
    const cod = texts(receiptLines({ ...receipt, payments: [{ method: "cod", amount_minor: 117700, tendered_minor: 120000, change_minor: 2300, reference: null }] }));
    expect(cod.find((x) => x.startsWith("  Cash tendered"))).toMatch(/Rs 1,200$/);
    expect(cod.find((x) => x.startsWith("  Change"))).toMatch(/Rs 23$/);
    const card = texts(receiptLines({ ...receipt, payments: [{ method: "card", amount_minor: 117700, tendered_minor: null, change_minor: 0, reference: "4242" }] }));
    expect(card.some((x) => x.startsWith("  Cash tendered") || x.startsWith("  Change"))).toBe(false);
  });
  it("prints the receipt number as a barcode unless the setting turns it off, and never on a bill", () => {
    expect(receiptLines(receipt)).toContainEqual({ barcode: "R-0007" });
    expect(receiptLines(receipt, { settings: { "pos.receipt.barcode": false } })).not.toContainEqual({ barcode: "R-0007" });
    const bill = receiptLines({ ...receipt, receipt_number: null, payments: [], totals: { ...receipt.totals, paid_minor: 0, due_minor: 117700 } });
    expect(bill).toContainEqual({ text: "BILL", align: "center", bold: true });
    expect(bill.some((l) => "barcode" in l)).toBe(false);
    expect(texts(bill).find((x) => x.startsWith("BALANCE DUE"))).toMatch(/Rs 1,177$/);
  });
  it("prints the tax base, the till, the email, the policy and a TAX INVOICE title when the authority numbered it", () => {
    const taxed: Receipt = { ...receipt, business: { ...receipt.business, email: "hello@karachigrill.pk" }, order: { ...receipt.order, till: "Front till" },
      totals: { ...receipt.totals, tax_minor: 17120, tax_lines: [{ rate: 16, inclusive: false, taxable_minor: 107000, tax_minor: 17120 }], total_minor: 134820 },
      tax_invoice: { number: "FBR-123", qr: "QR-PAYLOAD", status: "issued", authority: "fbr" } };
    const lines = receiptLines(taxed, { settings: { "pos.receipt.policy": "Exchange within 24 hours with this receipt", "pos.receipt.show_email": true } });
    const t = texts(lines);
    expect(lines).toContainEqual({ text: "TAX INVOICE", align: "center", bold: true });
    expect(t).toContain("NTN 1234567-8");
    expect(t.find((x) => x.startsWith("Tax 16% on Rs 1,070"))).toMatch(/Rs 171$/);
    expect(t.find((x) => x.startsWith("Till"))).toMatch(/Front till$/);
    expect(t).toContain("hello@karachigrill.pk");
    expect(t).toContain("FBR invoice FBR-123");
    expect(lines).toContainEqual({ qr: "QR-PAYLOAD" });
    expect(t).toContain("Exchange within 24 hours with this receipt");
  });
  it("with tax switched off prints RECEIPT, no NTN / STRN / POS ID and no fiscal invoice, whatever the receipt still carries", () => {
    // An order paid with tax off carries no tax; an older server (or a cached receipt) may still send the PRA block.
    const untaxed: Receipt = { ...receipt, branch: { ...receipt.branch, tax_registration: { authority: "pra", ntn: "1234567-8", strn: "32-77-8761-234-56", pos_id: "123456" } },
      tax_invoice: { number: "PRA-SB-0001", qr: "PRA-QR", status: "not_taxed", authority: "pra" } };
    const lines = receiptLines(untaxed);
    const t = texts(lines);
    expect(lines).toContainEqual({ text: "RECEIPT", align: "center", bold: true });
    expect(lines).not.toContainEqual(expect.objectContaining({ text: "TAX INVOICE" }));
    expect(t.some((x) => /NTN|STRN|POS ID|PRA invoice|Tax invoice pending/.test(x))).toBe(false);
    expect(lines).not.toContainEqual({ qr: "PRA-QR" });
    expect(t.some((x) => x.startsWith("Tax"))).toBe(false); // no Rs 0 tax row either
  });
  it("prints the payment method's name, and the account balance as of the sale, an advance as in credit", () => {
    const paid: Receipt = { ...receipt, payments: [{ method: "Bank", method_name: "Bank transfer", amount_minor: 117700, tendered_minor: null, change_minor: 0, reference: null }],
      refunds: [{ method: "Easypaisa", method_name: "EasyPaisa", amount_minor: 1000, reason: "cold" }], khata: { balance_minor: -50000 } };
    const t = texts(receiptLines(paid));
    expect(t.find((x) => x.startsWith("Bank transfer"))).toMatch(/Rs 1,177$/);
    expect(t.find((x) => x.startsWith("Refund EasyPaisa"))).toMatch(/-Rs 10$/);
    expect(t.find((x) => x.startsWith("Account balance"))).toMatch(/Rs 500 in credit$/);
    expect(t.find((x) => x.startsWith("Account balance"))).not.toMatch(/-Rs/);
    expect(texts(receiptLines({ ...paid, khata: { balance_minor: 120000 } })).find((x) => x.startsWith("Account balance"))).toMatch(/ Rs 1,200$/);
    // A receipt from before method names were sent still reads the code
    expect(texts(receiptLines({ ...receipt, payments: [{ ...receipt.payments[0], method: "jazz_cash" }] })).some((x) => x.startsWith("Jazz Cash"))).toBe(true);
  });
  it("adds the footer QR from settings and sizes rows for 58 mm paper", () => {
    const lines = receiptLines(receipt, { settings: { "pos.receipt.footer_qr_url": "https://g.page/r/abc/review", "pos.receipt.paper": "58" } });
    expect(lines).toContainEqual({ qr: "https://g.page/r/abc/review" });
    expect(texts(lines)).toContain("Scan for our menu and reviews");
    const items = texts(lines).find((x) => x.startsWith("QTY  ITEM"))!;
    expect(items.length).toBe(32);
    const items80 = texts(receiptLines(receipt)).find((x) => x.startsWith("QTY  ITEM"))!;
    expect(items80.length).toBe(48);
    expect(receiptLines(receipt)).not.toContainEqual(expect.objectContaining({ qr: expect.any(String) }));
  });
  it("prints a staff meal as a Staff meal row and a reason line, never as Rounding (first client report, 30 Oct 2026)", () => {
    const staff: Receipt = { ...receipt, order: { ...receipt.order, is_staff_meal: true, staff_meal_reason: "Chef lunch" }, totals: { ...receipt.totals, total_minor: 0, rounding_minor: 0, paid_minor: 0, due_minor: 0 }, payments: [] };
    const t = texts(receiptLines(staff));
    expect(t.find((x) => x.startsWith("Staff meal"))).toMatch(/-Rs 1,177$/);
    expect(t.find((x) => x.startsWith("TOTAL"))).toMatch(/Rs 0$/);
    expect(receiptLines(staff)).toContainEqual({ text: "RECEIPT", align: "center", bold: true });
    expect(t.some((x) => x.startsWith("Rounding"))).toBe(false);
    expect(receiptLines(staff)).toContainEqual({ text: "STAFF MEAL - Chef lunch", align: "center", bold: true });
  });
  it("marks duplicates", () => {
    const dup = receiptLines({ ...receipt, duplicate: true });
    expect(dup[0]).toEqual({ text: "DUPLICATE", align: "center", bold: true });
    expect(dup).toContainEqual({ text: "DUPLICATE RECEIPT", align: "center", bold: true });
  });
  it("wraps a long item name and right-aligns its amount", () => {
    const out = row("A very long product name that will not fit on one line of the roll", "Rs 1,000", 32);
    expect(out.length).toBeGreaterThan(1);
    const t = texts(out);
    t.slice(0, -1).forEach((x) => expect(x.length).toBeLessThanOrEqual(32));
    expect(t.at(-1)).toBe("Rs 1,000".padStart(32));
  });
});

describe("zReportLines", () => {
  const z: ZReport = {
    shift_id: "s1", business_day: "2026-10-10", opened_at: "2026-10-10T08:00:00Z", closed_at: "2026-10-10T16:00:00Z", cashier: "Ali",
    orders: { total: 10, paid: 9, voided: 1, open: 0, staff_meals: 0 },
    sales: { gross_minor: 100000, discount_minor: 5000, service_charge_minor: 0, tax_minor: 0, rounding_minor: 0, tips_minor: 0, net_minor: 95000 },
    by_payment_method: { cash: 95000 }, by_order_type: { dine_in: 95000 },
    refunds: { count: 0, amount_minor: 0 }, voids: { count: 1, amount_minor: 2000 }, discounts: { count: 1, amount_minor: 5000 },
    cash: { opening_minor: 10000, cash_sales_minor: 95000, cash_in_minor: 0, cash_out_minor: 0, expected_minor: 105000, counted_minor: 104000, over_short_minor: -1000 },
    khata: { collected_minor: 0, on_account_minor: 0 }, movements: [],
  };
  it("prints the heading, sales, payment methods, drawer and the short amount", () => {
    const lines = zReportLines(z, { currency: "PKR" });
    expect(lines[0]).toEqual({ text: "Z REPORT", align: "center", bold: true, size: 2 });
    const t = texts(lines);
    expect(t.find((x) => x.startsWith("Net sales"))).toMatch(/Rs 950$/);
    expect(t.find((x) => x.startsWith("Cash "))).toMatch(/Rs 950$/);
    expect(t.find((x) => x.startsWith("Short"))).toMatch(/Rs 10$/);
    expect(lines.at(-1)).toEqual({ cut: true });
  });
  it("prints every drawer row the shift had, so the slip adds up to Expected (QA B8)", () => {
    const busy: ZReport = { ...z, cash: { ...z.cash, cash_sales_minor: 95000, cash_refunds_minor: 2000, khata_collected_minor: 5000, drops_minor: 20000, payouts_minor: 1500, expenses_minor: 3000, cash_in_minor: 500, expected_minor: 84000, counted_minor: 84000, over_short_minor: 0 } };
    const t = texts(zReportLines(busy, { currency: "PKR" }));
    const drawer = t.slice(t.indexOf("CASH DRAWER") + 1, t.findIndex((x) => x.startsWith("Expected")));
    expect(drawer.map((x) => x.replace(/\s+Rs.*$|\s+-Rs.*$/, ""))).toEqual(["Opening", "Cash sales", "Cash refunds", "Khata collected", "Cash in", "Cash out", "Drops to safe", "Payouts", "Expenses"]);
    expect(t.find((x) => x.startsWith("Drops to safe"))).toMatch(/-Rs 200$/);
    expect(t.find((x) => x.startsWith("Expected"))).toMatch(/Rs 840$/);
    expect(t.find((x) => x.startsWith("Over"))).toMatch(/Rs 0$/);
  });
  it("heads the slip with business, branch, till, shift and the day as a date, prints method names, and its SALES rows add up to Net", () => {
    // Inclusive menu: Rs 1,000 gross holds Rs 138 tax; Rs 100 delivery and Rs 50 exclusive tax on top; Rs 2 rounding.
    const full: ZReport = { ...z, business_name: "Karachi Grill", branch_name: "DHA", till: "Front till", shift_number: 2, business_day: "2026-12-05",
      sales: { gross_minor: 100000, discount_minor: 5000, service_charge_minor: 2000, delivery_minor: 10000, tax_minor: 18800, tax_exclusive_minor: 5000, tax_inclusive_minor: 13800, rounding_minor: 200, tips_minor: 1000, net_minor: 113200 },
      by_payment_method: { Bank: 60000, Easypaisa: 53200 }, payment_method_names: { Bank: "Bank transfer", Easypaisa: "EasyPaisa" } };
    const lines = zReportLines(full, { currency: "PKR" });
    const t = texts(lines);
    expect(t.slice(0, 3)).toEqual(["Karachi Grill", "DHA", "Z REPORT"]);
    expect(t.find((x) => x.startsWith("Till"))).toMatch(/Front till$/);
    expect(t.find((x) => x.startsWith("Shift"))).toMatch(/#2$/);
    expect(t.find((x) => x.startsWith("Day"))).toMatch(/5 Dec 2026$/);
    expect(t.some((x) => x.includes("2026-12-05"))).toBe(false);
    const sales = t.slice(t.indexOf("SALES") + 1, t.findIndex((x) => x.startsWith("Net sales")) + 2);
    expect(sales.map((x) => x.replace(/\s+-?Rs.*$/, ""))).toEqual(["Gross", "Discounts", "Service charge", "Delivery", "Tax", "Rounding", "Tips", "Net sales", "Includes tax"]);
    expect(t.find((x) => x.startsWith("Tax"))).toMatch(/Rs 50$/);
    expect(t.find((x) => x.startsWith("Includes tax"))).toMatch(/Rs 138$/);
    expect(t.find((x) => x.startsWith("Bank transfer"))).toMatch(/Rs 600$/);
    expect(t.find((x) => x.startsWith("EasyPaisa"))).toMatch(/Rs 532$/);
  });
});

describe("printServer", () => {
  it("is null without an IP and uses 9977 when the port is blank or the 9100 printer default", () => {
    expect(printServer(undefined)).toBeNull();
    expect(printServer({ "pos.print_server.ip": " " })).toBeNull();
    expect(printServer({ "pos.print_server.ip": "192.168.1.5" })).toEqual({ ip: "192.168.1.5", port: 9977 });
    expect(printServer({ "pos.print_server.ip": "192.168.1.5", "pos.print_server.port": 9100 })).toEqual({ ip: "192.168.1.5", port: 9977 });
    expect(printServer({ "pos.print_server.ip": "192.168.1.5", "pos.print_server.port": "9200" })).toEqual({ ip: "192.168.1.5", port: 9200 });
    expect(printServer({ "pos.print_server.ip": "192.168.1.5", "pos.print_server.token": " K7PQ2M9X " })).toEqual({ ip: "192.168.1.5", port: 9977, token: "K7PQ2M9X" });
    expect(printServerHeaders({ "pos.print_server.ip": "192.168.1.5", "pos.print_server.token": "K7PQ2M9X" })).toEqual({ "Content-Type": "application/json", Authorization: "Bearer K7PQ2M9X" });
    expect(printServerHeaders({ "pos.print_server.ip": "192.168.1.5" })).toEqual({ "Content-Type": "application/json" });
  });
  it("paperWidth is 32 for 58 mm and 48 otherwise", () => {
    expect(paperWidth("58")).toBe(32);
    expect(paperWidth(80)).toBe(48);
    expect(paperWidth(null)).toBe(48);
  });
});

describe("textRows and printDocument: the browser prints the printer's own layout", () => {
  const lines: PrintLine[] = [
    { text: "Karachi Grill", align: "center", bold: true, size: 2 }, { text: "DHA", align: "center" }, { divider: true },
    { text: "Chai".padEnd(43) + "Rs 80" }, { text: "Rs 80", align: "right" }, { text: "" }, { qr: "https://g.page/r/abc" }, { feed: 2 }, { cut: true },
  ];
  it("pads for alignment, halves the columns for double size, and never leaves a row empty", () => {
    const rows = textRows(lines, 48);
    expect(rows[0]).toEqual({ text: " ".repeat(5) + "Karachi Grill", bold: true, size: 2 }); // 24 columns at double size
    expect(rows[1]).toEqual({ text: " ".repeat(22) + "DHA", bold: undefined, size: undefined });
    expect(rows[2]).toEqual({ text: "-".repeat(48) });
    expect(rows[3]).toMatchObject({ text: "Chai".padEnd(43) + "Rs 80" });
    expect(rows[4]).toMatchObject({ text: "Rs 80".padStart(48) });
    expect(rows[5]).toEqual({ text: " " });
    expect(rows[6]).toEqual({ qr: "https://g.page/r/abc" });
    expect(rows.slice(7)).toEqual([{ text: " " }, { text: " " }]); // the feed; the cut has no row
  });
  it("keeps a barcode row and draws it as bars with the number under it", async () => {
    expect(textRows([{ barcode: "261030-MAIN-42", bars: "1101" }, { barcode: "" }], 48)).toEqual([{ barcode: "261030-MAIN-42", bars: "1101" }]);
    const doc = await printDocument([{ barcode: "261030-MAIN-42" }], "80");
    expect(doc).toMatch(/<div class="bc"><svg [^>]*><rect /);
    expect(doc).toContain(`<div class="l">${" ".repeat(17)}261030-MAIN-42</div>`);
    const lines = await withBarcodeBars([{ text: "x" }, { barcode: "R-1" }]);
    expect(lines[0]).toEqual({ text: "x" });
    expect(lines[1]).toMatchObject({ barcode: "R-1", bars: expect.stringMatching(/^0{10}1[01]+0{10}$/) });
    const same: PrintLine[] = [{ text: "x" }];
    expect(await withBarcodeBars(same)).toBe(same);
  });
  it("wraps a row longer than the paper", () => {
    const rows = textRows([{ text: "x".repeat(50) }], 48);
    expect(rows.map((r) => ("text" in r ? r.text.length : 0))).toEqual([48, 2]);
  });
  it("writes one text run per row, sized for the roll, with no opacity and the QR as an image", async () => {
    const doc = await printDocument(lines, "80");
    expect(doc).toContain("@page { size: 80mm 297mm; margin: 0; }");
    expect(doc).not.toContain("auto; margin");
    expect(doc).toContain("width: 72mm");
    expect(doc).toContain('<div class="l b s2">     Karachi Grill</div>');
    expect(doc).toContain(`<div class="l">${"Chai".padEnd(43)}Rs 80</div>`);
    expect(doc).toContain("white-space: pre");
    expect(doc).not.toContain("opacity");
    expect(doc.includes('<img src="data:image/png') || doc.includes("https://g.page/r/abc")).toBe(true);
    const narrow = await printDocument([{ text: "<b>&", align: "center" }], "58");
    expect(narrow).toContain("@page { size: 58mm 297mm; margin: 0; }");
    expect(narrow).toContain(`<div class="l">${" ".repeat(14)}&lt;b&gt;&amp;</div>`);
  });
});

describe("printJob dispatch", () => {
  const job = { role: "receipt" as const, lines: [{ text: "hi" }] };
  afterEach(() => { delete window.easalphaDesktop; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("uses the desktop app when it is present, even if a print server is configured", async () => {
    const print = vi.fn().mockResolvedValue({ ok: true });
    window.easalphaDesktop = { version: "1.0.0", print, listPrinters: vi.fn(), openPrinterSettings: vi.fn(), printServer: vi.fn() };
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    const r = await printJob(job, { settings: { "pos.print_server.ip": "10.0.0.2" } });
    expect(r).toEqual({ ok: true, via: "desktop" });
    expect(print).toHaveBeenCalledWith(job);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(hasPrinter(undefined)).toBe(true);
  });
  it("reports a desktop failure without throwing", async () => {
    window.easalphaDesktop = { version: "1.0.0", print: vi.fn().mockResolvedValue({ ok: false, error: "Paper out" }), listPrinters: vi.fn(), openPrinterSettings: vi.fn(), printServer: vi.fn() };
    expect(await printJob(job)).toEqual({ ok: false, via: "desktop", error: "Paper out" });
  });
  it("posts the job to the print server when the till has an IP, on port 9977 for the 9100 default", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 }); vi.stubGlobal("fetch", fetchMock);
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});
    const settings = { "pos.print_server.ip": "192.168.1.5", "pos.print_server.port": 9100 };
    expect(hasPrinter(settings)).toBe(true);
    const r = await printJob(job, { settings });
    expect(r).toEqual({ ok: true, via: "server" });
    expect(fetchMock).toHaveBeenCalledWith("http://192.168.1.5:9977/print", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(job) });
    expect(printSpy).not.toHaveBeenCalled();
  });
  it("passes on the reason the desktop's print server gives for a job it could not print", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 422, json: async () => ({ ok: false, error: "Paper out" }) }));
    expect(await printJob(job, { settings: { "pos.print_server.ip": "192.168.1.5" } })).toEqual({ ok: false, via: "server", status: 422, error: "Paper out" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 502, json: async () => { throw new SyntaxError("not JSON"); } }));
    expect(await printJob(job, { settings: { "pos.print_server.ip": "192.168.1.5" } })).toEqual({ ok: false, via: "server", status: 502, error: "Print server replied 502" });
  });
  it("reports an unreachable print server", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const r = await printJob(job, { settings: { "pos.print_server.ip": "192.168.1.5" } });
    expect(r.ok).toBe(false);
    expect(r.via).toBe("server");
    expect(r.error).toMatch(/unreachable/);
  });
  it("falls back to the browser print dialog from a private frame holding the fixed-width rows, not the page on screen", async () => {
    const pagePrint = vi.spyOn(window, "print").mockImplementation(() => {});
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    const framePrint = vi.fn();
    let frame: HTMLIFrameElement | null = null;
    const append = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, "appendChild").mockImplementation((node) => {
      const r = append(node);
      if (node instanceof HTMLIFrameElement) { frame = node; node.contentWindow!.print = framePrint; node.contentWindow!.focus = () => {}; }
      return r;
    });
    expect(hasPrinter({})).toBe(false);
    expect(await printJob({ role: "receipt", lines: [{ text: "Karachi Grill", align: "center", bold: true }, { text: "Chai".padEnd(43) + "Rs 80" }, { feed: 3 }, { cut: true }] }, { settings: {} })).toEqual({ ok: true, via: "browser", hint: BROWSER_PRINT_HINT });
    expect(framePrint).toHaveBeenCalledTimes(1);
    expect(pagePrint).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    const html = frame!.contentDocument!.documentElement.outerHTML;
    expect(html).toContain(`<div class="l b">${" ".repeat(17)}Karachi Grill</div>`);
    expect(html).toContain(`<div class="l">${"Chai".padEnd(43)}Rs 80</div>`);
    // jsdom lays nothing out (height 0), so the page is the 50 mm floor, sized after the frame was written: not 'auto'.
    expect(html).toContain('<style id="page-size">@page { size: 80mm 50mm; margin: 0; }</style>');
    frame!.contentWindow!.dispatchEvent(new Event("afterprint"));
    expect(document.body.contains(frame!)).toBe(false);
  });
});

describe("pageSizeCss: one page exactly as long as the receipt (5 Dec 2026: half receipts, no cut)", () => {
  it("measures the receipt in mm on the roll's width, held between 50 mm and 3 m", () => {
    expect(pageSizeCss("80", 1000)).toBe("@page { size: 80mm 266mm; margin: 0; }");
    expect(pageSizeCss("58", 1000)).toBe("@page { size: 58mm 266mm; margin: 0; }");
    expect(pageSizeCss(80, 10)).toBe("@page { size: 80mm 50mm; margin: 0; }");
    expect(pageSizeCss(80, 1e7)).toBe("@page { size: 80mm 3000mm; margin: 0; }");
  });
  it("leaves room under the last row for the cutter", async () => {
    expect(await printDocument([{ text: "x" }], "80")).toContain(`padding: 2mm 0 ${CUT_MARGIN_MM}mm 3mm`);
  });
});

describe("paymentReceiptLines", () => {
  // Review, debit side, item 3: a student paying Rs 5,000 on account left with nothing in hand.
  const payment = {
    business: receipt.business, branch: receipt.branch, number: "CP-000012", customer: { name: "Sadia Akhtar", khata_no: "32" },
    amount_minor: 500000, method: "Cash", reference: "slip 88", previous_balance_minor: 1200000, new_balance_minor: 700000,
    received_at: "2026-11-06T10:00:00Z", cashier: "Ali",
  };
  it("prints the store block, ACCOUNT PAYMENT, who and when, the amount, the balance before and after, and a thank you", () => {
    const lines = paymentReceiptLines(payment, { settings: { "pos.receipt.show_cashier": true } });
    const t = texts(lines);
    expect(lines[0]).toEqual({ text: "Karachi Grill", align: "center", bold: true, size: 2 });
    expect(t).toContain("NTN 1234567-8");
    expect(lines).toContainEqual({ text: "ACCOUNT PAYMENT", align: "center", bold: true });
    expect(t.find((x) => x.startsWith("Receipt"))).toMatch(/CP-000012$/);
    expect(t.find((x) => x.startsWith("Cashier"))).toMatch(/Ali$/);
    expect(t.find((x) => x.startsWith("Customer"))).toMatch(/Sadia Akhtar$/);
    expect(t.find((x) => x.startsWith("Khata no."))).toMatch(/32$/);
    const amount = lines.find((l) => "text" in l && l.text.startsWith("RECEIVED")) as Extract<PrintLine, { text: string }>;
    expect(amount).toMatchObject({ bold: true, size: 2 });
    expect(amount.text).toMatch(/Rs 5,000$/);
    expect(t.find((x) => x.startsWith("Method"))).toMatch(/Cash$/);
    expect(t.find((x) => x.startsWith("Reference"))).toMatch(/slip 88$/);
    expect(t.find((x) => x.startsWith("Balance before"))).toMatch(/Rs 12,000$/);
    expect(lines.find((l) => "text" in l && l.text.startsWith("Balance now"))).toMatchObject({ bold: true, text: expect.stringMatching(/Rs 7,000$/) });
    expect(lines).toContainEqual({ text: "Thank you", align: "center", bold: true });
    expect(lines.at(-1)).toEqual({ cut: true });
  });
  it("says when it was kept on the till, shows a credit as such, and leaves out what it does not know", () => {
    const t = texts(paymentReceiptLines({ ...payment, number: null, reference: null, previous_balance_minor: 300000, new_balance_minor: -200000, offline: true }));
    expect(t.some((x) => x.startsWith("Receipt"))).toBe(false);
    expect(t.some((x) => x.startsWith("Reference"))).toBe(false);
    expect(t.find((x) => x.startsWith("Balance now"))).toMatch(/Rs 2,000 in credit$/);
    expect(t.join(" ")).toContain("Recorded on the till");
    expect(texts(paymentReceiptLines({ ...payment, previous_balance_minor: null, new_balance_minor: null })).some((x) => x.startsWith("Balance"))).toBe(false);
  });
});

describe("order and payment slips (Simple mode, docs/simple-mode/screens/07-slips.html)", () => {
  const texts = (ls: ReturnType<typeof orderSlipLines>) => ls.filter((l) => "text" in l).map((l) => (l as { text: string }).text);
  const items = [
    { quantity: 2, name: "Zinger Burger", notes: "no mayo", modifiers: [{ name: "Extra cheese", price_minor: 5000 }] },
    { quantity: 1, name: "Chai", modifiers: [] },
  ];

  it("prints the token big over the type, the date block, and quantities with notes but no prices", () => {
    const lines = orderSlipLines({ label: "#126", order_type: "walk_in", table_code: null, waiter_name: "waiter one", cashier_name: "Demo Cashier" }, items, { businessName: "Demo Cafe" });
    expect(lines[0]).toMatchObject({ text: "DEMO CAFE", bold: true, align: "center" });
    expect(lines[1]).toMatchObject({ text: "ORDER SLIP", bold: true, align: "center" });
    expect(lines[3]).toMatchObject({ text: "#126", size: 2, align: "center" });
    expect(lines[4]).toMatchObject({ text: "WALK-IN", bold: true, align: "center" });
    const t = texts(lines);
    expect(t.find((x) => x.startsWith("Date"))).toBeTruthy();
    expect(t.find((x) => x.startsWith("Time"))).toBeTruthy();
    expect(t.find((x) => x.startsWith("Waiter"))).toMatch(/waiter one$/);
    expect(t.find((x) => x.startsWith("Cashier"))).toBeUndefined(); // the payment slip carries the cashier, not this one
    expect(t).toContain("  2  Zinger Burger");
    expect(t).toContain("     + Extra cheese");
    expect(t).toContain("     * no mayo");
    expect(t).toContain("Items: 3");
    expect(t.join("\n")).not.toMatch(/Rs/); // the kitchen never sees prices
    expect(lines.at(-1)).toEqual({ cut: true });
  });

  it("marks an add-on slip with only the new items and how many the order now has", () => {
    const lines = orderSlipLines({ label: "#126", order_type: "dine_in", table_code: "5" }, [items[1]], { addon: true, totalItems: 3, businessName: "Demo Cafe" });
    expect(lines[1]).toMatchObject({ text: "ADD-ON SLIP", bold: true });
    expect(lines[4]).toMatchObject({ text: "DINE-IN" });
    expect(texts(lines).find((x) => x.startsWith("Table"))).toMatch(/5$/);
    expect(texts(lines)).toContain("Added: 1. Order now has 3 items.");
    expect(texts(lines)).not.toContain("  2  Zinger Burger");
  });

  it("payment slip: every item with its amount, the total, cash received, change and PAID", () => {
    const r = {
      receipt_number: "261221-B1-2", duplicate: false, printed_at: "2026-12-21T21:45:00Z",
      business: { name: "Demo Cafe", legal_name: null, phone: null, logo_key: null, currency: "PKR" },
      branch: { name: "Main", address: null, city: null, phone: null, tax_registration: null },
      header: null, footer: null, language: "en", paper: "80",
      order: { id: "o1", serial: 126, label: "#126", order_type: "walk_in", table: null, business_day: "2026-12-21", placed_at: null, paid_at: "2026-12-21T21:45:00Z", cashier: "Demo Manager", customer: null, guest_name: null, notes: null, waiter: "waiter one" },
      lines: [
        { name: "Zinger Burger (Regular)", quantity: "1", unit_price_minor: 45000, modifiers: [], line_total_minor: 45000, discount_minor: 0, notes: null },
        { name: "Fries", quantity: "1", unit_price_minor: 22000, modifiers: [], line_total_minor: 22000, discount_minor: 0, notes: null },
      ],
      totals: { subtotal_minor: 67000, discount_minor: 0, service_charge_minor: 0, tax_minor: 0, tax_lines: [], delivery_charge_minor: 0, rounding_minor: 0, tip_minor: 0, total_minor: 67000, paid_minor: 67000, due_minor: 0 },
      payments: [{ method: "cash", method_name: "Cash", amount_minor: 67000, tendered_minor: 70000, change_minor: 3000, reference: null }],
      refunds: [], khata: null, tax_invoice: { number: null, qr: null, status: "none" }, feedback_whatsapp: null,
    } as unknown as Parameters<typeof paymentSlipLines>[0];
    const lines = paymentSlipLines(r);
    const t = texts(lines);
    expect(lines[1]).toMatchObject({ text: "PAYMENT SLIP", bold: true, align: "center" });
    expect(lines[3]).toMatchObject({ text: "#126", size: 2 });
    expect(t.find((x) => x.startsWith("Cashier"))).toMatch(/Demo Manager$/);
    expect(t.find((x) => x.includes("Zinger Burger"))).toMatch(/Rs 450$/);
    expect(t.find((x) => x.startsWith("Items"))).toMatch(/2$/);
    expect(t.find((x) => x.startsWith("TOTAL"))).toMatch(/Rs 670$/);
    expect(t.find((x) => x.startsWith("Paid by"))).toMatch(/Cash$/);
    expect(t.find((x) => x.startsWith("Cash received"))).toMatch(/Rs 700$/);
    expect(t.find((x) => x.startsWith("Change"))).toMatch(/Rs 30$/);
    expect(t).toContain("PAID");
    expect(t).toContain("Thank you");
  });
});
