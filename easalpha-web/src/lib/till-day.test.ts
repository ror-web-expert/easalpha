import { describe, expect, it } from "vitest";
import { dayCards, dayMessage, dayPrintLines, daySections, shiftDay, type TillDay } from "./till-day";
import { row } from "./print";
import { CALC_START, calcPress } from "./till-tools";

const day: TillDay = {
  day: "2026-12-30", live: false, starts_at: "2026-12-30T01:01:00Z", ends_at: "2026-12-30T21:01:00Z",
  sales: { total_minor: 95000, orders: 3, subtotal_minor: 100000, discount_minor: 5000, charges_minor: 0, refunds_minor: 0 },
  collected: { total_minor: 70000, orders_minor: 60000, accounts_minor: 10000, methods: [{ name: "Cash", count: 2, amount_minor: 60000 }] },
  khata: { orders: 1, amount_minor: 35000 }, open: { orders: 1, amount_minor: 20000 }, cancelled: { orders: 1, amount_minor: 9000 },
  order_sales: { total_minor: 95000, methods: [{ name: "Cash", kind: "cash", orders: 2, amount_minor: 60000 }], charged_minor: 60000, khata: { orders: 1, amount_minor: 35000 }, unpaid: { orders: 0, amount_minor: 0 }, over_minor: 0 },
  items: [{ name: "Karahi", deal: false, category: "Main", quantity: 2, unit: "pc", amount_minor: 60000, orders: 2 }, { name: "Family", deal: true, category: null, quantity: 1, unit: "pc", amount_minor: 40000, orders: 1 }],
  order_types: [{ order_type: "dine_in", orders: 3, amount_minor: 95000 }], cash: null, day_book: null,
};

describe("the Daily sales tabs", () => {
  it("counts days over a month's end", () => {
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("shows completed sales, what came in, khata and open orders on the cards", () => {
    expect(dayCards(day).map((c) => c.label)).toEqual(["Total sales", "Collected", "Khata", "Unpaid"]);
    expect(dayCards(day)[0].sub).toBe("3 orders completed");
  });
  it("lists deals first, each group with its subtotal", () => {
    const s = daySections(day, "items");
    expect(s.map((x) => x.title)).toEqual(["Deals", "Main"]);
    expect(s[1].rows.map((r) => r.label)).toEqual(["2 × Karahi", "Subtotal"]);
  });
  it("leaves the money tabs empty when the server sent none", () => {
    expect(daySections(day, "cash")).toEqual([]);
    expect(daySections(day, "book")).toEqual([]);
  });
  it("sends and prints the same figures", () => {
    const text = dayMessage(day, "report", { business: "Demo", user: "Bilal" });
    const slip = dayPrintLines(day, "report", { business: "Demo" }, 48, row).map((l) => ("text" in l ? l.text : "")).join("\n");
    for (const r of daySections(day, "report").flatMap((s) => s.rows)) { expect(text).toContain(r.value); expect(slip).toContain(r.value); }
    expect(text).toContain("Sent by Bilal from EasAlpha");
  });
  it("cuts a very long list in the message but keeps its subtotal", () => {
    const items = Array.from({ length: 90 }, (_, i) => ({ ...day.items[0], name: `Dish ${i}` }));
    const text = dayMessage({ ...day, items }, "items", {});
    expect(text).toContain("and 51 more");
    expect(text).toContain("Subtotal");
  });
});

it("works percent as a counter calculator does", () => {
  const run = (keys: string) => [...keys].reduce(calcPress, CALC_START).shown;
  expect(run("500+10%=")).toBe("550");
  expect(run("200×5%=")).toBe("10");
  expect(run("50%")).toBe("0.5");
});
