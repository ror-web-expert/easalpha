import type { Reservation } from "@/lib/types";

// Reservation deposits on the admin Reservations page. A deposit is a payment recorded on the customer's khata when
// the table is booked (deposit_payment_id). 29 Dec 2026 review: a deposit typed with no customer picked was saved on
// the booking and added to "Deposits held" while no money was recorded anywhere. The server now refuses it; the form
// does not offer it, and the card counts only money that was recorded (bookings saved before the fix keep the figure
// that was typed, shown on their row as not recorded).

/** True when the booking form holds a deposit that cannot be recorded: an amount with no customer picked. */
export function depositNeedsCustomer(form: { deposit_minor: number; customer: unknown | null }): boolean {
  return form.deposit_minor > 0 && !form.customer;
}

/** A deposit shown on a booking for which a payment was recorded. */
export function depositRecorded(r: Pick<Reservation, "deposit_minor" | "deposit_payment_id">): boolean {
  return r.deposit_minor > 0 && !!r.deposit_payment_id;
}

/** "Deposits held": the recorded deposits of the listed bookings that are not cancelled. */
export function depositsHeld(rows: Pick<Reservation, "status" | "deposit_minor" | "deposit_payment_id">[]): number {
  return rows.reduce((sum, r) => sum + (r.status !== "cancelled" && depositRecorded(r) ? r.deposit_minor : 0), 0);
}
