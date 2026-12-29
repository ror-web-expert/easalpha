import { describe, expect, it } from "vitest";
import { hasMethodRefunds, methodNetRows, methodNetText, methodNetTotals } from "./method-refunds";
import { zMethodRows } from "./z-report-rows";

// 30 Dec 2026, the client's report: refunds were not separated by payment method.
describe("refunds per payment method", () => {
  const collected = { cash: 52200, card: 52200 };
  const refunds = { cash: 10000, bank: 5000 };

  it("gives each method what it took, what went back and what it keeps, and a row to a method that only refunded", () => {
    const rows = methodNetRows(collected, refunds);
    expect(rows).toEqual([
      { code: "card", collected_minor: 52200, refunds_minor: 0, net_minor: 52200 },
      { code: "cash", collected_minor: 52200, refunds_minor: 10000, net_minor: 42200 },
      { code: "bank", collected_minor: 0, refunds_minor: 5000, net_minor: -5000 },
    ]);
    expect(methodNetTotals(rows)).toEqual({ collected_minor: 104400, refunds_minor: 15000, net_minor: 89400 });
  });

  it("has nothing to add when no money went back, and reads an old report with no refunds sent", () => {
    expect(hasMethodRefunds(undefined)).toBe(false);
    expect(hasMethodRefunds({ cash: 0 })).toBe(false);
    expect(hasMethodRefunds(refunds)).toBe(true);
    expect(methodNetRows(collected, undefined).map((r) => r.net_minor)).toEqual([52200, 52200]);
  });

  it("writes one method on one line", () => {
    const money = (v: number) => `Rs ${v / 100}`;
    const [card, cash] = methodNetRows(collected, refunds);
    expect(methodNetText(card, "Card", money)).toBe("Card Rs 522");
    expect(methodNetText(cash, "Cash", money)).toBe("Cash Rs 422 (Rs 522 less Rs 100 refunded)");
  });

  it("lists a Z report's methods with their refunds and net under them", () => {
    const z = { by_payment_method: collected, refunds_by_payment_method: { cash: 10000 }, payment_method_names: { card: "Card", cash: "Cash" } };
    expect(zMethodRows(z).map((r) => [r.label, r.minor, r.kind])).toEqual([
      ["Card", 52200, "collected"],
      ["Cash", 52200, "collected"], ["Cash refunds", -10000, "refunds"], ["Cash net", 42200, "net"],
    ]);
    expect(zMethodRows({ by_payment_method: collected }).map((r) => r.kind)).toEqual(["collected", "collected"]);
  });
});
