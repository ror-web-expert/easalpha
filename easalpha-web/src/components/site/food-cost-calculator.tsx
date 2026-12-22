"use client";
import { useId, useState } from "react";
import { Plus, RotateCcw, Trash2, X } from "lucide-react";
import { CARD } from "./sections";

// The free food cost calculator on /food-cost-calculator (SEO work order, 22 Dec 2026): ingredient costs for one batch,
// the plates it gives, the menu price and a target percent in; batch cost, cost per serving, food cost percent and the
// price the target would need out. Everything runs in the browser; nothing is sent anywhere.

export interface IngredientRow { id: number; name: string; cost: string }
export interface FoodCostInput { rows: { name: string; cost: string | number }[]; servings: string | number; price: string | number; target: string | number }
export interface FoodCostResult {
  batchCost: number;
  servings: number;
  perServing: number;
  /** The percent the price is set at, or null with no price entered. */
  percent: number | null;
  target: number;
  suggestedPrice: number;
  price: number | null;
  /** Rows with a cost, so a blank line never counts. */
  counted: number;
}

/** A number from a field: blank or nonsense is 0, never NaN. */
export const num = (v: string | number): number => { const n = typeof v === "number" ? v : parseFloat(String(v).replace(/,/g, "")); return Number.isFinite(n) ? n : 0; };

/** The arithmetic of the page: batch cost, cost per serving, food cost percent and the price a target needs. */
export function computeFoodCost(input: FoodCostInput): FoodCostResult {
  const costs = input.rows.map((r) => num(r.cost)).filter((c) => c > 0);
  const batchCost = costs.reduce((s, c) => s + c, 0);
  const servings = Math.max(1, Math.floor(num(input.servings)) || 1);
  const perServing = batchCost / servings;
  const target = Math.min(99, Math.max(1, num(input.target) || 30));
  const priceRaw = num(input.price);
  const price = priceRaw > 0 ? priceRaw : null;
  const percent = price ? (perServing / price) * 100 : null;
  return { batchCost, servings, perServing, percent, target, suggestedPrice: perServing / (target / 100), price, counted: costs.length };
}

export const EXAMPLE_ROWS: { name: string; cost: string }[] = [
  { name: "Chicken, 3 kg", cost: "2160" }, { name: "Basmati rice, 2.5 kg", cost: "1000" }, { name: "Yoghurt, 1 kg", cost: "300" }, { name: "Onions, 1.5 kg", cost: "180" },
  { name: "Tomatoes, 1 kg", cost: "160" }, { name: "Cooking oil, 500 ml", cost: "280" }, { name: "Ginger, garlic, chilli, herbs", cost: "170" }, { name: "Spices, salt and colour", cost: "150" }, { name: "Gas for the pot", cost: "120" },
];
export const EXAMPLE = { servings: "12", price: "950", target: "33" };

const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n: number) => `${n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

/** One sentence that says what the numbers mean, for the screen reader and for anyone who skips the tiles. */
export function reading(r: FoodCostResult, cur: string): string {
  if (!r.counted) return "Enter the cost of each ingredient to see the cost per serving.";
  const per = `${cur} ${money(r.perServing)} a serving`;
  if (r.percent == null) return `${per}. At a ${pct(r.target)} target the menu price would be ${cur} ${money(r.suggestedPrice)} before tax. Enter the menu price to see the food cost percent.`;
  const gap = r.percent - r.target;
  if (gap > 0.05) return `${per}, which is ${pct(r.percent)} of the ${cur} ${money(r.price!)} price, ${pct(gap)} above the ${pct(r.target)} target. The target needs ${cur} ${money(r.suggestedPrice)}, or a cheaper batch.`;
  if (gap < -0.05) return `${per}, which is ${pct(r.percent)} of the ${cur} ${money(r.price!)} price, under the ${pct(r.target)} target with ${pct(-gap)} to spare.`;
  return `${per}, which is ${pct(r.percent)} of the price: right on the ${pct(r.target)} target.`;
}

const LABEL = "block text-sm font-semibold text-[#0B1F3A]";
const FIELD = "mt-1.5 h-12 w-full rounded-xl border border-[#D5DDE8] bg-white px-4 text-[16px] text-[#0B1F3A] tabular-nums shadow-sm outline-none transition focus:border-[#FF7A1A] focus:ring-4 focus:ring-[#FF7A1A]/20";
const ICON_BTN = "inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#D5DDE8] bg-white text-slate-500 transition hover:border-[#0B1F3A] hover:text-[#0B1F3A] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FF7A1A]/30";
const TEXT_BTN = "inline-flex h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FF7A1A]/30";

let nextId = 1;
const withIds = (rows: { name: string; cost: string }[]): IngredientRow[] => rows.map((r) => ({ ...r, id: nextId++ }));

export function FoodCostCalculator() {
  const uid = useId();
  const [cur, setCur] = useState("Rs");
  const [rows, setRows] = useState<IngredientRow[]>(() => withIds(EXAMPLE_ROWS));
  const [servings, setServings] = useState(EXAMPLE.servings);
  const [price, setPrice] = useState(EXAMPLE.price);
  const [target, setTarget] = useState(EXAMPLE.target);
  const r = computeFoodCost({ rows, servings, price, target });
  const over = r.percent != null && r.percent > r.target + 0.05;

  const update = (id: number, patch: Partial<IngredientRow>) => setRows((rs) => rs.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const remove = (id: number) => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.id !== id) : [{ id: nextId++, name: "", cost: "" }]));
  const add = () => setRows((rs) => [...rs, { id: nextId++, name: "", cost: "" }]);
  const clear = () => { setRows(withIds([{ name: "", cost: "" }, { name: "", cost: "" }, { name: "", cost: "" }])); setServings("1"); setPrice(""); setTarget("30"); };
  const example = () => { setRows(withIds(EXAMPLE_ROWS)); setServings(EXAMPLE.servings); setPrice(EXAMPLE.price); setTarget(EXAMPLE.target); setCur("Rs"); };

  return (
    <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
      <div className={`p-6 sm:p-8 ${CARD} hover:translate-y-0`}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="text-xl font-extrabold text-[#0B1F3A]">What goes into the batch</h2>
          <div className="flex gap-2">
            <button type="button" onClick={example} className={`${TEXT_BTN} border border-[#D5DDE8] text-[#0B1F3A] hover:border-[#0B1F3A]`}><RotateCcw className="h-4 w-4" aria-hidden /> Reset to example</button>
            <button type="button" onClick={clear} className={`${TEXT_BTN} text-slate-600 hover:text-[#0B1F3A]`}><X className="h-4 w-4" aria-hidden /> Clear</button>
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-[120px_1fr]">
          <div>
            <label htmlFor={`${uid}-cur`} className={LABEL}>Currency</label>
            <input id={`${uid}-cur`} value={cur} onChange={(e) => setCur(e.target.value)} maxLength={4} className={FIELD} />
          </div>
          <div>
            <label htmlFor={`${uid}-servings`} className={LABEL}>Servings the batch gives</label>
            <input id={`${uid}-servings`} type="number" inputMode="numeric" min={1} step={1} value={servings} onChange={(e) => setServings(e.target.value)} className={FIELD} />
            <p className="mt-1 text-xs text-slate-500">For a dish made one at a time, leave it at 1.</p>
          </div>
        </div>

        <fieldset className="mt-6">
          <legend className={LABEL}>Ingredients and their cost for the whole batch</legend>
          <p className="mt-1 text-xs text-slate-500">Use the price you last paid for the amount used, after trimming. Blank rows are ignored.</p>
          <ul className="mt-3 space-y-2.5">
            {rows.map((row, i) => (
              <li key={row.id} className="grid grid-cols-[1fr_minmax(96px,120px)_48px] gap-2 sm:grid-cols-[1fr_150px_48px]">
                <div>
                  <label htmlFor={`${uid}-name-${row.id}`} className="sr-only">Ingredient {i + 1} name</label>
                  <input id={`${uid}-name-${row.id}`} value={row.name} placeholder={`Ingredient ${i + 1}`} onChange={(e) => update(row.id, { name: e.target.value })} className={`${FIELD} mt-0`} />
                </div>
                <div>
                  <label htmlFor={`${uid}-cost-${row.id}`} className="sr-only">Ingredient {i + 1} cost</label>
                  <input id={`${uid}-cost-${row.id}`} type="number" inputMode="decimal" min={0} step="any" value={row.cost} placeholder="Cost" onChange={(e) => update(row.id, { cost: e.target.value })} className={`${FIELD} mt-0`} />
                </div>
                <button type="button" onClick={() => remove(row.id)} aria-label={`Remove ingredient ${i + 1}`} className={ICON_BTN}><Trash2 className="h-4 w-4" aria-hidden /></button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={add} className={`${TEXT_BTN} mt-3 border border-dashed border-[#0B1F3A]/40 text-[#0B1F3A] hover:border-[#0B1F3A]`}><Plus className="h-4 w-4" aria-hidden /> Add ingredient</button>
        </fieldset>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${uid}-price`} className={LABEL}>Menu price before tax (optional)</label>
            <input id={`${uid}-price`} type="number" inputMode="decimal" min={0} step="any" value={price} placeholder="Leave blank to only suggest a price" onChange={(e) => setPrice(e.target.value)} className={FIELD} />
          </div>
          <div>
            <label htmlFor={`${uid}-target`} className={LABEL}>Target food cost percent</label>
            <input id={`${uid}-target`} type="number" inputMode="decimal" min={1} max={99} step="any" value={target} onChange={(e) => setTarget(e.target.value)} className={FIELD} />
          </div>
        </div>
      </div>

      <div className="rounded-[20px] bg-[#0B1F3A] p-6 text-white sm:p-8" aria-live="polite" aria-atomic="true">
        <h2 className="text-xl font-extrabold">Result</h2>
        <dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
          <div className="rounded-2xl bg-white/10 p-4">
            <dt className="text-xs font-semibold uppercase tracking-wide text-white/70">Batch cost</dt>
            <dd className="mt-1 text-2xl font-extrabold tabular-nums" data-testid="batch-cost">{cur} {money(r.batchCost)}</dd>
          </div>
          <div className="rounded-2xl bg-white/10 p-4">
            <dt className="text-xs font-semibold uppercase tracking-wide text-white/70">Cost per serving</dt>
            <dd className="mt-1 text-2xl font-extrabold tabular-nums" data-testid="per-serving">{cur} {money(r.perServing)}</dd>
            <dd className="text-xs text-white/60">{r.servings} serving{r.servings === 1 ? "" : "s"}</dd>
          </div>
          <div className={`rounded-2xl p-4 ${r.percent == null ? "bg-white/10" : over ? "bg-[#B42318]" : "bg-[#1B7A4A]"}`}>
            <dt className="text-xs font-semibold uppercase tracking-wide text-white/70">Food cost percent at your price</dt>
            <dd className="mt-1 text-2xl font-extrabold tabular-nums" data-testid="percent">{r.percent == null ? "Enter a price" : pct(r.percent)}</dd>
            <dd className="text-xs text-white/70">{r.percent == null ? "optional" : over ? `above the ${pct(r.target)} target` : `target ${pct(r.target)}`}</dd>
          </div>
          <div className="rounded-2xl bg-[#FF7A1A] p-4 text-[#0B1F3A]">
            <dt className="text-xs font-semibold uppercase tracking-wide text-[#0B1F3A]/70">Suggested price at {pct(r.target)}</dt>
            <dd className="mt-1 text-2xl font-extrabold tabular-nums" data-testid="suggested">{cur} {money(r.suggestedPrice)}</dd>
            <dd className="text-xs text-[#0B1F3A]/70">before sales tax</dd>
          </div>
        </dl>
        <p className="mt-5 text-[15px] leading-relaxed text-white/85" data-testid="reading">{reading(r, cur)}</p>
      </div>
    </div>
  );
}
