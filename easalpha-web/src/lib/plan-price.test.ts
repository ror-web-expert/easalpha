import { describe, expect, it } from "vitest";
import { YEARLY_TERMS, billingCurrency, includedTills, invoicesTotalLabel, planEstimate, planLimitLabel, planMonthlyMinor, planListMonthlyMinor, discountPercent } from "./plan-price";

const pro = { price_pkr_minor: 4_999_00, price_usd_minor: 39_00, limits: { tills: 10, branches: 1 } };
const business = { price_pkr_minor: 8_999_00, price_usd_minor: 69_00, limits: { tills: null, branches: 20 } };

describe("plan estimate (matches Billing::Issuer)", () => {
  it("charges extra tills only beyond what the plan includes", () => {
    expect(planEstimate(pro, "monthly", 10)).toBe(4_999_00);
    expect(planEstimate(pro, "monthly", 12)).toBe(4_999_00 + 2 * 1_000_00);
    expect(planEstimate(pro, "yearly", 12)).toBe((4_999_00 + 2 * 1_000_00) * 10);
  });
  it("never charges extra tills on a plan with no till limit", () => {
    expect(includedTills(business)).toBeNull();
    expect(planEstimate(business, "monthly", 40)).toBe(8_999_00);
  });
  it("reads a plan that states no till limit as one till", () => {
    expect(includedTills({ limits: { branches: 1 } })).toBe(1);
  });
  it("bills a business outside Pakistan in dollars, $9 for each extra till", () => {
    expect(billingCurrency("PK")).toBe("PKR");
    expect(billingCurrency("AE")).toBe("USD");
    expect(planEstimate(pro, "monthly", 12, "USD")).toBe(39_00 + 2 * 9_00);
    expect(planEstimate(business, "yearly", 30, "USD")).toBe(69_00 * 10);
  });
});

describe("the Plan page's words", () => {
  it("says yearly the way the invoice charges it: twelve months for ten (S12)", () => {
    expect(YEARLY_TERMS).toBe("Yearly: twelve months for the price of ten");
    expect(planEstimate(pro, "yearly", 1)).toBe(planEstimate(pro, "monthly", 1) * 10);
  });
  it("shows a plan's price in the currency the business is billed in, and limits in plain words (S13)", () => {
    expect(planMonthlyMinor(business, "PKR")).toBe(8_999_00);
    expect(planMonthlyMinor(business, "USD")).toBe(69_00);
    expect(planLimitLabel("whatsapp_utility_messages")).toBe("WhatsApp messages a month");
    expect(planLimitLabel("kitchen_screens")).toBe("Kitchen screens");
  });
  it("adds open invoices up in each invoice's own currency, never dollars as rupees (L2)", () => {
    expect(invoicesTotalLabel([{ amount_minor: 39_00, currency: "USD" }, { amount_minor: 9_00, currency: "USD" }])).toBe("$48.00");
    expect(invoicesTotalLabel([{ amount_minor: 4_999_00, currency: "PKR" }, { amount_minor: 39_00, currency: "USD" }])).toBe("Rs 4,999 + $39.00");
    expect(invoicesTotalLabel([{ amount_minor: 4_999_00, currency: "" }])).toBe("Rs 4,999");
  });
});

describe("list price", () => {
  it("gives the price before the discount only when it is above the price charged", () => {
    const p = { price_pkr_minor: 3_649_00, price_usd_minor: 28_47, list_price_pkr_minor: 4_999_00, list_price_usd_minor: 39_00 };
    expect(planListMonthlyMinor(p, "PKR")).toBe(4_999_00);
    expect(planListMonthlyMinor(p, "USD")).toBe(39_00);
    expect(discountPercent(4_999_00, 3_649_00)).toBe(27);
    expect(discountPercent(39_00, 28_47)).toBe(27);
    expect(planListMonthlyMinor({ price_pkr_minor: 4_999_00, price_usd_minor: 39_00 }, "PKR")).toBeNull();
    expect(planListMonthlyMinor({ ...p, list_price_pkr_minor: 3_649_00 }, "PKR")).toBeNull();
  });
});
