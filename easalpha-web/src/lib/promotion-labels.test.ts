import { describe, expect, it } from "vitest";
import { COUPON_CODE_HINT, NO_CODE_BADGE, NO_CODE_CELL, promotionHasCode } from "./promotion-labels";

// 29 Dec 2026 review (orders-payments-server-7): a promotion without a coupon code is applied to no order, and the
// admin page must not call it automatic.
describe("promotion labels", () => {
  it("counts a promotion as usable only when it has a coupon code", () => {
    expect(promotionHasCode({ coupon_code: "HAPPY20" })).toBe(true);
    expect(promotionHasCode({ coupon_code: null })).toBe(false);
    expect(promotionHasCode({ coupon_code: "  " })).toBe(false);
    expect(promotionHasCode({})).toBe(false);
  });

  it("never promises that a promotion without a code is applied by itself", () => {
    for (const words of [NO_CODE_BADGE, NO_CODE_CELL, COUPON_CODE_HINT]) {
      expect(words).not.toMatch(/automatic/i);
      expect(words).toMatch(/not applied/);
    }
    expect(COUPON_CODE_HINT).toMatch(/cashier types this code/);
  });
});
