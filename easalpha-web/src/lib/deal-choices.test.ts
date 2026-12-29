import { describe, expect, it } from "vitest";
import type { Deal } from "./types";
import { chooseDealOption, dealChoiceGroups, dealChoicesFromParts, dealChoicesInput, dealChoicesKey, dealIncludes, missingDealGroup, validDealChoices } from "./deal-choices";
import { lineExtras, sameServerItem, toLineInput, type CartLine } from "./pricing";
import { qrAddLine, qrOrderLines } from "./qr-guest";

// 30 Dec 2026, the client's report: "wrong ingredient deductions in deals with optional products". No screen asked
// which option the customer took, so the chosen drink never left stock. These are the rules the pickers share.
const deal = {
  id: "d1", name: "Burger meal", price_minor: 65000,
  items: [
    { product_id: "p-burger", variant_id: null, quantity: 1, choice_group: null },
    { product_id: "p-cola", variant_id: null, quantity: 1, choice_group: "Drink", name: "Cola" },
    { product_id: "p-chai", variant_id: null, quantity: 2, choice_group: "Drink", name: "Chai" },
    { product_id: "p-fries", variant_id: "v-large", quantity: 1, choice_group: "Side" },
  ],
} as unknown as Deal;
const products = [{ id: "p-burger", name: "Zinger Burger" }, { id: "p-fries", name: "Fries", variants: [{ id: "v-large", name: "Large" }] }];
const groups = dealChoiceGroups(deal, products);
const [drink, side] = groups;
const line = (over: Partial<CartLine> = {}): CartLine => ({ key: "k", deal_id: "d1", name: "Burger meal", unit_price_minor: 65000, quantity: 1, modifiers: [], tax_rate: 0, tax_inclusive: false, ...over });

describe("a deal's options", () => {
  it("groups the options in the deal's order and names each one, from the server or from the menu", () => {
    expect(groups.map((g) => [g.name, g.options.map((o) => o.name)])).toEqual([["Drink", ["Cola", "Chai"]], ["Side", ["Fries (Large)"]]]);
    expect(dealIncludes(deal, products)).toBe("1× Zinger Burger");
    expect(dealChoiceGroups({ items: [deal.items[0]] })).toEqual([]);
  });

  it("asks for one choice in every group and keeps one per group", () => {
    expect(missingDealGroup(groups, [])?.name).toBe("Drink");
    let chosen = chooseDealOption([], drink, drink.options[0]);
    expect(missingDealGroup(groups, chosen)?.name).toBe("Side");
    chosen = chooseDealOption(chosen, drink, drink.options[1]);
    expect(chosen.map((c) => c.name)).toEqual(["2× Chai"]);
    chosen = chooseDealOption(chosen, side, side.options[0]);
    expect(missingDealGroup(groups, chosen)).toBeNull();
    expect(dealChoicesInput(chosen)).toEqual([{ product_id: "p-chai", variant_id: undefined }, { product_id: "p-fries", variant_id: "v-large" }]);
  });

  it("drops a choice the deal no longer offers, so the line asks again", () => {
    const stale = [{ product_id: "p-juice", variant_id: null, name: "Juice", group: "Drink" }, { product_id: "p-fries", variant_id: "v-large", name: "Fries (Large)", group: "Side" }];
    expect(validDealChoices(groups, stale).map((c) => c.name)).toEqual(["Fries (Large)"]);
    expect(missingDealGroup(groups, validDealChoices(groups, stale))?.name).toBe("Drink");
  });

  it("reads the choice back from a saved order's parts, and only the chosen parts", () => {
    const parts = [{ product_id: "p-burger", name: "Zinger Burger", quantity: "1.0" }, { product_id: "p-chai", variant_id: null, name: "Chai", quantity: "2.0", choice_group: "Drink" }];
    expect(dealChoicesFromParts(parts)).toEqual([{ product_id: "p-chai", variant_id: null, name: "2× Chai", group: "Drink" }]);
    expect(dealChoicesFromParts([parts[0]])).toBeUndefined();
    expect(dealChoicesFromParts(null)).toBeUndefined();
  });

  it("sends the choice with the line, shows it under the deal and treats another choice as another item", () => {
    const cola = line({ deal_choices: chooseDealOption([], drink, drink.options[0]) });
    const chai = line({ deal_choices: chooseDealOption([], drink, drink.options[1]) });
    expect(toLineInput(cola).deal_choices).toEqual([{ product_id: "p-cola", variant_id: undefined }]);
    expect(toLineInput(line()).deal_choices).toBeUndefined();
    expect(lineExtras(chai).map((m) => m.name)).toEqual(["2× Chai"]);
    expect(sameServerItem(cola, chai)).toBe(false);
    expect(sameServerItem(cola, { ...cola, quantity: 3 })).toBe(true);
    expect(dealChoicesKey(cola.deal_choices)).not.toBe(dealChoicesKey(chai.deal_choices));
  });

  it("keeps a guest's two drinks on two lines and sends each choice", () => {
    const base = { product_id: null, variant_id: null, deal_id: "d1", name: "Burger meal", detail: "Cola", unit_minor: 65000, modifiers: [], notes: null, quantity: 1 };
    const cola = chooseDealOption([], drink, drink.options[0]);
    const chai = chooseDealOption([], drink, drink.options[1]);
    let lines = qrAddLine([], { ...base, deal_choices: cola });
    lines = qrAddLine(lines, { ...base, deal_choices: cola });
    lines = qrAddLine(lines, { ...base, detail: "2× Chai", deal_choices: chai });
    expect(lines.map((l) => l.quantity)).toEqual([2, 1]);
    expect(qrOrderLines(lines).map((l) => (l as { deal_choices?: unknown }).deal_choices)).toEqual([[{ product_id: "p-cola", variant_id: undefined }], [{ product_id: "p-chai", variant_id: undefined }]]);
  });
});
