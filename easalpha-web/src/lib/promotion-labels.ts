// What the admin Promotions page says about a promotion's coupon code.
// A promotion reaches an order only when the cashier types its coupon code on the till (POST /orders/:id/discounts
// with coupon_code). One saved without a code is applied to no order: neither the server nor the till applies it by
// itself. The page called such a promotion "Automatic" and the form said "Leave blank for an automatic promotion", so
// an owner who made a 20 percent happy hour that way believed customers were getting it (29 Dec 2026 review,
// orders-payments-server-7). Whether promotions without a code should be applied automatically, and by which rules,
// is the owner's decision; until it is made and built the page says what happens today.

/** True when the promotion can be applied to an order today: it has a coupon code for the cashier to type. */
export const promotionHasCode = (p: { coupon_code?: string | null }) => !!p.coupon_code?.trim();

/** The badge in place of the code on a promotion saved without one. */
export const NO_CODE_BADGE = "No code: not applied yet";

/** The same in a table cell. */
export const NO_CODE_CELL = "No code (not applied yet)";

/** The hint under the Coupon code field of the form. */
export const COUPON_CODE_HINT = "The cashier types this code on the till to apply the promotion. A promotion without a code is not applied to any order yet.";
