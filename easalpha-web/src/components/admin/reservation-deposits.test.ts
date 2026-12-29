import { describe, expect, it } from "vitest";
import type { Reservation } from "@/lib/types";
import { depositNeedsCustomer, depositRecorded, depositsHeld } from "./reservation-deposits";

// 29 Dec 2026 review (ledger-server-8, online-delivery-guests-5, screens-ops-3): a deposit typed on a booking with no
// customer was saved and counted under "Deposits held" although no payment was recorded.

describe("depositNeedsCustomer", () => {
  it("blocks Book while a deposit is typed and no customer is picked", () => {
    expect(depositNeedsCustomer({ deposit_minor: 200000, customer: null })).toBe(true);
    expect(depositNeedsCustomer({ deposit_minor: 200000, customer: { id: "c1" } })).toBe(false);
    expect(depositNeedsCustomer({ deposit_minor: 0, customer: null })).toBe(false);
  });
});

describe("depositsHeld", () => {
  const rows: Pick<Reservation, "status" | "deposit_minor" | "deposit_payment_id">[] = [
    { status: "booked", deposit_minor: 100000, deposit_payment_id: "pay1" },
    { status: "confirmed", deposit_minor: 50000, deposit_payment_id: "pay2" },
    { status: "booked", deposit_minor: 200000, deposit_payment_id: null }, // typed before the fix: no money was recorded
    { status: "cancelled", deposit_minor: 70000, deposit_payment_id: "pay3" },
    { status: "booked", deposit_minor: 0, deposit_payment_id: null },
  ];

  it("adds up only the deposits a payment was recorded for, of bookings that are not cancelled", () => {
    expect(depositsHeld(rows)).toBe(150000);
    expect(depositsHeld([])).toBe(0);
  });

  it("tells a recorded deposit from a figure that was only typed", () => {
    expect(rows.map(depositRecorded)).toEqual([true, true, false, true, false]);
  });
});
