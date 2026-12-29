// The Expected, Counted and Difference figures of one line of a stock count document.
import type { StockDocumentLine, Unit } from "@/lib/types";
import { factorTo, formatBaseQty, formatSignedQty, formatUnitQty } from "@/lib/units";

export type CountLine = Pick<StockDocumentLine, "counted_qty" | "expected_qty" | "base_quantity" | "unit_id" | "unit_code" | "base_unit_code">;
export interface CountFigures {
  expected: string;
  counted: string;
  difference: string;
  /** -1 less was found than expected, 1 more, 0 the same; null while there is nothing to compare (a draft). */
  direction: -1 | 0 | 1 | null;
}

/**
 * How many of the item's base unit one of the line's unit holds; null when it cannot be known.
 *
 * The line itself says what the server converted with when the count was saved (base_quantity is counted_qty in the
 * base unit), and that stays right when a custom unit is changed afterwards. A line where nothing was found has no
 * such pair of figures, so the units list answers, as it does on the count form.
 */
function unitFactor(l: CountLine, unit: Unit | undefined, base: Unit | undefined): number | null {
  if (l.base_unit_code && l.unit_code === l.base_unit_code) return 1;
  const counted = Number(l.counted_qty);
  const saved = counted !== 0 ? Number(l.base_quantity) / counted : NaN;
  if (saved > 0 && Number.isFinite(saved)) return saved;
  const listed = unit && base ? factorTo(unit, base) : NaN;
  return listed > 0 && Number.isFinite(listed) ? listed : null;
}

/**
 * 29 Dec 2026 review (inventory-screens-4): the server keeps counted_qty in the unit the user picked and expected_qty
 * in the item's base unit. The count document printed both with the line's unit and subtracted one from the other, so
 * chicken with 5,000 g on hand counted as 4.5 kg read Expected "5,000 kg", Difference "-4,995.5 kg". Expected and
 * Difference are now brought into the line's unit: "5 kg" and "-0.5 kg". The difference is base_quantity minus
 * expected_qty, which is what the ledger moved. Counts posted before this read right too: nothing stored changes.
 */
export function countLineFigures(l: CountLine, units: Unit[] | undefined): CountFigures {
  const counted = formatUnitQty(l.counted_qty, l.unit_code);
  if (l.expected_qty === null) return { expected: "-", counted, difference: "-", direction: null };
  const unit = units?.find((u) => u.id === l.unit_id);
  const baseCode = l.base_unit_code ?? units?.find((u) => u.kind === unit?.kind && u.is_base)?.code ?? "";
  const factor = unitFactor(l, unit, units?.find((u) => u.code === baseCode));
  const expectedBase = Number(l.expected_qty);
  // With no conversion to go by, the item's own unit is still a true figure.
  const expected = factor ? formatUnitQty(expectedBase / factor, l.unit_code) : formatBaseQty(expectedBase, baseCode);
  if (l.counted_qty === null) return { expected, counted, difference: "-", direction: null };
  const diffBase = Number(l.base_quantity) - expectedBase;
  const direction = diffBase < 0 ? -1 : diffBase > 0 ? 1 : 0;
  const diff = factor ? diffBase / factor : null;
  // 0.4 g short on a line counted in kg would print as "0 kg": a difference that small is shown in the base unit.
  const inLineUnit = diff !== null && (direction === 0 || Math.abs(diff) >= 0.0005);
  const difference = inLineUnit ? `${diff > 0 ? "+" : ""}${formatUnitQty(diff, l.unit_code)}` : formatSignedQty(diffBase, baseCode);
  return { expected, counted, difference, direction };
}
