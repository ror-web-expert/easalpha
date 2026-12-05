import { describe, expect, it } from "vitest";
import { zCashRows, zCashTotal, zHeaderRows, zMethodLabel, zSalesRows } from "./z-report-rows";
import type { ZReport, ZReportCash } from "./types";

describe("zSalesRows: the SALES block adds up to Net sales", () => {
  it("adds delivery and only the tax on top, showing tax inside the prices as Includes tax", () => {
    const sales: ZReport["sales"] = { gross_minor: 100000, discount_minor: 5000, service_charge_minor: 2000, delivery_minor: 10000, tax_minor: 18800, tax_exclusive_minor: 5000, tax_inclusive_minor: 13800,
      rounding_minor: -200, tips_minor: 1000, net_minor: 112800 };
    const rows = zSalesRows(sales);
    expect(rows.map((r) => r.label)).toEqual(["Gross", "Discounts", "Service charge", "Delivery", "Tax", "Rounding", "Tips", "Net sales", "Includes tax"]);
    const summed = rows.filter((r) => !r.info && r.key !== "net_minor").reduce((s, r) => s + r.minor, 0);
    expect(summed).toBe(sales.net_minor);
    expect(rows.find((r) => r.key === "tax_minor")?.minor).toBe(5000);
    expect(rows.at(-1)).toMatchObject({ label: "Includes tax", minor: 13800, info: true });
  });
  it("leaves out Delivery and Includes tax when there were none, and reads a report stored before the split", () => {
    expect(zSalesRows({ gross_minor: 1000, discount_minor: 0, service_charge_minor: 0, delivery_minor: 0, tax_minor: 0, tax_exclusive_minor: 0, tax_inclusive_minor: 0, rounding_minor: 0, tips_minor: 0, net_minor: 1000 }).map((r) => r.label))
      .toEqual(["Gross", "Discounts", "Service charge", "Tax", "Rounding", "Tips", "Net sales"]);
    const old = zSalesRows({ gross_minor: 1000, discount_minor: 0, service_charge_minor: 0, tax_minor: 160, rounding_minor: 0, tips_minor: 0, net_minor: 1160 });
    expect(old.find((r) => r.key === "tax_minor")?.minor).toBe(160);
    expect(old.some((r) => r.info)).toBe(false);
  });
});

describe("zHeaderRows and zMethodLabel", () => {
  it("lists till, shift, cashier and the day as a date", () => {
    expect(zHeaderRows({ till: "Front till", shift_number: 2, cashier: "Ali", business_day: "2026-12-05" })).toEqual([
      { label: "Till", value: "Front till" }, { label: "Shift", value: "#2" }, { label: "Cashier", value: "Ali" }, { label: "Day", value: "5 Dec 2026" },
    ]);
    expect(zHeaderRows({ cashier: null, business_day: "2026-12-05" }).map((r) => r.label)).toEqual(["Cashier", "Day"]);
  });
  it("names a method by its name, else its code", () => {
    expect(zMethodLabel({ payment_method_names: { Easypaisa: "EasyPaisa" } }, "Easypaisa")).toBe("EasyPaisa");
    expect(zMethodLabel({}, "jazz_cash")).toBe("Jazz Cash");
  });
});

// The shift the API's spec walks (drawer_shift_spec.rb): float, two cash sales and a delivery, a manager's refund,
// khata in and out, an expense, a drop, a payout, cash in and out.
const cash: ZReportCash = {
  opening_minor: 100_000, cash_sales_minor: 37_120, cash_refunds_minor: 2_000, khata_collected_minor: 5_000, khata_paid_out_minor: 1_000, cash_in_minor: 500, cash_out_minor: 700,
  drops_minor: 20_000, payouts_minor: 1_500, expenses_minor: 3_000, supplier_payments_minor: 0, supplier_refunds_minor: 0, rider_float_minor: 0, other_minor: 0,
  expected_minor: 114_420, counted_minor: 114_120, over_short_minor: -300,
};

describe("zCashRows (QA B8)", () => {
  it("lists every drawer row the shift had, money out as negative, adding up to Expected", () => {
    const rows = zCashRows(cash);
    expect(rows.map((r) => [r.label, r.minor])).toEqual([
      ["Opening", 100_000], ["Cash sales", 37_120], ["Cash refunds", -2_000], ["Khata collected", 5_000], ["Khata paid out", -1_000], ["Cash in", 500], ["Cash out", -700],
      ["Drops to safe", -20_000], ["Payouts", -1_500], ["Expenses", -3_000],
    ]);
    expect(zCashTotal(rows)).toBe(cash.expected_minor);
  });

  it("keeps the four usual rows on a quiet shift and shows a signed rider float or other row", () => {
    expect(zCashRows({ opening_minor: 0, cash_sales_minor: 0, cash_in_minor: 0, cash_out_minor: 0, expected_minor: 0, counted_minor: null, over_short_minor: null }).map((r) => r.label)).toEqual(["Opening", "Cash sales", "Cash in", "Cash out"]);
    const rows = zCashRows({ ...cash, rider_float_minor: -2_000, other_minor: 150 });
    expect(rows.find((r) => r.key === "rider_float_minor")?.minor).toBe(-2_000);
    expect(zCashTotal(rows)).toBe(cash.expected_minor - 2_000 + 150);
  });

  it("reads a Z report stored before the new rows: what it has still adds up", () => {
    const old = { opening_minor: 10_000, cash_sales_minor: 95_000, cash_in_minor: 0, cash_out_minor: 0, expected_minor: 105_000, counted_minor: 104_000, over_short_minor: -1_000 };
    expect(zCashTotal(zCashRows(old))).toBe(105_000);
    expect(zCashRows(null).map((r) => r.minor)).toEqual([0, 0, 0, 0]);
  });
});
