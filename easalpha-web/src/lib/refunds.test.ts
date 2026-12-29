import { describe, expect, it } from "vitest";
import { bulkCompleteNote, refundCanRestock, refundDoneNote, refundOffer, defaultRefundTill, NO_TILL, refundNeedsTill, tillLabel } from "./refunds";

describe("refundOffer", () => {
  it("offers what a settled order was paid", () => {
    expect(refundOffer({ status: "paid", paid_minor: 61480, total_minor: 61480 })).toEqual({ amount_minor: 61480, excess: false });
    expect(refundOffer({ status: "closed", paid_minor: 52200, total_minor: 52200 })).toEqual({ amount_minor: 52200, excess: false });
  });

  it("offers an open order only what it was paid above its total, so it can then be completed", () => {
    // Reopened, the chai taken off: Rs 614.80 paid against Rs 522.
    expect(refundOffer({ status: "served", paid_minor: 61480, total_minor: 52200 })).toEqual({ amount_minor: 9280, excess: true });
    // A paid order turned into a staff meal: all of it.
    expect(refundOffer({ status: "served", paid_minor: 9280, total_minor: 0 })).toEqual({ amount_minor: 9280, excess: true });
  });

  it("offers an open order paid in part that part, so it can go back and the order be voided", () => {
    expect(refundOffer({ status: "placed", paid_minor: 10000, total_minor: 52200, receipt_number: null })).toEqual({ amount_minor: 10000, excess: false });
    expect(refundOffer({ status: "placed", paid_minor: 10000, total_minor: 52200 })).toEqual({ amount_minor: 10000, excess: false });
  });

  it("offers a reopened order nothing back while it is open and paid in part: it is completed first", () => {
    expect(refundOffer({ status: "served", paid_minor: 52200, total_minor: 61480, receipt_number: "261106-B1-4" })).toBeNull();
  });

  it("offers nothing on an open order paid exactly, or on one with nothing paid", () => {
    expect(refundOffer({ status: "served", paid_minor: 52200, total_minor: 52200 })).toBeNull();
    expect(refundOffer({ status: "placed", paid_minor: 0, total_minor: 52200 })).toBeNull();
    expect(refundOffer({ status: "refunded", paid_minor: 0, total_minor: 52200 })).toBeNull();
    expect(refundOffer({ status: "voided", paid_minor: 0, total_minor: 0 })).toBeNull();
  });
});

describe("bulkCompleteNote", () => {
  it("says what Mark All Completed left open", () => {
    expect(bulkCompleteNote({ skipped_unpaid: 0, skipped_overpaid: 0 })).toBeUndefined();
    expect(bulkCompleteNote({ skipped_unpaid: 2 })).toBe("2 unpaid left open; they complete through payment.");
    expect(bulkCompleteNote({ skipped_unpaid: 1, skipped_overpaid: 1 })).toBe("1 unpaid left open; they complete through payment. 1 paid above its total left open; refund the excess, then complete.");
    expect(bulkCompleteNote({ skipped_overpaid: 3 })).toBe("3 paid above their total left open; refund the excess, then complete.");
  });
});

// Owner's rule, 30 Dec 2026: a refund keeps the stock out as waste; the items go back only for a full refund the
// cashier marks as cancelled before it was made. The dialogs show that choice only where the server acts on it.
describe("stock on a refund", () => {
  it("offers to give the items back only on a full refund of a settled order", () => {
    const paid = { status: "paid", paid_minor: 99000, total_minor: 99000 };
    expect(refundCanRestock(paid, 99000)).toBe(true);
    expect(refundCanRestock(paid, 50000)).toBe(false); // a part refund moves no stock
    expect(refundCanRestock(paid, 0)).toBe(false);
    // What is left after a part refund, given back in full, completes the refund.
    expect(refundCanRestock({ ...paid, settled_refunds_minor: 40000 }, 59000)).toBe(true);
    // An open order's excess is not a cancelled sale.
    expect(refundCanRestock({ status: "placed", paid_minor: 99000, total_minor: 46000 }, 53000)).toBe(false);
  });

  it("says what the server did with the stock", () => {
    expect(refundDoneNote("returned")).toBe("The items went back to stock.");
    expect(refundDoneNote("waste")).toBe("The stock stays out as waste.");
    expect(refundDoneNote("none")).toBeUndefined();
    expect(refundDoneNote(undefined)).toBeUndefined();
  });
});

// 30 Dec 2026: a cash refund names the till it leaves.
describe("the till a cash refund leaves", () => {
  const ali = { id: "s1", cashier_name: "Ali" };
  const sara = { id: "s2", cashier_name: " Sara " };
  it("chooses the only open till and asks when several are open", () => {
    expect(defaultRefundTill([])).toBe("");
    expect(defaultRefundTill([ali])).toBe("s1");
    expect(defaultRefundTill([ali, sara])).toBe("");
    expect(refundNeedsTill(true, [ali, sara], "")).toBe(true);
    expect(refundNeedsTill(true, [ali, sara], "s2")).toBe(false);
    expect(refundNeedsTill(true, [ali, sara], NO_TILL)).toBe(false);
    expect(refundNeedsTill(true, [ali], "")).toBe(false);
    expect(refundNeedsTill(false, [ali, sara], "")).toBe(false);
  });
  it("names a till by its cashier", () => {
    expect(tillLabel(sara)).toBe("Sara's till");
    expect(tillLabel({ id: "s3", cashier_name: null })).toBe("Open till");
  });
});
