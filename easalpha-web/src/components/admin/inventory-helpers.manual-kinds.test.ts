import { describe, expect, it } from "vitest";
import { DOC_KIND_META, MANUAL_DOC_KINDS, allowedActions, docKindMeta, isManualKind, receiptLeftPosted } from "./inventory-helpers";

// 29 Dec 2026 review: Stock Actions offered PO Receipt, Supplier Return and Production in its New form (by hand they
// move stock with no voucher, no supplier and no ingredients taken out) and offered Void on the stock document of a
// goods receipt or a purchase return (the receipt stayed posted and the supplier still owed). The API refuses both.
describe("kinds written by hand", () => {
  it("offers six kinds in the New form and keeps all nine for the register's filter and labels", () => {
    expect(MANUAL_DOC_KINDS.map((k) => k.value)).toEqual(["receive", "transfer", "waste", "adjustment", "count", "opening_balance"]);
    expect(DOC_KIND_META).toHaveLength(9);
    expect(docKindMeta("po_receipt").label).toBe("PO Receipt");
    expect(docKindMeta("supplier_return").prefix).toBe("RET");
  });

  it("knows which kinds Purchasing and Production write", () => {
    expect(["po_receipt", "supplier_return", "production"].map(isManualKind)).toEqual([false, false, false]);
    expect(["receive", "transfer", "waste", "adjustment", "count", "opening_balance"].every(isManualKind)).toBe(true);
    expect(isManualKind("nope")).toBe(false);
  });
});

describe("actions on documents that belong elsewhere", () => {
  it("does not offer Void on the stock of a posted goods receipt or purchase return", () => {
    expect(allowedActions("posted", "receive", { owned: true })).toEqual([]);
    expect(allowedActions("posted", "po_receipt", { owned: true })).toEqual([]);
    expect(allowedActions("posted", "supplier_return", { owned: true })).toEqual([]);
  });

  it("still voids a posted document nobody owns, whatever its kind (one written by hand before the rule, a prep batch)", () => {
    expect(allowedActions("posted", "receive")).toEqual(["void"]);
    expect(allowedActions("posted", "receive", { owned: false })).toEqual(["void"]);
    expect(allowedActions("posted", "po_receipt")).toEqual(["void"]);
    expect(allowedActions("posted", "production")).toEqual(["void"]);
  });

  it("only deletes or voids an unposted document of a kind that is not written by hand", () => {
    expect(allowedActions("draft", "po_receipt")).toEqual(["delete"]);
    expect(allowedActions("draft", "production")).toEqual(["delete"]);
    expect(allowedActions("awaiting_approval", "supplier_return")).toEqual(["void"]);
    expect(allowedActions("draft", "receive")).toEqual(["submit", "post", "delete"]);
    expect(allowedActions("awaiting_approval", "waste")).toEqual(["approve", "void"]);
  });
});

// Data from before the rule: a goods receipt's stock document that was voided in Stock Actions. The stock is gone, the
// receipt is still posted and the supplier still owed, and the page read "Nothing more can happen to it".
describe("a voided document whose goods receipt is still posted", () => {
  const grn = { type: "goods_receipt" as const, id: "grn-1", label: "GRN-1" };

  it("points to the receipt that must still be cancelled", () => {
    expect(receiptLeftPosted("voided", grn)).toEqual(grn);
    expect(receiptLeftPosted("cancelled", grn)).toEqual(grn); // the old word for voided
  });

  it("says nothing for a posted document (it has its own notice), a receipt already cancelled, or a purchase return", () => {
    expect(receiptLeftPosted("posted", grn)).toBeNull();
    expect(receiptLeftPosted("voided", null)).toBeNull();
    expect(receiptLeftPosted("voided", undefined)).toBeNull();
    expect(receiptLeftPosted("voided", { type: "purchase_return", id: "ret-1", label: "RET-000001" })).toBeNull();
  });
});
