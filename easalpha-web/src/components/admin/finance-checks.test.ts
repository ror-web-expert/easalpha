import { describe, expect, it } from "vitest";
import { statementLabels } from "./expenses-helpers";
import { trialBalanceCheck } from "./finance-helpers";
import { ledgerCompareSub } from "./finance-ledger-helpers";

// 29 Dec 2026 review: what three money screens say about their own figures.
describe("trialBalanceCheck", () => {
  const totals = { opening_debit_minor: 0, opening_credit_minor: 0, debit_minor: 9_280, credit_minor: 9_280, closing_debit_minor: 9_280, closing_credit_minor: 9_280 };

  it("has nothing to add when the period and the closing totals agree", () => {
    expect(trialBalanceCheck(totals)).toEqual({ periodBalanced: true, note: null });
  });

  it("keeps the period card true and says what to do when an opening balance has no other side", () => {
    const t = { ...totals, opening_debit_minor: 10_000_000, closing_debit_minor: 10_009_280 };
    expect(trialBalanceCheck(t)).toEqual({
      periodBalanced: true,
      note: "The closing debits and credits differ by Rs 100,000. An opening balance in Chart of Accounts has no other side: enter the same amount on the matching account, usually Owner's Capital.",
    });
  });

  it("leaves the period's own difference to the Total Credit card", () => {
    expect(trialBalanceCheck({ ...totals, credit_minor: 9_000, closing_credit_minor: 9_000 })).toEqual({ periodBalanced: false, note: null });
  });
});

describe("ledgerCompareSub", () => {
  it("reads as before with no filter", () => {
    expect(ledgerCompareSub(0, false)).toBe("Ledger and POS agree");
    expect(ledgerCompareSub(-32_200, false)).toBe("Should be zero");
  });

  it("says the comparison is of the whole period when a filter narrows the register", () => {
    expect(ledgerCompareSub(0, true)).toBe("Ledger and POS agree · whole period, not the filter");
    expect(ledgerCompareSub(-32_200, true)).toBe("Should be zero · whole period, not the filter");
  });
});

describe("statementLabels", () => {
  const t = { count: 50, total_minor: 25_000_000, voided_count: 0, voided_minor: 0 };

  it("names the total of a statement whose rows are all loaded", () => {
    expect(statementLabels(t, false)).toEqual({ heading: "Total", count: "50 expenses", row: "Total (50)" });
    expect(statementLabels({ ...t, count: 1, voided_count: 2 }, false).count).toBe("1 expense · 2 voided");
  });

  it("says the figure covers only the rows loaded while more pages wait", () => {
    expect(statementLabels(t, true)).toEqual({ heading: "Total so far", count: "First 50 expenses only. Load more for the rest of the period.", row: "Total so far (50 loaded)" });
  });
});
