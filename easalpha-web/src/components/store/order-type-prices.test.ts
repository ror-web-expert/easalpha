import { describe, expect, it } from "vitest";
import type { StorefrontProduct } from "@/lib/types";
import { priceFor, pricedLines, pricedOrderType, subtotal, type StorefrontCartLine } from "./cart-helpers";
import { fromPrice } from "./storefront-helpers";

// 29 Dec 2026 review, online-delivery-guests-3: the storefront listed and totalled the cart at the menu's base price,
// while the server charges the price of the order's type (a Rs 450 burger is Rs 500 delivered). The page now carries
// what a delivery and a pickup order pay, and the menu, the cart and the delivery minimum use the chosen type's price.

const burger: StorefrontProduct = { id: "p1", name: "Zinger Burger", description: null, category_id: "c1", price_minor: 45000, prices: { delivery: 50000, takeaway: 45000 }, image_key: null, variants: [] };
const pizza: StorefrontProduct = {
  id: "p2", name: "Pizza", description: null, category_id: "c1", price_minor: 0, prices: { delivery: 0, takeaway: 0 }, image_key: null,
  variants: [{ id: "v1", name: "Small", price_minor: 90000, prices: { delivery: 99000, takeaway: 90000 } }, { id: "v2", name: "Large", price_minor: 150000, prices: { delivery: 150000, takeaway: 140000 } }],
};
const chai: StorefrontProduct = { id: "p3", name: "Chai", description: null, category_id: "c1", price_minor: 8000, image_key: null, variants: [] }; // an older server: no prices
const line = (over: Partial<StorefrontCartLine>): StorefrontCartLine => ({ key: "p1", product_id: "p1", variant_id: null, name: "Zinger Burger", variant_name: null, unit_minor: 45000, quantity: 1, ...over });

describe("priceFor", () => {
  it("is the price an order of that type is charged", () => {
    expect(priceFor(burger, "delivery")).toBe(50000);
    expect(priceFor(burger, "takeaway")).toBe(45000);
    expect(priceFor(pizza.variants[1], "takeaway")).toBe(140000);
  });

  it("falls back to the menu price when the page carries no order-type prices", () => {
    expect(priceFor(chai, "delivery")).toBe(8000);
    expect(priceFor({ price_minor: 8000, prices: null }, "takeaway")).toBe(8000);
    expect(priceFor({ price_minor: 8000, prices: { takeaway: 7000 } }, "delivery")).toBe(8000);
  });
});

describe("pricedOrderType", () => {
  it("is the guest's choice, or pickup when the restaurant does not deliver", () => {
    expect(pricedOrderType("delivery", true)).toBe("delivery");
    expect(pricedOrderType("takeaway", true)).toBe("takeaway");
    expect(pricedOrderType("delivery", false)).toBe("takeaway");
  });
});

describe("pricedLines", () => {
  const lines = [line({ quantity: 2 }), line({ key: "p2:v1", product_id: "p2", variant_id: "v1", name: "Pizza", variant_name: "Small", unit_minor: 90000 })];

  it("prices every line for the chosen order type, so the subtotal is what the order will be charged", () => {
    const delivery = pricedLines(lines, [burger, pizza], "delivery");
    expect(delivery.map((l) => l.unit_minor)).toEqual([50000, 99000]);
    expect(subtotal(delivery)).toBe(199000);
    const pickup = pricedLines(lines, [burger, pizza], "takeaway");
    expect(pickup.map((l) => l.unit_minor)).toEqual([45000, 90000]);
    expect(subtotal(pickup)).toBe(180000);
  });

  it("re-prices a line kept in the browser from an earlier visit, and keeps the saved price of a dish no longer on the menu", () => {
    const stale = [line({ unit_minor: 40000 }), line({ key: "gone", product_id: "gone", name: "Old Special", unit_minor: 70000 }), line({ key: "p2:vx", product_id: "p2", variant_id: "vx", unit_minor: 60000 })];
    expect(pricedLines(stale, [burger, pizza], "delivery").map((l) => l.unit_minor)).toEqual([50000, 70000, 60000]);
  });

  it("leaves the lines as they are when nothing differs", () => {
    expect(pricedLines(lines, [burger, pizza], "takeaway")).toEqual(lines);
  });
});

describe("fromPrice", () => {
  it("is the cheapest size at the chosen order type's prices", () => {
    expect(fromPrice(pizza, "delivery")).toBe(99000);
    expect(fromPrice(pizza, "takeaway")).toBe(90000);
    expect(fromPrice(burger, "delivery")).toBe(50000);
    expect(fromPrice(pizza)).toBe(90000); // no order type: the menu's base prices, as before
  });
});
