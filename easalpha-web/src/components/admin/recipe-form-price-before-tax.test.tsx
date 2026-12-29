import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Product, StockItem, TaxRate, Unit, Variant } from "@/lib/types";
import { blankRecipe, newRecipeLine, priceExTax, RecipeForm, type RecipeDraft } from "@/components/admin/recipe-form";

// 29 Dec 2026 review (recipes-analysis-screens-1): the recipe form took the tax out of the price with the product's
// own rate alone. A sale uses none while Charge tax is off, the product's own rate while it is active, otherwise the
// default rate (TaxRate.for_sale on the server, taxFor on the till), so a Rs 1,160 karahi left on "Default" under an
// inclusive 16% default rate read 34.5% food cost, on target, where the till keeps Rs 1,000 of it: 40%, over target.
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

const rate = (over: Partial<TaxRate>): TaxRate => ({ id: "t1", name: "GST 16% incl", rate: 16, inclusive: true, authority: "pra", active: true, is_default: false, ...over });
const product = (over: Partial<Product> = {}): Product => ({ id: "p1", name: "Karahi", base_price_minor: 116_000, tax_rate_id: null, variants: [], ...over } as Product);

describe("priceExTax: the price a sale really keeps", () => {
  const inclDefault = rate({ id: "d", is_default: true });

  it("takes the default inclusive rate out of a product left on Default", () => {
    expect(priceExTax(product(), null, [inclDefault])).toBe(100_000);
  });

  it("takes no tax out while Charge tax is switched off", () => {
    expect(priceExTax(product({ tax_rate_id: "d", base_price_minor: 100_000 }), null, [inclDefault], false)).toBe(100_000);
    expect(priceExTax(product(), null, [inclDefault], false)).toBe(116_000);
  });

  it("uses the product's own rate while it is active, ahead of the default", () => {
    const own = rate({ id: "own", rate: 5 });
    const onTop = rate({ id: "d", inclusive: false, is_default: true });
    expect(priceExTax(product({ tax_rate_id: "own", base_price_minor: 105_000 }), null, [onTop, own])).toBe(100_000);
    expect(priceExTax(product({ tax_rate_id: "d" }), null, [onTop, own])).toBe(116_000); // added on top: the price is already before tax
  });

  it("falls back to the default rate when the product's own rate is no longer active", () => {
    const old = rate({ id: "old", rate: 5, inclusive: false, active: false });
    expect(priceExTax(product({ tax_rate_id: "old" }), null, [inclDefault, old])).toBe(100_000);
  });

  it("ignores a default rate that is not active, and prices a size from its own price", () => {
    expect(priceExTax(product(), null, [rate({ id: "d", is_default: true, active: false })])).toBe(116_000);
    expect(priceExTax(product(), { id: "v1", name: "Full", price_minor: 232_000 } as Variant, [inclDefault])).toBe(200_000);
  });
});

// ---- The form itself: the figures in the Food cost card ----
const g: Unit = { id: "g", code: "g", name: "Gram", kind: "weight", factor_to_base: "1.0", is_base: true, archived_at: null };
const chicken = { id: "i1", name: "Chicken", base_unit: g, purchase_unit: null, avg_cost_minor_per_base: "80.0" } as StockItem; // Rs 800 a kg

function serve({ taxOn, rates }: { taxOn: boolean; rates: TaxRate[] }) {
  vi.mocked(api).mockImplementation((async (path: string) => {
    if (path === "/units") return { data: [g] };
    if (path === "/stock_sections") return { data: [] };
    if (path === "/tax_rates") return { data: rates };
    if (path === "/inventory_settings") return { food_cost_target_percent: 35 };
    if (path === "/settings") return { version: 1, groups: { store: { name: "Store", screens: { "Charges & Tax": [{ key: "tax.enabled", group: "store", screen: "Charges & Tax", type: "boolean", label: "Charge tax", value: taxOn, default: true }] } } } };
    throw new Error(`unexpected ${path}`);
  }) as typeof api);
}

/** Renders the form and waits until the tax rates and the settings have arrived: before that the form has no rate to take out. */
async function show(p: Product) {
  const draft: RecipeDraft = { ...blankRecipe("product"), name: "Karahi", product: p, lines: [{ ...newRecipeLine(), item: chicken, unit_id: "g", quantity: "500" }] };
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={qc}><RecipeForm draft={draft} onChange={() => {}} /></QueryClientProvider>);
  await waitFor(() => { expect(vi.mocked(api).mock.calls.map(([path]) => path)).toEqual(expect.arrayContaining(["/tax_rates", "/settings"])); expect(qc.isFetching()).toBe(0); });
}
/** The row of one figure in the Food cost card: its label and the value beside it (the card's title reads "Food cost" too). */
const stat = (label: string) => within(screen.getAllByText(label).find((el) => el.tagName === "SPAN" && el.nextElementSibling)!.parentElement as HTMLElement);

beforeEach(() => { vi.mocked(api).mockReset(); });
afterEach(cleanup);

describe("Recipe form, Food cost card", () => {
  it("shows a product on Default before the default inclusive rate: Rs 1,000, 40%, over target", async () => {
    serve({ taxOn: true, rates: [rate({ id: "d", is_default: true })] });
    await show(product());
    expect(stat("Price before tax").getByText("Rs 1,000")).toBeInTheDocument();
    expect(stat("Food cost").getByText("40%")).toBeInTheDocument();
    expect(screen.getByText("Over target")).toBeInTheDocument();
  });

  it("takes no tax out once Charge tax is switched off: Rs 1,000 stays Rs 1,000, not Rs 862", async () => {
    serve({ taxOn: false, rates: [rate({ id: "d", is_default: true })] });
    await show(product({ tax_rate_id: "d", base_price_minor: 100_000 }));
    expect(stat("Price before tax").getByText("Rs 1,000")).toBeInTheDocument();
    expect(stat("Food cost").getByText("40%")).toBeInTheDocument(); // Rs 400 of Rs 1,000; on Rs 862 it read 46.4%
  });
});
