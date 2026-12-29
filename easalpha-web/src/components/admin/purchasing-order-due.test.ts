import { describe, expect, it } from "vitest";
import { orderDue, poActions, poListTotals } from "./purchasing-helpers";

// 29 Dec 2026 review: what an order still owes is measured against what its receipts billed (the API's due_minor),
// not against the ordered total.
describe("what a purchase order still owes", () => {
  it("is the API's figure when the delivery came at another price than was ordered", () => {
    // Ordered Rs 5,200, received at Rs 7,200, Rs 5,200 paid: Rs 2,000 is still owed.
    expect(orderDue({ total_minor: 520000, paid_minor: 520000, due_minor: 200000 })).toBe(200000);
    // Ordered Rs 5,200, received at Rs 5,000, Rs 5,000 paid: nothing is owed.
    expect(orderDue({ total_minor: 520000, paid_minor: 500000, due_minor: 0 })).toBe(0);
  });
  it("falls back to the ordered total less the payments for a row without the figure", () => {
    expect(orderDue({ total_minor: 10000, paid_minor: 4000 })).toBe(6000);
    expect(orderDue({ total_minor: 10000, paid_minor: 12000 })).toBe(0);
    expect(orderDue({ total_minor: 10000, paid_minor: null })).toBe(10000);
  });
  it("adds up Still to pay from the same figure, cancelled orders left out", () => {
    const t = poListTotals([
      { status: "received", total_minor: 520000, paid_minor: 520000, due_minor: 200000 },
      { status: "received", total_minor: 520000, paid_minor: 500000, due_minor: 0 },
      { status: "cancelled", total_minor: 100000, paid_minor: 0, due_minor: 100000 },
    ]);
    expect(t.due_minor).toBe(200000);
    expect(t.total_minor).toBe(1040000);
    expect(t.paid_minor).toBe(1020000);
  });
});

// An order received in full and then returned in full on a credit note owes nothing and nothing was paid on it. The API
// calls that Unpaid, so the page offered "Pay Rs 0" and opened a dialog whose button could not be pressed.
describe("the Pay button on a purchase order", () => {
  const all = () => true;
  it("is not offered when nothing is due", () => {
    expect(poActions("received", all, "unpaid", 0).pay).toBe(false);
    expect(poActions("sent", all, "unpaid", 0).pay).toBe(false);
  });
  it("is offered while something is due, and to a caller that does not know the amount", () => {
    expect(poActions("received", all, "unpaid", 200000).pay).toBe(true);
    expect(poActions("partial", all, "partial", 1).pay).toBe(true);
    expect(poActions("received", all, "unpaid").pay).toBe(true);
    expect(poActions("received", all, "unpaid", null).pay).toBe(true);
  });
  it("stays hidden on a paid, draft or cancelled order whatever the amount", () => {
    expect(poActions("received", all, "paid", 200000).pay).toBe(false);
    expect(poActions("draft", all, "unpaid", 200000).pay).toBe(false);
    expect(poActions("cancelled", all, "unpaid", 200000).pay).toBe(false);
  });
});
