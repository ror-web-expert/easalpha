import { describe, expect, it } from "vitest";
import { CALC_START, calcPress, dayRows, dayText } from "./till-tools";
import type { MyTill } from "./types";

const press = (keys: string) => [...keys].reduce(calcPress, CALC_START).shown;
describe("the calculator", () => {
  it("works from left to right and keeps decimals clean", () => {
    expect(press("2+3×4=")).toBe("20");
    expect(press(".1+.2=")).toBe("0.3");
    expect(press("1500-280=")).toBe("1220");
  });
  it("lets a second operator replace the first, deletes a digit, clears, and survives a division by zero", () => {
    expect(press("9+-4=")).toBe("5");
    expect(press("125⌫")).toBe("12");
    expect(press("12C")).toBe("0");
    expect(press("5÷0=")).toBe("Error");
    expect(press("5÷0=7")).toBe("7");
  });
});

const till = { business_day: "2026-12-31", orders_taken_today: 4, payments_today: 3, collected_today_minor: 150000, by_method: { cash: 100000, bank_transfer: 50000 }, refunds_by_method: { cash: 20000 }, drawer_balance_minor: 380000 } as unknown as MyTill;
describe("daily sales", () => {
  it("lists each method, what went back through it, and the drawer", () => {
    expect(dayRows(till, "PKR").map((r) => `${r.label} ${r.value}`)).toEqual(["Orders taken 4", "Payments 3", "Collected Rs 1,500", "Cash Rs 1,000", "Cash refunded -Rs 200", "Bank transfer Rs 500", "In my drawer Rs 3,800"]);
  });
  it("writes the same rows for WhatsApp", () => {
    const text = dayText(till, { business: "Sky Cafe", cashier: "Amir" }, "PKR");
    expect(text).toContain("*Sky Cafe*");
    expect(text).toContain("Cashier: Amir");
    expect(text).toContain("Cash refunded: -Rs 200");
  });
});
