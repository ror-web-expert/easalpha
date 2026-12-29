import { describe, expect, it } from "vitest";
import { pickedItemCost } from "./purchasing";
import type { StockItem, Unit } from "@/lib/types";

// 29 Dec 2026 review: a picked item's cost was worked out from the purchase unit embedded in the item, which carries
// no stored conversions. A carton saved as "1 carton = 12 pcs" whose Factor to base still read 1 was priced as one piece.
describe("the cost a picked item starts with on a purchase line", () => {
  const pcs = { id: "u-pcs", code: "pcs", kind: "count", factor_to_base: "1" };
  const cartonInItem = { id: "u-ctn", code: "ctn", kind: "count", factor_to_base: "1" };
  const cartonListed = { ...cartonInItem, conversions: { "u-pcs": "12" } };
  const item = { id: "i1", name: "Cola", base_unit: pcs, purchase_unit: cartonInItem, avg_cost_minor_per_base: "10000" } as unknown as StockItem;

  it("uses the conversion stored on the unit in the units list", () => {
    expect(pickedItemCost(item, [pcs, cartonListed] as unknown as Unit[])).toBe(120000);
  });
  it("falls back to the item's own copy of the unit while the units list is not loaded", () => {
    expect(pickedItemCost(item, undefined)).toBe(10000);
  });
  it("prices an item with no purchase unit by its base unit", () => {
    expect(pickedItemCost({ ...item, purchase_unit: null } as unknown as StockItem, [pcs, cartonListed] as unknown as Unit[])).toBe(10000);
  });
});
