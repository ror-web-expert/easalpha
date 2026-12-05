import { describe, expect, it } from "vitest";
import { conversionLabel, costPerUnit, factorTo, formatBaseQty, fromBase, toBase } from "./units";

const u = (id: string, code: string, factor: number) => ({ id, code, factor_to_base: String(factor) });
const g = u("g", "g", 1), kg = u("kg", "kg", 1000), pcs = u("pcs", "pcs", 1), dz = u("dz", "dz", 12);

// Review 5 Dec 2026: factor_to_base is measured against g / ml / pcs, so an item counted in kg must divide by its own base.
describe("units against the item's own base unit", () => {
  it("converts kg and g both ways on a g item and on a kg item", () => {
    expect(factorTo(kg, g)).toBe(1000);
    expect(factorTo(g, kg)).toBe(0.001);
    expect(factorTo(kg, kg)).toBe(1);
    expect(toBase(5, kg, kg)).toBe(5);        // 5 kg of Demo Chicken is 5 in its base, not 5,000
    expect(toBase(500, g, kg)).toBe(0.5);
    expect(fromBase(5, kg, kg)).toBe(5);       // receiving 5 kg outstanding pre-fills 5, not 0.005
    expect(fromBase(2500, kg, g)).toBe(2.5);
  });

  it("prices per chosen unit from the cost per base", () => {
    expect(costPerUnit(70_000, kg, kg)).toBe(70_000);   // Rs 700 per kg stays Rs 700 per kg (was Rs 700,000)
    expect(costPerUnit(70, kg, g)).toBe(70_000);        // 70 paisa per g is Rs 700 per kg
    expect(costPerUnit(10_000, dz, pcs)).toBe(120_000);  // Rs 100 a piece is Rs 1,200 a dozen
  });

  it("labels the conversion the right way round and hides it for the base itself", () => {
    expect(conversionLabel(kg, g)).toBe("1 kg = 1,000 g");
    expect(conversionLabel(g, kg)).toBe("1 g = 0.001 kg");
    expect(conversionLabel(kg, kg)).toBeNull();
  });

  it("shows a few grams on a kg item instead of 0 kg", () => {
    expect(formatBaseQty("0.002", "kg")).toBe("0.002 kg");
    expect(formatBaseQty("27460", "g")).toBe("27.46 kg");
  });
});
