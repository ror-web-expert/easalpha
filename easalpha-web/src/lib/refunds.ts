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

/**
 * Stock on a refund (owner's rule, 30 Dec 2026). A refund is for food that was made: what the order took stays out
 * of stock as waste. Only a full refund of a settled order can give the items back, and only when the cashier says
 * the order was cancelled before it was made (punched by mistake and already paid). The dialogs offer that choice
 * exactly where the server would act on it.
 */
export function refundCanRestock(o: Money & { status: string }, amount_minor: number): boolean {
  return SETTLED.includes(o.status) && amount_minor > 0 && amount_minor >= heldMinor(o);
}

export const RESTOCK_OFF_LABEL = "Food was made: stock stays out as waste";
export const RESTOCK_ON_LABEL = "Cancelled before it was made: items go back to stock";
export const RESTOCK_HINT = "A refund keeps the order's stock out as waste. Switch on only for an order punched by mistake that the kitchen never made.";

/** What the till says after a refund, from the server's stock_action (returned, waste, none). */
export function refundDoneNote(stock_action: string | null | undefined): string | undefined {
  if (stock_action === "returned") return "The items went back to stock.";
  if (stock_action === "waste") return "The stock stays out as waste.";
  return undefined;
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

// The till a cash refund leaves (30 Dec 2026, the client's list: a refund came off the sales and not off the cash). A
// refund from the admin page by someone with no till open went to the company's cash, so no till's expected cash went
// down though the notes left a drawer. The admin page now names the till; the server refuses when several are open
// and none is named.
export interface OpenTill { id: string; cashier_name?: string | null; opened_at?: string | null }
/** The value sent for "not from a till": the cash came from the company's cash (the office or the safe). */
export const NO_TILL = "none";
/** The till chosen for the manager: the only open one. With several open nothing is chosen, so the manager says which. */
export const defaultRefundTill = (tills: OpenTill[]): string => (tills.length === 1 ? tills[0].id : "");
/** A cash refund with several tills open cannot be sent until one is chosen. */
export const refundNeedsTill = (cash: boolean, tills: OpenTill[], chosen: string): boolean => cash && tills.length > 1 && !chosen;
/** "Ali's till": a till by the cashier who opened it. */
export const tillLabel = (t: OpenTill): string => (t.cashier_name?.trim() ? `${t.cashier_name.trim()}'s till` : "Open till");
