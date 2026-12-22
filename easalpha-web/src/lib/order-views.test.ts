import { describe, expect, it } from "vitest";
import type { LocalOrder } from "@/lib/db";
import { amountDue, inView, isPaidUp, isPreparing, orderView, owesMoney, waiterCards } from "./order-views";

const o = (status: string, paid: number, total: number, extra: Partial<LocalOrder> = {}) => ({ status, paid_minor: paid, total_minor: total, ...extra }) as LocalOrder;

describe("the simple till's order views (22 Dec 2026)", () => {
  it("reads ?show= and starts on Open for anything else", () => {
    expect(orderView("unpaid")).toBe("unpaid");
    expect(orderView("preparing")).toBe("preparing");
    expect(orderView("nonsense")).toBe("open");
    expect(orderView(null)).toBe("open");
  });
  it("Preparing: placed or preparing, not ready, not refused by the server", () => {
    expect(isPreparing(o("placed", 0, 100))).toBe(true);
    expect(isPreparing(o("preparing", 100, 100))).toBe(true);
    expect(isPreparing(o("ready", 0, 100))).toBe(false);
    expect(isPreparing(o("preparing", 0, 100, { sync_status: "rejected" }))).toBe(false);
  });
  it("Preparing also holds an order paid at once while the kitchen still makes it, which is under Paid as well", () => {
    const paidCooking = o("paid", 100, 100, { cooking: true });
    expect(isPreparing(paidCooking)).toBe(true);
    expect(isPaidUp(paidCooking)).toBe(true);
    expect(inView(paidCooking, "preparing")).toBe(true);
    expect(isPreparing(o("served", 0, 100, { cooking: true }))).toBe(true);
    expect(isPreparing(o("paid", 100, 100, { cooking: false }))).toBe(false);
    expect(isPreparing(o("paid", 100, 100))).toBe(false);
    expect(isPreparing(o("voided", 0, 100, { cooking: true }))).toBe(false);
  });
  it("Preparing holds a ready order with items added since, while the kitchen makes them (review of 22 Dec 2026)", () => {
    expect(isPreparing(o("ready", 0, 100, { cooking: true }))).toBe(true);
    expect(isPreparing(o("ready", 0, 100, { cooking: false }))).toBe(false);
  });
  it("Unpaid: an open order kept for later and one completed unpaid both owe money; a draft, a void or a free order does not", () => {
    expect(owesMoney(o("preparing", 0, 1000))).toBe(true);
    expect(owesMoney(o("closed", 0, 1000))).toBe(true);
    expect(owesMoney(o("served", 400, 1000))).toBe(true);
    expect(owesMoney(o("closed", 1000, 1000))).toBe(false);
    expect(owesMoney(o("draft", 0, 1000))).toBe(false);
    expect(owesMoney(o("held", 0, 1000))).toBe(false);
    expect(owesMoney(o("voided", 0, 1000))).toBe(false);
    expect(owesMoney(o("refunded", 0, 1000))).toBe(false);
    expect(owesMoney(o("closed", 0, 0))).toBe(false);
  });
  it("Paid: completed with nothing left to pay; an order completed unpaid is never Paid", () => {
    expect(isPaidUp(o("closed", 1000, 1000))).toBe(true);
    expect(isPaidUp(o("paid", 1200, 1000))).toBe(true);
    expect(isPaidUp(o("refunded", 1000, 1000))).toBe(true);
    expect(isPaidUp(o("closed", 0, 1000))).toBe(false);
    expect(isPaidUp(o("closed", 1000, 1000, { sync_status: "rejected" }))).toBe(false);
    expect(isPaidUp(o("preparing", 1000, 1000))).toBe(false);
  });
  it("Open is every order not completed yet; All is everything", () => {
    expect(inView(o("held", 0, 100), "open")).toBe(true);
    expect(inView(o("closed", 0, 100), "open")).toBe(false);
    expect(inView(o("voided", 0, 100), "all")).toBe(true);
  });
  it("adds up what is still due", () => {
    expect(amountDue([o("preparing", 0, 1000), o("closed", 300, 1000), o("closed", 500, 500), o("voided", 0, 900)])).toBe(1700);
  });
});

describe("waiterCards", () => {
  const takers = [{ id: "w1", name: "Usman", role: "Waiter" }, { id: "w2", name: "Bilal", role: "Waiter" }, { id: "w3", name: "Asad", role: "Captain" }];
  it("counts each waiter's open orders and amount and the ones completed, busiest first, idle waiters by name", () => {
    const cards = waiterCards([
      o("preparing", 0, 1000, { waiter_id: "w2" }), o("ready", 0, 500, { waiter_id: "w2" }), o("closed", 800, 800, { waiter_id: "w2" }),
      o("served", 0, 700, { waiter_id: "w1" }), o("closed", 0, 900, { waiter_id: "w1" }),
      o("preparing", 0, 400), o("preparing", 0, 300, { waiter_id: "w1", sync_status: "rejected" }),
    ], takers);
    expect(cards.map((c) => [c.name, c.open, c.openMinor, c.done])).toEqual([["Bilal", 2, 1500, 1], ["Usman", 1, 700, 0], ["Asad", 0, 0, 0]]);
  });
  it("keeps a waiter who took an order today though they are off the till's list now", () => {
    const cards = waiterCards([o("preparing", 0, 1000, { waiter_id: "gone", waiter_name: "Kamran" })], takers);
    expect(cards[0]).toMatchObject({ id: "gone", name: "Kamran", open: 1 });
  });
});
