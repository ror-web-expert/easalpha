import { describe, expect, it } from "vitest";
import { bulkCompleteNote } from "./refunds";

// 29 Dec 2026: Mark All Completed leaves two more kinds of order open, and says so with what to do about each.
describe("bulkCompleteNote: orders left open for a reason other than money", () => {
  it("names the orders with no items and the ones whose discounts need a manager", () => {
    expect(bulkCompleteNote({ skipped_empty: 1 })).toBe("1 with no items left open; void it with a reason.");
    expect(bulkCompleteNote({ skipped_empty: 2 })).toBe("2 with no items left open; void them with a reason.");
    expect(bulkCompleteNote({ skipped_discount: 1 })).toBe("1 with discounts above the limit left open; complete it on the till with a manager's PIN, or take a discount off.");
    expect(bulkCompleteNote({ skipped_discount: 3 })).toBe("3 with discounts above the limit left open; complete each on the till with a manager's PIN, or take a discount off.");
  });

  it("puts them after the unpaid and overpaid notes, and stays silent when nothing was left", () => {
    expect(bulkCompleteNote({ skipped_unpaid: 2, skipped_discount: 1 })).toBe("2 unpaid left open; they complete through payment. 1 with discounts above the limit left open; complete it on the till with a manager's PIN, or take a discount off.");
    expect(bulkCompleteNote({ skipped_unpaid: 0, skipped_overpaid: 0, skipped_empty: 0, skipped_discount: 0 })).toBeUndefined();
  });
});
