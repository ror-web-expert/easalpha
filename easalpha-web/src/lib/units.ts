// Stock quantities arrive as decimal strings in the item's base unit (g, ml, pcs). These helpers format and convert them.
import type { Unit } from "@/lib/types";

export type WeightDisplay = "auto" | "g" | "kg";
export type VolumeDisplay = "auto" | "ml" | "l";
export interface QtyDisplay { weight?: WeightDisplay; volume?: VolumeDisplay }

function num(n: number, maxDecimals: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: maxDecimals });
}

/** Pick the display unit for a base quantity: g >= 1000 shows as kg (3 decimals), ml >= 1000 as l. */
export function displayUnit(qty: number, baseCode: string | null | undefined, opts: QtyDisplay = {}): { code: string; factor: number; decimals: number } {
  const abs = Math.abs(qty);
  if (baseCode === "g") {
    const mode = opts.weight ?? "auto";
    if (mode === "kg" || (mode === "auto" && abs >= 1000)) return { code: "kg", factor: 1000, decimals: 3 };
    return { code: "g", factor: 1, decimals: 1 };
  }
  if (baseCode === "ml") {
    const mode = opts.volume ?? "auto";
    if (mode === "l" || (mode === "auto" && abs >= 1000)) return { code: "l", factor: 1000, decimals: 3 };
    return { code: "ml", factor: 1, decimals: 1 };
  }
  // A kg, l or custom base keeps three decimals so 2 g on a kg item reads 0.002 kg, not 0 kg.
  return { code: baseCode ?? "", factor: 1, decimals: baseCode === "pcs" ? 2 : 3 };
}

/** "1.5 kg", "250 g", "2 l", "12 pcs". Quantity is a decimal string or number in the base unit. */
export function formatBaseQty(qty: string | number | null | undefined, baseCode: string | null | undefined, opts: QtyDisplay = {}): string {
  const n = Number(qty ?? 0);
  if (!Number.isFinite(n)) return "";
  const u = displayUnit(n, baseCode, opts);
  return `${num(n / u.factor, u.decimals)} ${u.code}`.trim();
}

/** Quantity in a chosen (non-base) unit, e.g. a document line of 10 kg: "10 kg". */
export function formatUnitQty(qty: string | number | null | undefined, unitCode: string | null | undefined): string {
  const n = Number(qty ?? 0);
  if (!Number.isFinite(n)) return "";
  return `${num(n, 3)} ${unitCode ?? ""}`.trim();
}

/** Average cost per base unit (minor units, decimal string) shown per display unit: "Rs 600 / kg". */
export function formatUnitCost(costMinorPerBase: string | number | null | undefined, baseCode: string | null | undefined, formatMoney: (minor: number) => string): string {
  const c = Number(costMinorPerBase ?? 0);
  if (!Number.isFinite(c) || c === 0) return "-";
  const u = displayUnit(1000, baseCode); // force kg / l for weight and volume so the per-unit cost is readable
  return `${formatMoney(Math.round(c * u.factor))} / ${u.code}`;
}

type Sized = Pick<Unit, "factor_to_base"> & { id?: string; conversions?: Record<string, string> | null };

/**
 * How many of the item's base unit one `unit` holds, as Unit#factor_to on the server: kg on a g item is 1000, g on a
 * kg item 0.001. factor_to_base is measured against the smallest unit of the kind (g, ml, pcs), not against the item's
 * base unit, so it is only the answer when the item is counted in g, ml or pcs (review 5 Dec 2026: a kg item showed
 * "1 kg = 1000 kg" and pre-filled Rs 700,000 per kg).
 *
 * A stored conversion pair from `unit` to `base` comes first, exactly as on the server; the base factors are the
 * fallback. GET /units sends the pairs with each unit. 29 Dec 2026 review: the factors alone were used, so pet12 left
 * at factor 1 with "1 pet12 = 12 pcs" stored showed "1 pet12 = 1 pcs" and Rs 100 on a line the server stores as 12
 * bottles and Rs 1,200.
 */
export function factorTo(unit: Sized, base: Sized | null | undefined): number {
  if (unit.id && unit.id === base?.id) return 1;
  const pair = base?.id ? Number(unit.conversions?.[base.id]) : NaN;
  if (pair > 0 && Number.isFinite(pair)) return pair;
  return (Number(unit.factor_to_base) || 1) / (Number(base?.factor_to_base) || 1);
}

/** "1 kg = 1,000 g", "1 g = 0.001 kg"; null when the unit is the item's base unit itself. */
export function conversionLabel(unit: (Sized & { id: string; code: string }) | null | undefined, base: (Sized & { id: string; code: string }) | null | undefined): string | null {
  if (!unit || !base || unit.id === base.id) return null;
  return `1 ${unit.code} = ${num(factorTo(unit, base), 6)} ${base.code}`;
}

/** Quantity entered in `unit` expressed in the item's base unit. */
export function toBase(qty: number, unit: Sized, base: Sized | null | undefined): number {
  return qty * factorTo(unit, base);
}

/** Quantity in the item's base unit expressed in `unit`. */
export function fromBase(baseQty: number, unit: Sized, base: Sized | null | undefined): number {
  return baseQty / factorTo(unit, base);
}

/** A cost per one base unit expressed per one `unit` (70 paisa per g is Rs 700 per kg). */
export function costPerUnit(costPerBase: number, unit: Sized, base: Sized | null | undefined): number {
  return costPerBase * factorTo(unit, base);
}

export function unitsOfKind(units: Unit[] | undefined, kind: string | null | undefined): Unit[] {
  if (!units || !kind) return [];
  return units.filter((u) => u.kind === kind);
}

/** Signed quantity, e.g. "+1.5 kg" / "-250 g". */
export function formatSignedQty(qty: string | number | null | undefined, baseCode: string | null | undefined, opts: QtyDisplay = {}): string {
  const n = Number(qty ?? 0);
  const s = formatBaseQty(Math.abs(n), baseCode, opts);
  return n > 0 ? `+${s}` : n < 0 ? `-${s}` : s;
}
