// What a refund may give back right now, for the till's Orders screen and the admin order drawer.
// A settled order returns what it still holds (what it was paid less what already went back). An open order never completed (no receipt number yet) can have its part
// payment back (the customer left): it stays open, owes it again, and can then be voided (final round, ledger#0). A
// reopened order gives back only what it was paid beyond its total (a line taken off): the server completes it only
// once that excess is back (409 order.overpaid), so the screens offer exactly that amount.

const SETTLED = ["paid", "closed", "refunded"];

export interface RefundOffer {
  amount_minor: number;
  /** True for an open order's excess, which must go back before the order can be completed. */
  excess: boolean;
}

type Money = { paid_minor: number; total_minor: number; settled_refunds_minor?: number | null };

/**
 * The money an order still holds. A part refund on a completed order leaves paid_minor as it was (it corrected the
 * sale and is not owed again); the server sends what such refunds gave back as settled_refunds_minor.
 */
export const heldMinor = (o: Money) => Math.max(o.paid_minor - (o.settled_refunds_minor ?? 0), 0);

/**
 * What an order holds above its total, as the server measures it (Orders::Transitions.overpaid_minor). Read from
 * paid_minor alone, a reopened order whose refunded line was then taken off looked overpaid by money already given
 * back: the till offered that refund a second time and would not complete the order (29 Dec 2026 review).
 */
export const overpaidMinor = (o: Money) => Math.max(heldMinor(o) - o.total_minor, 0);

export function refundOffer(o: Money & { status: string; receipt_number?: string | null }): RefundOffer | null {
  if (!(o.paid_minor > 0)) return null;
  if (SETTLED.includes(o.status)) return heldMinor(o) > 0 ? { amount_minor: heldMinor(o), excess: false } : null;
  if (o.paid_minor < o.total_minor && !o.receipt_number) return { amount_minor: o.paid_minor, excess: false };
  const excess = overpaidMinor(o);
  return excess > 0 ? { amount_minor: excess, excess: true } : null;
}

/** The note under "N orders completed" after Mark All Completed: what it left open, and what to do about it. */
export function bulkCompleteNote(r: { skipped_unpaid?: number; skipped_overpaid?: number; skipped_empty?: number; skipped_discount?: number }): string | undefined {
  const parts = [
    r.skipped_unpaid ? `${r.skipped_unpaid} unpaid left open; they complete through payment.` : "",
    r.skipped_overpaid ? `${r.skipped_overpaid} paid above ${r.skipped_overpaid === 1 ? "its" : "their"} total left open; refund the excess, then complete.` : "",
    // The server also leaves open an order with every item taken off, and one whose discounts are above the limit
    // with no manager behind them (29 Dec 2026): unsaid, they looked like orders the button had missed.
    r.skipped_empty ? `${r.skipped_empty} with no items left open; void ${r.skipped_empty === 1 ? "it" : "them"} with a reason.` : "",
    r.skipped_discount ? `${r.skipped_discount} with discounts above the limit left open; complete ${r.skipped_discount === 1 ? "it" : "each"} on the till with a manager's PIN, or take a discount off.` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" ") : undefined;
}
