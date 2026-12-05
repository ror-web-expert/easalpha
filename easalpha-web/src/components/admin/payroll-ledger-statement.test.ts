import { describe, expect, it } from "vitest";
import { payrollLedgerFooter } from "./payroll-helpers";
import { advancesOutstandingText } from "./wages-helpers";
import { formatMoney } from "@/lib/money";

describe("payrollLedgerFooter", () => {
  const totals = { gross_minor: 5_100_000, base_minor: 5_000_000, earnings_minor: 100_000, component_deductions_minor: 60_000, absence_minor: 20_000, fines_minor: 10_000, advances_minor: 5_000, deductions_minor: 95_000, net_minor: 5_005_000 };
  it("names each deduction apart and their sum All deductions", () => {
    const [first, second] = payrollLedgerFooter({ totals, count: 2, truncated: false }, 2);
    expect(first).toContain(`Deductions (components) ${formatMoney(60_000)}`);
    expect(first).toContain(`Fines ${formatMoney(10_000)}`);
    expect(second).toContain(`All deductions ${formatMoney(95_000)}`);
    expect(60_000 + 20_000 + 10_000 + 5_000).toBe(totals.deductions_minor);
  });
  it("says when the list is cut short", () => {
    const lines = payrollLedgerFooter({ totals, count: 812, limit: 500, truncated: true }, 500);
    expect(lines).toHaveLength(3);
    expect(lines[2]).toContain("latest 500 of 812");
    expect(lines[1]).toContain("812 payslips");
  });
});

describe("advancesOutstandingText", () => {
  it("dates the figure and adds today's only when it differs", () => {
    expect(advancesOutstandingText({ to: "2026-11-30", advances_outstanding_minor: 0, advances_outstanding_now_minor: 30_000 })).toBe(`Advances outstanding on 30 Nov 2026: ${formatMoney(0)} (now ${formatMoney(30_000)})`);
    expect(advancesOutstandingText({ to: "2026-12-05", advances_outstanding_minor: 30_000, advances_outstanding_now_minor: 30_000 })).toBe(`Advances outstanding on 5 Dec 2026: ${formatMoney(30_000)}`);
  });
});
