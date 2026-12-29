import { describe, expect, it } from "vitest";
import { financialPnlRows } from "./report-helpers";

// 30 Dec 2026, the client's report: "P&L and financial reports are not properly aligned". The Financial page's own
// statement took waste off gross profit and left stock differences and the other book entries out of net profit, so
// it disagreed with the books' Profit and Loss on the same page. Its rows now follow the books and add up.
describe("financialPnlRows", () => {
  const pnl = { sales_minor: 104400, tax_minor: 14400, net_minor: 90000, cogs_minor: 40000, gross_profit_minor: 50000, gross_margin_percent: 55.6, expenses_minor: 5000, waste_minor: 20000, stock_differences_minor: 6000, other_minor: 3000, operating_minor: 34000, net_profit_minor: 16000 };

  it("lists the books' lines in their order, and the rows add up to net profit", () => {
    const rows = financialPnlRows(pnl, 17.8);
    expect(rows.map((r) => r.label)).toEqual(["Total Sales", "Less sales tax", "Revenue (net)", "COGS", "Gross Profit (55.6%)", "General Expenses", "Wastage", "Stock count differences", "Other entries in the books", "Total Operating Expenses", "Net Profit (17.8%)"]);
    const by = Object.fromEntries(rows.map((r) => [r.label.replace(/ \([\d.]+%\)$/, ""), r.minor]));
    expect(by["Total Sales"] + by["Less sales tax"]).toBe(by["Revenue (net)"]);
    expect(by["Revenue (net)"] + by.COGS).toBe(by["Gross Profit"]);
    expect(by["General Expenses"] + by.Wastage + by["Stock count differences"] + by["Other entries in the books"]).toBe(by["Total Operating Expenses"]);
    expect(by["Gross Profit"] + by["Total Operating Expenses"]).toBe(by["Net Profit"]);
    expect(rows.at(-1)).toMatchObject({ strong: true, result: true });
  });

  it("leaves out a line of nothing for stock differences and other entries", () => {
    const rows = financialPnlRows({ ...pnl, stock_differences_minor: 0, other_minor: undefined, operating_minor: 25000, net_profit_minor: 25000 }, null);
    expect(rows.map((r) => r.label)).toEqual(["Total Sales", "Less sales tax", "Revenue (net)", "COGS", "Gross Profit (55.6%)", "General Expenses", "Wastage", "Total Operating Expenses", "Net Profit"]);
  });
});
