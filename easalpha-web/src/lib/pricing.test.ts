import { describe, expect, it } from "vitest";
import { attachDiscounts, computeTotals, displaySettings, lineDiscount, lineTotals, menuPriced, productDiscountFields, sameServerItem, taxFor, toLineInput, type CartLine } from "./pricing";
import type { Catalog, Product } from "./types";

// Mirrors easalpha-api Product#discount_minor_for and Orders::Pricing: the product discount comes off the line first,
// is capped at the line subtotal, and is skipped when the cashier overrode the price.
const line = (p: Partial<CartLine> = {}): CartLine => ({ key: "k", product_id: "p1", name: "Biryani", unit_price_minor: 50000, quantity: 1, modifiers: [], tax_rate: 0, tax_inclusive: false, ...p });

describe("lineDiscount", () => {
  it("takes a percentage of the line subtotal", () => {
    expect(lineDiscount(line({ discount_value: "10", discount_type: "percent", quantity: 2 }), 100000)).toBe(10000);
  });
  it("rounds the percentage like the server (half up)", () => {
    expect(lineDiscount(line({ discount_value: "12.5", discount_type: "percent" }), 333)).toBe(42);
  });
  it("takes a rupee amount per unit", () => {
    expect(lineDiscount(line({ discount_value: "50", discount_type: "amount", quantity: 3 }), 150000)).toBe(15000);
  });
  it("is capped at the line subtotal", () => {
    expect(lineDiscount(line({ discount_value: "1000", discount_type: "amount" }), 50000)).toBe(50000);
  });
  it("is skipped when the price was overridden", () => {
    expect(lineDiscount(line({ discount_value: "10", discount_type: "percent", price_override_minor: 40000 }), 40000)).toBe(0);
  });
  it("is zero for no, zero or bad values", () => {
    expect(lineDiscount(line(), 50000)).toBe(0);
    expect(lineDiscount(line({ discount_value: "0", discount_type: "percent" }), 50000)).toBe(0);
    expect(lineDiscount(line({ discount_value: "-5", discount_type: "amount" }), 50000)).toBe(0);
    expect(lineDiscount(line({ discount_value: "abc", discount_type: "amount" }), 50000)).toBe(0);
  });
});

describe("lineTotals with a product discount", () => {
  it("taxes the discounted base (exclusive tax)", () => {
    const t = lineTotals(line({ unit_price_minor: 10000, discount_value: "10", discount_type: "percent", tax_rate: 17 }));
    expect(t.line_subtotal_minor).toBe(10000);
    expect(t.line_discount_minor).toBe(1000);
    expect(t.line_tax_minor).toBe(1530);
    expect(t.line_total_minor).toBe(10530);
  });
  it("keeps the total at the discounted base for inclusive tax", () => {
    const t = lineTotals(line({ unit_price_minor: 10000, discount_value: "10", discount_type: "percent", tax_rate: 17, tax_inclusive: true }));
    expect(t.line_total_minor).toBe(9000);
    expect(t.line_tax_minor).toBe(Math.round(9000 - 9000 / 1.17));
  });
  it("includes modifiers in the base the percentage applies to", () => {
    const t = lineTotals(line({ unit_price_minor: 10000, modifiers: [{ modifier_id: "m", name: "Extra", price_minor: 2000, quantity: 1 }], quantity: 2, discount_value: "50", discount_type: "percent" }));
    expect(t.line_subtotal_minor).toBe(24000);
    expect(t.line_discount_minor).toBe(12000);
  });
});

describe("computeTotals", () => {
  const lines = [
    line({ key: "a", unit_price_minor: 10000, quantity: 2, discount_value: "10", discount_type: "percent" }), // 20000, -2000
    line({ key: "b", product_id: "p2", unit_price_minor: 5000, quantity: 1 }), // 5000
  ];
  it("sums product discounts into discount_minor and charges service on the net", () => {
    const t = computeTotals(lines, { orderType: "dine_in", settings: { service_charge_percent: 10 } });
    expect(t.subtotal_minor).toBe(25000);
    expect(t.discount_minor).toBe(2000);
    expect(t.service_charge_minor).toBe(2300);
    expect(t.total_minor).toBe(25000 - 2000 + 2300);
  });
  it("applies an order-level discount after the product discount, allocated over what is left", () => {
    const t = computeTotals(lines, { orderType: "walk_in", discount_minor: 2300 });
    expect(t.discount_minor).toBe(4300);
    expect(t.total_minor).toBe(25000 - 4300);
  });
  it("caps the order-level discount at the discounted subtotal", () => {
    const t = computeTotals(lines, { orderType: "walk_in", discount_minor: 99999 });
    expect(t.discount_minor).toBe(25000);
    expect(t.total_minor).toBe(0);
  });
  it("ignores cancelled lines", () => {
    const t = computeTotals([...lines, line({ key: "c", unit_price_minor: 999, status: "cancelled", discount_value: "10", discount_type: "percent" })], { orderType: "walk_in" });
    expect(t.subtotal_minor).toBe(25000);
    expect(t.discount_minor).toBe(2000);
  });
});

describe("product discount helpers", () => {
  const product = (p: Partial<Product>): Product => ({ id: "p1", category_id: "c", name: "X", name_ur: null, description: null, sku: null, image_key: null, base_price_minor: 100, tax_rate_id: null, is_favourite: false, show_online: true, active: true, sold_by_weight: false, weight_unit: null, allergens: null, dietary_tags: null, station_id: null, sort_order: 0, archived_at: null, updated_at: "", ...p });
  it("copies a positive discount and defaults the type to percent", () => {
    expect(productDiscountFields(product({ discount_value: "5", discount_type: "amount" }))).toEqual({ discount_value: "5", discount_type: "amount" });
    expect(productDiscountFields(product({ discount_value: "5" }))).toEqual({ discount_value: "5", discount_type: "percent" });
    expect(productDiscountFields(product({ discount_value: "0", discount_type: "percent" }))).toEqual({ discount_value: null, discount_type: null });
    expect(productDiscountFields(null)).toEqual({ discount_value: null, discount_type: null });
  });
  it("attaches discounts to lines that came without them", () => {
    const catalog = { products: [product({ id: "p1", discount_value: "10", discount_type: "percent" })] } as unknown as Catalog;
    const [withIt, open, kept] = attachDiscounts([line(), line({ product_id: undefined, open_item: { name: "Open", price_minor: 1 } }), line({ discount_value: null })], catalog);
    expect(withIt.discount_value).toBe("10");
    expect(open.discount_value).toBeUndefined();
    expect(kept.discount_value).toBeNull();
  });
});

describe("displaySettings", () => {
  it("defaults to 4 columns with images and prices", () => {
    expect(displaySettings(undefined)).toEqual({ images: true, columns: 4, showPrices: true, tileSize: "small" });
  });
  it("reads the dotted keys and clamps columns to 3-6", () => {
    expect(displaySettings({ "catalog.display.columns": 8, "catalog.display.images": false, "catalog.display.show_prices": false })).toEqual({ images: false, columns: 6, showPrices: false, tileSize: "small" });
    expect(displaySettings({ "catalog.display.tile_size": "large" }).tileSize).toBe("large");
    expect(displaySettings({ "catalog.display.tile_size": "huge" }).tileSize).toBe("small");
    expect(displaySettings({ "catalog.display.columns": "2" }).columns).toBe(3);
    expect(displaySettings({ "catalog.display.columns": "x" }).columns).toBe(4);
  });
});

describe("taxFor (Settings, Charges & Tax, Tax)", () => {
  const rate = (id: string, r: number, over: Record<string, unknown> = {}) => ({ id, name: id, rate: r, inclusive: false, is_default: false, active: true, ...over });
  const cat = (settings: Record<string, unknown>, tax_rates: unknown[]) => ({ business: { settings }, tax_rates }) as unknown as Parameters<typeof taxFor>[1];
  const product = { tax_rate_id: "pra" } as unknown as Parameters<typeof taxFor>[0];

  it("charges the product's own rate while tax is on", () => {
    expect(taxFor(product, cat({}, [rate("pra", 16), rate("std", 5, { is_default: true })]))).toEqual({ rate: 16, inclusive: false });
  });
  it("charges nothing once the owner switches tax off", () => {
    expect(taxFor(product, cat({ "tax.enabled": false }, [rate("pra", 16, { is_default: true })]))).toEqual({ rate: 0, inclusive: false });
  });
  it("falls back to the default when the product's rate is inactive, as the server does", () => {
    expect(taxFor(product, cat({}, [rate("pra", 16, { active: false }), rate("std", 5, { is_default: true })]))).toEqual({ rate: 5, inclusive: false });
    expect(taxFor(product, cat({}, [rate("pra", 16, { active: false, is_default: true })]))).toEqual({ rate: 0, inclusive: false });
  });
});

// Review of 22 Dec 2026: a line the item sheet made another item of kept the order's old price, while the server priced
// the new line from the menu, so the till's total was not what the server charged.
describe("menuPriced", () => {
  const catalog = {
    business: { settings: {} }, branch: { id: "b-1" },
    tax_rates: [{ id: "t-16", rate: 16, inclusive: false, is_default: true, active: true }],
    products: [{ id: "p-pizza", name: "Pizza", base_price_minor: 90000, prices: [], variants: [{ id: "v-small", name: "Small", price_minor: 95000 }, { id: "v-large", name: "Large", price_minor: 150000 }] }],
    modifier_groups: [{ id: "g-1", modifiers: [{ id: "m-cheese", name: "Cheese", price_minor: 6000 }] }],
    deals: [{ id: "d-1", name: "Family deal", price_minor: 250000 }],
  } as unknown as Catalog;
  const old: Omit<CartLine, "key"> = { product_id: "p-pizza", variant_id: "v-small", name: "Pizza (Small)", unit_price_minor: 90000, quantity: 1, modifiers: [{ modifier_id: "m-cheese", name: "Cheese", price_minor: 5000, quantity: 1 }], tax_rate: 0, tax_inclusive: false };

  it("prices the line, its size and its extras from the menu, with the product's tax", () => {
    expect(menuPriced(old, catalog, "dine_in")).toMatchObject({ name: "Pizza (Small)", unit_price_minor: 95000, tax_rate: 16, tax_inclusive: false, modifiers: [{ modifier_id: "m-cheese", price_minor: 6000, quantity: 1 }] });
  });

  it("prices a deal from the menu", () => {
    expect(menuPriced({ ...old, product_id: undefined, variant_id: null, deal_id: "d-1", name: "Old deal", unit_price_minor: 1, modifiers: [] }, catalog, "dine_in")).toMatchObject({ name: "Family deal", unit_price_minor: 250000, tax_rate: 16 });
  });

  it("leaves the line as it is when the menu no longer has its size or product, or for an open item", () => {
    const gone = { ...old, variant_id: "v-family" };
    expect(menuPriced(gone, catalog, "dine_in")).toBe(gone);
    const unknown = { ...old, product_id: "p-gone" };
    expect(menuPriced(unknown, catalog, "dine_in")).toBe(unknown);
    const open = { ...old, product_id: undefined, open_item: { name: "Cake", price_minor: 500 } } as Omit<CartLine, "key">;
    expect(menuPriced(open, catalog, "dine_in")).toBe(open);
    expect(menuPriced(old, null, "dine_in")).toBe(old);
  });
});

describe("sameServerItem (review of 22 Dec 2026)", () => {
  const cheese = { modifier_id: "m-cheese", name: "Cheese", price_minor: 5000, quantity: 1 };
  const olives = { modifier_id: "m-olives", name: "Olives", price_minor: 3000, quantity: 1 };
  const pizza: Omit<CartLine, "key"> = { id: "item-1", product_id: "p-pizza", variant_id: "v-small", name: "Pizza (Small)", unit_price_minor: 90000, quantity: 1, modifiers: [cheese, olives], tax_rate: 0, tax_inclusive: false };

  it("is the same item with a new quantity, notes or price, which the server changes in place", () => {
    expect(sameServerItem(pizza, { ...pizza, quantity: 3, notes: "Extra hot", price_override_minor: 80000 })).toBe(true);
    expect(sameServerItem(pizza, { ...pizza, modifiers: [olives, cheese] })).toBe(true); // extras in another order
  });

  it("is another item with another size, product, deal, open item or extras", () => {
    expect(sameServerItem(pizza, { ...pizza, variant_id: "v-large" })).toBe(false);
    expect(sameServerItem(pizza, { ...pizza, product_id: "p-burger" })).toBe(false);
    expect(sameServerItem(pizza, { ...pizza, modifiers: [cheese] })).toBe(false);
    expect(sameServerItem(pizza, { ...pizza, modifiers: [cheese, { ...olives, quantity: 2 }] })).toBe(false);
    expect(sameServerItem({ ...pizza, product_id: undefined, deal_id: "d-1" }, { ...pizza, product_id: undefined, deal_id: "d-2" })).toBe(false);
    const open = { ...pizza, product_id: undefined, variant_id: null, open_item: { name: "Cake", price_minor: 50000 } };
    expect(sameServerItem(open, { ...open, open_item: { name: "Cake", price_minor: 60000 } })).toBe(false);
  });

  it("reads a missing size as no size", () => {
    expect(sameServerItem({ ...pizza, variant_id: undefined }, { ...pizza, variant_id: null })).toBe(true);
  });
});

describe("toLineInput notes (review of 22 Dec 2026)", () => {
  const line: CartLine = { key: "k-1", name: "Tea", unit_price_minor: 10000, quantity: 1, modifiers: [], tax_rate: 0, tax_inclusive: false };
  it("sends emptied notes as null, so the server clears them", () => {
    expect(toLineInput({ ...line, notes: null }).notes).toBeNull();
    expect(toLineInput({ ...line, notes: "" }).notes).toBeNull();
    expect(toLineInput(line).notes).toBeNull();
    expect(toLineInput({ ...line, notes: "Less sugar" }).notes).toBe("Less sugar");
    expect(JSON.parse(JSON.stringify(toLineInput(line)))).toHaveProperty("notes", null); // the key reaches the server
  });
});
