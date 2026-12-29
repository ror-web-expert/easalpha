import { describe, expect, it } from "vitest";
import type { Unit } from "@/lib/types";
import { countLineFigures, type CountLine } from "./stock-count-line";

// 29 Dec 2026 review (inventory-screens-4): a count line keeps what was counted in the unit the user picked (4.5 kg)
// and what the system expected in the item's base unit (5,000 g). The count document printed both with the line's
// unit and subtracted one from the other: Expected "5,000 kg", Difference "-4,995.5 kg".
const unit = (id: string, code: string, kind: Unit["kind"], factor: string, conversions?: Record<string, string>): Unit => ({ id, code, name: code, kind, factor_to_base: factor, is_base: factor === "1", archived_at: null, conversions });
const UNITS: Unit[] = [unit("g", "g", "weight", "1"), unit("kg", "kg", "weight", "1000"), unit("pcs", "pcs", "count", "1"), unit("dz", "dz", "count", "12")];
const line = (over: Partial<CountLine>): CountLine => ({ counted_qty: null, expected_qty: null, base_quantity: "0.0", unit_id: "g", unit_code: "g", base_unit_code: "g", ...over });

describe("countLineFigures", () => {
  it("shows what was expected in the unit the count was entered in", () => {
    // Chicken, kept in grams: 5,000 g on hand, counted as 4.5 kg. The ledger moved -500 g.
    const f = countLineFigures(line({ unit_id: "kg", unit_code: "kg", counted_qty: "4.5", expected_qty: "5000.0", base_quantity: "4500.0" }), UNITS);
    expect(f).toEqual({ expected: "5 kg", counted: "4.5 kg", difference: "-0.5 kg", direction: -1 });
  });

  it("does the same for dozens on an item kept in pieces", () => {
    const f = countLineFigures(line({ unit_id: "dz", unit_code: "dz", base_unit_code: "pcs", counted_qty: "10.0", expected_qty: "132.0", base_quantity: "120.0" }), UNITS);
    expect(f).toEqual({ expected: "11 dz", counted: "10 dz", difference: "-1 dz", direction: -1 });
  });

  it("and for a small unit on an item kept in a bigger one", () => {
    // Flour kept in kg and counted in grams: 2 kg expected, 2,500 g found.
    const f = countLineFigures(line({ unit_id: "g", unit_code: "g", base_unit_code: "kg", counted_qty: "2500.0", expected_qty: "2.0", base_quantity: "2.5" }), UNITS);
    expect(f).toEqual({ expected: "2,000 g", counted: "2,500 g", difference: "+500 g", direction: 1 });
  });

  it("leaves a count in the item's own unit as it was", () => {
    const f = countLineFigures(line({ counted_qty: "4500.0", expected_qty: "5000.0", base_quantity: "4500.0" }), UNITS);
    expect(f).toEqual({ expected: "5,000 g", counted: "4,500 g", difference: "-500 g", direction: -1 });
    expect(countLineFigures(line({ counted_qty: "5000.0", expected_qty: "5000.0", base_quantity: "5000.0" }), UNITS)).toMatchObject({ difference: "0 g", direction: 0 });
  });

  it("uses the conversion the count was saved with, even when the unit was changed afterwards", () => {
    // A crate held 24 pieces when 2 crates were counted (48 pcs stored); the unit now says 30.
    const units = [...UNITS, unit("crate", "crate", "count", "30")];
    const f = countLineFigures(line({ unit_id: "crate", unit_code: "crate", base_unit_code: "pcs", counted_qty: "2.0", expected_qty: "72.0", base_quantity: "48.0" }), units);
    expect(f).toEqual({ expected: "3 crate", counted: "2 crate", difference: "-1 crate", direction: -1 });
  });

  it("converts with the units list when nothing was found, a stored pair first", () => {
    const f = countLineFigures(line({ unit_id: "kg", unit_code: "kg", counted_qty: "0.0", expected_qty: "5000.0", base_quantity: "0.0" }), UNITS);
    expect(f).toEqual({ expected: "5 kg", counted: "0 kg", difference: "-5 kg", direction: -1 });
    // pet12 was left at factor 1 with the pair "1 pet12 = 12 pcs" stored: the pair is what the server converts with.
    const units = [...UNITS, unit("pet12", "pet12", "count", "1", { pcs: "12" })];
    const g = countLineFigures(line({ unit_id: "pet12", unit_code: "pet12", base_unit_code: "pcs", counted_qty: "0.0", expected_qty: "24.0", base_quantity: "0.0" }), units);
    expect(g).toEqual({ expected: "2 pet12", counted: "0 pet12", difference: "-2 pet12", direction: -1 });
  });

  it("falls back to the item's base unit when no conversion can be known", () => {
    // Nothing found and the units list has not arrived (or the unit was archived): the figures are still true.
    const f = countLineFigures(line({ unit_id: "kg", unit_code: "kg", counted_qty: "0.0", expected_qty: "5000.0", base_quantity: "0.0" }), undefined);
    expect(f).toEqual({ expected: "5 kg", counted: "0 kg", difference: "-5 kg", direction: -1 });
    const g = countLineFigures(line({ unit_id: "gone", unit_code: "sack", base_unit_code: "g", counted_qty: "0.0", expected_qty: "750.0", base_quantity: "0.0" }), UNITS);
    expect(g).toEqual({ expected: "750 g", counted: "0 sack", difference: "-750 g", direction: -1 });
  });

  it("does not hide a real difference that is too small for the line's unit", () => {
    // 0.4 g short on a line counted in kg would round to "0 kg".
    const f = countLineFigures(line({ unit_id: "kg", unit_code: "kg", counted_qty: "4.9996", expected_qty: "5000.0", base_quantity: "4999.6" }), UNITS);
    expect(f).toMatchObject({ difference: "-0.4 g", direction: -1 });
  });

  it("has nothing to compare on a draft", () => {
    expect(countLineFigures(line({ unit_id: "kg", unit_code: "kg", counted_qty: "4.5", base_quantity: "4500.0" }), UNITS)).toEqual({ expected: "-", counted: "4.5 kg", difference: "-", direction: null });
  });
});
