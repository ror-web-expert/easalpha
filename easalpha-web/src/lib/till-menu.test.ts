import { describe, expect, it } from "vitest";
import type { Catalog } from "./types";
import { areaCatalog, moved } from "./till-menu";

const catalog = {
  categories: [{ id: "tea" }, { id: "grill" }, { id: "water" }], deals: [{ id: "d" }],
  products: [{ id: "1", category_id: "tea" }, { id: "2", category_id: "grill" }, { id: "3", category_id: "water" }],
  selling_areas: { own_id: null, held: false, areas: [{ id: "a", name: "Tea", category_ids: ["tea"] }, { id: "b", name: "Grill", category_ids: ["grill"] }] },
} as unknown as Catalog;

describe("the till's menu", () => {
  it("sells an area's own categories and those no area claims", () => {
    expect(areaCatalog(catalog, "a").products.map((p) => p.id)).toEqual(["1", "3"]);
    expect(areaCatalog(catalog, "a").deals).toHaveLength(1);
    expect(areaCatalog(catalog, null)).toBe(catalog);
    expect(areaCatalog(catalog, "gone")).toBe(catalog);
  });
  it("moves an item and stops at the ends", () => {
    expect(moved(["a", "b", "c"], "a", 2)).toEqual(["b", "c", "a"]);
    expect(moved(["a", "b"], "a", -1)).toEqual(["a", "b"]);
    expect(moved(["a", "b"], "b", 9)).toEqual(["a", "b"]);
  });
});
