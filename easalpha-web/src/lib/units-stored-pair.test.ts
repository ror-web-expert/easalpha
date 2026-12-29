import { describe, expect, it } from "vitest";
import { conversionLabel, costPerUnit, factorTo, fromBase, toBase } from "./units";

// 29 Dec 2026 review (recipes-analysis-screens-5): the server converts with the stored conversion pair first and the
// base factors only when there is none (Unit#factor_to). The screens used the base factors alone, so a unit whose pair
// differs from its Factor to base (pet12 left at factor 1, then "1 pet12 = 12 pcs" saved under Add Conversion) showed
// "1 pet12 = 1 pcs" and a cost of one bottle where the server stores and deducts twelve.
const pcs = { id: "pcs", code: "pcs", factor_to_base: "1.0", conversions: { pet12: "0.083333333", dz: "0.083333333" } };
const dz = { id: "dz", code: "dz", factor_to_base: "12.0", conversions: { pcs: "12.0" } };
const pet12 = { id: "pet12", code: "pet12", factor_to_base: "1.0", conversions: { pcs: "12.0" } };
const g = { id: "g", code: "g", factor_to_base: "1.0", conversions: { kg: "0.001" } };
const kg = { id: "kg", code: "kg", factor_to_base: "1000.0", conversions: { g: "1000.0" } };

describe("units convert with the stored pair first, as the server does", () => {
  it("uses the pair where it differs from the Factor to base", () => {
    expect(factorTo(pet12, pcs)).toBe(12);
    expect(toBase(1, pet12, pcs)).toBe(12);            // a recipe line of 1 pet12 is 12 bottles
    expect(fromBase(24, pet12, pcs)).toBe(2);          // 24 bottles still to come are 2 packs
    expect(costPerUnit(10_000, pet12, pcs)).toBe(120_000); // Rs 100 a bottle is Rs 1,200 a pack, not Rs 100
    expect(conversionLabel(pet12, pcs)).toBe("1 pet12 = 12 pcs");
  });

  it("falls back to the base factors where no pair is stored for the two units", () => {
    expect(factorTo(pet12, dz)).toBeCloseTo(1 / 12, 9); // no pet12 to dz pair: the server divides the base factors too
    expect(factorTo(kg, g)).toBe(1000);
    expect(factorTo(g, kg)).toBe(0.001);
    expect(factorTo({ factor_to_base: "1000" }, { factor_to_base: "1" })).toBe(1000); // a unit sent without its pairs
    expect(factorTo({ id: "bag", factor_to_base: "25000", conversions: {} }, kg)).toBe(25);
  });

  it("is 1 for the item's own base unit and ignores a pair that is not a positive number", () => {
    expect(factorTo(kg, kg)).toBe(1);
    expect(factorTo({ id: "x", factor_to_base: "6", conversions: { pcs: "0" } }, pcs)).toBe(6);
    expect(factorTo({ id: "x", factor_to_base: "6", conversions: { pcs: "abc" } }, pcs)).toBe(6);
    expect(factorTo(dz, null)).toBe(12);
  });
});
