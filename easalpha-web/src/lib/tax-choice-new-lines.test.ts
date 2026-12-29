import { describe, expect, it } from "vitest";
import { lineTotals, withTaxChoice, type CartLine } from "./pricing";
import type { Catalog } from "./types";

// 29 Dec 2026 review (orders-payments-server-6): the cashier's tax choice re-priced only the lines the order had when
// it was made. An item added afterwards kept its own rate on the till and on the server, so a No Tax order charged
// 16 percent on the new line. Mirrors Orders::Builder#tax_for (easalpha-api/spec/requests/api/v1/tax_choice_new_lines_spec.rb).
const catalog = (settings: Record<string, unknown> = {}) => ({
  business: { settings },
  tax_rates: [{ id: "t-16", rate: 16, inclusive: false, is_default: true, active: true }, { id: "t-5", rate: 5, inclusive: false, is_default: false, active: true }, { id: "t-13", rate: 13, inclusive: true, is_default: false, active: true }],
}) as unknown as Catalog;
const chai: CartLine = { key: "k", product_id: "p-chai", name: "Chai", unit_price_minor: 8000, quantity: 1, modifiers: [], tax_rate: 16, tax_inclusive: false };

describe("withTaxChoice", () => {
  it("adds a new line with no tax to a No Tax order", () => {
    const line = withTaxChoice(chai, { tax_choice: "none", tax_rate_id: null }, catalog());
    expect(line).toMatchObject({ tax_rate: 0, tax_inclusive: false });
    expect(lineTotals(line).line_tax_minor).toBe(0);
    expect(lineTotals(line).line_total_minor).toBe(8000);
  });

  it("adds a new line at the rate the cashier chose for the order", () => {
    const line = withTaxChoice(chai, { tax_choice: "rate", tax_rate_id: "t-5" }, catalog());
    expect(line).toMatchObject({ tax_rate: 5, tax_inclusive: false });
    expect(lineTotals(line).line_tax_minor).toBe(400);
    expect(withTaxChoice(chai, { tax_choice: "rate", tax_rate_id: "t-13" }, catalog())).toMatchObject({ tax_rate: 13, tax_inclusive: true });
  });

  it("keeps the item's own rate on an order with no choice", () => {
    expect(withTaxChoice(chai, { tax_choice: null, tax_rate_id: null }, catalog())).toBe(chai);
    expect(withTaxChoice(chai, null, catalog())).toBe(chai);
    expect(withTaxChoice(chai, {}, catalog())).toBe(chai);
  });

  it("leaves the line as it is when tax is switched off or this till's menu no longer has the rate", () => {
    const untaxed = { ...chai, tax_rate: 0 };
    expect(withTaxChoice(untaxed, { tax_choice: "rate", tax_rate_id: "t-5" }, catalog({ "tax.enabled": false }))).toBe(untaxed);
    expect(withTaxChoice(chai, { tax_choice: "rate", tax_rate_id: "t-gone" }, catalog())).toBe(chai);
    expect(withTaxChoice(chai, { tax_choice: "rate", tax_rate_id: "t-5" }, null)).toBe(chai);
  });

  it("keeps everything else of the line", () => {
    const line = withTaxChoice({ ...chai, quantity: 3, notes: "less sugar" }, { tax_choice: "none" }, catalog());
    expect(line).toMatchObject({ product_id: "p-chai", quantity: 3, notes: "less sugar", unit_price_minor: 8000 });
  });
});
