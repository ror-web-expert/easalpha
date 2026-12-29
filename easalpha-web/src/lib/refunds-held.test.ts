import { describe, expect, it } from "vitest";
import { heldMinor, overpaidMinor, refundOffer } from "./refunds";

// 29 Dec 2026 review (ledger-server-2): burger Rs 522 and chai Rs 92.80 paid, the chai refunded while the order was
// completed (paid_minor stays Rs 614.80 by design), the order reopened and the chai line taken off. Read from
// paid_minor alone the order looked Rs 92.80 overpaid: the till offered that refund again and would not complete it,
// and the server made the same demand. Both now measure what the order still holds
// (easalpha-api/spec/requests/api/v1/part_refund_then_reopen_spec.rb).
const reopened = { status: "served", paid_minor: 61_480, total_minor: 52_200, receipt_number: "261229-B1-1" };

describe("an order part refunded while completed, then reopened", () => {
  it("is not overpaid once the refunded line is off: nothing is offered and it can be completed", () => {
    const o = { ...reopened, settled_refunds_minor: 9_280 };
    expect(heldMinor(o)).toBe(52_200);
    expect(overpaidMinor(o)).toBe(0);
    expect(refundOffer(o)).toBeNull();
  });

  it("offers only what it still holds above its total", () => {
    const o = { ...reopened, settled_refunds_minor: 5_000 }; // Rs 50 went back before; Rs 42.80 more is above the total
    expect(overpaidMinor(o)).toBe(4_280);
    expect(refundOffer(o)).toEqual({ amount_minor: 4_280, excess: true });
  });

  it("reads as before when nothing was refunded, or the till has no figure for it", () => {
    expect(overpaidMinor(reopened)).toBe(9_280);
    expect(refundOffer(reopened)).toEqual({ amount_minor: 9_280, excess: true });
    expect(refundOffer({ ...reopened, settled_refunds_minor: null })).toEqual({ amount_minor: 9_280, excess: true });
    expect(overpaidMinor({ paid_minor: 52_200, total_minor: 52_200 })).toBe(0);
    expect(overpaidMinor({ paid_minor: 10_000, total_minor: 52_200 })).toBe(0);
  });
});

describe("a completed order's refund offer", () => {
  it("is what the order still holds, not what it was first paid", () => {
    expect(refundOffer({ status: "closed", paid_minor: 61_480, total_minor: 61_480, settled_refunds_minor: 9_280 })).toEqual({ amount_minor: 52_200, excess: false });
    expect(refundOffer({ status: "paid", paid_minor: 61_480, total_minor: 61_480 })).toEqual({ amount_minor: 61_480, excess: false });
    expect(refundOffer({ status: "closed", paid_minor: 61_480, total_minor: 61_480, settled_refunds_minor: 61_480 })).toBeNull();
  });
});
