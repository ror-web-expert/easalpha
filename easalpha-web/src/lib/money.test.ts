import { describe, expect, it } from "vitest";
import { formatMoney, formatUnitPrice } from "./money";

describe("formatUnitPrice", () => {
  it("keeps paisa on a unit price so the line adds up (2 g at Rs 1.50 is Rs 3)", () => {
    expect(formatMoney(150)).toBe("Rs 2"); // why a unit price needs its own format
    expect(formatUnitPrice(150)).toBe("Rs 1.50");
    expect(formatUnitPrice(70_000)).toBe("Rs 700");
    expect(formatUnitPrice(-150)).toBe("-Rs 1.50");
    expect(formatUnitPrice(150, "USD")).toBe("$1.50");
  });
  it("shows a price per gram or ml below one rupee instead of rounding it to Rs 0", () => {
    expect(formatUnitPrice(45)).toBe("Rs 0.45");
    expect(formatUnitPrice(4.5)).toBe("Rs 0.045");
    expect(formatUnitPrice(0.4)).toBe("Rs 0.004");
    expect(formatUnitPrice(1234.5)).toBe("Rs 12.35");
    expect(formatUnitPrice(0.45, "USD")).toBe("$0.0045");
  });
});
