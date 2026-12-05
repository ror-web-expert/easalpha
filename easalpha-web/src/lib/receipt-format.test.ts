import { describe, expect, it } from "vitest";
import { accountBalanceText, isReceiptNumber, isTillSerial, paymentMethodLabel, receiptRegistrationLines, receiptTitle, taxInvoiceBlock } from "./receipt-format";
import type { Receipt } from "./types";

describe("with tax switched off a receipt is not a tax document (owner's report, 5 Dec 2026)", () => {
  const reg = { authority: "pra", ntn: "1234567-8", strn: "32-77", pos_id: "123456" };
  const base = { duplicate: false, receipt_number: "261205-MAIN-1", payments: [{ method: "cash", amount_minor: 100, tendered_minor: null, change_minor: 0, reference: null }],
    branch: { name: "Main", address: null, city: null, phone: null, tax_registration: reg }, tax_invoice: { number: "PRA-SB-1", qr: "QR", status: "accepted", authority: "pra" } };
  const withTax = (tax_minor: number) => ({ ...base, totals: { tax_minor } as Receipt["totals"] });
  it("titles it RECEIPT and prints no registration or fiscal invoice once the server marks it not taxed", () => {
    const off = { ...withTax(0), tax_invoice: { number: "PRA-SB-1", qr: "QR", status: "not_taxed" } };
    expect(receiptTitle(off)).toBe("RECEIPT");
    expect(receiptRegistrationLines(off)).toEqual([]);
    expect(taxInvoiceBlock(off)).toEqual({ text: null, qr: null });
  });
  it("with tax on, a No Tax or 0% sale is still reported and keeps its numbers", () => {
    expect(receiptTitle(withTax(0))).toBe("TAX INVOICE");
    expect(receiptRegistrationLines(withTax(0))).toEqual(["NTN 1234567-8", "STRN 32-77", "PRA POS ID 123456"]);
  });
  it("keeps TAX INVOICE, the numbers and the authority's invoice on a taxed sale", () => {
    expect(receiptTitle(withTax(1600))).toBe("TAX INVOICE");
    expect(receiptRegistrationLines(withTax(1600))).toEqual(["NTN 1234567-8", "STRN 32-77", "PRA POS ID 123456"]);
    expect(taxInvoiceBlock(withTax(1600))).toEqual({ text: "PRA invoice PRA-SB-1", qr: "QR" });
    expect(taxInvoiceBlock({ ...withTax(1600), tax_invoice: { number: null, qr: null, status: "pending" } }).text).toBe("Tax invoice pending");
    expect(receiptTitle({ ...withTax(1600), duplicate: true })).toBe("DUPLICATE RECEIPT");
  });
});

describe("payment names and account balances", () => {
  it("prints the method's name, else its code made readable", () => {
    expect(paymentMethodLabel({ method: "Bank", method_name: "Bank transfer" })).toBe("Bank transfer");
    expect(paymentMethodLabel({ method: "jazz_cash" })).toBe("Jazz Cash");
  });
  it("words an advance as in credit, never as a negative amount", () => {
    const m = (v: number) => `Rs ${v / 100}`;
    expect(accountBalanceText(-50000, m)).toBe("Rs 500 in credit");
    expect(accountBalanceText(120000, m)).toBe("Rs 1200");
  });
});
import { classifyScan } from "@/components/pos/scanner";

describe("receipt barcodes (QA T12)", () => {
  // A receipt paid offline carries the till serial as its barcode: Sell offered to attach the code to a product and
  // Orders said "Not a receipt".
  it("takes the till serial of an offline receipt as well as a receipt number", () => {
    expect(isReceiptNumber("261106-MAIN-42")).toBe(true);
    expect(["T1-001", "t12-0450", " W2-014 "].map(isReceiptNumber)).toEqual([true, true, true]);
    expect(["R-12", "R-123", "T1-01", "K1-001", "8964000123456", "T-001"].map(isTillSerial)).toEqual([false, false, false, false, false, false]);
  });

  it("sends it from the sell screen's scanner to the order, after the catalog has had its look", () => {
    expect(classifyScan("T1-001", { product: () => null, receipt: true })).toEqual({ kind: "receipt", code: "T1-001" });
    expect(classifyScan("T1-001", { product: () => null, receipt: false })).toBeNull();
  });
});
