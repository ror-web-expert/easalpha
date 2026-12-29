import { describe, expect, it } from "vitest";
import { canCloseOrder } from "./purchasing-helpers";

// 29 Dec 2026 review: a partly received order could be neither cancelled nor finished. Close ends it as it stands.
describe("closing a purchase order", () => {
  const all = () => true;
  const only = (...held: string[]) => (...codes: string[]) => codes.some((c) => held.includes(c));
  it("is offered on a partly received order only", () => {
    expect(canCloseOrder("partial", all)).toBe(true);
    for (const status of ["draft", "sent", "received", "cancelled"]) expect(canCloseOrder(status, all)).toBe(false);
  });
  it("needs the right to edit orders, as cancel does", () => {
    expect(canCloseOrder("partial", only("PO_EDIT"))).toBe(true);
    expect(canCloseOrder("partial", only("purchasing.manage"))).toBe(true);
    expect(canCloseOrder("partial", only("PO_RECEIVE", "PO_PAYMENT"))).toBe(false);
  });
});
