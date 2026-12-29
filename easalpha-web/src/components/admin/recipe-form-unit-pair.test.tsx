import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Product, StockItem, Unit } from "@/lib/types";
import { blankRecipe, newRecipeLine, RecipeForm, type RecipeDraft } from "@/components/admin/recipe-form";

// 29 Dec 2026 review (recipes-analysis-screens-5): pet12 was added with Factor to base left at 1 and then given the
// conversion 1 pet12 = 12 pcs. The server stores a recipe line of 1 pet12 Cola as 12 pcs (Rs 1,200, 60% of a Rs 2,000
// pack, and 12 bottles leave stock per sale); the form read the factor alone and showed "1 pet12 = 1 pcs", Rs 100, 5%.
// GET /units now sends each unit's stored pairs and the form converts with them, as the server does.
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), api: vi.fn() }));

const pcs: Unit = { id: "pcs", code: "pcs", name: "Piece", kind: "count", factor_to_base: "1.0", is_base: true, archived_at: null, conversions: { pet12: "0.083333333" } };
const pet12: Unit = { id: "pet12", code: "pet12", name: "Pet12", kind: "count", factor_to_base: "1.0", is_base: false, archived_at: null, conversions: { pcs: "12.0" } };
// The item carries its base unit as the item endpoints send it: without the pairs.
const cola = { id: "i1", name: "Cola", base_unit: { ...pcs, conversions: undefined }, purchase_unit: null, avg_cost_minor_per_base: "10000.0" } as StockItem; // Rs 100 a bottle
const party = { id: "p1", name: "Party pack", base_price_minor: 200_000, tax_rate_id: null, variants: [] } as unknown as Product;

beforeEach(() => {
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation((async (path: string) => {
    if (path === "/units") return { data: [pcs, pet12] };
    if (path === "/stock_sections" || path === "/tax_rates") return { data: [] };
    if (path === "/inventory_settings") return { food_cost_target_percent: 35 };
    if (path === "/settings") return { version: 1, groups: {} };
    throw new Error(`unexpected ${path}`);
  }) as typeof api);
});
afterEach(cleanup);

const stat = (label: string) => within(screen.getAllByText(label).find((el) => el.tagName === "SPAN" && el.nextElementSibling)!.parentElement as HTMLElement);

describe("Recipe form, a unit with a stored conversion", () => {
  it("costs 1 pet12 of Cola as the 12 bottles the server stores", async () => {
    const draft: RecipeDraft = { ...blankRecipe("product"), name: "Party pack", product: party, lines: [{ ...newRecipeLine(), item: cola, unit_id: "pet12", quantity: "1" }] };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={qc}><RecipeForm draft={draft} onChange={() => {}} /></QueryClientProvider>);
    await waitFor(() => { expect(vi.mocked(api).mock.calls.map(([path]) => path)).toContain("/units"); expect(qc.isFetching()).toBe(0); });

    expect(screen.getByText("1 pet12 = 12 pcs")).toBeInTheDocument();
    expect(screen.queryByText("1 pet12 = 1 pcs")).not.toBeInTheDocument();
    expect(stat("Total ingredient cost").getByText("Rs 1,200")).toBeInTheDocument();
    expect(stat("Ingredient cost").getByText("Rs 1,200")).toBeInTheDocument();
    expect(stat("Food cost").getByText("60%")).toBeInTheDocument();
    expect(screen.getByText("Over target")).toBeInTheDocument();
  });
});
