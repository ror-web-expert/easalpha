import { describe, expect, it } from "vitest";
import { lineBaseQty } from "./purchasing-helpers";

// 29 Dec 2026 review: the goods receipt's "In base" column guessed the base unit from the unit the line was written
// in, so 2 dz of a bun counted in pcs read "24 dz" and 5 kg of an item counted in kg read "5 g".
describe("a receipt line's quantity in the item's base unit", () => {
  it("uses the item's own base unit the API names", () => {
    expect(lineBaseQty({ base_quantity: "24.0", unit_code: "dz", base_unit_code: "pcs" })).toBe("24 pcs");
    expect(lineBaseQty({ base_quantity: "5.0", unit_code: "kg", base_unit_code: "kg" })).toBe("5 kg");
    expect(lineBaseQty({ base_quantity: "0.5", unit_code: "g", base_unit_code: "kg" })).toBe("0.5 kg");
  });
  it("still shows grams by the kilo and millilitres by the litre", () => {
    expect(lineBaseQty({ base_quantity: "2000.0", unit_code: "kg", base_unit_code: "g" })).toBe("2 kg");
    expect(lineBaseQty({ base_quantity: "250.0", unit_code: "g", base_unit_code: "g" })).toBe("250 g");
    expect(lineBaseQty({ base_quantity: "1500.0", unit_code: "l", base_unit_code: "ml" })).toBe("1.5 l");
  });
  it("keeps the old guess for a line that came without the code", () => {
    expect(lineBaseQty({ base_quantity: "2000.0", unit_code: "kg" })).toBe("2 kg");
    expect(lineBaseQty({ base_quantity: "12.0", unit_code: "pcs" })).toBe("12 pcs");
  });
});
